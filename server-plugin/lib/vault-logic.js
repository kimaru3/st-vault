/**
 * Pure business logic for st-vault:
 * - World info linkage (PNG primary world + world_info.charLore extraBooks)
 * - Shared & global-active conflict detection
 * - Group chat membership detection
 * - Safe filename conflict suggestion (never silent overwrite)
 * - index.json & charLore state transitions
 */

export function normalizeWorldName(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\.json$/i, '');
}

export function worldNameToFilename(name) {
  const stem = normalizeWorldName(name);
  return stem ? `${stem}.json` : '';
}

export function filenameToWorldName(filename) {
  return normalizeWorldName(filename);
}

/**
 * Matches a character's charLore entry from SillyTavern's world_info.charLore array.
 * SillyTavern stores charLore entries as { name: "AvatarFile.png", extraBooks: ["Book1", ...] }
 * (or sometimes without .png extension in older versions).
 */
export function findCharLoreEntry(charLoreList, charFilename) {
  if (!Array.isArray(charLoreList) || !charFilename) return null;
  const stem = charFilename.replace(/\.png$/i, '');
  return (
    charLoreList.find(
      (entry) =>
        entry &&
        typeof entry.name === 'string' &&
        (entry.name === charFilename || entry.name === stem),
    ) || null
  );
}

/**
 * Extracts all world books linked to a character card from both:
 * 1. PNG metadata (data.extensions.world)
 * 2. settings world_info.charLore extraBooks
 */
export function extractCharacterWorldLinks({ charFilename, primaryWorld, charLoreList }) {
  const charLoreEntry = findCharLoreEntry(charLoreList, charFilename);
  const extraBooks = Array.isArray(charLoreEntry?.extraBooks)
    ? charLoreEntry.extraBooks
        .filter((b) => typeof b === 'string' && b.trim().length > 0)
        .map((b) => normalizeWorldName(b))
    : [];

  const cleanPrimary = normalizeWorldName(primaryWorld || '');
  const allWorldNames = [];
  const seen = new Set();

  if (cleanPrimary) {
    seen.add(cleanPrimary);
    allWorldNames.push(cleanPrimary);
  }
  for (const book of extraBooks) {
    if (!seen.has(book)) {
      seen.add(book);
      allWorldNames.push(book);
    }
  }

  return {
    primaryWorld: cleanPrimary,
    extraBooks,
    allWorldNames,
    allWorldFilenames: allWorldNames.map(worldNameToFilename),
    charLoreEntry: charLoreEntry
      ? { name: charLoreEntry.name, extraBooks: [...extraBooks] }
      : null,
  };
}

/**
 * Inspects selected characters & standalone worlds prior to vaulting.
 * Detects:
 * - Linked world books (primary + charLore)
 * - Whether any linked world book is shared by other active external cards
 * - Whether any linked world book is globally enabled in world_info.globalSelect
 * - Whether any selected character is still a member of any group chat
 * @param {{
 *   selectedCharacters?: string[],
 *   selectedWorlds?: string[],
 *   allExternalCharacters?: Array<{ filename: string, name?: string, primaryWorld?: string }>,
 *   allExternalWorlds?: Array<{ filename: string, name?: string }>,
 *   charLoreList?: Array<{ name: string, extraBooks?: string[] }>,
 *   globalSelectList?: string[],
 *   groupsList?: Array<{ id?: string, filename?: string, name?: string, members?: string[] }>
 * }} params
 */
