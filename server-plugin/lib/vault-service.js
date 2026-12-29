import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALLOWED_EXTENSIONS,
  assertSafeExistingFile,
  pathExists,
  resolveConfinedPath,
  validateSafeFilename,
} from './security.js';
import {
  extractCardDetailFromMetadata,
  extractCardSummaryFromMetadata,
  parsePngCharaMetadata,
} from './png-metadata.js';
import {
  analyzeVaultCandidates,
  createEmptyVaultIndex,
  detectRestoreConflicts,
  extractCharacterWorldLinks,
  filenameToWorldName,
  normalizeVaultIndex,
  normalizeWorldName,
  removeCharLoreForVaulted,
  restoreCharLoreForUnvaulted,
  worldNameToFilename,
} from './vault-logic.js';

async function ensureVaultDirs(dirs) {
  await fs.mkdir(dirs.vaultRoot, { recursive: true });
  await fs.mkdir(dirs.vaultCharacters, { recursive: true });
  await fs.mkdir(dirs.vaultWorlds, { recursive: true });
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function readVaultIndexWithRecovery(dirs) {
  if (!(await pathExists(dirs.vaultIndex))) {
    return { indexData: createEmptyVaultIndex(), recoveredFromCorruption: false };
  }
  try {
    const rawText = await fs.readFile(dirs.vaultIndex, 'utf8');
    const parsed = JSON.parse(rawText);
    return {
      indexData: normalizeVaultIndex(parsed),
      recoveredFromCorruption: false,
    };
  } catch {
    // Preserve corrupted index file in a single overwriteable backup file
    // (created strictly on-demand when index.json actually fails to parse)
    try {
      await ensureVaultDirs(dirs);
      const backupPath = path.join(dirs.vaultRoot, 'index.corrupt.bak.json');
      await fs.copyFile(dirs.vaultIndex, backupPath);
    } catch {
      // Ignore backup failure and continue safely with in-memory empty index
    }
    return { indexData: createEmptyVaultIndex(), recoveredFromCorruption: true };
  }
}

async function readVaultIndex(dirs) {
  const { indexData } = await readVaultIndexWithRecovery(dirs);
  return indexData;
}

async function writeVaultIndex(dirs, indexData) {
  await ensureVaultDirs(dirs);
  const normalized = normalizeVaultIndex(indexData);
  const tmpPath = path.join(dirs.vaultRoot, `index.tmp.${process.pid}.${Date.now()}.json`);
  await fs.writeFile(tmpPath, JSON.stringify(normalized, null, 2), 'utf8');
  await fs.rename(tmpPath, dirs.vaultIndex);
}

/**
 * Reconciles .st-vault/index.json against actual files on disk so that
 * reinstalling the plugin or upgrading SillyTavern never loses access to stored cards/worlds.
 */
async function reconcileVaultIndex(dirs) {
  const { indexData, recoveredFromCorruption } = await readVaultIndexWithRecovery(dirs);
  const vaultedCharFiles = await listDirectoryFilenames(
    dirs.vaultCharacters,
    ALLOWED_EXTENSIONS.character,
  );
  const vaultedWorldFiles = await listDirectoryFilenames(
    dirs.vaultWorlds,
    ALLOWED_EXTENSIONS.world,
  );
  const vaultedCharSet = new Set(vaultedCharFiles);
  const vaultedWorldSet = new Set(vaultedWorldFiles);
  let dirty = recoveredFromCorruption;

  // Add missing character entries from disk PNG metadata
  for (const filename of vaultedCharFiles) {
    if (!indexData.characters[filename]) {
      let summary = { name: filename.replace(/\.png$/i, ''), primaryWorld: '' };
      try {
        const fp = resolveConfinedPath(
          dirs.vaultCharacters,
          filename,
          ALLOWED_EXTENSIONS.character,
        );
        await assertSafeExistingFile(dirs.vaultCharacters, fp);
        const meta = parsePngCharaMetadata(await fs.readFile(fp));
        summary = extractCardSummaryFromMetadata(meta, filename);
      } catch {
        // Fallback to filename stem
      }
      const linkedWorldFile = summary.primaryWorld
        ? worldNameToFilename(summary.primaryWorld)
        : '';
      indexData.characters[filename] = {
        originalFilename: filename,
        displayName: summary.name,
        primaryWorld: summary.primaryWorld,
        linkedWorlds: linkedWorldFile && vaultedWorldSet.has(linkedWorldFile) ? [linkedWorldFile] : [],
        charLoreBackup: null,
        vaultedAt: null,
        recovered: true,
      };
      dirty = true;
    }
  }

  // Add missing world entries from disk JSON metadata
  for (const filename of vaultedWorldFiles) {
    if (!indexData.worlds[filename]) {
      let displayName = filenameToWorldName(filename);
      try {
        const fp = resolveConfinedPath(
          dirs.vaultWorlds,
          filename,
          ALLOWED_EXTENSIONS.world,
        );
        await assertSafeExistingFile(dirs.vaultWorlds, fp);
        const parsed = await readJsonSafe(fp, null);
        if (parsed && typeof parsed.name === 'string' && parsed.name.trim()) {
          displayName = parsed.name.trim();
        }
      } catch {
        // Fallback to filename stem
      }
      indexData.worlds[filename] = {
        originalFilename: filename,
        displayName,
        vaultedAt: null,
        vaultedByCharacters: [],
        recovered: true,
      };
      dirty = true;
    }
  }

  // Clean up stale index records whose files are no longer in vault
  for (const filename of Object.keys(indexData.characters)) {
    if (!vaultedCharSet.has(filename)) {
      delete indexData.characters[filename];
      dirty = true;
    }
  }
  for (const filename of Object.keys(indexData.worlds)) {
    if (!vaultedWorldSet.has(filename)) {
      delete indexData.worlds[filename];
      dirty = true;
    }
  }

  if (dirty) {
    await writeVaultIndex(dirs, indexData);
  }

  return {
    indexData,
    vaultedCharFiles,
    vaultedWorldFiles,
    rebuilt: dirty,
    recoveredFromCorruption,
  };
}

async function moveFileNoOverwrite(srcPath, destPath) {
  if (await pathExists(destPath)) {
    throw new Error(`目标文件已存在，禁止覆盖: ${path.basename(destPath)}`);
  }
  try {
    await fs.rename(srcPath, destPath);
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      await fs.copyFile(srcPath, destPath, fs.constants.COPYFILE_EXCL);
      await fs.unlink(srcPath);
    } else {
      throw err;
    }
  }
}

