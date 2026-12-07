import { ConfirmButton } from './ConfirmButton';
import { Plus, History, X } from 'lucide-react';
import { useUi } from '../stores/ui';
import { useT } from '../lib/i18n';
import { useChat } from '../stores/chat';
import { useWorkspace } from '../stores/workspace';
import { ChatPanel } from './ChatPanel';

/**
 * The Assistant — the free-form chat escape valve, as a right session panel
 * (⌘J). Conversation only: the live run feed and its history live in the panel
 * under the editor.
 */
export function AssistantDrawer() {
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const openPanel = useUi((s) => s.openPanel);
  const t = useT();
  const activeSpecId = useUi((s) => s.activeSpecId);
  const clear = useChat((s) => s.clear);
  const busy = useChat((s) => s.busy);
  // More than the welcome line: something the user would miss.
  const hasThread = useChat((s) => s.messages.some((m) => m.role === 'user'));
  const specs = useWorkspace((s) => s.specs);
  const activeSpec = specs.find((s) => s.id === activeSpecId) ?? null;

  return (
    <div className="h-full flex flex-col bg-ink-950">
      {/* session tab header */}
      <div className="flex items-center gap-2 px-2.5 pt-2 pb-1.5 shrink-0">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ink-50/[0.05] ring-1 ring-ink-50/[0.05]">
          <span
            className={
              busy
                ? 'w-[7px] h-[7px] rounded-full bg-accent animate-pulse-dot'
                : 'w-[7px] h-[7px] rounded-full bg-good'
            }
          />
          <span className="text-[12.5px] text-ink-100 whitespace-nowrap">
            {activeSpec ? activeSpec.name : t('New session', 'Sesión nueva')}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          {hasThread ? (
            // "+" throws the whole thread away; with something in it, ask first.
            <ConfirmButton
              onConfirm={clear}
              disabled={busy}
              detail={t('Clear this conversation?', '¿Borrar esta conversación?')}
              confirmLabel={t('Yes, clear', 'Sí, borrar')}
              title={
                busy
                  ? t('A run is still writing here', 'Un run todavía está escribiendo acá')
                  : t('New session (clears the conversation)', 'Sesión nueva (borra la conversación)')
              }
              className="w-7 h-7 grid place-items-center rounded-md text-faint hover:text-ink-50 hover:bg-ink-50/[0.06] transition disabled:opacity-40"
            >
              <Plus size={14} />
            </ConfirmButton>
          ) : (
            <HeaderButton onClick={clear} title={t('New session', 'Sesión nueva')}>
              <Plus size={14} />
            </HeaderButton>
          )}
          <HeaderButton
            onClick={() => openPanel('history')}
            title={t('Run history — opens the panel on History', 'Historial de runs — abre el panel en Historial')}
          >
            <History size={14} />
          </HeaderButton>
          <HeaderButton onClick={() => setAssistantOpen(false)} title={t('Close (⌘J)', 'Cerrar (⌘J)')}>
            <X size={14} />
          </HeaderButton>
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ChatPanel />
      </div>
    </div>
  );
}

function HeaderButton({
  children,
  onClick,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className="w-7 h-7 grid place-items-center rounded-md text-faint hover:text-ink-50 hover:bg-ink-50/[0.06] transition"
    >
      {children}
    </button>
  );
}
