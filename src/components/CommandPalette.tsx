import { openQuickStart } from '../stores/quickStartDock';
import { useMemo, useRef, useState, useEffect } from 'react';
import {
  Mic,
  Search,
  FileCode2,
  FileText,
  Bug,
  Files,
  FolderOpen,
  Sparkles,
  Bot,
  Compass,
  Zap,
  GitBranch,
  SquareTerminal,
  Settings,
  Plus,
  Palette,
  Home,
  LibraryBig,
  ListChecks,
  Route,
  CornerDownLeft,
  MessageSquare,
  MonitorSmartphone,
  GraduationCap,
  Maximize2,
  BookOpen,
  Rocket,
  Contrast,
  Ticket,
  PanelBottom,
  type LucideIcon,
} from 'lucide-react';
import { useWorkspace } from '../stores/workspace';
import {
  useUi,
  stageForPhase,
  ACTIVITY_VIEWS,
  ACTIVITY_LABEL,
  PANEL_TABS,
  PANEL_LABEL,
  LIBRARY_SECTIONS,
  SETTINGS_SECTIONS,
  SETTINGS_LABEL,
  LIBRARY_LABEL,
  SIDE_LABEL,
  SURFACE_LABEL,
  type LibrarySection,
  type SideView,
} from '../stores/ui';
import { useTheme, THEME_ORDER, THEME_LABEL } from '../stores/theme';
import { ACTIVITY_ICON } from './views/ActivitySurface';
import { PANEL_ICON } from './shell/BottomPanel';
import { cn } from '../lib/cn';
import { useT } from '../lib/i18n';
import { GUIDES, currentGoto, guidesFor } from '../lib/guides';
import { AREA_LABELS } from '../../guides/guides';

interface Item {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  group: string;
  run: () => void;
}

// Destinations are generated from the arrays the surfaces render from
// (`ACTIVITY_VIEWS`, `PANEL_TABS`, `LIBRARY_SECTIONS` in the ui store), so a
// tab added to a surface shows up here without anyone remembering to list it.
// Only the icons are local where the surface is not ours to import from.
const LIBRARY_ICON: Record<LibrarySection, LucideIcon> = {
  agents: Bot,
  skills: Sparkles,
  hooks: Zap,
  steering: Compass,
  routing: Route,
  tickets: Ticket,
  appearance: Palette,
  settings: Settings,
};