async function readSettingsWorldInfo(dirs, clientWorldInfo) {
  if (clientWorldInfo && typeof clientWorldInfo === 'object') {
    return {
      charLore: Array.isArray(clientWorldInfo.charLore) ? clientWorldInfo.charLore : [],
      globalSelect: Array.isArray(clientWorldInfo.globalSelect)
        ? clientWorldInfo.globalSelect
        : [],
    };
  }
  const settings = await readJsonSafe(dirs.settingsPath, {});
  const wi = settings?.world_info || {};
  return {
    charLore: Array.isArray(wi.charLore) ? wi.charLore : [],
    globalSelect: Array.isArray(wi.globalSelect) ? wi.globalSelect : [],
  };
}

async function listDirectoryFilenames(dirPath, expectedExt) {
  if (!(await pathExists(dirPath))) {
    return [];
  }
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    try {
      const safeName = validateSafeFilename(entry.name, expectedExt);
      results.push(safeName);
    } catch {
      // Ignore non-matching or hidden/invalid entries safely
    }
  }
  results.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  return results;
}

async function readExternalCharacters(dirs) {
  const filenames = await listDirectoryFilenames(
    dirs.characters,
    ALLOWED_EXTENSIONS.character,
  );
  const items = [];
  for (const filename of filenames) {
    const filePath = resolveConfinedPath(
      dirs.characters,
      filename,
      ALLOWED_EXTENSIONS.character,
    );
    let summary = { name: filename.replace(/\.png$/i, ''), primaryWorld: '' };
    try {
      await assertSafeExistingFile(dirs.characters, filePath);
      const buf = await fs.readFile(filePath);
      const meta = parsePngCharaMetadata(buf);
      summary = extractCardSummaryFromMetadata(meta, filename);
    } catch {
      // Fallback to filename if PNG has unreadable/missing metadata
    }
    items.push({
      filename,
      name: summary.name,
      primaryWorld: summary.primaryWorld,
    });
  }
  return items;
}

