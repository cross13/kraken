import {
  Activity,
  Files,
  FileText,
  GitBranch,
  GraduationCap,
  Home,
  LibraryBig,
  ListChecks,
  Network,
  Search,
  type LucideIcon,
} from 'lucide-react';
import {
  useUi,
  SIDE_LABEL,
  SURFACE_LABEL,
  PANEL_LABEL,
  type SideView,
  type Surface,
} from '../../stores/ui';
import { useOrchestrator } from '../../stores/orchestrator';
import { useGit } from '../../stores/git';
import { OctoMark } from '../OctoMark';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';

const SIDE: { view: SideView; Icon: LucideIcon; keys?: string }[] = [
  { view: 'explorer', Icon: Files, keys: '⌘⇧E' },
  { view: 'search', Icon: Search, keys: '⌘⇧F' },
  { view: 'changes', Icon: GitBranch },
  { view: 'specs', Icon: ListChecks },
];

// `spec` is listed with the others but drawn only while a spec is open.
const SURFACES: { surface: Surface; Icon: LucideIcon }[] = [
  { surface: 'home', Icon: Home },
  { surface: 'spec', Icon: FileText },
  { surface: 'activity', Icon: Activity },
  { surface: 'library', Icon: LibraryBig },
  { surface: 'learn', Icon: GraduationCap },
];

/**
 * The left edge of the IDE shell. Every button carries its name under the icon,
 * and the groups are captioned, because they do different things: **Side bar**
 * picks what the side bar shows (and closes it when asked for the view already
 * on screen), **Pages** picks the surface in the editor area — with **Spec**
 * there only while a spec is open, as the way back to it — and **Runs**, at the
 * foot, opens the panel under the editor: the run counter sits on the button
 * that takes you to the runs. On the Brasa palettes this is the one charcoal
 * surface; on the others it sits on the frame (`--actbar` falls back to
 * `--rail`).
 */
