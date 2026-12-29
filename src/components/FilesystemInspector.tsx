import { AlertTriangle, FolderTree, RefreshCw, ShieldCheck } from 'lucide-react';
import type { DemoSnapshot } from '../types/demo';

interface FilesystemInspectorProps {
  snapshot: DemoSnapshot | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onCreateConflict: () => Promise<void>;
}

export function FilesystemInspector({
  snapshot,
  busy,
  onRefresh,
  onCreateConflict,
}: FilesystemInspectorProps) {
  if (!snapshot) {
    return (
      <div className="flex-1 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        正在读取沙箱目录状态...
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-5">
      {/* Top Action Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            实时沙箱文件系统与状态检验
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-mono truncate max-w-md">
            userDirectories.root: {snapshot.userRoot}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCreateConflict}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-medium hover:bg-amber-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>注入同名冲突 (Vesper.png)</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>刷新目录树</span>
          </button>
        </div>
      </div>

      {/* Directory Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>外部活跃目录</span>
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {snapshot.characters.length} 卡 · {snapshot.worlds.length} 书
            </span>
          </div>

          <div className="mt-3 space-y-3 text-xs">
            <div>
              <div className="font-mono text-slate-500 mb-1.5">characters/</div>
              {snapshot.characters.length === 0 ? (
                <div className="text-slate-400 italic">（空）</div>
              ) : (
                <ul className="space-y-1 font-mono text-slate-800">
                  {snapshot.characters.map((f) => (
                    <li key={f} className="truncate">
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="font-mono text-slate-500 mb-1.5">worlds/</div>
              {snapshot.worlds.length === 0 ? (
                <div className="text-slate-400 italic">（空）</div>
              ) : (
                <ul className="space-y-1 font-mono text-slate-800">
                  {snapshot.worlds.map((f) => (
                    <li key={f} className="truncate">
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>冷仓库隔离目录 (.st-vault/)</span>
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {snapshot.vaultCharacters.length} 卡 · {snapshot.vaultWorlds.length} 书
            </span>
          </div>

          <div className="mt-3 space-y-3 text-xs">
            <div>
              <div className="font-mono text-slate-500 mb-1.5">.st-vault/characters/</div>
              {snapshot.vaultCharacters.length === 0 ? (
                <div className="text-slate-400 italic">（空）</div>
              ) : (
                <ul className="space-y-1 font-mono text-slate-800">
                  {snapshot.vaultCharacters.map((f) => (
                    <li key={f} className="truncate">
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="font-mono text-slate-500 mb-1.5">.st-vault/worlds/</div>
              {snapshot.vaultWorlds.length === 0 ? (
                <div className="text-slate-400 italic">（空）</div>
              ) : (
                <ul className="space-y-1 font-mono text-slate-800">
                  {snapshot.vaultWorlds.map((f) => (
                    <li key={f} className="truncate">
                      {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* charLore & chats integrity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-100">
            world_info.charLore 与全局状态
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="text-slate-600">
              全局启用 (globalSelect)：
              <span className="font-mono text-slate-900">
                {snapshot.worldInfo.globalSelect.length > 0
                  ? snapshot.worldInfo.globalSelect.join(', ')
                  : '无'}
              </span>
            </div>
            <div className="font-mono text-slate-700 bg-slate-50 rounded-lg p-2.5 overflow-x-auto">
              <pre className="m-0 leading-relaxed">
                {JSON.stringify(snapshot.worldInfo.charLore, null, 2)}
              </pre>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              chats/ 聊天记录保护区
            </h3>
            <span className="text-xs text-emerald-700 font-medium">
              只读隔离 · 绝不移动
            </span>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs font-mono text-slate-700">
            {snapshot.chats.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="mt-3 pt-2 border-t border-slate-100 text-xs text-slate-500">
            群聊配置：{snapshot.groups.join(', ')}
          </div>
        </section>
      </div>
    </div>
  );
}
