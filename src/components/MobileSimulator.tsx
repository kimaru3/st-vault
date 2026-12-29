import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Puzzle, Users } from 'lucide-react';
import { mountStVaultExtension } from '../../frontend-extension/index.js';
import '../../frontend-extension/style.css';
import type { DemoSnapshot, WorldInfoState } from '../types/demo';

interface MobileSimulatorProps {
  snapshot: DemoSnapshot | null;
  onStateChange: () => Promise<void>;
}

type StTab = 'extensions' | 'characters' | 'worlds';

export function MobileSimulator({ snapshot, onStateChange }: MobileSimulatorProps) {
  const [activeTab, setActiveTab] = useState<StTab>('extensions');
  const [turboOpen, setTurboOpen] = useState(false);
  const [bgKeeperOpen, setBgKeeperOpen] = useState(false);
  const worldInfoRef = useRef<WorldInfoState>({ charLore: [], globalSelect: [] });
  const mountedRef = useRef<{ refreshSummary: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (snapshot?.worldInfo) {
      worldInfoRef.current = {
        charLore: snapshot.worldInfo.charLore.map((item) => ({
          name: item.name,
          extraBooks: [...item.extraBooks],
        })),
        globalSelect: [...snapshot.worldInfo.globalSelect],
      };
    }
  }, [snapshot]);

  useEffect(() => {
    const instance = mountStVaultExtension({
      containerSelector: '#extensions_settings2',
      handleDrawerToggle: true,
      adapter: {
        getHeaders: () => ({ 'Content-Type': 'application/json' }),
        getWorldInfo: () => worldInfoRef.current,
        saveSettingsDebounced: () => {
          fetch('/api/demo/save-worldinfo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ worldInfo: worldInfoRef.current }),
          }).catch(() => {});
        },
        refreshLists: async () => {
          await onStateChange();
        },
        getExternalThumbnailUrl: (filename: string) =>
          `/thumbnail?type=avatar&file=${encodeURIComponent(filename)}`,
      },
    });
    mountedRef.current = instance;

    return () => {
      const existing = document.querySelector('#extensions_settings2 #st_vault_settings');
      if (existing) existing.remove();
      mountedRef.current = null;
    };
  }, [onStateChange]);

  // Only refresh drawer summary when snapshot changes while the drawer is already expanded
  useEffect(() => {
    const content = document.querySelector<HTMLElement>(
      '#st_vault_settings .inline-drawer-content',
    );
    if (content && window.getComputedStyle(content).display !== 'none') {
      mountedRef.current?.refreshSummary();
    }
  }, [snapshot?.vaultCharacters.length, snapshot?.vaultWorlds.length]);

  const activeCharCount = snapshot?.characters.length ?? 0;
  const activeWorldCount = snapshot?.worlds.length ?? 0;

  return (
    <div className="st-sim-shell w-full md:w-[396px] shrink-0 rounded-2xl border border-slate-800 overflow-hidden shadow-lg flex flex-col min-h-[640px]">
      {/* Simulated Android Chrome + SillyTavern Top Strip */}
      <div className="px-4 py-2.5 bg-[#0e1015] border-b border-white/10 flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono">localhost:8000</span>
        <span>SillyTavern 1.19.1</span>
      </div>

      {/* SillyTavern Primary Navigation Icons */}
      <nav
        aria-label="SillyTavern 模拟顶栏"
        className="grid grid-cols-3 border-b border-white/10 bg-[#181b22]"
      >
        <button
          type="button"
          onClick={() => setActiveTab('characters')}
          className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'characters'
              ? 'text-[#d6a45b] bg-white/5 border-b-2 border-[#d6a45b]'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span className="tabular-nums">角色 ({activeCharCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('worlds')}
          className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'worlds'
              ? 'text-[#d6a45b] bg-white/5 border-b-2 border-[#d6a45b]'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          <span className="tabular-nums">世界书 ({activeWorldCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('extensions')}
          className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'extensions'
              ? 'text-[#d6a45b] bg-white/5 border-b-2 border-[#d6a45b]'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <Puzzle className="w-4 h-4" aria-hidden="true" />
          <span>扩展程序</span>
        </button>
      </nav>

      {/* Main Simulated Panel Content */}
      <div className="flex-1 p-3.5 overflow-y-auto">
        <div
          id="extensions_settings2"
          className={activeTab === 'extensions' ? 'block space-y-0.5' : 'hidden'}
        >
          <div className="text-xs text-slate-400 pb-2 px-1">
            扩展设置（#extensions_settings2）
          </div>

          {/* Native Sibling Extension Drawers for Visual Fidelity Check */}
          <div className="extension_settings">
            <div className="inline-drawer">
              <button
                type="button"
                aria-expanded={turboOpen}
                onClick={() => setTurboOpen((v) => !v)}
                className="inline-drawer-header w-full text-left bg-transparent border-0"
              >
                <b>st-turbo-lite</b>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${turboOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {turboOpen && (
                <div className="inline-drawer-content text-xs text-slate-400">
                  已启用轻量化渲染加速（兼容无冲突）。
                </div>
              )}
            </div>
          </div>

          <div className="extension_settings">
            <div className="inline-drawer">
              <button
                type="button"
                aria-expanded={bgKeeperOpen}
                onClick={() => setBgKeeperOpen((v) => !v)}
                className="inline-drawer-header w-full text-left bg-transparent border-0"
              >
                <b>bgkeeper</b>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${bgKeeperOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {bgKeeperOpen && (
                <div className="inline-drawer-content text-xs text-slate-400">
                  背景锁定已运行（未修改原生请求）。
                </div>
              )}
            </div>
          </div>

          {/* Real st-vault frontend-extension mounts right here */}
        </div>

        {activeTab === 'characters' && (
          <div className="space-y-2.5" data-testid="st-active-characters">
            <div className="text-xs text-slate-400 px-1">
              酒馆当前可见角色卡（实时同步）
            </div>
            {snapshot?.characters.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                当前无外部可见角色卡
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {snapshot?.characters.map((filename) => (
                  <div
                    key={filename}
                    className="rounded-lg border border-white/10 bg-white/5 p-2 flex items-center gap-2.5"
                  >
                    <img
                      src={`/thumbnail?type=avatar&file=${encodeURIComponent(filename)}`}
                      alt={filename}
                      loading="lazy"
                      className="w-10 h-10 rounded-md object-cover shrink-0 bg-black/40"
                    />
                    <span className="text-xs font-medium text-slate-100 truncate">
                      {filename.replace(/\.png$/i, '')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'worlds' && (
          <div className="space-y-2" data-testid="st-active-worlds">
            <div className="text-xs text-slate-400 px-1">
              酒馆当前可见世界书（实时同步）
            </div>
            {snapshot?.worlds.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                当前无外部可见世界书
              </div>
            ) : (
              <div className="space-y-1.5">
                {snapshot?.worlds.map((filename) => {
                  const key = filename.replace(/\.json$/i, '');
                  const isGlobal = snapshot.worldInfo.globalSelect.includes(key);
                  return (
                    <div
                      key={filename}
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-100 truncate">
                        {key}
                      </span>
                      {isGlobal && (
                        <span className="text-[11px] text-[#d6a45b] shrink-0">
                          全局启用
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
