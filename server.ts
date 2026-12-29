import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createPngWithCharaMetadata } from './server-plugin/lib/png-metadata.js';
import {
  ALLOWED_EXTENSIONS,
  assertSafeExistingFile,
  pathExists,
  resolveConfinedPath,
} from './server-plugin/lib/security.js';
import { registerVaultRoutes } from './server-plugin/index.js';

const PORT = 3000;
const DEMO_ROOT = path.join(os.tmpdir(), 'st-vault-demo-workbench', 'alice');

function getDemoDirs() {
  return {
    root: DEMO_ROOT,
    characters: path.join(DEMO_ROOT, 'characters'),
    worlds: path.join(DEMO_ROOT, 'worlds'),
    groups: path.join(DEMO_ROOT, 'groups'),
    chats: path.join(DEMO_ROOT, 'chats'),
    settings: path.join(DEMO_ROOT, 'settings.json'),
  };
}

async function seedDemoWorkspace() {
  const dirs = getDemoDirs();
  await fs.rm(dirs.root, { recursive: true, force: true });
  await Promise.all([
    fs.mkdir(dirs.characters, { recursive: true }),
    fs.mkdir(dirs.worlds, { recursive: true }),
    fs.mkdir(dirs.groups, { recursive: true }),
    fs.mkdir(path.join(dirs.chats, 'Aira'), { recursive: true }),
    fs.mkdir(path.join(dirs.chats, 'Vesper'), { recursive: true }),
    fs.mkdir(path.join(dirs.root, '.st-vault', 'characters'), { recursive: true }),
    fs.mkdir(path.join(dirs.root, '.st-vault', 'worlds'), { recursive: true }),
  ]);

  // Active external character cards
  await fs.writeFile(
    path.join(dirs.characters, 'Aira.png'),
    createPngWithCharaMetadata({
      topColor: [44, 62, 108],
      bottomColor: [20, 24, 42],
      accentColor: [226, 184, 120],
      metadata: {
        spec: 'chara_card_v2',
        data: {
          name: '艾莉丝 · 星穹旅者',
          creator: 'st-vault-demo',
          tags: ['奇幻', '观测站', '长线剧情'],
          description:
            '艾莉丝是驻守在北境高山星穹观测站的见习星图师。她习惯用黄铜星盘和手写羊皮卷记录每一次流星雨的轨迹，随身携带一枚据说能共鸣古代遗迹的琥珀吊坠。\n\n虽然外表看起来冷静克制，但在谈到未知航路和古老天文学传说时，会变得异常执着。',
          personality: '好奇、细致、略带固执，面对陌生旅人保持礼貌的距离感。',
          scenario: '暴风雪夜，你为了躲避寒潮叩响了星穹观测站的橡木大门。',
          first_mes: '“门没锁，进来把风雪挡在外面吧。壁炉刚添过松柴——你是迷路的商队向导，还是为了今晚的猎户座流星雨而来？”',
          extensions: { world: 'Aira_Lore' },
        },
      },
    }),
  );

  await fs.writeFile(
    path.join(dirs.characters, 'Bram.png'),
    createPngWithCharaMetadata({
      topColor: [84, 46, 42],
      bottomColor: [30, 20, 22],
      accentColor: [216, 132, 92],
      metadata: {
        spec: 'chara_card_v2',
        data: {
          name: '布拉姆 · 铁炉',
          creator: 'st-vault-demo',
          tags: ['工匠', '矮人', '同伴'],
          description:
            '灰岩城铁炉公会的首席锻造师，擅长将秘银符文嵌进普通武器与防具中。平时说话直来直去，对粗制滥造的装备毫不留情。',
          personality: '豪爽、守诺、重视手艺与细节。',
          scenario: '夜巡小队出发前，你在炉火通明的铁匠铺等待武器保养完成。',
          first_mes: '“别催，刃口还没淬完最后一遍火。坐那边喝口麦酒，顺便说说你们今晚打算往哪片废墟钻。”',
          extensions: { world: 'Shared_Magic' },
        },
      },
    }),
  );

  await fs.writeFile(
    path.join(dirs.characters, 'Celeste.png'),
    createPngWithCharaMetadata({
      topColor: [38, 78, 76],
      bottomColor: [18, 28, 32],
      accentColor: [128, 208, 192],
      metadata: {
        spec: 'chara_card_v2',
        data: {
          name: '塞莱斯特 · 档案官',
          creator: 'st-vault-demo',
          tags: ['悬疑', '图书馆', '都市'],
          description:
            '皇家地下档案馆的夜班管理员，负责整理被封存的旧时代手稿与失踪案件卷宗。她记忆力惊人，能准确报出每一份卷宗所在的架号。',
          personality: '理性、安静、观察力极强，偶尔会用冷幽默缓解紧张气氛。',
          scenario: '凌晨两点，档案室最深处亮着一盏绿色台灯。',
          first_mes: '“借阅许可放桌上就行。你找的那份十年前的失踪档案，恰好昨晚被人重新归档过。”',
          extensions: { world: 'Celeste_Archive' },
        },
      },
    }),
  );

  await fs.writeFile(
    path.join(dirs.characters, 'Kuro.png'),
    createPngWithCharaMetadata({
      topColor: [56, 52, 74],
      bottomColor: [20, 20, 28],
      accentColor: [176, 168, 220],
      metadata: {
        spec: 'chara_card_v2',
        data: {
          name: '黑羽 · 零号机',
          creator: 'st-vault-demo',
          tags: ['科幻', '日常'],
          description: '旧时代遗留的家政与维修用自律人偶，核心数据库保存着不少已经失传的城市生活常识。',
          personality: '安静、高效、偶尔对人类的新奇习惯感到困惑。',
          first_mes: '“电力已恢复至 94%。请问今天需要先整理工作台，还是检修门厅的照明模块？”',
          extensions: {},
        },
      },
    }),
  );

  // Active external worlds
  await fs.writeFile(
    path.join(dirs.worlds, 'Aira_Lore.json'),
    JSON.stringify({ name: '艾莉丝专属设定', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.worlds, 'Celeste_Archive.json'),
    JSON.stringify({ name: '塞莱斯特档案库', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.worlds, 'Shared_Magic.json'),
    JSON.stringify({ name: '通用魔法体系', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.worlds, 'Global_Rules.json'),
    JSON.stringify({ name: '全局规则书 · 叙事准则', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.worlds, 'Orphan_Lore.json'),
    JSON.stringify({ name: '古代炼金笔记（独立）', entries: {} }, null, 2),
  );

  // Pre-vaulted items
  await fs.writeFile(
    path.join(dirs.root, '.st-vault', 'characters', 'Vesper.png'),
    createPngWithCharaMetadata({
      topColor: [64, 42, 84],
      bottomColor: [20, 16, 28],
      accentColor: [192, 148, 224],
      metadata: {
        spec: 'chara_card_v2',
        data: {
          name: '维斯珀 · 幽影',
          creator: 'st-vault-demo',
          tags: ['谍战', '暗影', '长线剧情'],
          description:
            '曾活跃于港湾议会暗线的独立情报商，如今只接受极少数老客户的委托。他拥有一套覆盖整个雾港区的鸽信与暗号网络。\n\n在暂时不推进港湾主线时可以放心收入冷仓库，需要继续剧情时再连同两本关联世界书一键取回。',
          personality: '审慎、圆滑、从不无偿提供情报，但对信任的搭档极其可靠。',
          scenario: '细雨中的雾港酒馆角落，一张折叠整齐的暗黄色信笺被推到你的手边。',
          first_mes: '“好久不见。看来你终于决定重启港湾那桩旧案了——先说好，这次的情报费可不能只靠一杯威士忌抵账。”',
          extensions: { world: 'Vesper_Chronicle' },
        },
      },
    }),
  );
  await fs.writeFile(
    path.join(dirs.root, '.st-vault', 'worlds', 'Vesper_Chronicle.json'),
    JSON.stringify({ name: '维斯珀编年史', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.root, '.st-vault', 'worlds', 'Vesper_Notes.json'),
    JSON.stringify({ name: '维斯珀随行手记', entries: {} }, null, 2),
  );
  await fs.writeFile(
    path.join(dirs.root, '.st-vault', 'worlds', 'Standalone_Atlas.json'),
    JSON.stringify({ name: '北境风物志（独立世界书）', entries: {} }, null, 2),
  );

  await fs.writeFile(
    path.join(dirs.root, '.st-vault', 'index.json'),
    JSON.stringify(
      {
        version: 1,
        characters: {
          'Vesper.png': {
            originalFilename: 'Vesper.png',
            displayName: '维斯珀 · 幽影',
            primaryWorld: 'Vesper_Chronicle',
            linkedWorlds: ['Vesper_Chronicle.json', 'Vesper_Notes.json'],
            charLoreBackup: {
              name: 'Vesper.png',
              extraBooks: ['Vesper_Notes'],
            },
            vaultedAt: '2026-12-28T10:00:00.000Z',
          },
        },
        worlds: {
          'Vesper_Chronicle.json': {
            originalFilename: 'Vesper_Chronicle.json',
            displayName: '维斯珀编年史',
            vaultedAt: '2026-12-28T10:00:00.000Z',
            vaultedByCharacters: ['Vesper.png'],
          },
          'Vesper_Notes.json': {
            originalFilename: 'Vesper_Notes.json',
            displayName: '维斯珀随行手记',
            vaultedAt: '2026-12-28T10:00:00.000Z',
            vaultedByCharacters: ['Vesper.png'],
          },
          'Standalone_Atlas.json': {
            originalFilename: 'Standalone_Atlas.json',
            displayName: '北境风物志（独立世界书）',
            vaultedAt: '2026-12-28T09:30:00.000Z',
            vaultedByCharacters: [],
          },
        },
      },
      null,
      2,
    ),
  );

  // Groups & untouched chats
  await fs.writeFile(
    path.join(dirs.groups, 'night_watch.json'),
    JSON.stringify({
      id: 'night_watch',
      name: '夜巡小队',
      members: ['Aira.png', 'Bram.png'],
    }),
  );
  await fs.writeFile(
    path.join(dirs.chats, 'Aira', '2026-12-01.jsonl'),
    '{"name":"艾莉丝","mes":"星穹观测站记录保持完好。"}\n',
  );
  await fs.writeFile(
    path.join(dirs.chats, 'Vesper', '2026-12-01.jsonl'),
    '{"name":"维斯珀","mes":"冷仓库不会触碰任何聊天记录。"}\n',
  );

  await fs.writeFile(
    dirs.settings,
    JSON.stringify(
      {
        world_info: {
          charLore: [
            { name: 'Aira.png', extraBooks: ['Shared_Magic', 'Global_Rules'] },
          ],
          globalSelect: ['Global_Rules'],
        },
      },
      null,
      2,
    ),
  );
}

async function readDemoSnapshot() {
  const dirs = getDemoDirs();
  const safeReaddir = async (dir: string): Promise<string[]> => {
    try {
      const list = await fs.readdir(dir);
      return list.sort();
    } catch {
      return [];
    }
  };
  const readJson = async <T>(fp: string, fallback: T): Promise<T> => {
    try {
      return JSON.parse(await fs.readFile(fp, 'utf8')) as T;
    } catch {
      return fallback;
    }
  };

  const [
    extChars,
    extWorlds,
    vaultChars,
    vaultWorlds,
    groups,
    airaChats,
    vesperChats,
    settings,
    vaultIndex,
  ] = await Promise.all([
    safeReaddir(dirs.characters),
    safeReaddir(dirs.worlds),
    safeReaddir(path.join(dirs.root, '.st-vault', 'characters')),
    safeReaddir(path.join(dirs.root, '.st-vault', 'worlds')),
    safeReaddir(dirs.groups),
    safeReaddir(path.join(dirs.chats, 'Aira')),
    safeReaddir(path.join(dirs.chats, 'Vesper')),
    readJson(dirs.settings, { world_info: { charLore: [], globalSelect: [] } }),
    readJson(path.join(dirs.root, '.st-vault', 'index.json'), {}),
  ]);

  return {
    userRoot: dirs.root,
    characters: extChars,
    worlds: extWorlds,
    vaultCharacters: vaultChars,
    vaultWorlds: vaultWorlds,
    groups,
    chats: [
      ...airaChats.map((f) => `Aira/${f}`),
      ...vesperChats.map((f) => `Vesper/${f}`),
    ],
    worldInfo: settings.world_info || { charLore: [], globalSelect: [] },
    vaultIndex,
  };
}

async function startServer() {
  const versionFlag = path.join(getDemoDirs().root, '.seed-v2');
  if (!(await pathExists(versionFlag))) {
    await seedDemoWorkspace();
    await fs.writeFile(versionFlag, '2', 'utf8');
  }

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // 1. Mount real SillyTavern server-plugin routes at /api/plugins/st-vault
  const vaultRouter = express.Router();
  registerVaultRoutes(vaultRouter, {
    userDirResolver: () => getDemoDirs(),
  });
  app.use('/api/plugins/st-vault', vaultRouter);

  // 2. Simulate SillyTavern native /thumbnail?type=avatar&file=... endpoint
  app.get('/thumbnail', async (req, res) => {
    try {
      const file = typeof req.query.file === 'string' ? req.query.file : '';
      const dirs = getDemoDirs();
      const target = resolveConfinedPath(
        dirs.characters,
        file,
        ALLOWED_EXTENSIONS.character,
      );
      if (!(await pathExists(target))) {
        res.status(404).end();
        return;
      }
      await assertSafeExistingFile(dirs.characters, target);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(await fs.readFile(target));
    } catch {
      res.status(400).end();
    }
  });

  // 3. Workbench Demo State & Reset APIs
  app.get('/api/demo/state', async (_req, res) => {
    res.json({ ok: true, ...(await readDemoSnapshot()) });
  });

  app.post('/api/demo/reset', async (_req, res) => {
    await seedDemoWorkspace();
    res.json({ ok: true, ...(await readDemoSnapshot()) });
  });

  app.post('/api/demo/save-worldinfo', async (req, res) => {
    const dirs = getDemoDirs();
    const { worldInfo } = req.body || {};
    if (worldInfo && typeof worldInfo === 'object') {
      await fs.writeFile(
        dirs.settings,
        JSON.stringify({ world_info: worldInfo }, null, 2),
      );
    }
    res.json({ ok: true });
  });

  app.post('/api/demo/create-conflict', async (req, res) => {
    const dirs = getDemoDirs();
    const targetFile =
      typeof req.body?.filename === 'string' && req.body.filename.trim()
        ? req.body.filename.trim()
        : 'Vesper.png';
    try {
      const dest = resolveConfinedPath(
        dirs.characters,
        targetFile,
        ALLOWED_EXTENSIONS.character,
      );
      if (!(await pathExists(dest))) {
        await fs.writeFile(
          dest,
          createPngWithCharaMetadata({
            topColor: [90, 56, 36],
            bottomColor: [32, 22, 16],
            accentColor: [240, 190, 110],
            metadata: {
              spec: 'chara_card_v2',
              data: { name: `${targetFile.replace(/\.png$/i, '')}（外部同名卡）` },
            },
          }),
        );
      }
      res.json({ ok: true, created: targetFile, ...(await readDemoSnapshot()) });
    } catch (err) {
      const message = err instanceof Error ? err.message : '创建冲突文件失败';
      res.status(400).json({ ok: false, error: message });
    }
  });

  // 4. Mount Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`st-vault workbench listening on http://localhost:${PORT}`);
  });
}

startServer();