export function analyzeVaultCandidates({
  selectedCharacters = [],
  selectedWorlds = [],
  allExternalCharacters = [],
  allExternalWorlds = [],
  charLoreList = [],
  globalSelectList = [],
  groupsList = [],
}) {
  const selectedCharSet = new Set(selectedCharacters);
  const selectedWorldSet = new Set(selectedWorlds);
  const externalWorldFileSet = new Set(allExternalWorlds.map((w) => w.filename));
  const globalWorldNames = new Set(
    (Array.isArray(globalSelectList) ? globalSelectList : [])
      .filter((w) => typeof w === 'string' && w.trim())
      .map(normalizeWorldName),
  );

  // Build map of worldFilename -> list of OTHER external characters using it
  const externalUsageByWorld = new Map();
  for (const charItem of allExternalCharacters) {
    if (selectedCharSet.has(charItem.filename)) {
      continue;
    }
    const links = extractCharacterWorldLinks({
      charFilename: charItem.filename,
      primaryWorld: charItem.primaryWorld,
      charLoreList,
    });
    for (const worldFile of links.allWorldFilenames) {
      if (!externalUsageByWorld.has(worldFile)) {
        externalUsageByWorld.set(worldFile, []);
      }
      externalUsageByWorld.get(worldFile).push({
        filename: charItem.filename,
        name: charItem.name || charItem.filename,
      });
    }
  }

  // Collect linked worlds for selected characters
  const linkedWorldsMap = new Map();
  for (const charFile of selectedCharacters) {
    const charMeta = allExternalCharacters.find((c) => c.filename === charFile);
    if (!charMeta) continue;
    const links = extractCharacterWorldLinks({
      charFilename: charMeta.filename,
      primaryWorld: charMeta.primaryWorld,
      charLoreList,
    });

    for (const worldFile of links.allWorldFilenames) {
      const worldName = filenameToWorldName(worldFile);
      const existsExternally = externalWorldFileSet.has(worldFile);
      const sharedBy = externalUsageByWorld.get(worldFile) || [];
      const isGlobalActive = globalWorldNames.has(worldName);
      const explicitlySelected = selectedWorldSet.has(worldFile);

      if (!linkedWorldsMap.has(worldFile)) {
        const reasons = [];
        if (sharedBy.length > 0) {
          reasons.push(
            `被其他活跃角色共用（${sharedBy.map((c) => c.name).join('、')}）`,
          );
        }
        if (isGlobalActive) {
          reasons.push('当前处于全局启用（globalSelect）状态');
        }
        if (!existsExternally) {
          reasons.push('外部 worlds 目录中未找到该世界书文件');
        }

        const safeToAutoMove =
          existsExternally && sharedBy.length === 0 && !isGlobalActive;

        linkedWorldsMap.set(worldFile, {
          filename: worldFile,
          name: worldName,
          existsExternally,
          linkedToCharacters: [{ filename: charMeta.filename, name: charMeta.name }],
          sharedByCharacters: sharedBy,
          isGlobalActive,
          explicitlySelected,
          defaultChecked: explicitlySelected ? true : safeToAutoMove,
          reasons,
        });
      } else {
        const existing = linkedWorldsMap.get(worldFile);
        if (!existing.linkedToCharacters.some((c) => c.filename === charMeta.filename)) {
          existing.linkedToCharacters.push({
            filename: charMeta.filename,
            name: charMeta.name,
          });
        }
      }
    }
  }

  // Also check any standalone selected worlds that happen to be shared or global
  const standaloneWarnings = [];
  for (const worldFile of selectedWorlds) {
    if (linkedWorldsMap.has(worldFile)) continue;
    const worldName = filenameToWorldName(worldFile);
    const sharedBy = externalUsageByWorld.get(worldFile) || [];
    const isGlobalActive = globalWorldNames.has(worldName);
    if (sharedBy.length > 0 || isGlobalActive) {
      const reasons = [];
      if (sharedBy.length > 0) {
        reasons.push(`正被角色卡绑定（${sharedBy.map((c) => c.name).join('、')}）`);
      }
      if (isGlobalActive) {
        reasons.push('当前处于全局启用状态');
      }
      standaloneWarnings.push({
        filename: worldFile,
        name: worldName,
        reasons,
      });
    }
  }

  // Check group chat memberships
  const groupWarnings = [];
  for (const group of Array.isArray(groupsList) ? groupsList : []) {
    const members = Array.isArray(group?.members) ? group.members : [];
    const matched = [];
    for (const charFile of selectedCharacters) {
      const stem = charFile.replace(/\.png$/i, '');
      if (members.includes(charFile) || members.includes(stem)) {
        const charMeta = allExternalCharacters.find((c) => c.filename === charFile);
        matched.push({
          filename: charFile,
          name: charMeta?.name || stem,
        });
      }
    }
    if (matched.length > 0) {
      groupWarnings.push({
        groupId: group.id || group.filename || group.name,
        groupName: group.name || group.filename || '未命名群聊',
        matchedCharacters: matched,
      });
    }
  }

  return {
    linkedWorlds: Array.from(linkedWorldsMap.values()),
    standaloneWarnings,
    groupWarnings,
  };
}

/**
 * Generates a unique non-conflicting filename (e.g. "Aira (1).png")
 * against a list of existing filenames (case-insensitive check for Android/FAT safety).
 */
