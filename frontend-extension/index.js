/**
 * st-vault — SillyTavern 1.19.1 Frontend Extension
 * Zero-conflict guarantees:
 * - Never overrides or hijacks window.fetch
 * - Never intercepts /api/characters/*, /api/worldinfo/*, /api/settings/*
 * - Never injects DOM into character editor, chat list, top bar, or wand menu
 * - Uses native #extensions_settings2 .inline-drawer + modal dialog for management
 */

const PLUGIN_BASE = '/api/plugins/st-vault';

function createEl(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.attrs) {
    for (const [k, v] of Object.entries(options.attrs)) {
      if (v !== undefined && v !== null) {
        node.setAttribute(k, String(v));
      }
    }
  }
  if (options.on) {
    for (const [evt, fn] of Object.entries(options.on)) {
      node.addEventListener(evt, fn);
    }
  }
  for (const child of children) {
    if (child !== null && child !== undefined) {
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

function createBookSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const p1 = document.createElementNS(svgNS, 'path');
  p1.setAttribute('d', 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20');
  svg.appendChild(p1);
  return svg;
}

function createCharFallbackSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(svgNS, 'circle');
  c.setAttribute('cx', '12');
  c.setAttribute('cy', '8');
  c.setAttribute('r', '4');
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', 'M4 20c1.5-4 5-6 8-6s6.5 2 8 6');
  svg.appendChild(c);
  svg.appendChild(p);
  return svg;
}

function createChevronRightSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', 'm9 18 6-6-6-6');
  svg.appendChild(p);
  return svg;
}

function createArrowLeftSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', 'm15 18-6-6 6-6');
  svg.appendChild(p);
  return svg;
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function resolveStContext(customAdapter) {
  if (customAdapter) {
    return customAdapter;
  }
  const st = typeof window !== 'undefined' ? window.SillyTavern : null;
  const ctx = st && typeof st.getContext === 'function' ? st.getContext() : {};

  let worldInfoModule = null;
  let scriptModule = null;
  if (typeof window !== 'undefined' && window.SillyTavern) {
    try {
      const wiPath = new URL('../../../../world-info.js', import.meta.url).href;
      worldInfoModule = await import(/* @vite-ignore */ wiPath);
    } catch {
      // Optional outside SillyTavern bundle
    }
    try {
      const scriptPath = new URL('../../../../../script.js', import.meta.url).href;
      scriptModule = await import(/* @vite-ignore */ scriptPath);
    } catch {
      // Optional outside SillyTavern bundle
    }
  }

  return {
    getHeaders: () => {
      if (typeof ctx.getRequestHeaders === 'function') return ctx.getRequestHeaders();
      if (typeof scriptModule?.getRequestHeaders === 'function') {
        return scriptModule.getRequestHeaders();
      }
      return { 'Content-Type': 'application/json' };
    },
    getWorldInfo: () => ctx.worldInfo || worldInfoModule?.world_info || null,
    saveSettingsDebounced: () => {
      if (typeof ctx.saveSettingsDebounced === 'function') {
        ctx.saveSettingsDebounced();
      } else if (typeof scriptModule?.saveSettingsDebounced === 'function') {
        scriptModule.saveSettingsDebounced();
      }
    },
    refreshLists: async () => {
      if (typeof ctx.getCharacters === 'function') {
        await ctx.getCharacters();
      } else if (typeof scriptModule?.getCharacters === 'function') {
        await scriptModule.getCharacters();
      }
      if (typeof ctx.updateWorldInfoList === 'function') {
        await ctx.updateWorldInfoList();
      } else if (typeof worldInfoModule?.updateWorldInfoList === 'function') {
        await worldInfoModule.updateWorldInfoList();
      }
    },
    getExternalThumbnailUrl: (filename) =>
      `/thumbnail?type=avatar&file=${encodeURIComponent(filename)}`,
    onVaultMutated: null,
  };
}

