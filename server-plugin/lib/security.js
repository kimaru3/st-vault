import fs from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_EXTENSIONS = Object.freeze({
  character: '.png',
  world: '.json',
});

const FORBIDDEN_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/;

/**
 * Strictly validates a filename against path traversal, hidden dotfiles,
 * invalid OS characters, and extension whitelist (.png or .json).
 */
export function validateSafeFilename(filename, expectedExt) {
  if (typeof filename !== 'string') {
    throw new Error('文件名无效：必须为字符串');
  }
  const trimmed = filename.trim();
  if (!trimmed || trimmed !== filename) {
    throw new Error('文件名无效：不能为空或包含首尾空白');
  }
  if (trimmed.length > 240) {
    throw new Error('文件名过长');
  }
  if (trimmed === '.' || trimmed === '..' || trimmed.startsWith('.')) {
    throw new Error('不允许隐藏文件或相对路径标记');
  }
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error('检测到非法路径字符');
  }
  if (FORBIDDEN_CHARS_RE.test(trimmed)) {
    throw new Error('文件名包含非法字符');
  }
  if (path.basename(trimmed) !== trimmed) {
    throw new Error('文件名必须为纯文件名称，不能包含目录路径');
  }
  const lower = trimmed.toLowerCase();
  if (!lower.endsWith(expectedExt)) {
    throw new Error(`文件扩展名不合法，仅允许 ${expectedExt}`);
  }
  const stem = trimmed.slice(0, trimmed.length - expectedExt.length);
  if (!stem || stem === '.' || stem === '..') {
    throw new Error('文件名主体不能为空');
  }
  return trimmed;
}

/**
 * Resolves a filename inside baseDir and enforces strict path confinement
 * using trailing path.sep comparison.
 */
export function resolveConfinedPath(baseDir, filename, expectedExt) {
  if (typeof baseDir !== 'string' || !baseDir) {
    throw new Error('基础目录无效');
  }
  const safeName = validateSafeFilename(filename, expectedExt);
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, safeName);

  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('路径越界：拒绝访问目录之外的文件');
  }
  return resolvedTarget;
}

/**
 * Ensures an existing file is not a symlink pointing outside baseDir.
 */
export async function assertSafeExistingFile(baseDir, targetPath) {
  const resolvedBase = await fs.realpath(path.resolve(baseDir));
  const stat = await fs.lstat(targetPath);
  if (stat.isSymbolicLink()) {
    const realTarget = await fs.realpath(targetPath);
    if (!realTarget.startsWith(resolvedBase + path.sep)) {
      throw new Error('检测到越界符号链接，已拒绝操作');
    }
  }
  if (!stat.isFile()) {
    throw new Error('目标不是有效文件');
  }
}

/**
 * Checks whether a path exists without throwing.
 */
export async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Dynamically resolves SillyTavern user directories from req.user.directories.
 * Never hardcodes 'default-user'.
 */
export function resolveUserDirectories(req, customResolver) {
  const dirs = typeof customResolver === 'function'
    ? customResolver(req)
    : req?.user?.directories;

  if (!dirs || typeof dirs.root !== 'string' || !dirs.root.trim()) {
    throw new Error('无法解析当前 SillyTavern 用户数据目录 (req.user.directories.root 缺失)');
  }

  const root = path.resolve(dirs.root);
  const characters = path.resolve(dirs.characters || path.join(root, 'characters'));
  const worlds = path.resolve(dirs.worlds || path.join(root, 'worlds'));
  const groups = path.resolve(dirs.groups || path.join(root, 'groups'));
  const settingsPath = path.resolve(dirs.settings || path.join(root, 'settings.json'));

  const vaultRoot = path.resolve(root, '.st-vault');
  const vaultCharacters = path.resolve(vaultRoot, 'characters');
  const vaultWorlds = path.resolve(vaultRoot, 'worlds');
  const vaultIndex = path.resolve(vaultRoot, 'index.json');

  // Verify vault is strictly isolated outside characters/ and worlds/
  if (
    vaultRoot === characters ||
    vaultRoot.startsWith(characters + path.sep) ||
    vaultRoot === worlds ||
    vaultRoot.startsWith(worlds + path.sep)
  ) {
    throw new Error('仓库目录必须完全隔离在 characters 与 worlds 目录之外');
  }

  if (!vaultRoot.startsWith(root + path.sep)) {
    throw new Error('仓库目录越界');
  }

  return {
    root,
    characters,
    worlds,
    groups,
    settingsPath,
    vaultRoot,
    vaultCharacters,
    vaultWorlds,
    vaultIndex,
  };
}