export function suggestUniqueFilename(filename, existingFilenames) {
  const existingLower = new Set(
    (Array.isArray(existingFilenames) ? existingFilenames : []).map((f) =>
      f.toLowerCase(),
    ),
  );
  if (!existingLower.has(filename.toLowerCase())) {
    return filename;
  }
  const dotIdx = filename.lastIndexOf('.');
  const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';

  let counter = 1;
  while (counter < 10000) {
    const candidate = `${stem} (${counter})${ext}`;
    if (!existingLower.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }
  return `${stem}_${Date.now()}${ext}`;
}

/**
 * Detects filename collisions when restoring vaulted characters and worlds back
 * into active characters/ and worlds/ directories.
 * @param {{
 *   requestedCharacters?: string[],
 *   requestedWorlds?: string[],
 *   existingCharacterFiles?: string[],
 *   existingWorldFiles?: string[]
 * }} params
 */
export function detectRestoreConflicts({
  requestedCharacters = [],
  requestedWorlds = [],
  existingCharacterFiles = [],
  existingWorldFiles = [],
}) {
  const existingCharsLower = new Set(
    existingCharacterFiles.map((f) => f.toLowerCase()),
  );
  const existingWorldsLower = new Set(
    existingWorldFiles.map((f) => f.toLowerCase()),
  );
  const conflicts = [];

  for (const filename of requestedCharacters) {
    if (existingCharsLower.has(filename.toLowerCase())) {
      conflicts.push({
        type: 'character',
        originalFilename: filename,
        suggestedFilename: suggestUniqueFilename(filename, existingCharacterFiles),
      });
    }
  }

  for (const filename of requestedWorlds) {
    if (existingWorldsLower.has(filename.toLowerCase())) {
      conflicts.push({
        type: 'world',
        originalFilename: filename,
        suggestedFilename: suggestUniqueFilename(filename, existingWorldFiles),
      });
    }
  }

  return conflicts;
}

export function createEmptyVaultIndex() {
  return {
    version: 1,
    characters: {},
    worlds: {},
  };
}

export function normalizeVaultIndex(raw) {
  if (!raw || typeof raw !== 'object') {
    return createEmptyVaultIndex();
  }
  return {
    version: 1,
    characters:
      raw.characters && typeof raw.characters === 'object' ? { ...raw.characters } : {},
    worlds: raw.worlds && typeof raw.worlds === 'object' ? { ...raw.worlds } : {},
  };
}

/**
 * Computes updated charLore array after vaulting characters:
 * archives their charLore entry into index.json and removes it from active charLore
 * (only when the character itself is vaulted).
 */
export function removeCharLoreForVaulted(charLoreList, vaultedCharFilenames) {
  if (!Array.isArray(charLoreList)) return [];
  const vaultedSet = new Set(vaultedCharFilenames);
  const vaultedStems = new Set(
    vaultedCharFilenames.map((f) => f.replace(/\.png$/i, '')),
  );
  return charLoreList.filter(
    (entry) =>
      entry &&
      typeof entry.name === 'string' &&
      !vaultedSet.has(entry.name) &&
      !vaultedStems.has(entry.name),
  );
}

/**
 * Losslessly restores charLore entries for unvaulted characters.
 * If a linked world file was renamed during conflict resolution, updates extraBooks
 * to reference the new world name. If the character file was renamed, updates entry.name.
 */
export function restoreCharLoreForUnvaulted(
  currentCharLoreList,
  restoredRecords,
  renamedWorldsMap = {},
) {
  const nextList = Array.isArray(currentCharLoreList)
    ? currentCharLoreList.map((item) => ({
        ...item,
        extraBooks: Array.isArray(item.extraBooks) ? [...item.extraBooks] : [],
      }))
    : [];

  for (const record of restoredRecords) {
    const backup = record.charLoreBackup;
    if (!backup || !Array.isArray(backup.extraBooks) || backup.extraBooks.length === 0) {
      continue;
    }

    const targetCharName =
      record.restoredFilename && record.originalFilename !== record.restoredFilename
        ? record.restoredFilename
        : backup.name || record.originalFilename;

    const mappedBooks = backup.extraBooks.map((bookName) => {
      const oldWorldFile = worldNameToFilename(bookName);
      if (renamedWorldsMap[oldWorldFile]) {
        return filenameToWorldName(renamedWorldsMap[oldWorldFile]);
      }
      return bookName;
    });

    const existingIdx = nextList.findIndex(
      (item) =>
        item.name === targetCharName ||
        item.name === targetCharName.replace(/\.png$/i, ''),
    );

    if (existingIdx >= 0) {
      const merged = new Set([
        ...(nextList[existingIdx].extraBooks || []),
        ...mappedBooks,
      ]);
      nextList[existingIdx].extraBooks = Array.from(merged);
    } else {
      nextList.push({
        name: targetCharName,
        extraBooks: Array.from(new Set(mappedBooks)),
      });
    }
  }

  return nextList;
}