async function readExternalWorlds(dirs) {
  const filenames = await listDirectoryFilenames(
    dirs.worlds,
    ALLOWED_EXTENSIONS.world,
  );
  const items = [];
  for (const filename of filenames) {
    const filePath = resolveConfinedPath(dirs.worlds, filename, ALLOWED_EXTENSIONS.world);
    let displayName = filenameToWorldName(filename);
    try {
      await assertSafeExistingFile(dirs.worlds, filePath);
      const parsed = await readJsonSafe(filePath, null);
      if (parsed && typeof parsed.name === 'string' && parsed.name.trim()) {
        displayName = parsed.name.trim();
      }
    } catch {
      // Keep filename stem as display name
    }
    items.push({
      filename,
      name: displayName,
      worldKey: filenameToWorldName(filename),
    });
  }
  return items;
}

async function readGroupsList(dirs) {
  const filenames = await listDirectoryFilenames(dirs.groups, '.json');
  const groups = [];
  for (const filename of filenames) {
    const filePath = resolveConfinedPath(dirs.groups, filename, '.json');
    try {
      await assertSafeExistingFile(dirs.groups, filePath);
      const parsed = await readJsonSafe(filePath, null);
      if (parsed && typeof parsed === 'object') {
        groups.push({
          id: parsed.id || filename.replace(/\.json$/i, ''),
          filename,
          name: parsed.name || filename.replace(/\.json$/i, ''),
          members: Array.isArray(parsed.members) ? parsed.members : [],
        });
      }
    } catch {
      // Ignore unreadable group file
    }
  }
  return groups;
}

/**
 * Returns ultra-lightweight summary counts for the extension drawer.
 * Strictly read-only filename counting inside .st-vault/ — never reads file contents,
 * never parses/writes index.json, never creates backups, and never scans active directories.
 */
export async function getVaultStatus(dirs) {
  const [vaultedCharFiles, vaultedWorldFiles] = await Promise.all([
    listDirectoryFilenames(dirs.vaultCharacters, ALLOWED_EXTENSIONS.character),
    listDirectoryFilenames(dirs.vaultWorlds, ALLOWED_EXTENSIONS.world),
  ]);

  return {
    vaultedCharacterCount: vaultedCharFiles.length,
    vaultedWorldCount: vaultedWorldFiles.length,
    vaultRootIsolated: true,
  };
}

/**
 * Lists all external (active) and vaulted characters and worlds.
 */
