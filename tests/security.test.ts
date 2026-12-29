import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  assertSafeExistingFile,
  resolveConfinedPath,
  resolveUserDirectories,
  validateSafeFilename,
} from '../server-plugin/lib/security.js';

test('validateSafeFilename accepts valid png and json filenames', () => {
  assert.equal(validateSafeFilename('Aira.png', '.png'), 'Aira.png');
  assert.equal(validateSafeFilename('艾莉丝 角色卡 v2.PNG', '.png'), '艾莉丝 角色卡 v2.PNG');
  assert.equal(validateSafeFilename('Aira_Lore.json', '.json'), 'Aira_Lore.json');
});

test('validateSafeFilename rejects traversal, hidden files, and wrong extensions', () => {
  const badNames = [
    '../secret.png',
    '..\\secret.png',
    'sub/card.png',
    '.hidden.png',
    '.env',
    'card.jpg',
    'card.png.exe',
    'bad\0name.png',
    ' leading.png',
    '',
  ];
  for (const name of badNames) {
    assert.throws(() => validateSafeFilename(name, '.png'));
  }
  assert.throws(() => validateSafeFilename('world.png', '.json'));
});

test('resolveConfinedPath enforces directory boundary', () => {
  const base = path.resolve('/tmp/st-user/characters');
  const ok = resolveConfinedPath(base, 'Aria.png', '.png');
  assert.equal(ok, path.join(base, 'Aria.png'));
  assert.throws(() => resolveConfinedPath(base, '../worlds/Evil.png', '.png'));
});

test('assertSafeExistingFile blocks symlink escaping baseDir', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'st-vault-sec-'));
  const baseDir = path.join(tmpRoot, 'characters');
  const outsideFile = path.join(tmpRoot, 'outside.png');
  const linkPath = path.join(baseDir, 'escape.png');

  await fs.mkdir(baseDir, { recursive: true });
  await fs.writeFile(outsideFile, 'outside');
  await fs.symlink(outsideFile, linkPath);

  await assert.rejects(() => assertSafeExistingFile(baseDir, linkPath), /越界符号链接/);
  await fs.rm(tmpRoot, { recursive: true, force: true });
});

test('resolveUserDirectories resolves dynamic user directories and rejects invalid root', () => {
  const dirs = resolveUserDirectories({
    user: {
      directories: {
        root: '/data/alice',
        characters: '/data/alice/characters',
        worlds: '/data/alice/worlds',
        groups: '/data/alice/groups',
      },
    },
  });
  assert.equal(dirs.vaultRoot, path.resolve('/data/alice/.st-vault'));
  assert.equal(dirs.vaultCharacters, path.resolve('/data/alice/.st-vault/characters'));
  assert.equal(dirs.vaultWorlds, path.resolve('/data/alice/.st-vault/worlds'));
  assert.equal(dirs.vaultIndex, path.resolve('/data/alice/.st-vault/index.json'));

  assert.throws(() => resolveUserDirectories({ user: {} }));
});
