import { useChat } from '../stores/chat';
import { useOrchestrator } from '../stores/orchestrator';
import { useUi } from '../stores/ui';
import { useWorkspace } from '../stores/workspace';
import type { TicketSummary } from '../../electron/shared/types';
import { useGit } from '../stores/git';
import { tr } from './i18n';
import { makePlan, makePlanForSpec, makePlanFromTicket, startFix } from './specActions';
import { runTaskId, type VoiceIntent, type VoiceTarget } from './voiceIntent';

/**
 * Carrying out a voice command, and what Octo says about it.
 *
 * Every action here is one the app already had a button for — `makePlan`,
 * `startFix`, the *Run all* request, `claude.cancel`, the ui store's
 * navigation. Voice adds a way in, never a second implementation, so a command
 * spoken and the same command clicked cannot drift apart.
 *
 * The replies are **English, whatever the interface language**: they are
 * Octo's own voice (British, dry) and they are spoken aloud, so they are
 * written the way they should sound. **And they are short** — a handful of
 * words. The detail (which ticket, which branch, what the brief says) is on
 * screen in the card or the list; a voice that reads it out is a voice the
 * user has to wait for. Interface chrome around them still goes through `t()`.
 */

export interface VoiceOutcome {
  /** what Octo says, and shows */
  reply: string;
  /** leave Voice mode so the screen it just opened can be seen */
  close?: boolean;
}

const NO_FOLDER = 'Open a folder first.';

/**
 * The question asked before a command that starts work. Only the question:
 * what it is about is in the card beside it.
 */
export function confirmQuestion(intent: VoiceIntent): string {
  if (intent.kind === 'plan') return intent.tracker ? 'Ticket first, or plan only?' : 'Draft the plan?';
  if (intent.kind === 'plan-ticket') return `Plan ${intent.ticket.key}?`;
  if (intent.kind === 'file-ticket') return 'File it and plan?';
  if (intent.kind === 'fix') return intent.hotfix ? 'Start the hotfix?' : 'Start the fix?';
  if (intent.kind === 'run-all') return 'Run all tasks?';
  if (intent.kind === 'run-task') return intent.taskId ? `Run ${intent.taskId}?` : 'Run the next task?';
  if (intent.kind === 'draft-plan') return 'Draft its plan?';
  return 'Proceed?';
}

function open(target: VoiceTarget): void {
  const ui = useUi.getState();
  if (target.type === 'surface') ui.setSurface(target.surface);
  else if (target.type === 'activity') ui.openActivity(target.view);
  else if (target.type === 'library') ui.openLibrary(target.section);
  else if (target.type === 'panel') ui.openPanel(target.tab);
  else if (target.type === 'side') ui.openSide(target.view);
  else if (target.type === 'assistant') ui.setAssistantOpen(true);
  else ui.openOverlay({ kind: 'repo' });
}

/**
 * The open tickets that still have no spec: how many, and the question. The
 * list is on screen and numbered — none of it is read out.
 */
export function ticketsReport(shown: number, total = shown): string {
  if (shown === 0) return 'No ticket is waiting for a plan.';
  return total > shown ? `${total} tickets, ${shown} on screen. Which one?` : `${shown} tickets on screen. Which one?`;
}

export interface Briefing {
  /** the line that is spoken */
  say: string;
  /** the briefing itself, markdown, in the interface language */
  detail: string;
}

/**
 * Where things stand — Octo's version of OpenJarvis's morning digest, made of
 * what this app knows instead of mail and calendar: what waits on the user,
 * what is being built, what is running, what the tracker holds, what is
 * uncommitted. Deterministic: no run is spent on reading state the app has.
 * `tickets` is null when no tracker answered.
 */