export function ActivityBar() {
  const t = useT();
  const surface = useUi((s) => s.surface);
  const setSurface = useUi((s) => s.setSurface);
  const openSpec = useUi((s) => s.openSpec);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const activeTabId = useUi((s) => s.activeTabId);
  const sideView = useUi((s) => s.sideView);
  const sideOpen = useUi((s) => s.sideOpen);
  const showSide = useUi((s) => s.showSide);
  const panelOpen = useUi((s) => s.panelOpen);
  const panelTab = useUi((s) => s.panelTab);
  const openPanel = useUi((s) => s.openPanel);
  const togglePanel = useUi((s) => s.togglePanel);
  const changed = useGit((s) => s.files.length);
  const running = useOrchestrator(
    (s) =>
      Object.values(s.runs).filter((r) => r.status === 'running' || r.status === 'queued').length
  );

  const runsOn = panelOpen && panelTab === 'runs';

  return (
    <nav
      aria-label={t('Views', 'Vistas')}
      className="w-[68px] shrink-0 ml-2 mb-2 flex flex-col items-center gap-0.5 py-2 rounded-xl bg-[rgb(var(--actbar))] overflow-y-auto overflow-x-hidden"
    >
      <div className="mb-1.5 w-9 h-9 shrink-0 grid place-items-center rounded-lg octo-tile">
        <OctoMark className="w-[22px]" />
      </div>

      <Caption>{t('Side bar', 'Lateral')}</Caption>
      {SIDE.map(({ view, Icon, keys }) => {
        const name = t(...SIDE_LABEL[view]);
        const on = sideOpen && sideView === view;
        const what = on
          ? t(`Hide ${name}`, `Ocultar ${name}`)
          : t(`Show ${name} in the side bar`, `Mostrar ${name} en el panel lateral`);
        const extra =
          view === 'changes' && changed > 0
            ? ` — ${changed} ${t(changed === 1 ? 'file' : 'files', changed === 1 ? 'archivo' : 'archivos')}`
            : '';
        return (
          <BarButton
            key={view}
            name={name}
            title={`${what}${extra}${keys ? ` (${keys})` : ''}`}
            pressed={on}
            count={view === 'changes' ? changed : 0}
            onClick={() => showSide(view)}
          >
            <Icon size={18} />
          </BarButton>
        );
      })}

      <span className="my-1.5 h-px w-8 shrink-0 bg-[rgb(var(--actbar-ink)/0.25)]" />

      <Caption>{t('Pages', 'Páginas')}</Caption>
      {SURFACES.map(({ surface: id, Icon }) => {
        if (id === 'spec' && !activeSpecId) return null;
        const name = t(...SURFACE_LABEL[id]);
        return (
          <BarButton
            key={id}
            name={name}
            title={
              id === 'spec'
                ? t('Back to the spec you have open', 'Volver al spec que tenés abierto')
                : id === 'learn'
                  ? t('Learn — what do you want to work on?', 'Learn — ¿en qué querés trabajar?')
                  : name
            }
            // A surface is "on" only while it is what the editor area shows.
            current={activeTabId === null && surface === id}
            count={0}
            onClick={() => (id === 'spec' && activeSpecId ? openSpec(activeSpecId) : setSurface(id))}
          >
            <Icon size={18} />
          </BarButton>
        );
      })}

      <span className="flex-1 min-h-[6px]" />

      <BarButton
        name={t(...PANEL_LABEL.runs)}
        title={
          running > 0
            ? t(
                `${running} running — open the panel on Runs (⌘⇧J)`,
                `${running} corriendo — abrir el panel en Runs (⌘⇧J)`
              )
            : t('Runs, Terminal and History — the panel (⌘⇧J)', 'Runs, Terminal e Historial — el panel (⌘⇧J)')
        }
        pressed={runsOn}
        count={running}
        onClick={() => (runsOn ? togglePanel() : openPanel('runs'))}
      >
        <Network size={18} />
      </BarButton>
    </nav>
  );
}

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <span className="shrink-0 pb-0.5 text-[8.5px] font-semibold uppercase tracking-[0.1em] leading-none text-[rgb(var(--actbar-ink)/0.7)]">
      {children}
    </span>
  );
}

function BarButton({
  children,
  name,
  title,
  current,
  pressed,
  count,
  onClick,
}: {
  children: React.ReactNode;
  name: string;
  title: string;
  /** a page: this is the one on screen */
  current?: boolean;
  /** a toggle: the thing it shows is open */
  pressed?: boolean;
  count: number;
  onClick: () => void;
}) {
  const active = current || pressed;
  return (
    <button
      onClick={onClick}
      title={title}
      aria-current={current ? 'page' : undefined}
      aria-pressed={pressed === undefined ? undefined : pressed}
      className={cn(
        'relative w-[60px] h-[46px] shrink-0 flex flex-col items-center justify-center gap-1 rounded-lg transition',
        active
          ? 'text-[rgb(var(--actbar-ink-strong))] bg-[rgb(var(--actbar-ink-strong)/0.10)]'
          : 'text-[rgb(var(--actbar-ink))] hover:text-[rgb(var(--actbar-ink-strong))] hover:bg-[rgb(var(--actbar-ink-strong)/0.06)]'
      )}
    >
      {active && (
        <span className="absolute -left-1 top-[14px] w-[3px] h-[18px] rounded-r-sm bg-[rgb(var(--actbar-mark))]" />
      )}
      {children}
      <span className="max-w-full px-0.5 truncate text-[10px] leading-none">{name}</span>
      {count > 0 && (
        <span className="absolute top-0.5 right-1.5 min-w-[16px] h-4 px-1 grid place-items-center rounded-full bg-[rgb(var(--actbar-ink-strong))] text-[rgb(var(--actbar))] text-[10px] font-bold leading-none tabular-nums">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}
