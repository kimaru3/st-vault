import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createPngWithCharaMetadata } from '../server-plugin/lib/png-metadata.js';
import { registerVaultRoutes } from '../server-plugin/index.js';

async function setupSandbox() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'st-vault-e2e-'));
  const characters = path.join(root, 'characters');
  const worlds = path.join(root, 'worlds');
  const groups = path.join(root, 'groups');
  const chats = path.join(root, 'chats');
  const settingsPath = path.join(root, 'settings.json');

  await Promise.all([
    fs.mkdir(characters, { recursive: true }),
    fs.mkdir(worlds, { recursive: true }),
    fs.mkdir(groups, { recursive: true }),
    fs.mkdir(path.join(chats, 'Aira'), { recursive: true }),
  ]);

  await fs.writeFile(
    path.join(characters, 'Aira.png'),
    createPngWithCharaMetadata({
      metadata: { data: { name: '艾莉丝', extensions: { world: 'Aira_Lore' } } },
    }),
  );
  await fs.writeFile(
    path.join(characters, 'Bram.png'),
    createPngWithCharaMetadata({
      metadata: { data: { name: '布拉姆', extensions: { world: 'Shared_Magic' } } },
    }),
  );
  await fs.writeFile(
    path.join(worlds, 'Aira_Lore.json'),
    JSON.stringify({ name: '艾莉丝专属设定', entries: {} }),
  );
  await fs.writeFile(
    path.join(worlds, 'Shared_Magic.json'),
    JSON.stringify({ name: '通用魔法体系', entries: {} }),
  );
  await fs.writeFile(
    path.join(groups, 'party.json'),
    JSON.stringify({ id: 'party', name: '夜巡小队', members: ['Aira.png', 'Bram.png'] }),
  );
  await fs.writeFile(
    path.join(chats, 'Aira', 'chat1.jsonl'),
    '{"mes":"hello"}\n',
  );
  await fs.writeFile(
    settingsPath,
    JSON.stringify({
      world_info: {
        charLore: [{ name: 'Aira.png', extraBooks: ['Shared_Magic'] }],
        globalSelect: [],
      },
    }),
  );

  const app = express();
  const router = express.Router();
  registerVaultRoutes(router, {
    userDirResolver: () => ({
      root,
      characters,
      worlds,
      groups,
      settings: settingsPath,
    }),
  });
  app.use('/api/plugins/st-vault', router);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}/api/plugins/st-vault`;

  return {
    root,
    characters,
    worlds,
    chats,
    baseUrl,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}

test('server-plugin API full lifecycle: status, inspect, vault, thumbnail, conflict unvault, chats untouched', async () => {
  const sb = await setupSandbox();
  try {
    // 1. Lightweight read-only status & on-demand list
    const statusRes = await fetch(`${sb.baseUrl}/status`).then((r) => r.json());
    assert.equal(statusRes.ok, true);
    assert.equal(statusRes.vaultedCharacterCount, 0);
    assert.equal(statusRes.vaultedWorldCount, 0);
    assert.equal('externalCharacterCount' in statusRes, false);

    const listRes = await fetch(`${sb.baseUrl}/list`).then((r) => r.json());
    assert.equal(listRes.ok, true);
    assert.equal(listRes.external.characters.length, 2);

    // 2. Inspect Aira.png
    const inspectRes = await fetch(`${sb.baseUrl}/inspect-vault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characters: ['Aira.png'], worlds: [] }),
    }).then((r) => r.json());

    assert.equal(inspectRes.ok, true);
    assert.equal(inspectRes.groupWarnings.length, 1);
    const linkedWorlds = inspectRes.linkedWorlds as Array<{
      filename: string;
      defaultChecked: boolean;
    }>;
    const airaLore = linkedWorlds.find((w) => w.filename === 'Aira_Lore.json');
    const shared = linkedWorlds.find((w) => w.filename === 'Shared_Magic.json');
    assert.equal(airaLore?.defaultChecked, true);
    assert.equal(shared?.defaultChecked, false);

    // 3. Vault Aira.png + Aira_Lore.json
    const vaultRes = await fetch(`${sb.baseUrl}/vault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characters: ['Aira.png'], worlds: ['Aira_Lore.json'] }),
    }).then((r) => r.json());
    assert.equal(vaultRes.ok, true);

    // Verify files moved to .st-vault/ and chats/ untouched
    const extChars = await fs.readdir(sb.characters);
    assert.deepEqual(extChars, ['Bram.png']);
    const chatExists = await fs.readFile(path.join(sb.chats, 'Aira', 'chat1.jsonl'), 'utf8');
    assert.match(chatExists, /hello/);

    // 4. Thumbnail endpoint & traversal rejection
    const thumbRes = await fetch(`${sb.baseUrl}/thumbnail?file=Aira.png`);
    assert.equal(thumbRes.status, 200);
    assert.equal(thumbRes.headers.get('content-type'), 'image/png');
    const badThumb = await fetch(`${sb.baseUrl}/thumbnail?file=../secret.png`);
    assert.equal(badThumb.status, 400);

    // 5. Simulate external name collision before unvault
    await fs.writeFile(
      path.join(sb.characters, 'Aira.png'),
      createPngWithCharaMetadata({ metadata: { data: { name: '新艾莉丝' } } }),
    );

    const conflictResp = await fetch(`${sb.baseUrl}/unvault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characters: ['Aira.png'] }),
    });
    assert.equal(conflictResp.status, 409);
    const conflictBody = await conflictResp.json();
    assert.equal(conflictBody.code, 'NAME_CONFLICT');
    assert.equal(conflictBody.conflicts[0].suggestedFilename, 'Aira (1).png');

    // 6. Resolve collision via rename
    const unvaultResp = await fetch(`${sb.baseUrl}/unvault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        characters: ['Aira.png'],
        resolutions: {
          'character:Aira.png': { action: 'rename', newFilename: 'Aira (1).png' },
        },
      }),
    });
    assert.equal(unvaultResp.status, 200);
    const unvaultBody = await unvaultResp.json();
    assert.equal(unvaultBody.ok, true);
    assert.equal(unvaultBody.restoredCharacters[0].restoredFilename, 'Aira (1).png');
    assert.equal(unvaultBody.restoredWorlds[0].restoredFilename, 'Aira_Lore.json');

    // Verify original colliding Aira.png was NOT overwritten
    const afterChars = await fs.readdir(sb.characters);
    assert.equal(afterChars.includes('Aira.png'), true);
    assert.equal(afterChars.includes('Aira (1).png'), true);
  } finally {
    await sb.cleanup();
  }
});

test('server-plugin /card-detail reads external & vaulted descriptions and blocks traversal', async () => {
  const sb = await setupSandbox();
  try {
    await fs.writeFile(
      path.join(sb.characters, 'DescCard.png'),
      createPngWithCharaMetadata({
        metadata: {
          spec: 'chara_card_v2',
          data: {
            name: '测试角色',
            description: '这是完整的角色背景描述。',
            personality: '冷静',
            extensions: { world: 'Aira_Lore' },
          },
        },
      }),
    );

    const extDetail = await fetch(
      `${sb.baseUrl}/card-detail?scope=external&file=DescCard.png`,
    ).then((r) => r.json());
    assert.equal(extDetail.ok, true);
    assert.equal(extDetail.card.name, '测试角色');
    assert.equal(extDetail.card.description, '这是完整的角色背景描述。');
    assert.deepEqual(extDetail.card.linkedWorlds, ['Aira_Lore']);

    const badTraversal = await fetch(
      `${sb.baseUrl}/card-detail?scope=external&file=../secret.png`,
    );
    assert.equal(badTraversal.status, 400);

    const badScope = await fetch(
      `${sb.baseUrl}/card-detail?scope=invalid&file=DescCard.png`,
    );
    assert.equal(badScope.status, 400);

    // Move into vault with its linked world and verify vaulted scope detail works without duplicate entries
    await fetch(`${sb.baseUrl}/vault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characters: ['DescCard.png'], worlds: ['Aira_Lore.json'] }),
    });

    const vaultDetail = await fetch(
      `${sb.baseUrl}/card-detail?scope=vaulted&file=DescCard.png`,
    ).then((r) => r.json());
    assert.equal(vaultDetail.ok, true);
    assert.equal(vaultDetail.card.description, '这是完整的角色背景描述。');
    assert.equal(vaultDetail.card.scope, 'vaulted');
    assert.equal(vaultDetail.card.linkedWorlds.length, 1);
  } finally {
    await sb.cleanup();
  }
});