export function briefing(tickets: TicketSummary[] | null, honorific: string): Briefing {
  const specs = useWorkspace.getState().specs;
  const runs = Object.values(useOrchestrator.getState().runs);
  const running = runs.filter((r) => r.status === 'running' || r.status === 'queued');
  const asking = runs.filter((r) => r.ask);
  const git = useGit.getState();
  const changed = git.order.reduce((n, id) => n + (git.repos[id]?.files.length ?? 0), 0);
  const drafting = specs.filter((s) => s.phase === 'requirements' || s.phase === 'plan');
  const building = specs.filter((s) => s.phase === 'build');
  const waits = drafting.length + asking.length;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 19 ? 'Good afternoon' : 'Good evening';
  const facts = [
    waits ? `${waits} ${waits === 1 ? 'waits' : 'wait'} on you` : '',
    running.length ? `${running.length} running` : '',
    tickets?.length ? `${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'} open` : '',
  ].filter(Boolean);
  const say = `${greeting}${honorific ? `, ${honorific}` : ''}. ${facts.length ? `${facts.join(', ')}.` : 'All quiet.'}`;

  const list = (items: string[], max = 6) =>
    [...items.slice(0, max).map((x) => `- ${x}`), ...(items.length > max ? [`- … +${items.length - max}`] : [])].join('\n');
  const sections: string[] = [];
  if (waits)
    sections.push(
      `### ${tr('Waits on you', 'Te espera')}\n${list([
        ...asking.map((r) => `**${[runTaskId(r), r.title ?? r.source].filter(Boolean).join(' ')}** — ${tr('is asking a question', 'hace una pregunta')}`),
        ...drafting.map((s) => `**${s.name}** — ${s.phase === 'plan' ? 'Plan' : 'Requirements'}`),
      ])}`
    );
  if (building.length) sections.push(`### ${tr('In Build', 'En Build')}\n${list(building.map((s) => `**${s.name}**`))}`);
  if (running.length)
    sections.push(
      `### ${tr('Running', 'Corriendo')}\n${list(running.map((r) => [runTaskId(r), r.title ?? r.source].filter(Boolean).join(' ')))}`
    );
  if (tickets?.length)
    sections.push(
      `### ${tr('Open tickets with no plan', 'Tickets abiertos sin plan')}\n${list(tickets.map((t) => `\`${t.key}\` ${t.title}`), 5)}`
    );
  if (git.branch)
    sections.push(
      `### ${tr('Repository', 'Repositorio')}\n- \`${git.branch}\` · ${changed ? tr(`${changed} files changed, not committed`, `${changed} archivos cambiados, sin commit`) : tr('nothing uncommitted', 'nada sin commit')}`
    );
  if (sections.length === 0) sections.push(tr('Nothing is open: no spec in progress, nothing running.', 'No hay nada abierto: ningún spec en curso, nada corriendo.'));
  return { say, detail: sections.join('\n\n') };
}

/** "2 running, 1 queued." — which ones is the *In flight* column's job. */
export function statusReport(): string {
  const runs = Object.values(useOrchestrator.getState().runs);
  const running = runs.filter((r) => r.status === 'running');
  const queued = runs.filter((r) => r.status === 'queued').length;
  if (running.length + queued === 0) return 'Nothing is running.';
  const asking = running.filter((r) => r.ask).length;
  const head = [running.length ? `${running.length} running` : '', queued ? `${queued} queued` : ''].filter(Boolean).join(', ');
  return `${head}.${asking ? ` ${asking} waiting on you.` : ''}`;
}

function stop(taskId: string | null): string {
  const store = useOrchestrator.getState();
  const live = Object.values(store.runs).filter((r) => r.status === 'running' || r.status === 'queued');
  const hit = taskId ? live.filter((r) => runTaskId(r) === taskId) : live;
  if (hit.length === 0) return taskId ? `${taskId} is not running.` : 'Nothing is running.';
  for (const r of hit) {
    void window.octo.claude.cancel(r.requestId);
    store.finishRun(r.requestId, 'cancelled');
  }
  if (taskId) return `Stopped ${taskId}.`;
  return hit.length === 1 ? 'Stopped the one run.' : `Stopped ${hit.length} runs.`;
}

