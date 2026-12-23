import { X } from 'lucide-react';
import { useUi, type EditorTab } from '../../stores/ui';
import { useWorkspace } from '../../stores/workspace';
import { useGit, statusLetter } from '../../stores/git';
import { IMPLICIT_REPO_ID, repoForPath } from '../../../electron/shared/repos';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';

const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/**
 * The editor area's tab strip. The pinned first tab is the **surface**: Home /
 * Activity / Library / Learn, or — while a spec is the surface — that spec,
 * under its own name. It cannot be closed, only switched to. The rest are files
 * and diffs. A spec's documents are *not* tabs here: they are steps of the spec
 * (Requirements · Clarify · Plan · Build · Ship) and the spec's own header is
 * the one place that switches between them. The strip is hidden when there is
 * nothing to switch between — a lone "Home" tab would be chrome.
 */
export function EditorTabs() {
  const tabs = useUi((s) => s.tabs);
  const activeTabId = useUi((s) => s.activeTabId);
  const setActiveTab = useUi((s) => s.setActiveTab);
  const closeTab = useUi((s) => s.closeTab);
  const closeAllTabs = useUi((s) => s.closeAllTabs);
  const surface = useUi((s) => s.surface);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const specs = useWorkspace((s) => s.specs);
  const gitRepos = useGit((s) => s.repos);
  const wsRepos = useWorkspace((s) => s.repos);

  const spec = surface === 'spec' ? specs.find((s) => s.id === activeSpecId) : null;
  const t = useT();

  if (tabs.length === 0) return null;

  const surfaceLabel = spec
    ? spec.name || spec.id
    : {
        home: t('Home', 'Inicio'),
        spec: 'Spec',
        activity: t('Activity', 'Actividad'),
        library: t('Library', 'Librería'),
        learn: t('Learn', 'Aprender'),
        settings: t('Settings', 'Ajustes'),
      }[surface];
  const pinned = (active: boolean) =>
    cn(
      'shrink-0 max-w-[220px] px-3.5 border-r border-ink-50/[0.06] truncate transition',
      active
        ? 'bg-ink-950 text-ink-50 font-medium shadow-[inset_0_2px_0_rgb(var(--ink-50))]'
        : 'text-faint hover:text-ink-100'
    );

  const statusOf = (t: EditorTab) => {
    // A diff tab names its repository; a file tab is looked up by where it sits.
    const hit =
      t.kind === 'diff'
        ? { id: t.repo ?? IMPLICIT_REPO_ID, rel: t.path }
        : (() => {
            const h = repoForPath(wsRepos, t.path);
            return h ? { id: h.repo.id, rel: h.rel } : null;
          })();
    const f = hit ? gitRepos[hit.id]?.files.find((c) => c.path === hit.rel) : undefined;
    return f ? statusLetter(f) : null;
  };

  return (
    <div
      role="tablist"
      aria-label={t('Open editors', 'Editores abiertos')}
      className="flex items-stretch h-9 shrink-0 bg-ink-900 border-b border-ink-50/[0.06] overflow-x-auto"
    >
      <button
        role="tab"
        aria-selected={activeTabId === null}
        onClick={() => setActiveTab(null)}
        title={spec ? spec.id : surfaceLabel}
        className={cn(pinned(activeTabId === null), 'text-[12.5px]')}
      >
        {surfaceLabel}
      </button>

      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const letter = statusOf(tab);
        return (
          <div
            key={tab.id}
            className={cn(
              'group shrink-0 flex items-center border-r border-ink-50/[0.06] transition',
              active ? 'bg-ink-950 shadow-[inset_0_2px_0_rgb(var(--ink-50))]' : 'hover:bg-ink-50/[0.03]'
            )}
          >
            <button
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              // Middle-click closes, as in every editor.
              onAuxClick={(e) => {
                if (e.button === 1) closeTab(tab.id);
              }}
              title={tab.kind === 'diff' ? `${tab.repo ? `${tab.repo}/` : ''}${tab.path} — ${t('diff against HEAD', 'diff contra HEAD')}` : tab.path}
              className={cn(
                'h-full pl-3.5 pr-1 flex items-center gap-2 font-mono text-[12px] max-w-[260px]',
                active ? 'text-ink-50 font-medium' : 'text-faint group-hover:text-ink-100'
              )}
            >
              <span className="truncate">
                {base(tab.path)}
                {tab.kind === 'diff' && <span className="text-faint font-normal"> ↔ HEAD</span>}
              </span>
              {letter && (
                <span
                  className="font-semibold"
                  style={
                    letter === 'A'
                      ? { color: 'var(--diff-add-text)' }
                      : letter === 'D'
                        ? { color: 'var(--diff-del-text)' }
                        : undefined
                  }
                >
                  {letter}
                </span>
              )}
            </button>
            <button
              onClick={() => closeTab(tab.id)}
              title={t('Close', 'Cerrar')}
              aria-label={`${t('Close', 'Cerrar')} ${base(tab.path)}`}
              className={cn(
                'mr-1.5 w-5 h-5 grid place-items-center rounded text-faint hover:text-ink-50 hover:bg-elev',
                !active && 'opacity-0 group-hover:opacity-100 focus:opacity-100'
              )}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}

      <span className="flex-1" />
      {tabs.length > 1 && (
        <button
          onClick={closeAllTabs}
          className="shrink-0 px-3 text-[11.5px] text-faint hover:text-ink-100"
        >
          {t('Close all', 'Cerrar todo')}
        </button>
      )}
    </div>
  );
}
