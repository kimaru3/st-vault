import { useCallback, useEffect, useState } from 'react';
import { ArchitectureView } from './components/ArchitectureView';
import { FilesystemInspector } from './components/FilesystemInspector';
import { MobileSimulator } from './components/MobileSimulator';
import type { DemoSnapshot } from './types/demo';

type WorkbenchView = 'simulator' | 'structure' | 'deploy';

export default function App() {
  const [view, setView] = useState<WorkbenchView>('simulator');
  const [snapshot, setSnapshot] = useState<DemoSnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchDemoState = useCallback(async () => {
    try {
      const res = await fetch('/api/demo/state');
      const data = await res.json();
      if (data?.ok) {
        setSnapshot(data);
      }
    } catch {
      // Keep previous snapshot if transient error occurs
    }
  }, []);

  useEffect(() => {
    fetchDemoState();
  }, [fetchDemoState]);

  async function handleResetDemo() {
    setBusy(true);
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST' });
      const data = await res.json();
      if (data?.ok) {
        setSnapshot(data);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateConflict() {
    setBusy(true);
    try {
      const res = await fetch('/api/demo/create-conflict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: 'Vesper.png' }),
      });
      const data = await res.json();
      if (data?.ok) {
        setSnapshot(data);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-8 shrink-0">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setView('simulator');
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          st-vault
        </a>

        <nav
          aria-label="主导航"
          className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => setView('simulator')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
              view === 'simulator'
                ? 'text-slate-900 border-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            测试台
          </button>
          <button
            type="button"
            onClick={() => setView('structure')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
              view === 'structure'
                ? 'text-slate-900 border-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            结构机制
          </button>
          <button
            type="button"
            onClick={() => setView('deploy')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
              view === 'deploy'
                ? 'text-slate-900 border-slate-900'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            部署指南
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleResetDemo}
            className="min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            重置演示
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
        {view === 'simulator' ? (
          <div className="flex flex-col md:flex-row items-start gap-6">
            <MobileSimulator snapshot={snapshot} onStateChange={fetchDemoState} />
            <FilesystemInspector
              snapshot={snapshot}
              busy={busy}
              onRefresh={fetchDemoState}
              onCreateConflict={handleCreateConflict}
            />
          </div>
        ) : (
          <ArchitectureView mode={view === 'structure' ? 'structure' : 'deploy'} />
        )}
      </main>
    </div>
  );
}