export function mountStVaultExtension(options = {}) {
  const targetSelector = options.containerSelector || '#extensions_settings2';
  const container =
    document.querySelector(targetSelector) ||
    document.querySelector('#extensions_settings');

  if (!container) {
    return null;
  }

  // Prevent duplicate mounts on repeated calls
  const existingRoot = container.querySelector('#st_vault_settings');
  if (existingRoot) {
    existingRoot.remove();
  }

  let adapterPromise = null;
  const getAdapter = () => {
    if (!adapterPromise) {
      adapterPromise = resolveStContext(options.adapter);
    }
    return adapterPromise;
  };

  async function apiRequest(path, fetchOptions = {}) {
    const adapter = await getAdapter();
    const baseHeaders = adapter.getHeaders ? adapter.getHeaders() : {};
    const headers = {
      ...baseHeaders,
      ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
      ...(fetchOptions.headers || {}),
    };
    const response = await fetch(`${PLUGIN_BASE}${path}`, {
      ...fetchOptions,
      headers,
    });
    const data = await response.json().catch(() => ({}));
    return { status: response.status, ok: response.ok, data };
  }

  // 1. Build Native SillyTavern Accordion Entry (.extension_settings + .inline-drawer)
  const summaryEl = createEl('div', {
    className: 'st-vault-summary',
    text: '展开后读取仓库状态',
    attrs: { 'data-st-vault-summary': 'true' },
  });

  const openBtn = createEl(
    'button',
    {
      className: 'menu_button menu_button_icon st-vault-open-btn',
      attrs: { type: 'button', 'data-st-vault-open': 'true' },
      on: {
        click: () => {
          openVaultModal();
        },
      },
    },
    [
      createEl('i', { className: 'fa-solid fa-box-archive', attrs: { 'aria-hidden': 'true' } }),
      createEl('span', { text: '打开仓库管理' }),
    ],
  );

  const drawerContent = createEl('div', {
    className: 'inline-drawer-content',
    attrs: { style: 'display: none;' },
  }, [createEl('div', { className: 'st-vault-drawer-body' }, [summaryEl, openBtn])]);

  const drawerIcon = createEl('div', {
    className: 'inline-drawer-icon fa-solid fa-circle-chevron-down down',
    attrs: { 'aria-hidden': 'true' },
  });

  const drawerToggle = createEl(
    'div',
    {
      className: 'inline-drawer-toggle inline-drawer-header',
      attrs: { role: 'button', tabindex: '0', 'aria-expanded': 'false' },
    },
    [createEl('b', { text: 'ST Vault' }), drawerIcon],
  );

  function toggleDrawerLocal() {
    const isHidden = drawerContent.style.display === 'none';
    drawerContent.style.display = isHidden ? 'block' : 'none';
    drawerToggle.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    drawerIcon.classList.toggle('down', !isHidden);
    drawerIcon.classList.toggle('up', isHidden);
    if (isHidden) {
      refreshSummary();
    }
  }

  // Only bind manual toggle if SillyTavern's global inline-drawer handler isn't active
  // (or explicitly requested by simulator)
  if (options.handleDrawerToggle || !window.SillyTavern) {
    drawerToggle.addEventListener('click', toggleDrawerLocal);
    drawerToggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleDrawerLocal();
      }
    });
  } else {
    drawerToggle.addEventListener('click', () => {
      setTimeout(() => {
        if (window.getComputedStyle(drawerContent).display !== 'none') {
          refreshSummary();
        }
      }, 20);
    });
  }

  const rootEl = createEl('div', {
    className: 'extension_settings',
    attrs: { id: 'st_vault_settings' },
  }, [createEl('div', { className: 'inline-drawer' }, [drawerToggle, drawerContent])]);

  container.appendChild(rootEl);

  async function refreshSummary() {
    try {
      const res = await apiRequest('/status');
      if (res.ok && res.data?.ok) {
        const c = res.data.vaultedCharacterCount ?? 0;
        const w = res.data.vaultedWorldCount ?? 0;
        summaryEl.textContent = `已收纳 ${c} 张角色卡 / ${w} 本世界书`;
      } else if (res.status === 404) {
        summaryEl.textContent = '未检测到服务端插件，请先配置软链接并开启 enableServerPlugins';
      }
    } catch {
      // Keep last known summary silently
    }
  }

  // Strictly lazy: do NOT fetch /status or import ST modules on page load.
  // Status is only queried when the user expands the drawer or opens the modal.

  // 2. Vault Management Modal State & Renderer
  let modalBackdrop = null;
  let savedBodyOverflow = null;
  let savedBodyTouchAction = null;
  let state = {
    view: 'list', // 'list' | 'card-detail' | 'confirm-vault' | 'resolve-conflict'
    activeTab: 'external', // 'external' | 'vaulted'
    searchQuery: '',
    loading: false,
    submitting: false,
    error: '',
    data: {
      external: { characters: [], worlds: [] },
      vaulted: { characters: [], worlds: [] },
    },
    selectedExternalChars: new Set(),
    selectedExternalWorlds: new Set(),
    selectedVaultedChars: new Set(),
    selectedVaultedWorlds: new Set(),
    inspection: null,
    linkedWorldChecks: new Set(),
    conflicts: [],
    conflictResolutions: {}, // { [key]: { action: 'rename' | 'skip', newFilename: string } }
    pendingUnvaultPayload: null,
    detailLoading: false,
    detailError: '',
    detailTarget: null, // { scope: 'external' | 'vaulted', filename: string, name: string }
    detailData: null,
  };

  function lockBodyScroll() {
    if (savedBodyOverflow !== null) return;
    savedBodyOverflow = document.body.style.overflow;
    savedBodyTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
  }

  function unlockBodyScroll() {
    if (savedBodyOverflow === null) return;
    document.body.style.overflow = savedBodyOverflow;
    document.body.style.touchAction = savedBodyTouchAction || '';
    savedBodyOverflow = null;
    savedBodyTouchAction = null;
  }

  function closeVaultModal() {
    if (modalBackdrop) {
      modalBackdrop.remove();
      modalBackdrop = null;
    }
    document.removeEventListener('keydown', handleEscapeKey);
    unlockBodyScroll();
  }

  async function openCardDetail(scope, item) {
    saveCurrentListScroll();
    state.view = 'card-detail';
    state.detailLoading = true;
    state.detailError = '';
    state.detailData = null;
    state.detailTarget = {
      scope,
      filename: item.filename,
      name: item.name || item.filename.replace(/\.png$/i, ''),
    };
    state.error = '';
    renderModal();

    try {
      const adapter = await getAdapter();
      const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
      const res = await apiRequest('/card-detail', {
        method: 'POST',
        body: JSON.stringify({ scope, file: item.filename, worldInfo: wi }),
      });
      if (!res.ok || !res.data?.ok || !res.data?.card) {
        throw new Error(res.data?.error || '读取角色描述失败');
      }
      if (
        state.view === 'card-detail' &&
        state.detailTarget?.filename === item.filename &&
        state.detailTarget?.scope === scope
      ) {
        state.detailData = res.data.card;
      }
    } catch (err) {
      if (state.view === 'card-detail') {
        state.detailError = err?.message || '无法读取角色描述';
      }
    } finally {
      if (state.view === 'card-detail') {
        state.detailLoading = false;
        renderModal();
      }
    }
  }

  async function loadVaultData() {
    state.loading = true;
    state.submitting = false;
    state.error = '';
    renderModal();
    try {
      const adapter = await getAdapter();
      const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
      const res = await apiRequest('/list', {
        method: 'POST',
        body: JSON.stringify({ worldInfo: wi }),
      });
      if (!res.ok || !res.data?.ok) {
        if (res.status === 404) {
          throw new Error(
            '未检测到 st-vault 服务端插件（404）。请确认 config.yaml 已开启 enableServerPlugins: true，已在 Termux 建立 plugins/st-vault 软链接，并重启 SillyTavern。',
          );
        }
        throw new Error(res.data?.error || '读取仓库数据失败');
      }
      state.data = {
        external: res.data.external || { characters: [], worlds: [] },
        vaulted: res.data.vaulted || { characters: [], worlds: [] },
      };
    } catch (err) {
      state.error = err?.message || '无法连接到 st-vault 服务端插件';
    } finally {
      state.loading = false;
      renderModal();
    }
  }

  async function syncAfterMutation(updatedCharLore, mutationMeta) {
    const adapter = await getAdapter();
    const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
    if (wi && Array.isArray(updatedCharLore)) {
      wi.charLore = updatedCharLore;
      if (adapter.saveSettingsDebounced) {
        adapter.saveSettingsDebounced();
      }
    }
    if (adapter.refreshLists) {
      await adapter.refreshLists();
    }
    if (typeof adapter.onVaultMutated === 'function') {
      adapter.onVaultMutated(mutationMeta);
    }
    await refreshSummary();
  }

  async function startInspectVault() {
    const chars = Array.from(state.selectedExternalChars);
    const worlds = Array.from(state.selectedExternalWorlds);
    if (chars.length === 0 && worlds.length === 0) return;

    state.submitting = true;
    state.error = '';
    renderModal();
    try {
      const adapter = await getAdapter();
      const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
      const res = await apiRequest('/inspect-vault', {
        method: 'POST',
        body: JSON.stringify({ characters: chars, worlds, worldInfo: wi }),
      });
      if (!res.ok || !res.data?.ok) {
        throw new Error(res.data?.error || '检查关联世界书失败');
      }
      state.inspection = res.data;
      state.linkedWorldChecks = new Set(
        (res.data.linkedWorlds || [])
          .filter((w) => w.defaultChecked && w.existsExternally)
          .map((w) => w.filename),
      );
      saveCurrentListScroll();
      state.view = 'confirm-vault';
    } catch (err) {
      state.error = err?.message || '检查失败';
    } finally {
      state.submitting = false;
      renderModal();
    }
  }

  async function confirmVaultExecute() {
    const chars = Array.from(state.selectedExternalChars);
    const worldsSet = new Set(state.selectedExternalWorlds);
    for (const wf of state.linkedWorldChecks) {
      worldsSet.add(wf);
    }
    const worlds = Array.from(worldsSet);

    state.submitting = true;
    state.error = '';
    renderModal();
    try {
      const adapter = await getAdapter();
      const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
      const res = await apiRequest('/vault', {
        method: 'POST',
        body: JSON.stringify({ characters: chars, worlds, worldInfo: wi }),
      });
      if (!res.ok || !res.data?.ok) {
        throw new Error(res.data?.error || '入仓失败');
      }
      state.selectedExternalChars.clear();
      state.selectedExternalWorlds.clear();
      state.inspection = null;
      state.view = 'list';
      state.submitting = false;
      await syncAfterMutation(res.data.updatedCharLore, {
        action: 'vault',
        characters: chars,
        worlds,
      });
      await loadVaultData();
    } catch (err) {
      state.error = err?.message || '入仓操作失败';
      state.submitting = false;
      renderModal();
    }
  }

  async function executeUnvaultRequest(payload) {
    state.submitting = true;
    state.error = '';
    renderModal();
    try {
      const adapter = await getAdapter();
      const wi = adapter.getWorldInfo ? adapter.getWorldInfo() : null;
      const res = await apiRequest('/unvault', {
        method: 'POST',
        body: JSON.stringify({ ...payload, worldInfo: wi }),
      });

      if (res.status === 409 && res.data?.code === 'NAME_CONFLICT') {
        state.conflicts = res.data.conflicts || [];
        state.pendingUnvaultPayload = payload;
        state.conflictResolutions = {};
        for (const c of state.conflicts) {
          const key = `${c.type}:${c.originalFilename}`;
          state.conflictResolutions[key] = {
            action: 'rename',
            newFilename: c.suggestedFilename,
          };
        }
        saveCurrentListScroll();
        state.view = 'resolve-conflict';
        state.submitting = false;
        renderModal();
        return;
      }

      if (!res.ok || !res.data?.ok) {
        throw new Error(res.data?.error || '取出失败');
      }

      state.selectedVaultedChars.clear();
      state.selectedVaultedWorlds.clear();
      state.conflicts = [];
      state.pendingUnvaultPayload = null;
      state.view = 'list';
      state.submitting = false;

      await syncAfterMutation(res.data.restoredCharLore, {
        action: 'unvault',
        restoredCharacters: res.data.restoredCharacters,
        restoredWorlds: res.data.restoredWorlds,
      });
      await loadVaultData();
    } catch (err) {
      state.error = err?.message || '取出操作失败';
      state.submitting = false;
      renderModal();
    }
  }

  function renderThumbnail(url, altText, className = 'st-vault-thumb') {
    const img = createEl('img', {
      className,
      attrs: {
        src: url,
        alt: altText,
        loading: 'lazy',
      },
    });
    img.addEventListener('error', () => {
      const fallback = createEl('div', { className: 'st-vault-world-icon' }, [
        createCharFallbackSvg(),
      ]);
      img.replaceWith(fallback);
    });
    return img;
  }

  function renderListBody(bodyEl, adapter) {
    const q = state.searchQuery.trim().toLowerCase();

    if (state.activeTab === 'external') {
      const chars = (state.data.external.characters || []).filter((c) =>
        (c.name || c.filename).toLowerCase().includes(q),
      );
      const worlds = (state.data.external.worlds || []).filter((w) =>
        (w.name || w.filename).toLowerCase().includes(q),
      );

      if (chars.length === 0 && worlds.length === 0) {
        bodyEl.appendChild(
          createEl('div', {
            className: 'st-vault-empty',
            text: q ? '没有匹配的外部角色卡或世界书' : '外部暂无可收纳的角色卡或世界书',
          }),
        );
        return;
      }

      if (chars.length > 0) {
        bodyEl.appendChild(
          createEl('div', {
            className: 'st-vault-section-title',
            text: `角色卡 (${chars.length})`,
          }),
        );
        const list = createEl('div', { className: 'st-vault-list' });
        for (const item of chars) {
          const isChecked = state.selectedExternalChars.has(item.filename);
          const checkbox = createEl('input', {
            className: 'st-vault-checkbox',
            attrs: {
              type: 'checkbox',
              'aria-label': `选择角色卡 ${item.name}`,
            },
          });
          checkbox.checked = isChecked;
          checkbox.addEventListener('change', () => {
            if (checkbox.checked) state.selectedExternalChars.add(item.filename);
            else state.selectedExternalChars.delete(item.filename);
            renderModal();
          });

          const thumbUrl = adapter?.getExternalThumbnailUrl
            ? adapter.getExternalThumbnailUrl(item.filename)
            : `/thumbnail?type=avatar&file=${encodeURIComponent(item.filename)}`;

          const checkZone = createEl('label', { className: 'st-vault-check-zone' }, [checkbox]);
          const openZone = createEl(
            'button',
            {
              className: 'st-vault-card-open-zone',
              attrs: {
                type: 'button',
                'aria-label': `查看角色描述 ${item.name}`,
              },
              on: {
                click: () => openCardDetail('external', item),
              },
            },
            [
              renderThumbnail(thumbUrl, item.name),
              createEl('div', { className: 'st-vault-item-text' }, [
                createEl('div', { className: 'st-vault-item-name', text: item.name }),
              ]),
              createEl('span', { className: 'st-vault-chevron' }, [createChevronRightSvg()]),
            ],
          );

          const row = createEl(
            'div',
            { className: `st-vault-item${isChecked ? ' is-selected' : ''}` },
            [checkZone, openZone],
          );
          list.appendChild(row);
        }
        bodyEl.appendChild(list);
      }

      if (worlds.length > 0) {
        bodyEl.appendChild(
          createEl('div', {
            className: 'st-vault-section-title',
            text: `世界书 (${worlds.length})`,
          }),
        );
        const list = createEl('div', { className: 'st-vault-list' });
        for (const item of worlds) {
          const isChecked = state.selectedExternalWorlds.has(item.filename);
          const checkbox = createEl('input', {
            className: 'st-vault-checkbox',
            attrs: {
              type: 'checkbox',
              'aria-label': `选择世界书 ${item.name}`,
            },
          });
          checkbox.checked = isChecked;
          checkbox.addEventListener('change', () => {
            if (checkbox.checked) state.selectedExternalWorlds.add(item.filename);
            else state.selectedExternalWorlds.delete(item.filename);
            renderModal();
          });

          const row = createEl(
            'label',
            { className: `st-vault-item st-vault-item-label${isChecked ? ' is-selected' : ''}` },
            [
              checkbox,
              createEl('div', { className: 'st-vault-world-icon' }, [createBookSvg()]),
              createEl('div', { className: 'st-vault-item-text' }, [
                createEl('div', { className: 'st-vault-item-name', text: item.name }),
              ]),
            ],
          );
          list.appendChild(row);
        }
        bodyEl.appendChild(list);
      }
      return;
    }

    // Vaulted tab
    const chars = (state.data.vaulted.characters || []).filter((c) =>
      (c.name || c.filename).toLowerCase().includes(q),
    );
    const worlds = (state.data.vaulted.worlds || []).filter((w) =>
      (w.name || w.filename).toLowerCase().includes(q),
    );

    if (chars.length === 0 && worlds.length === 0) {
      bodyEl.appendChild(
        createEl('div', {
          className: 'st-vault-empty',
          text: q ? '没有匹配的已收纳项目' : '仓库中暂无已收纳的角色卡或世界书',
        }),
      );
      return;
    }

    if (chars.length > 0) {
      bodyEl.appendChild(
        createEl('div', {
          className: 'st-vault-section-title',
          text: `已收纳角色卡 (${chars.length})`,
        }),
      );
      const list = createEl('div', { className: 'st-vault-list' });
      for (const item of chars) {
        const isChecked = state.selectedVaultedChars.has(item.filename);
        const checkbox = createEl('input', {
          className: 'st-vault-checkbox',
          attrs: {
            type: 'checkbox',
            'aria-label': `选择取出角色卡 ${item.name}`,
          },
        });
        checkbox.checked = isChecked;
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.selectedVaultedChars.add(item.filename);
          else state.selectedVaultedChars.delete(item.filename);
          renderModal();
        });

        const linkedNames = (item.linkedWorlds || [])
          .filter((w) => w.inVault)
          .map((w) => w.name);

        const textNodes = [
          createEl('div', { className: 'st-vault-item-name', text: item.name }),
        ];
        if (linkedNames.length > 0) {
          textNodes.push(
            createEl('div', {
              className: 'st-vault-item-sub',
              text: `关联世界书: ${linkedNames.join('、')}`,
            }),
          );
        }

        const thumbUrl = `${PLUGIN_BASE}/thumbnail?file=${encodeURIComponent(item.filename)}`;
        const checkZone = createEl('label', { className: 'st-vault-check-zone' }, [checkbox]);
        const openZone = createEl(
          'button',
          {
            className: 'st-vault-card-open-zone',
            attrs: {
              type: 'button',
              'aria-label': `查看角色描述 ${item.name}`,
            },
            on: {
              click: () => openCardDetail('vaulted', item),
            },
          },
          [
            renderThumbnail(thumbUrl, item.name),
            createEl('div', { className: 'st-vault-item-text' }, textNodes),
            createEl('span', { className: 'st-vault-chevron' }, [createChevronRightSvg()]),
          ],
        );

        const row = createEl(
          'div',
          { className: `st-vault-item${isChecked ? ' is-selected' : ''}` },
          [checkZone, openZone],
        );
        list.appendChild(row);
      }
      bodyEl.appendChild(list);
    }

    if (worlds.length > 0) {
      bodyEl.appendChild(
        createEl('div', {
          className: 'st-vault-section-title',
          text: `已收纳世界书 (${worlds.length})`,
        }),
      );
      const list = createEl('div', { className: 'st-vault-list' });
      for (const item of worlds) {
        const isChecked = state.selectedVaultedWorlds.has(item.filename);
        const checkbox = createEl('input', {
          className: 'st-vault-checkbox',
          attrs: {
            type: 'checkbox',
            'aria-label': `选择取出世界书 ${item.name}`,
          },
        });
        checkbox.checked = isChecked;
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.selectedVaultedWorlds.add(item.filename);
          else state.selectedVaultedWorlds.delete(item.filename);
          renderModal();
        });

        const singleTakeBtn = createEl('button', {
          className: 'st-vault-single-btn',
          text: '单独取出',
          attrs: {
            type: 'button',
            'aria-label': `单独取出世界书 ${item.name}`,
          },
          on: {
            click: (e) => {
              e.preventDefault();
              e.stopPropagation();
              executeUnvaultRequest({
                characters: [],
                worlds: [item.filename],
                includeLinkedWorlds: false,
              });
            },
          },
        });

        const row = createEl(
          'label',
          { className: `st-vault-item${isChecked ? ' is-selected' : ''}` },
          [
            checkbox,
            createEl('div', { className: 'st-vault-world-icon' }, [createBookSvg()]),
            createEl('div', { className: 'st-vault-item-text' }, [
              createEl('div', { className: 'st-vault-item-name', text: item.name }),
            ]),
            singleTakeBtn,
          ],
        );
        list.appendChild(row);
      }
      bodyEl.appendChild(list);
    }
  }

  function renderConfirmVaultBody(bodyEl) {
    const info = state.inspection || { linkedWorlds: [], groupWarnings: [] };
    const block = createEl('div', { className: 'st-vault-panel-block' });

    block.appendChild(
      createEl('div', {
        className: 'st-vault-section-title',
        text: `即将收纳 ${state.selectedExternalChars.size} 张角色卡、${state.selectedExternalWorlds.size} 本独立世界书`,
      }),
    );

    if (Array.isArray(info.groupWarnings) && info.groupWarnings.length > 0) {
      const warningNodes = [
        createEl('div', {
          className: 'st-vault-notice-title',
          text: '群聊成员提醒',
        }),
        createEl('div', {
          text: '以下群聊仍包含待收纳角色，入仓后将暂时不可见：',
        }),
        ...info.groupWarnings.map((g) =>
          createEl('div', {
            text: `• ${g.groupName}（包含：${g.matchedCharacters.map((m) => m.name).join('、')}）`,
          }),
        ),
      ];
      block.appendChild(createEl('div', { className: 'st-vault-notice' }, warningNodes));
    }

    if (Array.isArray(info.linkedWorlds) && info.linkedWorlds.length > 0) {
      block.appendChild(
        createEl('div', {
          className: 'st-vault-section-title',
          text: '检测到关联世界书（可选择是否一并入仓）',
        }),
      );
      const list = createEl('div', { className: 'st-vault-list' });
      for (const lw of info.linkedWorlds) {
        const checked = state.linkedWorldChecks.has(lw.filename);
        const checkbox = createEl('input', {
          className: 'st-vault-checkbox',
          attrs: {
            type: 'checkbox',
            disabled: !lw.existsExternally ? 'true' : null,
            'aria-label': `一并入仓世界书 ${lw.name}`,
          },
        });
        checkbox.checked = checked;
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.linkedWorldChecks.add(lw.filename);
          else state.linkedWorldChecks.delete(lw.filename);
          renderModal();
        });

        const textCol = createEl('div', { className: 'st-vault-item-text' }, [
          createEl('div', { className: 'st-vault-item-name', text: lw.name }),
          createEl('div', {
            className: 'st-vault-item-sub',
            text: `关联角色：${lw.linkedToCharacters.map((c) => c.name).join('、')}`,
          }),
        ]);

        if (lw.reasons && lw.reasons.length > 0) {
          textCol.appendChild(
            createEl('div', {
              className: 'st-vault-reason',
              text: `默认不勾选：${lw.reasons.join('；')}`,
            }),
          );
        }

        const row = createEl(
          'label',
          { className: `st-vault-item${checked ? ' is-selected' : ''}` },
          [
            checkbox,
            createEl('div', { className: 'st-vault-world-icon' }, [createBookSvg()]),
            textCol,
          ],
        );
        list.appendChild(row);
      }
      block.appendChild(list);
    } else {
      block.appendChild(
        createEl('div', {
          className: 'st-vault-item-sub',
          text: '未检测到额外的绑定世界书，可直接安全收纳。',
        }),
      );
    }

    bodyEl.appendChild(block);
  }

  function renderConflictBody(bodyEl) {
    const block = createEl('div', { className: 'st-vault-panel-block' });
    block.appendChild(
      createEl('div', { className: 'st-vault-notice' }, [
        createEl('div', {
          className: 'st-vault-notice-title',
          text: '检测到外部同名文件冲突',
        }),
        createEl('div', {
          text: '为防止静默覆盖现有文件，请逐项选择「重命名恢复」或「跳过该项」。',
        }),
      ]),
    );

    for (const conflict of state.conflicts) {
      const key = `${conflict.type}:${conflict.originalFilename}`;
      const current = state.conflictResolutions[key] || {
        action: 'rename',
        newFilename: conflict.suggestedFilename,
      };
      const typeLabel = conflict.type === 'character' ? '角色卡' : '世界书';

      const renameRadio = createEl('input', {
        attrs: {
          type: 'radio',
          name: `conflict-${key}`,
          value: 'rename',
        },
      });
      renameRadio.checked = current.action === 'rename';
      renameRadio.addEventListener('change', () => {
        state.conflictResolutions[key] = {
          action: 'rename',
          newFilename: current.newFilename || conflict.suggestedFilename,
        };
        renderModal();
      });

      const skipRadio = createEl('input', {
        attrs: {
          type: 'radio',
          name: `conflict-${key}`,
          value: 'skip',
        },
      });
      skipRadio.checked = current.action === 'skip';
      skipRadio.addEventListener('change', () => {
        state.conflictResolutions[key] = { action: 'skip' };
        renderModal();
      });

      const cardChildren = [
        createEl('div', {
          className: 'st-vault-item-name',
          text: `${typeLabel}：${conflict.originalFilename}`,
        }),
        createEl('div', { className: 'st-vault-conflict-actions' }, [
          createEl('label', { className: 'st-vault-conflict-radio' }, [
            renameRadio,
            createEl('span', { text: '重命名恢复' }),
          ]),
          createEl('label', { className: 'st-vault-conflict-radio' }, [
            skipRadio,
            createEl('span', { text: '跳过该项' }),
          ]),
        ]),
      ];

      if (current.action === 'rename') {
        const input = createEl('input', {
          className: 'st-vault-rename-input',
          attrs: {
            type: 'text',
            value: current.newFilename || conflict.suggestedFilename,
            'aria-label': `重命名 ${conflict.originalFilename}`,
          },
          on: {
            input: (e) => {
              state.conflictResolutions[key] = {
                action: 'rename',
                newFilename: e.target.value,
              };
            },
          },
        });
        cardChildren.push(input);
      }

      block.appendChild(createEl('div', { className: 'st-vault-conflict-card' }, cardChildren));
    }

    bodyEl.appendChild(block);
  }

  function renderCardDetailBody(bodyEl, adapter) {
    const target = state.detailTarget;
    if (!target) return;

    if (state.detailLoading) {
      bodyEl.appendChild(
        createEl('div', { className: 'st-vault-empty', text: '正在读取角色描述...' }),
      );
      return;
    }

    if (state.detailError) {
      bodyEl.appendChild(
        createEl('div', { className: 'st-vault-error', text: state.detailError }),
      );
      return;
    }

    const card = state.detailData || {};
    const displayName = card.name || target.name || target.filename;
    const thumbUrl =
      target.scope === 'vaulted'
        ? `${PLUGIN_BASE}/thumbnail?file=${encodeURIComponent(target.filename)}`
        : adapter?.getExternalThumbnailUrl
          ? adapter.getExternalThumbnailUrl(target.filename)
          : `/thumbnail?type=avatar&file=${encodeURIComponent(target.filename)}`;

    const metaParts = [target.filename];
    const sizeText = formatFileSize(card.sizeBytes);
    if (sizeText) metaParts.push(sizeText);
    metaParts.push(target.scope === 'vaulted' ? '仓库中' : '外部活跃');

    const heroMetaChildren = [
      createEl('h4', { className: 'st-vault-detail-name', text: displayName }),
      createEl('div', {
        className: 'st-vault-detail-sub',
        text: metaParts.join(' · '),
      }),
    ];
    if (card.creator) {
      heroMetaChildren.push(
        createEl('div', {
          className: 'st-vault-detail-sub',
          text: `作者：${card.creator}`,
        }),
      );
    }

    const container = createEl('div', { className: 'st-vault-detail' }, [
      createEl('div', { className: 'st-vault-detail-hero' }, [
        renderThumbnail(thumbUrl, displayName, 'st-vault-detail-thumb'),
        createEl('div', { className: 'st-vault-detail-meta' }, heroMetaChildren),
      ]),
    ]);

    if (Array.isArray(card.linkedWorlds) && card.linkedWorlds.length > 0) {
      container.appendChild(
        createEl('div', { className: 'st-vault-detail-section' }, [
          createEl('div', { className: 'st-vault-detail-label', text: '关联世界书' }),
          createEl('div', {
            className: 'st-vault-detail-sub',
            text: card.linkedWorlds.join(' · '),
          }),
        ]),
      );
    }

    container.appendChild(
      createEl('div', { className: 'st-vault-detail-section' }, [
        createEl('div', { className: 'st-vault-detail-label', text: '角色描述' }),
        createEl('div', {
          className: 'st-vault-detail-text',
          text: card.description || '该角色卡暂未填写描述内容。',
        }),
      ]),
    );

    const optionalSections = [
      { label: '性格设定', text: card.personality },
      { label: '场景背景', text: card.scenario },
      { label: '开场白', text: card.firstMessage },
      { label: '作者备注', text: card.creatorNotes },
    ];
    for (const sec of optionalSections) {
      if (!sec.text) continue;
      container.appendChild(
        createEl('details', { className: 'st-vault-detail-disclosure' }, [
          createEl('summary', { text: sec.label }),
          createEl('div', {
            className: 'st-vault-detail-disclosure-body',
            text: sec.text,
          }),
        ]),
      );
    }

    if (Array.isArray(card.tags) && card.tags.length > 0) {
      container.appendChild(
        createEl('div', { className: 'st-vault-detail-section' }, [
          createEl('div', { className: 'st-vault-detail-label', text: '卡内标签' }),
          createEl('div', {
            className: 'st-vault-detail-sub',
            text: card.tags.join(' · '),
          }),
        ]),
      );
    }

    bodyEl.appendChild(container);
  }

  let shellRefs = null;
  const listScrollTop = { external: 0, vaulted: 0 };
  let pendingListScrollRestore = false;
  let pendingListScrollReset = false;

  function saveCurrentListScroll() {
    if (shellRefs?.view === 'list' && shellRefs.bodyEl) {
      listScrollTop[state.activeTab] = shellRefs.bodyEl.scrollTop;
    }
  }

  async function renderModal() {
    if (!modalBackdrop) return;
    const adapter = await getAdapter();
    if (!modalBackdrop) return;

    const titleText =
      state.view === 'confirm-vault'
        ? '确认入仓'
        : state.view === 'resolve-conflict'
          ? '解决重名冲突'
          : state.view === 'card-detail'
            ? '角色描述预览'
            : 'ST Vault 仓库管理';

    const extCount =
      (state.data.external.characters?.length || 0) +
      (state.data.external.worlds?.length || 0);
    const vaultCount =
      (state.data.vaulted.characters?.length || 0) +
      (state.data.vaulted.worlds?.length || 0);

    // Build reusable shell once per modal open, or rebuild when view switches
    const needsShellRebuild = !shellRefs || shellRefs.view !== state.view;

    if (needsShellRebuild) {
      modalBackdrop.innerHTML = '';
      const grabHandle = createEl('div', {
        className: 'st-vault-grab-handle',
        attrs: { 'aria-hidden': 'true' },
      });

      const headerLeftChildren = [];
      if (state.view === 'card-detail') {
        headerLeftChildren.push(
          createEl(
            'button',
            {
              className: 'st-vault-icon-btn',
              attrs: { type: 'button', 'aria-label': '返回列表' },
              on: {
                click: () => {
                  state.view = 'list';
                  state.detailError = '';
                  renderModal();
                },
              },
            },
            [createArrowLeftSvg()],
          ),
        );
      }
      const titleEl = createEl('h3', { className: 'st-vault-title', text: titleText });
      headerLeftChildren.push(titleEl);

      const header = createEl('div', { className: 'st-vault-header' }, [
        createEl('div', { className: 'st-vault-header-left' }, headerLeftChildren),
        createEl('button', {
          className: 'st-vault-close-btn',
          text: '×',
          attrs: { type: 'button', 'aria-label': '关闭仓库管理' },
          on: { click: closeVaultModal },
        }),
      ]);

      const modalChildren = [grabHandle, header];
      let extTabBtn = null;
      let vaultTabBtn = null;
      let searchInput = null;
      let searchClearBtn = null;

      if (state.view === 'list') {
        extTabBtn = createEl('button', {
          className: `st-vault-tab${state.activeTab === 'external' ? ' is-active' : ''}`,
          text: `外部（可收纳 · ${extCount}）`,
          attrs: {
            type: 'button',
            role: 'tab',
            'aria-selected': state.activeTab === 'external' ? 'true' : 'false',
          },
          on: {
            click: () => {
              if (state.activeTab !== 'external') {
                saveCurrentListScroll();
                state.activeTab = 'external';
                pendingListScrollRestore = true;
                renderModal();
              }
            },
          },
        });
        vaultTabBtn = createEl('button', {
          className: `st-vault-tab${state.activeTab === 'vaulted' ? ' is-active' : ''}`,
          text: `仓库中（已收纳 · ${vaultCount}）`,
          attrs: {
            type: 'button',
            role: 'tab',
            'aria-selected': state.activeTab === 'vaulted' ? 'true' : 'false',
          },
          on: {
            click: () => {
              if (state.activeTab !== 'vaulted') {
                saveCurrentListScroll();
                state.activeTab = 'vaulted';
                pendingListScrollRestore = true;
                renderModal();
              }
            },
          },
        });

        modalChildren.push(
          createEl(
            'div',
            { className: 'st-vault-tabs', attrs: { role: 'tablist' } },
            [extTabBtn, vaultTabBtn],
          ),
        );

        searchInput = createEl('input', {
          className: 'st-vault-search-input',
          attrs: {
            type: 'search',
            placeholder: '按名称搜索角色卡或世界书...',
            'data-st-vault-search': 'true',
            'aria-label': '按名称搜索角色卡或世界书',
            enterkeyhint: 'search',
          },
          on: {
            input: (e) => {
              state.searchQuery = e.target.value;
              listScrollTop[state.activeTab] = 0;
              pendingListScrollReset = true;
              renderModal();
            },
          },
        });
        searchInput.value = state.searchQuery;

        searchClearBtn = createEl('button', {
          className: 'st-vault-search-clear',
          text: '×',
          attrs: {
            type: 'button',
            'aria-label': '清空搜索',
            style: state.searchQuery ? '' : 'display: none;',
          },
          on: {
            click: () => {
              state.searchQuery = '';
              listScrollTop[state.activeTab] = 0;
              pendingListScrollReset = true;
              if (searchInput) searchInput.value = '';
              renderModal();
              searchInput?.focus();
            },
          },
        });

        modalChildren.push(
          createEl('div', { className: 'st-vault-search-wrap' }, [
            searchInput,
            searchClearBtn,
          ]),
        );
      }

      const bodyEl = createEl('div', { className: 'st-vault-body' });
      const footerEl = createEl('div', { className: 'st-vault-footer' });
      modalChildren.push(bodyEl, footerEl);

      const dialog = createEl(
        'div',
        {
          className: 'st-vault-modal',
          attrs: {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': titleText,
          },
          on: {
            click: (e) => e.stopPropagation(),
          },
        },
        modalChildren,
      );

      modalBackdrop.appendChild(dialog);
      shellRefs = {
        view: state.view,
        extTabBtn,
        vaultTabBtn,
        searchInput,
        searchClearBtn,
        bodyEl,
        footerEl,
      };
    }

    // Update tab labels & active classes in-place
    if (state.view === 'list' && shellRefs) {
      if (shellRefs.extTabBtn) {
        shellRefs.extTabBtn.textContent = `外部（可收纳 · ${extCount}）`;
        shellRefs.extTabBtn.className = `st-vault-tab${state.activeTab === 'external' ? ' is-active' : ''}`;
        shellRefs.extTabBtn.setAttribute(
          'aria-selected',
          state.activeTab === 'external' ? 'true' : 'false',
        );
      }
      if (shellRefs.vaultTabBtn) {
        shellRefs.vaultTabBtn.textContent = `仓库中（已收纳 · ${vaultCount}）`;
        shellRefs.vaultTabBtn.className = `st-vault-tab${state.activeTab === 'vaulted' ? ' is-active' : ''}`;
        shellRefs.vaultTabBtn.setAttribute(
          'aria-selected',
          state.activeTab === 'vaulted' ? 'true' : 'false',
        );
      }
      if (shellRefs.searchClearBtn) {
        shellRefs.searchClearBtn.style.display = state.searchQuery ? 'inline-flex' : 'none';
      }
    }

    // Update body while preserving scroll position for list views
    const bodyEl = shellRefs.bodyEl;
    const isListView = state.view === 'list';
    const inPlaceScrollTop = !needsShellRebuild && isListView ? bodyEl.scrollTop : 0;
    bodyEl.innerHTML = '';
    if (state.error) {
      bodyEl.appendChild(createEl('div', { className: 'st-vault-error', text: state.error }));
    }
    if (state.loading) {
      bodyEl.appendChild(createEl('div', { className: 'st-vault-empty', text: '正在读取列表...' }));
    } else if (state.view === 'card-detail') {
      renderCardDetailBody(bodyEl, adapter);
      if (needsShellRebuild) bodyEl.scrollTop = 0;
    } else if (state.view === 'confirm-vault') {
      renderConfirmVaultBody(bodyEl);
      if (needsShellRebuild) bodyEl.scrollTop = 0;
    } else if (state.view === 'resolve-conflict') {
      renderConflictBody(bodyEl);
      if (needsShellRebuild) bodyEl.scrollTop = 0;
    } else {
      renderListBody(bodyEl, adapter);
      if (pendingListScrollReset) {
        pendingListScrollReset = false;
        pendingListScrollRestore = false;
        bodyEl.scrollTop = 0;
      } else if (needsShellRebuild || pendingListScrollRestore) {
        pendingListScrollRestore = false;
        const targetScroll = listScrollTop[state.activeTab] || 0;
        bodyEl.scrollTop = targetScroll;
        requestAnimationFrame(() => {
          if (shellRefs?.view === 'list' && shellRefs.bodyEl === bodyEl) {
            bodyEl.scrollTop = targetScroll;
          }
        });
      } else {
        bodyEl.scrollTop = inPlaceScrollTop;
        listScrollTop[state.activeTab] = inPlaceScrollTop;
      }
    }

    // Update footer
    const footer = shellRefs.footerEl;
    footer.innerHTML = '';
    if (state.view === 'card-detail') {
      const target = state.detailTarget;
      const isExternal = target?.scope === 'external';
      footer.appendChild(
        createEl('div', { className: 'st-vault-footer-info' }, [
          createEl('button', {
            className: 'st-vault-btn',
            text: '返回列表',
            attrs: { type: 'button' },
            on: {
              click: () => {
                state.view = 'list';
                state.detailError = '';
                renderModal();
              },
            },
          }),
        ]),
      );
      if (target && !state.detailLoading && !state.detailError) {
        footer.appendChild(
          createEl('div', { className: 'st-vault-footer-actions' }, [
            createEl('button', {
              className: 'st-vault-btn st-vault-btn-primary',
              text: isExternal ? '收纳此卡' : '取出此卡',
              attrs: { type: 'button', disabled: state.submitting ? 'true' : null },
              on: {
                click: () => {
                  if (isExternal) {
                    state.activeTab = 'external';
                    state.selectedExternalChars.clear();
                    state.selectedExternalWorlds.clear();
                    state.selectedExternalChars.add(target.filename);
                    startInspectVault();
                  } else {
                    state.activeTab = 'vaulted';
                    executeUnvaultRequest({
                      characters: [target.filename],
                      worlds: [],
                      includeLinkedWorlds: true,
                    });
                  }
                },
              },
            }),
          ]),
        );
      }
    } else if (state.view === 'confirm-vault') {
      footer.appendChild(createEl('div', { className: 'st-vault-footer-info' }));
      footer.appendChild(
        createEl('div', { className: 'st-vault-footer-actions' }, [
          createEl('button', {
            className: 'st-vault-btn',
            text: '返回',
            attrs: { type: 'button', disabled: state.submitting ? 'true' : null },
            on: {
              click: () => {
                state.view = 'list';
                state.error = '';
                renderModal();
              },
            },
          }),
          createEl('button', {
            className: 'st-vault-btn st-vault-btn-primary',
            text: state.submitting ? '入仓中...' : '确认入仓',
            attrs: { type: 'button', disabled: state.submitting ? 'true' : null },
            on: { click: confirmVaultExecute },
          }),
        ]),
      );
    } else if (state.view === 'resolve-conflict') {
      footer.appendChild(createEl('div', { className: 'st-vault-footer-info' }));
      footer.appendChild(
        createEl('div', { className: 'st-vault-footer-actions' }, [
          createEl('button', {
            className: 'st-vault-btn',
            text: '取消',
            attrs: { type: 'button', disabled: state.submitting ? 'true' : null },
            on: {
              click: () => {
                state.view = 'list';
                state.conflicts = [];
                state.error = '';
                renderModal();
              },
            },
          }),
          createEl('button', {
            className: 'st-vault-btn st-vault-btn-primary',
            text: state.submitting ? '取出中...' : '继续取出',
            attrs: { type: 'button', disabled: state.submitting ? 'true' : null },
            on: {
              click: () => {
                const nextPayload = {
                  ...(state.pendingUnvaultPayload || {}),
                  resolutions: state.conflictResolutions,
                };
                executeUnvaultRequest(nextPayload);
              },
            },
          }),
        ]),
      );
    } else {
      const selectedCount =
        state.activeTab === 'external'
          ? state.selectedExternalChars.size + state.selectedExternalWorlds.size
          : state.selectedVaultedChars.size + state.selectedVaultedWorlds.size;

      const infoNodes = [
        createEl('span', { text: `已选 ${selectedCount} 项` }),
      ];
      if (selectedCount > 0) {
        infoNodes.push(
          createEl('button', {
            className: 'st-vault-link-btn',
            text: '清空',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (state.activeTab === 'external') {
                  state.selectedExternalChars.clear();
                  state.selectedExternalWorlds.clear();
                } else {
                  state.selectedVaultedChars.clear();
                  state.selectedVaultedWorlds.clear();
                }
                renderModal();
              },
            },
          }),
        );
      }

      footer.appendChild(createEl('div', { className: 'st-vault-footer-info' }, infoNodes));

      const primaryLabel =
        state.activeTab === 'external'
          ? state.submitting
            ? '检查中...'
            : '收纳选中项'
          : state.submitting
            ? '取出中...'
            : '取出选中项';

      footer.appendChild(
        createEl('div', { className: 'st-vault-footer-actions' }, [
          createEl('button', {
            className: 'st-vault-btn st-vault-btn-primary',
            text: primaryLabel,
            attrs: {
              type: 'button',
              disabled: selectedCount === 0 || state.submitting ? 'true' : null,
            },
            on: {
              click: () => {
                if (state.activeTab === 'external') {
                  startInspectVault();
                } else {
                  executeUnvaultRequest({
                    characters: Array.from(state.selectedVaultedChars),
                    worlds: Array.from(state.selectedVaultedWorlds),
                    includeLinkedWorlds: true,
                  });
                }
              },
            },
          }),
        ]),
      );
    }
  }

  function handleEscapeKey(e) {
    if (e.key === 'Escape' && modalBackdrop) {
      if (state.view === 'card-detail' || state.view === 'confirm-vault') {
        state.view = 'list';
        state.error = '';
        state.detailError = '';
        renderModal();
      } else {
        closeVaultModal();
      }
    }
  }

  function openVaultModal() {
    closeVaultModal();
    shellRefs = null;
    listScrollTop.external = 0;
    listScrollTop.vaulted = 0;
    pendingListScrollRestore = false;
    pendingListScrollReset = false;
    state.view = 'list';
    state.error = '';
    state.detailError = '';
    state.searchQuery = '';
    modalBackdrop = createEl('div', {
      className: 'st-vault-backdrop',
      attrs: { 'data-st-vault-modal': 'true' },
      on: {
        click: closeVaultModal,
      },
    });
    document.body.appendChild(modalBackdrop);
    lockBodyScroll();
    document.addEventListener('keydown', handleEscapeKey);
    loadVaultData();
  }

  return {
    rootEl,
    refreshSummary,
    openVaultModal,
    closeVaultModal,
  };
}

// Auto-register when loaded inside SillyTavern 1.19.1 browser runtime
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const st = window.SillyTavern;
  if (st && typeof st.getContext === 'function') {
    const boot = () => {
      const target = document.querySelector('#extensions_settings2, #extensions_settings');
      if (target && !target.querySelector('#st_vault_settings')) {
        mountStVaultExtension();
      }
    };
    const ctx = st.getContext();
    if (ctx?.eventSource && ctx?.event_types?.APP_READY) {
      ctx.eventSource.on(ctx.event_types.APP_READY, boot);
    }
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      setTimeout(boot, 0);
    } else {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    }
  }
}