/**
 * Do it. `onLate` reports something that only becomes known after the reply —
 * a draft that failed, a hotfix branch git refused — so the screen can still say it.
 */
export function runVoiceIntent(intent: VoiceIntent, onLate: (message: string) => void): VoiceOutcome {
  const root = useWorkspace.getState().root;
  const late = (what: string) => (e: unknown) => onLate(`${what}: ${e instanceof Error ? e.message : String(e)}`);

  switch (intent.kind) {
    case 'plan': {
      if (!root) return { reply: NO_FOLDER };
      void makePlan(intent.text).catch(late('The drafting failed'));
      return { reply: 'Drafting the plan.' };
    }
    case 'fix': {
      if (!root) return { reply: NO_FOLDER };
      void startFix(intent.text, {
        hotfix: intent.hotfix,
        onBranchError: (message) => onLate(`Hotfix branch refused: ${message}. Still drafting.`),
      }).catch(late('The drafting failed'));
      return { reply: intent.hotfix ? 'Cutting the hotfix. Drafting.' : 'Drafting the fix.' };
    }
    case 'plan-ticket': {
      if (!root) return { reply: NO_FOLDER };
      void makePlanFromTicket(intent.ticket).catch(late('The drafting failed'));
      return { reply: `Drafting the plan for ${intent.ticket.key}.` };
    }
    case 'file-ticket': {
      if (!root) return { reply: NO_FOLDER };
      // The call that was on screen is the call that is sent; the plan follows
      // only once the tracker has answered with the ticket.
      void (async () => {
        const res = await window.octo.tickets.create({ root, providerId: intent.tracker.id, action: intent.action });
        if (!res.ok) throw new Error(res.error ?? 'the tracker refused the call');
        const key = res.key ?? intent.title;
        onLate(`Filed as ${key}. Drafting its plan.`);
        await makePlanFromTicket({
          key,
          title: intent.title,
          description: intent.description,
          url: res.url ?? undefined,
          provider: intent.tracker.id,
          providerLabel: intent.tracker.label,
        });
      })().catch(late('The ticket or its plan failed'));
      return { reply: 'Filing it, then the plan.' };
    }
    case 'run-all': {
      const ui = useUi.getState();
      ui.openSpec(intent.specId, 'build');
      ui.requestAutopilot(intent.specId);
      return { reply: 'Running all tasks.' };
    }
    case 'run-task': {
      const ui = useUi.getState();
      ui.openSpec(intent.specId, 'build');
      ui.requestTask(intent.specId, intent.taskId);
      // Build decides whether it may run (done, running or still blocked): the board shows it.
      return { reply: intent.taskId ? `Starting ${intent.taskId}.` : 'Starting the next task.' };
    }
    case 'draft-plan': {
      const spec = useWorkspace.getState().specs.find((s) => s.id === intent.specId);
      if (!root || !spec) return { reply: 'That spec is gone.' };
      void makePlanForSpec(spec).catch(late('No plan drafted'));
      return { reply: 'Drafting its plan.' };
    }
    case 'approve':
      useUi.getState().openSpec(intent.specId, intent.stage);
      return { reply: 'Approve it on screen.', close: true };
    case 'stop':
      return { reply: stop(intent.taskId) };
    case 'status':
      return { reply: statusReport() };
    case 'open':
      open(intent.target);
      return { reply: `Opening ${intent.label}.`, close: true };
    case 'open-spec':
      useUi.getState().openSpec(intent.specId, intent.stage);
      return { reply: 'Opening it.', close: true };
    case 'ask':
      useChat.getState().setPendingPrompt(intent.text);
      useUi.getState().setAssistantOpen(true);
      return { reply: 'Over to the Assistant.', close: true };
    case 'blocked':
      return { reply: intent.reason };
    // These are answered by the store: they ask the tracker, or Claude.
    case 'briefing':
      return { reply: 'One moment.' };
    case 'tickets':
      return { reply: 'Checking the tracker.' };
    case 'unknown':
      return { reply: 'No command in that.' };
  }
}
