import { useEffect, useState } from 'react';
import { Search, Cpu, Terminal, Cloud, Check, MessageSquare, CircleHelp, FolderOpen, Mic } from 'lucide-react';
import { useUi } from '../stores/ui';
import { useWorkspace } from '../stores/workspace';
import { useOrchestrator } from '../stores/orchestrator';
import { CommandPalette } from './CommandPalette';
import { cn } from '../lib/cn';
import { isMod } from '../lib/shortcut';
import { useT } from '../lib/i18n';
import { GUIDES, currentGoto, guidesFor } from '../lib/guides';

/**
 * The title bar — part of the dark app frame. The folder's name, then a search
 * field that opens the ⌘K palette; on the right only what is said in words: the
 * live-runs pill (opens the panel on Runs), the model in use (opens Settings),
 * Voice mode, Guides for this screen, and the Assistant toggle. The branch lives in the
 * status bar, and the theme and the Travel Display are ⌘K commands.
 */
export function CommandBar() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const openPanel = useUi((s) => s.openPanel);
  const openLibrary = useUi((s) => s.openLibrary);
  const openOverlay = useUi((s) => s.openOverlay);
  const closeOverlay = useUi((s) => s.closeOverlay);
  const toggleAssistant = useUi((s) => s.toggleAssistant);
  const assistantOpen = useUi((s) => s.assistantOpen);
  const guideOpen = useUi((s) => s.overlay?.kind === 'guide');
  const voiceOpen = useUi((s) => s.voiceOpen);
  const toggleVoice = useUi((s) => s.toggleVoice);

  const running = useOrchestrator(
    (s) =>
      Object.values(s.runs).filter((r) => r.status === 'running' || r.status === 'queued').length
  );

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [model, setModel] = useState('');
  const [backend, setBackend] = useState<'cli' | 'api'>('cli');
  const [cliFound, setCliFound] = useState(false);
  const [hasKey, setHasKey] = useState(false);

  // ⌘K / Ctrl-K opens the palette from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMod(e) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    window.octo.settings.getModel().then(setModel);
    window.octo.settings.getBackend().then(setBackend);
    window.octo.settings.hasApiKey().then(setHasKey);
    window.octo.cli.detect().then((s) => setCliFound(s.found));
  }, []);

  // Guides opens the one about the screen on display, or the first-hour path
  // when nothing is written about this one. The guide stays beside the screen,
  // so the same button is also how you put it away.
  const toggleHelp = () => {
    if (guideOpen) return closeOverlay();
    const lang = useUi.getState().guideLang;
    const g = guidesFor(currentGoto(), lang)[0] ?? GUIDES.byLang[lang][0];
    if (g) openOverlay({ kind: 'guide', id: g.id });
  };

  const folderName = root ? root.split('/').filter(Boolean).pop() : null;
  const backendOk = backend === 'cli' ? cliFound : hasKey;
  const backendWords =
    backend === 'cli'
      ? cliFound
        ? t('through your local Claude CLI', 'a través de tu Claude CLI local')
        : t('local Claude CLI not found', 'no se encontró el Claude CLI local')
      : hasKey
        ? t('through the Anthropic API', 'a través de la API de Anthropic')
        : t('Anthropic API key missing', 'falta la API key de Anthropic');

  return (
    <>
      <header className="titlebar-drag relative flex items-center h-[52px] px-4 shrink-0">
        {/* left: room for the macOS traffic lights */}
        <div className="w-20 shrink-0" />

        {/* centre: which folder, then the ⌘K front door */}
        <div className="absolute left-1/2 -translate-x-1/2 titlebar-nodrag flex items-center gap-3">
          {folderName ? (
            <span title={root ?? undefined} className="max-w-[18vw] truncate text-[13px] font-medium text-ink-100">
              {folderName}
            </span>
          ) : (
            <button
              onClick={pickWorkspace}
              className="flex items-center gap-1.5 h-[34px] px-3 rounded-[10px] bg-ink-50/[0.08] ring-1 ring-ink-50/[0.08] text-[13px] font-medium text-ink-50 hover:bg-ink-50/[0.12] transition"
            >
              <FolderOpen size={14} />
              {t('Open folder', 'Abrir carpeta')}
            </button>
          )}
          <button
            onClick={() => setPaletteOpen(true)}
            title={t(
              'Search specs, screens, commands and guides (⌘K)',
              'Buscá specs, pantallas, comandos y guías (⌘K)'
            )}
            className="flex items-center gap-2 w-[340px] max-w-[36vw] h-[34px] px-3 rounded-[10px] bg-ink-50/[0.05] ring-1 ring-ink-50/[0.05] text-[13px] text-dim hover:bg-ink-50/[0.08] hover:text-ink-100 transition"
          >
            <Search size={13} className="text-faint shrink-0" />
            <span className="flex-1 truncate text-left">{t('Search or jump to…', 'Buscar o ir a…')}</span>
            <kbd className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-ink-50/[0.07] text-faint shrink-0">⌘K</kbd>
          </button>
        </div>

        <div className="flex-1" />

        {/* right: status and the two panels you call up */}
        <div className="titlebar-nodrag flex items-center gap-1.5">
          {running > 0 && (
            <button
              onClick={() => openPanel('runs')}
              title={t('Open the panel on Runs (⌘⇧J)', 'Abrir el panel en Runs (⌘⇧J)')}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] bg-accent/10 text-accent transition"
            >
              <span className="w-[7px] h-[7px] rounded-full bg-accent animate-pulse-dot" />
              <span className="tabular-nums">
                {running} {t('running', 'corriendo')}
              </span>
            </button>
          )}
          <button
            onClick={() => openLibrary('settings')}
            title={`${t('Model', 'Modelo')}: ${model || 'claude'}, ${backendWords}. ${t(
              'Click to change it in Settings.',
              'Hacé clic para cambiarlo en Settings.'
            )}`}
            className="flex items-center gap-1.5 font-mono text-[11.5px] text-faint hover:text-ink-100 px-2 py-1.5 rounded-lg hover:bg-ink-50/[0.06] transition"
          >
            <Cpu size={12} />
            <span className="max-w-[120px] truncate">{model || 'claude'}</span>
            {backend === 'cli' ? (
              <Terminal size={11} className={backendOk ? 'text-good' : 'text-warn'} />
            ) : hasKey ? (
              <Check size={11} className="text-good" />
            ) : (
              <Cloud size={11} className="text-warn" />
            )}
          </button>
          <LabelButton
            active={voiceOpen}
            onClick={toggleVoice}
            title={t('Say what Octo should do (⌘⇧V)', 'Decile a Octo qué hacer (⌘⇧V)')}
            label={t('Voice', 'Voz')}
          >
            <Mic size={14} />
          </LabelButton>
          <LabelButton
            active={guideOpen}
            onClick={toggleHelp}
            title={t('The guide for this screen', 'La guía de esta pantalla')}
            label={t('Guides', 'Guías')}
          >
            <CircleHelp size={14} />
          </LabelButton>
          <LabelButton
            active={assistantOpen}
            onClick={toggleAssistant}
            title={t('Show or hide the Assistant (⌘J)', 'Mostrar u ocultar el Assistant (⌘J)')}
            label="Assistant"
          >
            <MessageSquare size={14} />
          </LabelButton>
        </div>
      </header>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </>
  );
}

function LabelButton({
  children,
  label,
  active,
  onClick,
  title,
}: {
  children: React.ReactNode;
  label: string;
  active?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cn(
        'flex items-center gap-1.5 h-8 px-2 rounded-lg text-[12px] transition',
        active ? 'text-accent bg-accent/12' : 'text-faint hover:text-ink-100 hover:bg-ink-50/[0.06]'
      )}
    >
      {children}
      {label}
    </button>
  );
}