export async function listVaultItems(dirs, clientWorldInfo) {
  const [externalChars, externalWorlds, reconciled, worldInfo] = await Promise.all([
    readExternalCharacters(dirs),
    readExternalWorlds(dirs),
    reconcileVaultIndex(dirs),
    readSettingsWorldInfo(dirs, clientWorldInfo),
  ]);

  const { indexData, vaultedCharFiles, vaultedWorldFiles } = reconciled;

  const externalCharsWithLinks = externalChars.map((ch) => {
    const links = extractCharacterWorldLinks({
      charFilename: ch.filename,
      primaryWorld: ch.primaryWorld,
      charLoreList: worldInfo.charLore,
    });
    return {
      ...ch,
      linkedWorlds: links.allWorldNames,
    };
  });

  const vaultedChars = [];
  for (const filename of vaultedCharFiles) {
    const indexed = indexData.characters[filename];
    let displayName = indexed?.displayName || filename.replace(/\.png$/i, '');
    if (!indexed?.displayName) {
      try {
        const fp = resolveConfinedPath(
          dirs.vaultCharacters,
          filename,
          ALLOWED_EXTENSIONS.character,
        );
        const meta = parsePngCharaMetadata(await fs.readFile(fp));
        displayName = extractCardSummaryFromMetadata(meta, filename).name;
      } catch {
        // fallback to filename stem
      }
    }
    const linkedWorldFilenames = Array.isArray(indexed?.linkedWorlds)
      ? indexed.linkedWorlds
      : [];
    vaultedChars.push({
      filename,
      name: displayName,
      vaultedAt: indexed?.vaultedAt || null,
      linkedWorlds: linkedWorldFilenames.map((wf) => ({
        filename: wf,
        name: indexData.worlds[wf]?.displayName || filenameToWorldName(wf),
        inVault: vaultedWorldFiles.includes(wf),
      })),
    });
  }

  const vaultedWorlds = [];
  for (const filename of vaultedWorldFiles) {
    const indexed = indexData.worlds[filename];
    const displayName = indexed?.displayName || filenameToWorldName(filename);
    vaultedWorlds.push({
      filename,
      name: displayName,
      worldKey: filenameToWorldName(filename),
      vaultedAt: indexed?.vaultedAt || null,
      vaultedByCharacters: Array.isArray(indexed?.vaultedByCharacters)
        ? indexed.vaultedByCharacters
        : [],
    });
  }

  return {
    external: {
      characters: externalCharsWithLinks,
      worlds: externalWorlds,
    },
    vaulted: {
      characters: vaultedChars,
      worlds: vaultedWorlds,
    },
    indexRebuilt: reconciled.rebuilt,
    recoveredFromCorruption: reconciled.recoveredFromCorruption,
  };
}

/**
 * Inspects selected items before vaulting to compute linked worlds,
 * shared/global world warnings, and group chat warnings.
 */
export async function inspectVaultSelection(
  dirs,
  { characters = [], worlds = [] },
  clientWorldInfo,
) {
  const safeChars = characters.map((f) =>
    validateSafeFilename(f, ALLOWED_EXTENSIONS.character),
  );
  const safeWorlds = worlds.map((f) =>
    validateSafeFilename(f, ALLOWED_EXTENSIONS.world),
  );

  const [allExternalChars, allExternalWorlds, worldInfo, groupsList] =
    await Promise.all([
      readExternalCharacters(dirs),
      readExternalWorlds(dirs),
      readSettingsWorldInfo(dirs, clientWorldInfo),
      readGroupsList(dirs),
    ]);

  return analyzeVaultCandidates({
    selectedCharacters: safeChars,
    selectedWorlds: safeWorlds,
    allExternalCharacters: allExternalChars,
    allExternalWorlds: allExternalWorlds,
    charLoreList: worldInfo.charLore,
    globalSelectList: worldInfo.globalSelect,
    groupsList,
  });
}

/**
 * Physically moves selected character cards and world info files into .st-vault/
 * and records linkage + charLore backup in .st-vault/index.json.
 */
