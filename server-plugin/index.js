import express from 'express';
import { resolveUserDirectories } from './lib/security.js';
import {
  executeUnvault,
  executeVault,
  getVaultStatus,
  inspectVaultSelection,
  listVaultItems,
  readCardDetail,
  readVaultThumbnail,
} from './lib/vault-service.js';

export const info = {
  id: 'st-vault',
  name: 'ST Vault',
  description:
    'Lightweight cold-storage vault for SillyTavern characters and linked world info.',
};

function sendError(res, err) {
  const message = err?.message || '操作失败';
  const status =
    message.includes('越界') ||
    message.includes('非法') ||
    message.includes('不允许') ||
    message.includes('无效') ||
    message.includes('扩展名')
      ? 400
      : message.includes('找不到')
        ? 404
        : message.includes('已存在')
          ? 409
          : 500;
  res.status(status).json({ ok: false, error: message });
}

/**
 * Creates and attaches all st-vault API routes to a SillyTavern Express router.
 * Accepts an optional userDirResolver for isolated testing and local workbench simulation.
 */
export function registerVaultRoutes(router, options = {}) {
  const { userDirResolver } = options;

  router.use(express.json({ limit: '2mb' }));

  router.get('/status', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const status = await getVaultStatus(dirs);
      res.json({ ok: true, ...status });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get('/list', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const data = await listVaultItems(dirs);
      res.json({ ok: true, ...data });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/list', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const { worldInfo } = req.body || {};
      const data = await listVaultItems(dirs, worldInfo);
      res.json({ ok: true, ...data });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/inspect-vault', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const { characters = [], worlds = [], worldInfo } = req.body || {};
      const inspection = await inspectVaultSelection(
        dirs,
        { characters, worlds },
        worldInfo,
      );
      res.json({ ok: true, ...inspection });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/vault', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const { characters = [], worlds = [], worldInfo } = req.body || {};
      const result = await executeVault(dirs, { characters, worlds }, worldInfo);
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/unvault', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const {
        characters = [],
        worlds = [],
        includeLinkedWorlds = true,
        resolutions = {},
        worldInfo,
      } = req.body || {};
      const result = await executeUnvault(
        dirs,
        { characters, worlds, includeLinkedWorlds, resolutions },
        worldInfo,
      );
      if (!result.ok && result.code === 'NAME_CONFLICT') {
        res.status(409).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get('/card-detail', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const scope = typeof req.query.scope === 'string' ? req.query.scope : '';
      const filename = typeof req.query.file === 'string' ? req.query.file : '';
      const detail = await readCardDetail(dirs, { scope, filename });
      if (!detail) {
        res.status(404).json({ ok: false, error: '找不到指定角色卡' });
        return;
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.json({ ok: true, card: detail });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.post('/card-detail', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const { scope = '', file = '', worldInfo } = req.body || {};
      const detail = await readCardDetail(dirs, { scope, filename: file }, worldInfo);
      if (!detail) {
        res.status(404).json({ ok: false, error: '找不到指定角色卡' });
        return;
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.json({ ok: true, card: detail });
    } catch (err) {
      sendError(res, err);
    }
  });

  router.get('/thumbnail', async (req, res) => {
    try {
      const dirs = resolveUserDirectories(req, userDirResolver);
      const file = typeof req.query.file === 'string' ? req.query.file : '';
      const buffer = await readVaultThumbnail(dirs, file);
      if (!buffer) {
        res.status(404).json({ ok: false, error: '找不到缩略图文件' });
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      sendError(res, err);
    }
  });

  return router;
}

export async function init(router) {
  registerVaultRoutes(router);
}

export async function exit() {
  // No persistent background timers or file watchers to clean up
}
