import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPngWithCharaMetadata,
  extractCardDetailFromMetadata,
  extractCardSummaryFromMetadata,
  parsePngCharaMetadata,
} from '../server-plugin/lib/png-metadata.js';

test('createPngWithCharaMetadata and parsePngCharaMetadata round-trip SillyTavern V2 metadata', () => {
  const metadata = {
    spec: 'chara_card_v2',
    data: {
      name: '艾莉丝 (Aira)',
      extensions: {
        world: 'Aira_Private_Lore',
      },
    },
  };
  const pngBuffer = createPngWithCharaMetadata({ metadata });
  const parsed = parsePngCharaMetadata(pngBuffer);

  assert.ok(parsed);
  const summary = extractCardSummaryFromMetadata(parsed, 'aira.png');
  assert.equal(summary.name, '艾莉丝 (Aira)');
  assert.equal(summary.primaryWorld, 'Aira_Private_Lore');
});

test('extractCardDetailFromMetadata reads description, optional fields, and tags safely', () => {
  const metadata = {
    spec: 'chara_card_v2',
    data: {
      name: '维斯珀',
      creator: 'Tester',
      description: '港湾情报商，精通暗号。',
      personality: '冷静审慎',
      scenario: '雨夜酒馆',
      first_mes: '好久不见。',
      creator_notes: '测试卡片说明',
      tags: ['谍战', ' ', '港湾'],
      extensions: { world: 'Vesper_Lore' },
    },
  };
  const pngBuffer = createPngWithCharaMetadata({ metadata });
  const parsed = parsePngCharaMetadata(pngBuffer);
  const detail = extractCardDetailFromMetadata(parsed, 'Vesper.png');

  assert.equal(detail.name, '维斯珀');
  assert.equal(detail.description, '港湾情报商，精通暗号。');
  assert.equal(detail.personality, '冷静审慎');
  assert.equal(detail.scenario, '雨夜酒馆');
  assert.equal(detail.firstMessage, '好久不见。');
  assert.equal(detail.creatorNotes, '测试卡片说明');
  assert.equal(detail.creator, 'Tester');
  assert.deepEqual(detail.tags, ['谍战', '港湾']);
  assert.equal(detail.primaryWorld, 'Vesper_Lore');
});

test('extractCardDetailFromMetadata truncates oversized descriptions safely', () => {
  const longDesc = '甲'.repeat(15000);
  const detail = extractCardDetailFromMetadata(
    { data: { name: 'Long', description: longDesc } },
    'Long.png',
  );
  assert.ok(detail.description.includes('已截断预览'));
  assert.ok(detail.description.length < 13000);
});

test('parsePngCharaMetadata returns null gracefully for non-PNG or empty buffer', () => {
  assert.equal(parsePngCharaMetadata(Buffer.from('not a png')), null);
  assert.equal(parsePngCharaMetadata(Buffer.alloc(0)), null);
});

test('extractCardSummaryFromMetadata falls back to filename without extension', () => {
  const summary = extractCardSummaryFromMetadata(null, 'Silent_Knight.png');
  assert.equal(summary.name, 'Silent_Knight');
  assert.equal(summary.primaryWorld, '');
});