export async function executeVault(
  dirs,
  { characters = [], worlds = [] },
  clientWorldInfo,
) {
  const safeChars = Array.from(
    new Set(
      characters.map((f) => validateSafeFilename(f, ALLOWED_EXTENSIONS.character)),
    ),
  );
  const safeWorlds = Array.from(
    new Set(worlds.map((f) => validateSafeFilename(f, ALLOWED_EXTENSIONS.world))),
  );

  if (safeChars.length === 0 && safeWorlds.length === 0) {
    throw new Error('请至少选择一张角色卡或一本世界书');
  }

  await ensureVaultDirs(dirs);

  const [allExternalChars, allExternalWorlds, worldInfo, indexData] =
    await Promise.all([
      readExternalCharacters(dirs),
      readExternalWorlds(dirs),
      readSettingsWorldInfo(dirs, clientWorldInfo),
      readVaultIndex(dirs),
    ]);

  const extCharMap = new Map(allExternalChars.map((c) => [c.filename, c]));
  const extWorldMap = new Map(allExternalWorlds.map((w) => [w.filename, w]));

  // Pre-flight validation: verify all sources exist and no vault target collides
  const charOps = [];
  for (const filename of safeChars) {
    const srcPath = resolveConfinedPath(
      dirs.characters,
      filename,
      ALLOWED_EXTENSIONS.character,
    );
    const destPath = resolveConfinedPath(
      dirs.vaultCharacters,
      filename,
      ALLOWED_EXTENSIONS.character,
    );
    if (!(await pathExists(srcPath))) {
      throw new Error(`找不到外部角色卡: ${filename}`);
    }
    await assertSafeExistingFile(dirs.characters, srcPath);
    if (await pathExists(destPath)) {
      throw new Error(`仓库中已存在同名角色卡，请先处理冲突: ${filename}`);
    }
    charOps.push({ filename, srcPath, destPath });
  }

  const worldOps = [];
  for (const filename of safeWorlds) {
    const srcPath = resolveConfinedPath(
      dirs.worlds,
      filename,
      ALLOWED_EXTENSIONS.world,
    );
    const destPath = resolveConfinedPath(
      dirs.vaultWorlds,
      filename,
      ALLOWED_EXTENSIONS.world,
    );
    if (!(await pathExists(srcPath))) {
      throw new Error(`找不到外部世界书: ${filename}`);
    }
    await assertSafeExistingFile(dirs.worlds, srcPath);
    if (await pathExists(destPath)) {
      throw new Error(`仓库中已存在同名世界书，请先处理冲突: ${filename}`);
    }
    worldOps.push({ filename, srcPath, destPath });
  }

  // Execute moves
  const now = new Date().toISOString();
  const movedWorldSet = new Set(safeWorlds);

  for (const op of worldOps) {
    await moveFileNoOverwrite(op.srcPath, op.destPath);
    const meta = extWorldMap.get(op.filename);
    const existingWorldRecord = indexData.worlds[op.filename];
    indexData.worlds[op.filename] = {
      originalFilename: op.filename,
      displayName: meta?.name || filenameToWorldName(op.filename),
      vaultedAt: now,
      vaultedByCharacters: existingWorldRecord?.vaultedByCharacters || [],
    };
  }

  for (const op of charOps) {
    await moveFileNoOverwrite(op.srcPath, op.destPath);
    const meta = extCharMap.get(op.filename);
    const links = extractCharacterWorldLinks({
      charFilename: op.filename,
      primaryWorld: meta?.primaryWorld || '',
      charLoreList: worldInfo.charLore,
    });

    // Only record world files that actually moved into vault with this card
    const linkedMovedWorlds = links.allWorldFilenames.filter((wf) =>
      movedWorldSet.has(wf),
    );

    for (const wf of linkedMovedWorlds) {
      if (indexData.worlds[wf]) {
        const list = new Set(indexData.worlds[wf].vaultedByCharacters || []);
        list.add(op.filename);
        indexData.worlds[wf].vaultedByCharacters = Array.from(list);
      }
    }

    indexData.characters[op.filename] = {
      originalFilename: op.filename,
      displayName: meta?.name || op.filename.replace(/\.png$/i, ''),
      primaryWorld: links.primaryWorld,
      linkedWorlds: linkedMovedWorlds,
      charLoreBackup: links.charLoreEntry,
      vaultedAt: now,
    };
  }

  await writeVaultIndex(dirs, indexData);

  const updatedCharLore = removeCharLoreForVaulted(worldInfo.charLore, safeChars);

  return {
    ok: true,
    vaultedCharacters: safeChars,
    vaultedWorlds: safeWorlds,
    updatedCharLore,
  };
}

