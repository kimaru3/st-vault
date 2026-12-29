import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVaultCandidates,
  detectRestoreConflicts,
  extractCharacterWorldLinks,
  removeCharLoreForVaulted,
  restoreCharLoreForUnvaulted,
  suggestUniqueFilename,
} from '../server-plugin/lib/vault-logic.js';

test('extractCharacterWorldLinks combines PNG primaryWorld and charLore extraBooks', () => {
  const links = extractCharacterWorldLinks({
    charFilename: 'Aira.png',
    primaryWorld: 'Aira_Lore',
    charLoreList: [
      { name: 'Aira.png', extraBooks: ['Aira_Lore', 'Shared_Magic', 'Global_Rules'] },
    ],
  });

  assert.deepEqual(links.allWorldNames, ['Aira_Lore', 'Shared_Magic', 'Global_Rules']);
  assert.deepEqual(links.allWorldFilenames, [
    'Aira_Lore.json',
    'Shared_Magic.json',
    'Global_Rules.json',
  ]);
});

test('analyzeVaultCandidates marks private worlds checked and shared/global worlds unchecked', () => {
  const result = analyzeVaultCandidates({
    selectedCharacters: ['Aira.png'],
    selectedWorlds: [],
    allExternalCharacters: [
      { filename: 'Aira.png', name: '艾莉丝', primaryWorld: 'Aira_Lore' },
      { filename: 'Bram.png', name: '布拉姆', primaryWorld: 'Shared_Magic' },
    ],
    allExternalWorlds: [
      { filename: 'Aira_Lore.json', name: '艾莉丝专属设定' },
      { filename: 'Shared_Magic.json', name: '通用魔法体系' },
      { filename: 'Global_Rules.json', name: '全局规则书' },
    ],
    charLoreList: [
      { name: 'Aira.png', extraBooks: ['Shared_Magic', 'Global_Rules'] },
    ],
    globalSelectList: ['Global_Rules'],
    groupsList: [
      { id: 'grp1', name: '冒险者小队', members: ['Aira.png', 'Bram.png'] },
    ],
  });

  const airaLore = result.linkedWorlds.find((w) => w.filename === 'Aira_Lore.json');
  const shared = result.linkedWorlds.find((w) => w.filename === 'Shared_Magic.json');
  const globalBook = result.linkedWorlds.find((w) => w.filename === 'Global_Rules.json');

  assert.equal(airaLore?.defaultChecked, true);
  assert.equal(shared?.defaultChecked, false);
  assert.match(shared?.reasons.join(';'), /布拉姆/);
  assert.equal(globalBook?.defaultChecked, false);
  assert.match(globalBook?.reasons.join(';'), /全局启用/);

  assert.equal(result.groupWarnings.length, 1);
  assert.equal(result.groupWarnings[0].groupName, '冒险者小队');
});

test('detectRestoreConflicts and suggestUniqueFilename prevent silent overwrite', () => {
  const conflicts = detectRestoreConflicts({
    requestedCharacters: ['Aira.png', 'Unique.png'],
    requestedWorlds: ['Aira_Lore.json'],
    existingCharacterFiles: ['aira.png', 'Aira (1).png'],
    existingWorldFiles: ['Aira_Lore.json'],
  });

  assert.equal(conflicts.length, 2);
  assert.equal(conflicts[0].suggestedFilename, 'Aira (2).png');
  assert.equal(conflicts[1].suggestedFilename, 'Aira_Lore (1).json');
  assert.equal(suggestUniqueFilename('Fresh.png', ['Other.png']), 'Fresh.png');
});

test('charLore backup removes on vault and restores losslessly even with renamed world', () => {
  const initialCharLore = [
    { name: 'Aira.png', extraBooks: ['Aira_Extra', 'Shared_Magic'] },
    { name: 'Bram.png', extraBooks: ['Shared_Magic'] },
  ];

  const afterVault = removeCharLoreForVaulted(initialCharLore, ['Aira.png']);
  assert.equal(afterVault.length, 1);
  assert.equal(afterVault[0].name, 'Bram.png');

  const restored = restoreCharLoreForUnvaulted(
    afterVault,
    [
      {
        originalFilename: 'Aira.png',
        restoredFilename: 'Aira (1).png',
        charLoreBackup: { name: 'Aira.png', extraBooks: ['Aira_Extra', 'Shared_Magic'] },
      },
    ],
    { 'Aira_Extra.json': 'Aira_Extra (1).json' },
  );

  const airaRestored = restored.find((c) => c.name === 'Aira (1).png');
  assert.ok(airaRestored);
  assert.deepEqual(airaRestored.extraBooks, ['Aira_Extra (1)', 'Shared_Magic']);
});