test('server-plugin automatically rebuilds index.json after reinstall or corruption while keeping backup', async () => {
  const sb = await setupSandbox();
  try {
    // Vault Aira.png and Aira_Lore.json
    const vaultRes = await fetch(`${sb.baseUrl}/vault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characters: ['Aira.png'], worlds: ['Aira_Lore.json'] }),
    }).then((r) => r.json());
    assert.equal(vaultRes.ok, true);

    const vaultRoot = path.join(sb.root, '.st-vault');
    const indexPath = path.join(vaultRoot, 'index.json');

    // Simulate deleted index.json (e.g., partial restore after ST major upgrade)
    await fs.unlink(indexPath);

    // /status must stay strictly read-only and must NOT recreate index.json
    const passiveStatus = await fetch(`${sb.baseUrl}/status`).then((r) => r.json());
    assert.equal(passiveStatus.ok, true);
    assert.equal(passiveStatus.vaultedCharacterCount, 1);
    assert.equal(passiveStatus.vaultedWorldCount, 1);
    assert.equal((await fs.readdir(vaultRoot)).includes('index.json'), false);

    // Only opening /list rebuilds index.json on demand
    const rebuiltList = await fetch(`${sb.baseUrl}/list`).then((r) => r.json());
    assert.equal(rebuiltList.ok, true);
    assert.equal(rebuiltList.indexRebuilt, true);
    assert.equal(rebuiltList.vaulted.characters.length, 1);
    assert.equal(rebuiltList.vaulted.worlds.length, 1);

    // Simulate corrupted index.json: /status still performs zero writes/backups
    await fs.writeFile(indexPath, '{ broken json', 'utf8');
    const corruptStatus = await fetch(`${sb.baseUrl}/status`).then((r) => r.json());
    assert.equal(corruptStatus.ok, true);
    assert.equal((await fs.readdir(vaultRoot)).includes('index.corrupt.bak.json'), false);

    // Opening /list recovers index.json and keeps only a single overwriteable backup file
    const recoveredList = await fetch(`${sb.baseUrl}/list`).then((r) => r.json());
    assert.equal(recoveredList.ok, true);
    assert.equal(recoveredList.recoveredFromCorruption, true);
    assert.equal(recoveredList.vaulted.characters.length, 1);

    const vaultRootFiles = await fs.readdir(vaultRoot);
    assert.equal(vaultRootFiles.filter((f) => f.startsWith('index.corrupt')).length, 1);
    assert.ok(vaultRootFiles.includes('index.corrupt.bak.json'));
  } finally {
    await sb.cleanup();
  }
});