const SIDE_VIEWS: { view: SideView; Icon: LucideIcon; hint?: string }[] = [
  { view: 'explorer', Icon: Files, hint: '⌘⇧E' },
  { view: 'search', Icon: Search, hint: '⌘⇧F' },
  { view: 'changes', Icon: GitBranch },
  { view: 'specs', Icon: ListChecks },
];

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const t = useT();
  const specs = useWorkspace((s) => s.specs);
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const guideLang = useUi((s) => s.guideLang);
  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.setTheme);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [wideOpen, setWideOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    window.octo.win.isWideOpen().then(setWideOpen);
  }, []);

  const items = useMemo<Item[]>(() => {
    // Actions are read at call time: nothing here needs to re-render for them.
    const ui = () => useUi.getState();
    const commands = t('Commands', 'Comandos');
    const goTo = t('Go to', 'Ir a');
    const themes = t('Theme', 'Tema');
    const guides = t('Guides', 'Guías');
    const out: Item[] = [];

    for (const s of specs) {
      out.push({
        id: `spec:${s.id}`,
        label: s.name,
        hint: `${s.kind} · ${s.phase}`,
        icon: s.kind === 'feature' ? <FileCode2 size={15} /> : <Bug size={15} />,
        group: 'Specs',
        run: () => ui().openSpec(s.id, stageForPhase(s.phase)),
      });
    }

    out.push({
      id: 'cmd:new-spec',
      label: t('New spec…', 'Nuevo spec…'),
      hint: t('describe it on Home', 'describilo en Home'),
      icon: <Plus size={15} />,
      group: commands,
      run: () => ui().focusComposer(),
    });
    // Zen reads the document on screen, so it is only offered with a spec open.
    if (activeSpecId) {
      out.push({
        id: 'cmd:zen',
        label: t('Read in Zen', 'Leer en Zen'),
        hint: t('⌘⇧Z · full window, one column', '⌘⇧Z · ventana completa, una columna'),
        icon: <Maximize2 size={15} />,
        group: commands,
        run: () => ui().setZen(true),
      });
    }
    out.push({
      id: 'cmd:voice',
      label: t('Voice mode', 'Modo voz'),
      hint: t('⌘⇧V · say what Octo should do', '⌘⇧V · decile a Octo qué hacer'),
      icon: <Mic size={15} />,
      group: commands,
      run: () => ui().setVoice(true),
    });
    out.push({
      id: 'cmd:assistant',
      label: t('Show or hide the Assistant', 'Mostrar u ocultar el Assistant'),
      hint: '⌘J',
      icon: <MessageSquare size={15} />,
      group: commands,
      run: () => ui().toggleAssistant(),
    });
    out.push({
      id: 'cmd:panel',
      label: t('Show or hide the panel', 'Mostrar u ocultar el panel'),
      hint: t('⌘⇧J · Runs, Terminal, History', '⌘⇧J · Runs, Terminal, Historial'),
      icon: <PanelBottom size={15} />,
      group: commands,
      run: () => ui().togglePanel(),
    });
    out.push({
      id: 'cmd:open-folder',
      label: root ? t('Open another folder…', 'Abrir otra carpeta…') : t('Open folder…', 'Abrir carpeta…'),
      hint: root ? root.split('/').filter(Boolean).pop() : undefined,
      icon: <FolderOpen size={15} />,
      group: commands,
      run: () => void pickWorkspace(),
    });
    out.push({
      id: 'cmd:new-terminal',
      label: t('New terminal', 'Nueva terminal'),
      hint: t('opens in the panel', 'abre en el panel'),
      icon: <SquareTerminal size={15} />,
      group: commands,
      run: () => ui().addTerminal('shell'),
    });
    out.push({
      id: 'cmd:new-claude',
      label: t('New Claude session', 'Nueva sesión de Claude'),
      hint: t('interactive CLI · opens in the panel', 'CLI interactivo · abre en el panel'),
      icon: <Sparkles size={15} />,
      group: commands,
      run: () => ui().addTerminal('claude'),
    });
    out.push({
      id: 'cmd:travel-display',
      label: wideOpen ? t('Close Travel Display', 'Cerrar Travel Display') : t('Open Travel Display', 'Abrir Travel Display'),
      hint: t('wide run monitor · second screen', 'monitor ancho de runs · segunda pantalla'),
      icon: <MonitorSmartphone size={15} />,
      group: commands,
      run: () => void window.octo.win.toggleWide(),
    });
    out.push({
      id: 'cmd:quick-start',
      label: 'Quick Start',
      hint: t('set up · how the loop works · tips', 'puesta a punto · cómo funciona el ciclo · tips'),
      icon: <Rocket size={15} />,
      group: commands,
      run: () => openQuickStart(),
    });

    out.push({
      id: 'dest:home',
      label: t(...SURFACE_LABEL.home),
      icon: <Home size={15} />,
      group: goTo,
      run: () => ui().setSurface('home'),
    });
    const openSpecMeta = specs.find((s) => s.id === activeSpecId);
    if (openSpecMeta) {
      out.push({
        id: 'dest:spec',
        label: `${t(...SURFACE_LABEL.spec)} — ${openSpecMeta.name}`,
        hint: t('the spec you have open', 'el spec que tenés abierto'),
        icon: <FileText size={15} />,
        group: goTo,
        run: () => ui().openSpec(openSpecMeta.id),
      });
    }
    out.push({
      id: 'dest:learn',
      label: t('Learn — what do you want to work on?', 'Learn — ¿en qué querés trabajar?'),
      hint: t('guided paths · examples', 'caminos guiados · ejemplos'),
      icon: <GraduationCap size={15} />,
      group: goTo,
      run: () => ui().setSurface('learn'),
    });
    for (const id of SETTINGS_SECTIONS) {
      out.push({
        id: `dest:settings:${id}`,
        label: `${t(...SURFACE_LABEL.settings)} — ${t(...SETTINGS_LABEL[id])}`,
        icon: <Settings size={15} />,
        group: goTo,
        run: () => ui().openSettings(id),
      });
    }
    for (const id of ACTIVITY_VIEWS) {
      const Icon = ACTIVITY_ICON[id];
      out.push({
        id: `dest:activity:${id}`,
        label: `${t(...SURFACE_LABEL.activity)} — ${t(...ACTIVITY_LABEL[id])}`,
        hint:
          id === 'specs'
            ? t('runs and time per spec', 'runs y tiempo por spec')
            : id === 'reviews'
              ? t('review a pull request', 'revisar un pull request')
              : id === 'context'
                ? t('what every run carries · where to cut', 'qué lleva cada run · dónde recortar')
              : undefined,
        icon: <Icon size={15} />,
        group: goTo,
        run: () => ui().openActivity(id),
      });
    }
    for (const id of PANEL_TABS) {
      const Icon = PANEL_ICON[id];
      out.push({
        id: `dest:panel:${id}`,
        label: `${t('Panel', 'Panel')} — ${t(...PANEL_LABEL[id])}`,
        hint:
          id === 'runs'
            ? t('what is running now', 'qué está corriendo ahora')
            : id === 'history'
              ? t('every run so far', 'todos los runs hasta ahora')
              : undefined,
        icon: <Icon size={15} />,
        group: goTo,
        run: () => ui().openPanel(id),
      });
    }
    for (const { view, Icon, hint } of SIDE_VIEWS) {
      out.push({
        id: `dest:side:${view}`,
        label: `${t('Side bar', 'Panel lateral')} — ${t(...SIDE_LABEL[view])}`,
        hint,
        icon: <Icon size={15} />,
        group: goTo,
        // Never the toggle: a command named "go to" must not close the thing.
        run: () => {
          ui().openSide(view);
          if (view === 'search') window.dispatchEvent(new Event('octo:focus-search'));
        },
      });
    }
    for (const id of LIBRARY_SECTIONS) {
      const Icon = LIBRARY_ICON[id];
      out.push({
        id: `dest:library:${id}`,
        label: `${t(...SURFACE_LABEL.library)} — ${t(...LIBRARY_LABEL[id])}`,
        icon: <Icon size={15} />,
        group: goTo,
        run: () => ui().openLibrary(id),
      });
    }
    out.push({
      id: 'dest:library',
      label: t(...SURFACE_LABEL.library),
      icon: <LibraryBig size={15} />,
      group: goTo,
      run: () => ui().openLibrary(),
    });
    out.push({
      id: 'dest:repo',
      label: t('Repository', 'Repositorio'),
      hint: t('branch, commit & pull requests', 'branch, commit y pull requests'),
      icon: <GitBranch size={15} />,
      group: goTo,
      run: () => ui().openOverlay({ kind: 'repo' }),
    });

    for (const id of THEME_ORDER) {
      out.push({
        id: `theme:${id}`,
        label: `${themes}: ${THEME_LABEL[id]}`,
        hint: id === theme ? t('current', 'actual') : undefined,
        icon: <Contrast size={15} />,
        group: themes,
        run: () => setTheme(id),
      });
    }

    // Last, so a search for a screen lands on the screen before the guide about it.
    for (const g of GUIDES.byLang[guideLang]) {
      out.push({
        id: `guide:${g.id}`,
        label: g.title,
        hint: `${g.track === 'start' ? t('Start here', 'Empezá acá') : AREA_LABELS[g.area][guideLang]} · ${g.minutes} min`,
        icon: <BookOpen size={15} />,
        group: guides,
        run: () => ui().openOverlay({ kind: 'guide', id: g.id }),
      });
    }
    return out;
    // `t` is a fresh closure each render; `guideLang` is what it depends on.
  }, [guideLang, specs, root, activeSpecId, theme, wideOpen, pickWorkspace, setTheme]);

  // Thirty guides would bury the commands, so with nothing typed the list shows
  // only the ones about the screen you are on; typing searches all of them.
  const hereGuides = useMemo(
    () => new Set(guidesFor(currentGoto(), guideLang).slice(0, 3).map((g) => `guide:${g.id}`)),
    [guideLang]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items.filter((it) => !it.id.startsWith('guide:') || hereGuides.has(it.id));
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(needle) ||
        it.group.toLowerCase().includes(needle) ||
        (it.hint ?? '').toLowerCase().includes(needle)
    );
  }, [items, q, hereGuides]);

  // Keep the highlighted row in range as the list shrinks.
  useEffect(() => {
    setSel((s) => Math.min(s, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  const fire = (it?: Item) => {
    if (!it) return;
    it.run();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[620px] rounded-2xl bg-panel shadow-card ring-1 ring-ink-50/[0.06] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSel((s) => Math.min(s + 1, filtered.length - 1));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSel((s) => Math.max(s - 1, 0));
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            fire(filtered[sel]);
          }
        }}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line/40">
          <Search size={16} className="text-faint shrink-0" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Search specs, screens, commands and guides…', 'Buscá specs, pantallas, comandos y guías…')}
            aria-label={t('Search or jump to', 'Buscar o ir a')}
            className="flex-1 bg-transparent text-[14px] text-ink-50 outline-none placeholder:text-faint"
          />
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-elev text-faint">esc</kbd>
        </div>
        <div className="max-h-[52vh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-faint">{t('No matches', 'Sin resultados')}</div>
          ) : (
            filtered.map((it, i) => {
              const showGroup = i === 0 || filtered[i - 1].group !== it.group;
              return (
                <div key={it.id}>
                  {showGroup && (
                    <div className="px-4 pt-2 pb-1 font-mono text-[10px] tracking-[0.14em] text-faint">
                      {it.group.toUpperCase()}
                    </div>
                  )}
                  <button
                    onMouseEnter={() => setSel(i)}
                    onClick={() => fire(it)}
                    className={cn(
                      'w-full flex items-center gap-3 px-4 py-2 text-left transition',
                      i === sel ? 'bg-accent/10' : 'hover:bg-elev/60'
                    )}
                  >
                    <span className={cn('shrink-0', i === sel ? 'text-accent' : 'text-faint')}>
                      {it.icon}
                    </span>
                    <span
                      className={cn(
                        'flex-1 text-[13.5px] truncate',
                        i === sel ? 'text-ink-50' : 'text-ink-100'
                      )}
                    >
                      {it.label}
                    </span>
                    {it.hint && (
                      <span className="font-mono text-[11px] text-faint shrink-0">{it.hint}</span>
                    )}
                    {i === sel && <CornerDownLeft size={13} className="text-accent shrink-0" />}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