/**
 * Restores vaulted characters and/or worlds back to external characters/ and worlds/.
 * Never overwrites existing external files; returns structured 409 conflicts when needed.
 */
export async function executeUnvault(
  dirs,
  {
    characters = [],
    worlds = [],
    includeLinkedWorlds = true,
    resolutions = {},
  },
  clientWorldInfo,
) {
  const safeChars = Array.from(
    new Set(
      characters.map((f) => validateSafeFilename(f, ALLOWED_EXTENSIONS.character)),
    ),
  );
  const explicitSafeWorlds = Array.from(
    new Set(worlds.map((f) => validateSafeFilename(f, ALLOWED_EXTENSIONS.world))),
  );

  if (safeChars.length === 0 && explicitSafeWorlds.length === 0) {
    throw new Error('请至少选择一张待取出的角色卡或一本世界书');
  }

  await ensureVaultDirs(dirs);

  const [
    existingCharFiles,
    existingWorldFiles,
    vaultedCharFiles,
    vaultedWorldFiles,
    indexData,
    worldInfo,
  ] = await Promise.all([
    listDirectoryFilenames(dirs.characters, ALLOWED_EXTENSIONS.character),
    listDirectoryFilenames(dirs.worlds, ALLOWED_EXTENSIONS.world),
    listDirectoryFilenames(dirs.vaultCharacters, ALLOWED_EXTENSIONS.character),
    listDirectoryFilenames(dirs.vaultWorlds, ALLOWED_EXTENSIONS.world),
    readVaultIndex(dirs),
    readSettingsWorldInfo(dirs, clientWorldInfo),
  ]);

  const vaultedCharSet = new Set(vaultedCharFiles);
  const vaultedWorldSet = new Set(vaultedWorldFiles);

  // Collect all worlds to restore (explicitly selected + linked to selected characters)
  const targetWorldSet = new Set(explicitSafeWorlds);
  if (includeLinkedWorlds) {
    for (const charFile of safeChars) {
      const record = indexData.characters[charFile];
      if (record && Array.isArray(record.linkedWorlds)) {
        for (const wf of record.linkedWorlds) {
          if (vaultedWorldSet.has(wf)) {
            targetWorldSet.add(wf);
          }
        }
      }
    }
  }

  // Validate existence in vault
  for (const cf of safeChars) {
    if (!vaultedCharSet.has(cf)) {
      throw new Error(`仓库中找不到角色卡: ${cf}`);
    }
  }
  for (const wf of targetWorldSet) {
    if (!vaultedWorldSet.has(wf)) {
      throw new Error(`仓库中找不到世界书: ${wf}`);
    }
  }

  // Resolve target filenames & check collisions
  const pendingConflicts = [];
  const charPlan = [];
  const usedCharTargets = new Set(existingCharFiles.map((f) => f.toLowerCase()));

  for (const originalFilename of safeChars) {
    const resKey = `character:${originalFilename}`;
    const resolution = resolutions[resKey];
    if (resolution?.action === 'skip') {
      charPlan.push({ originalFilename, action: 'skip', targetFilename: null });
      continue;
    }

    let targetFilename = originalFilename;
    if (resolution?.action === 'rename') {
      targetFilename = validateSafeFilename(
        resolution.newFilename || '',
        ALLOWED_EXTENSIONS.character,
      );
    }

    if (usedCharTargets.has(targetFilename.toLowerCase())) {
      const allConflicts = detectRestoreConflicts({
        requestedCharacters: [targetFilename],
        existingCharacterFiles: [...existingCharFiles],
      });
      pendingConflicts.push({
        type: 'character',
        originalFilename,
        attemptedFilename: targetFilename,
        suggestedFilename: allConflicts[0]?.suggestedFilename || targetFilename,
      });
    } else {
      usedCharTargets.add(targetFilename.toLowerCase());
      charPlan.push({ originalFilename, action: 'restore', targetFilename });
    }
  }

  const worldPlan = [];
  const usedWorldTargets = new Set(existingWorldFiles.map((f) => f.toLowerCase()));

  for (const originalFilename of targetWorldSet) {
    const resKey = `world:${originalFilename}`;
    const resolution = resolutions[resKey];
    if (resolution?.action === 'skip') {
      worldPlan.push({ originalFilename, action: 'skip', targetFilename: null });
      continue;
    }

    let targetFilename = originalFilename;
    if (resolution?.action === 'rename') {
      targetFilename = validateSafeFilename(
        resolution.newFilename || '',
        ALLOWED_EXTENSIONS.world,
      );
    }

    if (usedWorldTargets.has(targetFilename.toLowerCase())) {
      const allConflicts = detectRestoreConflicts({
        requestedWorlds: [targetFilename],
        existingWorldFiles: [...existingWorldFiles],
      });
      pendingConflicts.push({
        type: 'world',
        originalFilename,
        attemptedFilename: targetFilename,
        suggestedFilename: allConflicts[0]?.suggestedFilename || targetFilename,
      });
    } else {
      usedWorldTargets.add(targetFilename.toLowerCase());
      worldPlan.push({ originalFilename, action: 'restore', targetFilename });
    }
  }

  if (pendingConflicts.length > 0) {
    return {
      ok: false,
      code: 'NAME_CONFLICT',
      conflicts: pendingConflicts,
    };
  }

  // Execute restore moves
  const restoredCharacters = [];
  const restoredWorlds = [];
  const skipped = [];
  const renamedWorldsMap = {};
  const restoredCharRecords = [];

  for (const item of worldPlan) {
    if (item.action === 'skip') {
      skipped.push({ type: 'world', filename: item.originalFilename });
      continue;
    }
    const srcPath = resolveConfinedPath(
      dirs.vaultWorlds,
      item.originalFilename,
      ALLOWED_EXTENSIONS.world,
    );
    const destPath = resolveConfinedPath(
      dirs.worlds,
      item.targetFilename,
      ALLOWED_EXTENSIONS.world,
    );
    await assertSafeExistingFile(dirs.vaultWorlds, srcPath);
    await moveFileNoOverwrite(srcPath, destPath);

    if (item.originalFilename !== item.targetFilename) {
      renamedWorldsMap[item.originalFilename] = item.targetFilename;
    }
    delete indexData.worlds[item.originalFilename];
    restoredWorlds.push({
      originalFilename: item.originalFilename,
      restoredFilename: item.targetFilename,
    });
  }

  for (const item of charPlan) {
    if (item.action === 'skip') {
      skipped.push({ type: 'character', filename: item.originalFilename });
      continue;
    }
    const srcPath = resolveConfinedPath(
      dirs.vaultCharacters,
      item.originalFilename,
      ALLOWED_EXTENSIONS.character,
    );
    const destPath = resolveConfinedPath(
      dirs.characters,
      item.targetFilename,
      ALLOWED_EXTENSIONS.character,
    );
    await assertSafeExistingFile(dirs.vaultCharacters, srcPath);
    await moveFileNoOverwrite(srcPath, destPath);

    const record = indexData.characters[item.originalFilename] || {};
    restoredCharRecords.push({
      originalFilename: item.originalFilename,
      restoredFilename: item.targetFilename,
      charLoreBackup: record.charLoreBackup || null,
    });
    delete indexData.characters[item.originalFilename];
    restoredCharacters.push({
      originalFilename: item.originalFilename,
      restoredFilename: item.targetFilename,
    });
  }

  // Clean up vaultedByCharacters references on any remaining vaulted worlds
  const restoredCharNames = new Set(restoredCharacters.map((c) => c.originalFilename));
  for (const worldRecord of Object.values(indexData.worlds)) {
    if (Array.isArray(worldRecord.vaultedByCharacters)) {
      worldRecord.vaultedByCharacters = worldRecord.vaultedByCharacters.filter(
        (cf) => !restoredCharNames.has(cf),
      );
    }
  }

  await writeVaultIndex(dirs, indexData);

  const restoredCharLore = restoreCharLoreForUnvaulted(
    worldInfo.charLore,
    restoredCharRecords,
    renamedWorldsMap,
  );

  return {
    ok: true,
    restoredCharacters,
    restoredWorlds,
    skipped,
    restoredCharLore,
  };
}

