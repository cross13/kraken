import { GitBranch, PanelBottom } from 'lucide-react';
import { useUi, SURFACE_LABEL } from '../../stores/ui';
import { useT } from '../../lib/i18n';
import { useGit, useChangeCount } from '../../stores/git';
import { useOrchestrator } from '../../stores/orchestrator';
import { useWorkspace, useIsMultiRepo } from '../../stores/workspace';
import { cn } from '../../lib/cn';

/**
 * The bottom edge: where you are in git, how much is uncommitted, what is
 * running, and what the editor area is showing. Every item is also the way to
 * the thing it names — the branch (the only branch control in the shell) opens
 * the Repository panel, the change count opens Changes, the run count the panel.
 */
export function StatusBar() {
  const branch = useGit((s) => s.branch);
  // In a workspace of several repositories the branch is the active one's, and
  // says so; the change count is everything uncommitted, wherever it is.
  const multi = useIsMultiRepo();
  const activeRepo = useGit((s) => s.activeRepoId);
  const changed = useChangeCount();
  const openSide = useUi((s) => s.openSide);
  const openOverlay = useUi((s) => s.openOverlay);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const specs = useWorkspace((s) => s.specs);
  const t = useT();
  const panelOpen = useUi((s) => s.panelOpen);
  const togglePanel = useUi((s) => s.togglePanel);
  const tabs = useUi((s) => s.tabs);
  const activeTabId = useUi((s) => s.activeTabId);
  const surface = useUi((s) => s.surface);
  const root = useWorkspace((s) => s.root);
  const running = useOrchestrator(
    (s) =>
      Object.values(s.runs).filter((r) => r.status === 'running' || r.status === 'queued').length
  );

  const tab = tabs.find((t) => t.id === activeTabId);
  const where = tab
    ? tab.kind === 'diff'
      ? `${tab.repo ? `${tab.repo}/` : ''}${tab.path} ↔ HEAD`
      : root && tab.path.startsWith(`${root}/`)
        ? tab.path.slice(root.length + 1)
        : tab.path
    : surface === 'spec'
      ? `${t(...SURFACE_LABEL.spec)} · ${specs.find((s) => s.id === activeSpecId)?.name ?? ''}`
      : t(...SURFACE_LABEL[surface]);

  const openChanges = () => openSide('changes');

  return (
    <footer className="k-chrome flex items-center gap-4 h-7 px-3.5 shrink-0 text-[11.5px] text-faint">
      {branch && (
        <button
          onClick={() => openOverlay({ kind: 'repo' })}
          title={t(
            `Branch ${branch} — open Repository (branch, commit, pull requests)`,
            `Branch ${branch} — abrir Repositorio (branch, commit, pull requests)`
          )}
          className="flex items-center gap-1.5 font-mono hover:text-ink-50 max-w-[240px]"
        >
          <GitBranch size={12} className="shrink-0" />
          <span className="truncate">{multi ? `${activeRepo} · ${branch}` : branch}</span>
        </button>
      )}
      {branch && (
        <button
          onClick={openChanges}
          title={t('Open Changes in the side bar', 'Abrir Changes en el panel lateral')}
          className="hover:text-ink-50 tabular-nums"
        >
          {changed === 0
            ? t('No uncommitted changes', 'Sin cambios sin commitear')
            : t(
                `${changed} uncommitted ${changed === 1 ? 'change' : 'changes'}`,
                `${changed} ${changed === 1 ? 'cambio' : 'cambios'} sin commitear`
              )}
        </button>
      )}
      <span className="flex-1" />
      <span className="font-mono truncate max-w-[40vw]" title={tab?.path}>
        {where}
      </span>
      <button
        onClick={togglePanel}
        title={t('Show or hide the panel — Runs, Terminal, History (⌘⇧J)', 'Mostrar u ocultar el panel — Runs, Terminal, Historial (⌘⇧J)')}
        aria-pressed={panelOpen}
        className={cn('flex items-center gap-1.5 hover:text-ink-50', (panelOpen || running > 0) && 'text-ink-50')}
      >
        {running > 0 ? (
          <span className="w-[7px] h-[7px] rounded-full bg-accent animate-pulse-dot" />
        ) : (
          <PanelBottom size={12} />
        )}
        <span className="tabular-nums">{running > 0 ? `${running} ${t('running', 'corriendo')}` : t('Panel', 'Panel')}</span>
      </button>
    </footer>
  );
}
