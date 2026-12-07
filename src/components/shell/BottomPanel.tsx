import { History, Network, SquareTerminal, X, type LucideIcon } from 'lucide-react';
import { useUi, PANEL_TABS, PANEL_LABEL, type PanelTab } from '../../stores/ui';
import { useOrchestrator } from '../../stores/orchestrator';
import { OrchestratorView } from '../sidebar/OrchestratorView';
import { HistoryView } from '../sidebar/HistoryView';
import { TerminalsPane } from '../views/TerminalsPane';
import { ResizeHandle } from '../ResizeHandle';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';

/** The panel's tabs — also what ⌘K lists, so the two cannot drift. */
export const PANEL_ICON: Record<PanelTab, LucideIcon> = {
  runs: Network,
  terminals: SquareTerminal,
  history: History,
};

/**
 * The panel under the editor area (⌘⇧J): **Runs**, **Terminal** and **History**
 * on screen beside the file a task is editing, so watching a run or answering
 * Claude no longer means leaving what you were reading. It is the only place
 * the three live — every run counter and "what's running" link opens it.
 *
 * Its upper edge is a drag handle (`panelHeight`, persisted, capped at 70% of
 * the window).
 *
 * It is **always mounted** and hidden with `display` while closed: the
 * terminals' PTYs live in `TerminalsPane`, and unmounting it would kill every
 * shell and Claude session. Runs and History mount only while shown — History
 * queries the DB on mount.
 */
export function BottomPanel() {
  const open = useUi((s) => s.panelOpen);
  const tab = useUi((s) => s.panelTab);
  const openPanel = useUi((s) => s.openPanel);
  const toggle = useUi((s) => s.togglePanel);
  const terminals = useUi((s) => s.terminals.length);
  const height = useUi((s) => s.panelHeight);
  const setHeight = useUi((s) => s.setPanelHeight);
  const t = useT();
  const running = useOrchestrator(
    (s) =>
      Object.values(s.runs).filter((r) => r.status === 'running' || r.status === 'queued').length
  );

  return (
    <>
    {/* Drag the panel's upper edge to resize it; the height is remembered, and
        capped again at render because the window may have shrunk since. */}
    {open && <ResizeHandle width={height} side="top" onResize={setHeight} className="-my-0.5 rounded-full" />}
    <section
      aria-label={t('Panel', 'Panel')}
      className="shrink-0 flex-col rounded-xl ring-1 ring-ink-50/[0.07] bg-ink-950 overflow-hidden"
      style={{ display: open ? 'flex' : 'none', height: `min(${height}px, 70vh)` }}
    >
      <div role="tablist" className="flex items-center gap-1 h-9 px-2.5 shrink-0 border-b border-ink-50/[0.06]">
        {PANEL_TABS.map((id) => {
          const count = id === 'runs' ? running : id === 'terminals' ? terminals : 0;
          const Icon = PANEL_ICON[id];
          return (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => openPanel(id)}
              className={cn(
                'flex items-center gap-1.5 px-2 h-6 rounded-md text-[12px] transition',
                tab === id ? 'bg-ink-50/[0.07] text-ink-50 font-semibold' : 'text-faint hover:text-ink-50'
              )}
            >
              <Icon size={12} />
              {t(...PANEL_LABEL[id])}
              {count > 0 && <span className="tabular-nums font-normal">· {count}</span>}
            </button>
          );
        })}
        <span className="flex-1" />
        <button
          onClick={toggle}
          title={t('Close the panel (⌘⇧J)', 'Cerrar el panel (⌘⇧J)')}
          aria-label={t('Close the panel', 'Cerrar el panel')}
          className="w-6 h-6 grid place-items-center rounded-md text-faint hover:text-ink-50 hover:bg-elev"
        >
          <X size={13} />
        </button>
      </div>
      <div className="flex-1 min-h-0 relative">
        {open && tab === 'runs' && (
          <div className="absolute inset-0 overflow-auto">
            <OrchestratorView />
          </div>
        )}
        {/* Kept mounted whatever the tab — and whether or not the panel is open. */}
        <div className="absolute inset-0" style={{ display: tab === 'terminals' ? 'block' : 'none' }}>
          <TerminalsPane />
        </div>
        {open && tab === 'history' && (
          <div className="absolute inset-0 overflow-auto">
            <HistoryView />
          </div>
        )}
      </div>
    </section>
    </>
  );
}
