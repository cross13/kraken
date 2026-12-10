import { X } from 'lucide-react';
import { useUi, type Label, type Overlay } from '../stores/ui';
import { FileViewer } from './views/FileViewer';
import { AgentViewer } from './views/AgentViewer';
import { SkillViewer } from './views/SkillViewer';
import { RunViewer } from './views/RunViewer';
import { QuestionsView } from './views/QuestionsView';
import { HookEditor } from './views/HookEditor';
import { TicketDetailView } from './views/TicketDetailView';
import { SourceControlView } from './sidebar/SourceControlView';
import { GuideView } from './views/GuideView';
import { useT } from '../lib/i18n';

const TITLES: Record<Overlay['kind'], Label> = {
  file: ['File', 'Archivo'],
  agent: ['Agent', 'Agent'],
  skill: ['Skill', 'Skill'],
  run: ['Run', 'Run'],
  questions: ['Open Questions', 'Open Questions'],
  hook: ['Hook', 'Hook'],
  ticket: ['Ticket', 'Ticket'],
  repo: ['Repository', 'Repositorio'],
  guide: ['Guide', 'Guía'],
};

/**
 * The right slide-over host — detail views that are not files (agent / skill /
 * run viewers, open questions, hook editor, tickets, the Repository panel) open
 * here on top of whatever surface is active, behind a scrim.
 *
 * A **guide** is the exception: it explains the screen behind it, so it is not
 * modal — a narrow panel docked to the right edge, no scrim and no
 * click-out-to-close, with the title bar and the status bar left uncovered.
 * You follow the steps on the real screen and close it with ×, Esc or the
 * Guides button.
 */
export function OverlayPanel() {
  const overlay = useUi((s) => s.overlay);
  const closeOverlay = useUi((s) => s.closeOverlay);
  const t = useT();

  if (!overlay) return null;

  const header = (
    <div className="flex items-center gap-2 px-4 h-[42px] shrink-0 bg-ink-50/[0.03]">
      <span className="font-mono text-[11px] tracking-[0.14em] text-faint">
        {t(...TITLES[overlay.kind]).toUpperCase()}
      </span>
      <button
        onClick={closeOverlay}
        title={t('Close (esc)', 'Cerrar (esc)')}
        aria-label={t('Close', 'Cerrar')}
        className="ml-auto w-7 h-7 grid place-items-center rounded-md text-faint hover:text-ink-50 hover:bg-elev"
      >
        <X size={14} />
      </button>
    </div>
  );

  if (overlay.kind === 'guide') {
    return (
      <aside
        aria-label={t('Guide', 'Guía')}
        className="fixed z-40 right-0 top-[52px] bottom-7 w-[min(460px,92vw)] pb-2 pr-2 flex flex-col animate-slide-in"
      >
        <div className="flex-1 min-h-0 flex flex-col rounded-xl ring-1 ring-ink-50/[0.12] bg-ink-950 overflow-hidden shadow-[-16px_0_40px_rgba(0,0,0,0.35)]">
          {header}
          <div className="flex-1 min-h-0 overflow-hidden">
            <GuideView id={overlay.id} />
          </div>
        </div>
      </aside>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end" onClick={closeOverlay}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" />
      <div
        className="relative h-full w-[min(1180px,72vw)] min-w-[520px] py-2 pr-2 flex flex-col animate-slide-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex-1 min-h-0 flex flex-col rounded-xl ring-1 ring-ink-50/[0.08] bg-ink-950 overflow-hidden shadow-[-24px_0_60px_rgba(0,0,0,0.45)]">
          {header}
          <div className="flex-1 min-h-0 overflow-hidden">
            {overlay.kind === 'file' && <FileViewer path={overlay.path} />}
            {overlay.kind === 'agent' && <AgentViewer path={overlay.path} />}
            {overlay.kind === 'skill' && <SkillViewer path={overlay.path} />}
            {overlay.kind === 'run' && <RunViewer runId={overlay.runId} />}
            {overlay.kind === 'questions' && <QuestionsView specId={overlay.specId} />}
            {overlay.kind === 'hook' && <HookEditor hookId={overlay.hookId} />}
            {overlay.kind === 'ticket' && (
              <TicketDetailView
                key={`${overlay.ticket.provider}:${overlay.ticket.key}:${overlay.start ?? ''}`}
                ticket={overlay.ticket}
                provider={overlay.provider}
                startWith={overlay.start}
              />
            )}
            {overlay.kind === 'repo' && <SourceControlView variant="page" />}
          </div>
        </div>
      </div>
    </div>
  );
}