/**
 * Reads a vaulted character PNG thumbnail safely (read-only).
 */
export async function readVaultThumbnail(dirs, filename) {
  const targetPath = resolveConfinedPath(
    dirs.vaultCharacters,
    filename,
    ALLOWED_EXTENSIONS.character,
  );
  if (!(await pathExists(targetPath))) {
    return null;
  }
  await assertSafeExistingFile(dirs.vaultCharacters, targetPath);
  return fs.readFile(targetPath);
}

/**
 * Reads full readable metadata (description, personality, scenario, firstMessage, tags,
 * linked worlds) for a single character card in either external or vaulted scope.
 */
export async function readCardDetail(dirs, { scope, filename }, clientWorldInfo) {
  if (scope !== 'external' && scope !== 'vaulted') {
    throw new Error('无效的 scope 参数，仅允许 external 或 vaulted');
  }

  const baseDir = scope === 'vaulted' ? dirs.vaultCharacters : dirs.characters;
  const safeName = validateSafeFilename(filename, ALLOWED_EXTENSIONS.character);
  const targetPath = resolveConfinedPath(baseDir, safeName, ALLOWED_EXTENSIONS.character);

  if (!(await pathExists(targetPath))) {
    return null;
  }
  await assertSafeExistingFile(baseDir, targetPath);

  const [buf, stat, worldInfo, indexData] = await Promise.all([
    fs.readFile(targetPath),
    fs.stat(targetPath),
    readSettingsWorldInfo(dirs, clientWorldInfo),
    scope === 'vaulted' ? readVaultIndex(dirs) : Promise.resolve(createEmptyVaultIndex()),
  ]);

  const metadata = parsePngCharaMetadata(buf);
  const detail = extractCardDetailFromMetadata(metadata, safeName);

  let linkedWorlds = [];
  if (scope === 'external') {
    const links = extractCharacterWorldLinks({
      charFilename: safeName,
      primaryWorld: detail.primaryWorld,
      charLoreList: worldInfo.charLore,
    });
    linkedWorlds = links.allWorldNames;
  } else {
    const record = indexData.characters[safeName];
    const indexedWorldFiles = Array.isArray(record?.linkedWorlds) ? record.linkedWorlds : [];
    const indexedWorldKeys = new Set(
      indexedWorldFiles.map((wf) => wf.toLowerCase()),
    );
    const fromIndex = indexedWorldFiles.map(
      (wf) => indexData.worlds[wf]?.displayName || filenameToWorldName(wf),
    );
    const merged = new Set(fromIndex);
    if (detail.primaryWorld) {
      const primaryFilename = worldNameToFilename(detail.primaryWorld);
      if (primaryFilename && !indexedWorldKeys.has(primaryFilename.toLowerCase())) {
        merged.add(
          indexData.worlds[primaryFilename]?.displayName || detail.primaryWorld,
        );
      }
    }
    linkedWorlds = Array.from(merged);
  }

  return {
    scope,
    filename: safeName,
    sizeBytes: stat.size,
    ...detail,
    linkedWorlds,
  };
}

export { createEmptyVaultIndex, reconcileVaultIndex };
