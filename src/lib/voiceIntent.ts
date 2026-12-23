import type { ActiveRun, SpecMeta, TicketAction, TicketSummary } from '../../electron/shared/types';
import type { ActivityView, LibrarySection, PanelTab, SideView, SpecStage, Surface } from '../stores/ui';

/**
 * What a spoken sentence asks Octo to do.
 *
 * The parser is **deterministic and local** — a table of phrasings in English
 * and Spanish, matched against the transcript. No run is spent on working out
 * what was said: a command that costs a Claude call before it does anything is
 * a slower way to click a button, and a model that may *reinterpret* "stop T3"
 * is the wrong thing between a voice and a cancel.
 *
 * It also never acts. `parseVoiceCommand` returns an intent, `needsConfirm`
 * says whether the user must say yes first, and `voiceActions` carries it out.
 * The rule is the one the tickets follow: what starts a run or writes is shown
 * before it happens; what only reads or navigates is immediate.
 */

/** A place a voice command can open, as the ui store names it. */
export type VoiceTarget =
  | { type: 'surface'; surface: Exclude<Surface, 'spec'> }
  | { type: 'activity'; view: ActivityView }
  | { type: 'library'; section: LibrarySection }
  | { type: 'panel'; tab: PanelTab }
  | { type: 'side'; view: SideView }
  | { type: 'assistant' }
  | { type: 'repo' };

/** The tracker a new ticket would be filed in. */
export interface VoiceTracker {
  id: string;
  label: string;
}

export type VoiceIntent =
  /** `tracker` is set by the store when one is connected: the card then offers the ticket first */
  | { kind: 'plan'; text: string; tracker?: VoiceTracker }
  /** where things stand, said in a line and shown in full — OpenJarvis's "good morning" */
  | { kind: 'briefing' }
  /** list the tracker's open tickets that have no spec yet */
  | { kind: 'tickets' }
  /** draft requirements + plan from a ticket picked off that list */
  | { kind: 'plan-ticket'; ticket: TicketSummary }
  /** file a drafted ticket — `action` is the literal call, shown before it is sent — then plan it */
  | {
      kind: 'file-ticket';
      text: string;
      title: string;
      description: string;
      tracker: VoiceTracker;
      action: TicketAction;
    }
  | { kind: 'fix'; text: string; hotfix: boolean }
  | { kind: 'run-all'; specId: string; specName: string }
  /** one task of a spec in Build: `taskId: null` = the next one that can run ("continue") */
  | { kind: 'run-task'; specId: string; specName: string; taskId: string | null }
  /** draft the plan of a spec that exists and has none yet */
  | { kind: 'draft-plan'; specId: string; specName: string }
  /** approving is done on the gate bar, which knows why it may be blocked: this opens it */
  | { kind: 'approve'; specId: string; specName: string; stage: SpecStage }
  | { kind: 'stop'; taskId: string | null }
  | { kind: 'open'; target: VoiceTarget; label: string }
  | { kind: 'open-spec'; specId: string; specName: string; stage: SpecStage }
  | { kind: 'status' }
  | { kind: 'ask'; text: string }
  /** understood, and cannot be done right now — `reason` says why, in the reply's voice */
  | { kind: 'blocked'; reason: string }
  | { kind: 'unknown'; text: string };

export interface VoiceContext {
  specs: SpecMeta[];
  activeSpecId: string | null;
  runs: ActiveRun[];
}

/** Starts a run or writes: shown first, done on "confirm". */
export function needsConfirm(intent: VoiceIntent): boolean {
  return (
    intent.kind === 'plan' ||
    intent.kind === 'fix' ||
    intent.kind === 'run-all' ||
    intent.kind === 'run-task' ||
    intent.kind === 'draft-plan' ||
    intent.kind === 'plan-ticket' ||
    intent.kind === 'file-ticket'
  );
}

/** Lower case, no accents, same length — so an index in it is an index in the original. */
function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** "Octo, …", "hey Octo …", trailing full stops: what a dictation adds around a command. */
export function tidyUtterance(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/^[\s¿¡"'«]+/, '')
    .replace(/^\s*(?:(?:hey|oye|che|ok|okay)\s+)?(?:octo|okto|octa|otto)\b[\s,.:;!-]*/i, '')
    .replace(/[\s.!¡¿?]+$/g, '')
    // "hola Octo", "gracias, Octo": the name at the end is not part of the command either
    .replace(/[\s,]+(?:octo|okto)$/i, '')
    .trim();
}

const YES = /^(?:si|sip|dale|confirmar?|confirma|confirmo|confirmado|adelante|procede|proceda|hacelo|hazlo|yes|yep|yeah|confirm|confirmed|proceed|go ahead|do it|go)$/;
const NO = /^(?:no|cancelar?|cancela|descartar?|descarta|olvidalo|nada|cancel|discard|never mind|nevermind|forget it|stop)$/;

/** While something waits for a yes: is this the yes, the no, or a new command? */
export function confirmWord(raw: string): 'yes' | 'no' | null {
  const f = fold(tidyUtterance(raw));
  if (YES.test(f)) return 'yes';
  if (NO.test(f)) return 'no';
  return null;
}

/** While a plan waits and a tracker is connected: "no ticket, just the plan". */
export function planOnlyWord(raw: string): boolean {
  return /^(?:no|sin ticket|sin el ticket|solo el plan|solo plan|el plan solo|nada de ticket|no ticket|without (?:a |the )?ticket|just (?:the )?plan|plan only|only the plan)$/.test(
    fold(tidyUtterance(raw))
  );
}

/** While a plan waits and a tracker is connected: "with the ticket". */
export function ticketFirstWord(raw: string): boolean {
  return /^(?:ticket|tiquet|con ticket|con el ticket|el ticket|primero el ticket|el ticket primero|crea(?:r)? el ticket|crealo|crea el ticket y el plan|ticket y plan|ticket first|the ticket|with (?:a |the )?ticket|file (?:it|a ticket|the ticket)|ticket and plan|both|los dos|las dos cosas|ambos)$/.test(
    fold(tidyUtterance(raw))
  );
}

/** With an answer from Claude on screen: "plan that", "armá un plan con eso". */
export function planFromThatWord(raw: string): boolean {
  return /^(?:(?:arma|armame|hace|haceme|crea|genera|make|create|draft)\s+)?(?:(?:un|el|a|the)\s+)?(?:plan\s+(?:con|de|sobre|para|from|with|for|of|on|out of)\s+(?:eso|esto|esa respuesta|la respuesta|that|this|it|that answer|the answer)|plan\s+(?:it|that|this)|planealo|planificalo|planea eso|planifica eso)$/.test(
    fold(tidyUtterance(raw))
  );
}

const ORDINALS: RegExp[] = [
  /^(?:1|uno|una|primero|primer|primera|one|first)$/,
  /^(?:2|dos|segundo|segunda|two|second)$/,
  /^(?:3|tres|tercero|tercer|tercera|three|third)$/,
  /^(?:4|cuatro|cuarto|cuarta|four|fourth)$/,
  /^(?:5|cinco|quinto|quinta|five|fifth)$/,
  /^(?:6|seis|sexto|sexta|six|sixth)$/,
  /^(?:7|siete|septimo|septima|seven|seventh)$/,
  /^(?:8|ocho|octavo|octava|eight|eighth)$/,
  /^(?:9|nueve|noveno|novena|nine|ninth)$/,
];

/** What a dictation puts around the ticket it means: "seguí con el segundo", "plan for APS-14". */
const PICK_LEAD =
  /^(?:(?:segui|seguir|sigamos|sigo|continua|continuar|vamos|dale|anda|quiero|elijo|elegi|toma|agarra|usa|continue|go|pick|take|choose|use|start|i want|let's do|lets do)\s+)?(?:(?:con|with|on)\s+)?(?:(?:arma|armame|hace|haceme|make|draft)\s+)?(?:(?:el|un|the|a)\s+)?(?:plan\s+(?:para|de|del|for|of)\s+)?(?:(?:el|la|the)\s+)?(?:(?:ticket|tiquet|issue|numero|number|opcion|option)\s+)?(?:(?:el|la|the|numero|number)\s+)?/;

/**
 * The ticket a sentence picks off the list on screen, or null.
 *
 * `strict` accepts only what cannot be something else — a position ("the
 * second", "3") or the ticket's own key, however the dictation spaced it
 * ("APS 14"). Without it, words shared with exactly one title count too; that
 * is tried only after the sentence failed to be any other command.
 */
export function pickTicket(raw: string, tickets: TicketSummary[], strict: boolean): TicketSummary | null {
  if (tickets.length === 0) return null;
  const said = fold(tidyUtterance(raw))
    .replace(PICK_LEAD, '')
    .replace(/\s+(?:one|de la lista|on the list|in the list|ticket)$/, '')
    .trim();
  if (!said) return null;
  const n = ORDINALS.findIndex((re) => re.test(said));
  if (n >= 0) return tickets[n] ?? null;
  if (/^(?:ultimo|ultima|el ultimo|la ultima|last|the last one|the last)$/.test(said)) return tickets[tickets.length - 1];
  const squash = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
  const key = squash(said);
  const byKey = tickets.filter((t) => squash(t.key) === key);
  if (byKey.length === 1) return byKey[0];
  // "14" for APS-14, when only one key ends in that number.
  if (/^\d+$/.test(key)) {
    const byNumber = tickets.filter((t) => (t.key.match(/(\d+)\s*$/)?.[1] ?? '') === key);
    if (byNumber.length === 1) return byNumber[0];
  }
  if (strict) return null;
  const words = said
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !/^(?:del|los|las|une?|una|que|con|para|por|the|for|with|about|one|that|ese|esa|ticket)$/.test(w));
  if (words.length === 0) return null;
  const scored = tickets
    .map((t) => {
      const hay = fold(`${t.key} ${t.title}`);
      return { t, score: words.filter((w) => hay.includes(w)).length / words.length };
    })
    .filter((x) => x.score >= 0.6)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return null;
  // Two titles that fit equally well is a question, not an answer.
  if (scored.length > 1 && scored[1].score === scored[0].score) return null;
  return scored[0].t;
}

const OPEN = '(?:abri|abrir|abre|abrime|open|mostra|mostrame|muestra|muestrame|show me|show|ir a|anda a|ve a|go to|llevame a|take me to|veamos)';

const TARGETS: { re: RegExp; target: VoiceTarget; label: string }[] = [
  { re: /^(?:home|inicio|el inicio|the board|el tablero)$/, target: { type: 'surface', surface: 'home' }, label: 'Home' },
  { re: /^(?:learn|aprender|las guias|guias|guides|the guides)$/, target: { type: 'surface', surface: 'learn' }, label: 'Learn' },
  { re: /^(?:activity|actividad|analytics|analiticas|las analiticas)$/, target: { type: 'activity', view: 'specs' }, label: 'Activity › Analytics' },
  { re: /^(?:context|contexto|el contexto)$/, target: { type: 'activity', view: 'context' }, label: 'Activity › Context' },
  { re: /^(?:reviews|las reviews|revisiones|pull requests|los pull requests|prs)$/, target: { type: 'activity', view: 'reviews' }, label: 'Activity › Reviews' },
  { re: /^(?:graph|grafo|el grafo|the graph)$/, target: { type: 'activity', view: 'graph' }, label: 'Activity › Graph' },
  { re: /^(?:library|libreria|la libreria|biblioteca|la biblioteca|agents|los agents|agentes|los agentes)$/, target: { type: 'library', section: 'agents' }, label: 'Library › Agents' },
  { re: /^(?:skills|las skills)$/, target: { type: 'library', section: 'skills' }, label: 'Library › Skills' },
  { re: /^(?:hooks|los hooks)$/, target: { type: 'library', section: 'hooks' }, label: 'Library › Hooks' },
  { re: /^(?:steering|el steering)$/, target: { type: 'library', section: 'steering' }, label: 'Library › Steering' },
  { re: /^(?:routing|el routing|ruteo)$/, target: { type: 'library', section: 'routing' }, label: 'Library › Routing' },
  { re: /^(?:tickets|los tickets|trackers?)$/, target: { type: 'library', section: 'tickets' }, label: 'Library › Tickets' },
  { re: /^(?:appearance|apariencia|la apariencia|themes?|temas?|el tema)$/, target: { type: 'library', section: 'appearance' }, label: 'Library › Appearance' },
  { re: /^(?:settings|ajustes|los ajustes|configuracion|la configuracion|preferencias)$/, target: { type: 'library', section: 'settings' }, label: 'Settings' },
  { re: /^(?:runs|los runs|corridas|las corridas|the runs)$/, target: { type: 'panel', tab: 'runs' }, label: 'Panel › Runs' },
  { re: /^(?:terminal|la terminal|terminals|terminales|the terminal)$/, target: { type: 'panel', tab: 'terminals' }, label: 'Panel › Terminal' },
  { re: /^(?:history|historial|el historial|the history)$/, target: { type: 'panel', tab: 'history' }, label: 'Panel › History' },
  { re: /^(?:explorer|explorador|el explorador|files|archivos|los archivos|the files)$/, target: { type: 'side', view: 'explorer' }, label: 'Explorer' },
  { re: /^(?:search|buscar|busqueda|la busqueda)$/, target: { type: 'side', view: 'search' }, label: 'Search' },
  { re: /^(?:changes|cambios|los cambios|the changes|diff|el diff)$/, target: { type: 'side', view: 'changes' }, label: 'Changes' },
  { re: /^(?:specs|los specs|the specs)$/, target: { type: 'side', view: 'specs' }, label: 'Specs' },
  { re: /^(?:assistant|el assistant|asistente|el asistente|the assistant|chat|el chat)$/, target: { type: 'assistant' }, label: 'Assistant' },
  { re: /^(?:repository|repositorio|el repositorio|repo|el repo|the repository|branches|ramas|las ramas)$/, target: { type: 'repo' }, label: 'Repository' },
];

/** The spec a name most plausibly refers to: shared words, not an exact title. */
function findSpec(specs: SpecMeta[], said: string): SpecMeta | null {
  const words = fold(said).split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  if (words.length === 0) return null;
  let best: SpecMeta | null = null;
  let bestScore = 0;
  for (const s of specs) {
    const hay = fold(`${s.name} ${s.id}`);
    const score = words.filter((w) => hay.includes(w)).length / words.length;
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return bestScore >= 0.5 ? best : null;
}

const STAGE_FOR_PHASE: Record<SpecMeta['phase'], SpecStage> = {
  requirements: 'define',
  plan: 'plan',
  build: 'build',
  done: 'build',
};

export function parseVoiceCommand(raw: string, ctx: VoiceContext): VoiceIntent {
  const text = tidyUtterance(raw);
  const f = fold(text);
  if (!f) return { kind: 'unknown', text: '' };
  /** the original words from where group `i` of a match on the folded text starts */
  const tail = (m: RegExpMatchArray, i: number) => text.slice(f.lastIndexOf(m[i])).trim();
  let m: RegExpMatchArray | null;

  // Refused outright, by its leading verb only — "make a plan to delete the
  // legacy endpoint" is still a plan. Without this the sentence would fall to
  // `unknown` and be offered as a plan *to* delete, which reads like consent.
  if (
    /^(?:borra|borrar|borrame|elimina|eliminar|delete|remove|revert|revertir|reverti|revierte|deshace|deshacer|undo|merge|mergea|mergear|fusiona|fusionar|reset|resetea|resetear|force push|push)\b/.test(f)
  )
    return {
      kind: 'blocked',
      reason: 'Not by voice. Use the screen that confirms it.',
    };

  // What is running — before "show me …", which it often starts with.
  if (
    /\b(?:que|what|what's|whats|which)\b.*\b(?:corriendo|corre|running|en vuelo|in flight|pasando|going on|haciendo)\b/.test(f) ||
    /^(?:estado|status|status report|reporte|como venimos|como vamos|how are we doing|report)$/.test(f)
  )
    return { kind: 'status' };

  // The briefing: a greeting, or asking to be caught up.
  if (
    /^(?:buen dia|buenos dias|buenas tardes|buenas noches|buenas|hola|good morning|good afternoon|good evening|morning|hello|hi|briefing|brief me|morning digest|digest|resumen|el resumen|dame (?:el|un) resumen|resumime|resumime todo|poneme al dia|ponerme al dia|catch me up|bring me up to speed|where are we|where do we stand|como estamos|donde estamos|en que estamos|que tenemos(?: hoy)?|que hay(?: para)? hoy)$/.test(f)
  )
    return { kind: 'briefing' };

  // The tracker's open tickets — "find the next ticket", "what's next?". Before
  // "show me …" so a list of tickets is not mistaken for the Library's Tickets
  // screen; "open tickets" (the verb *open*) still goes there.
  if (
    /^(?:que sigue|que hay para hacer|con (?:que|cual) (?:sigo|seguimos|continuo)|what(?:'s| is|s)? next|what next|what should i (?:do|work on)(?: next)?)$/.test(f) ||
    (/^(?:(?:busca|buscame|buscar|trae|traeme|dame|decime|lista|listame|listar|mostra|mostrame|muestra|muestrame|find|find me|get|fetch|list|show me|show|give me|tell me|what is|what's|whats|what are|which is|which are|cual es|cuales son|que)\s+)?(?:(?:(?:la|una|the|a)\s+)?(?:lista|listado|list)\s+(?:de|of)\s+)?(?:(?:el|los|la|las|the|my|mi|mis)\s+)?(?:(?:proximo|proximos|proxima|proximas|siguiente|siguientes|next|open|abiertos|pendientes|pending)\s+)?(?:tickets?|tiquets?|issues?|tareas?\s+(?:del|de el|en el|from the|in the|on the)\s+tracker)(?:\s+(?:abiertos?|pendientes?|open|pending|hay|tengo|tenemos|del tracker|de el tracker|en el tracker|from the tracker|in the tracker|on the tracker|de jira|del jira|en jira|from jira|in jira|que sigue|que siguen|sigue|siguen|is next|are next|next|para seguir|para planear|to plan|sin plan|without a plan))*$/.test(
      f
    ) &&
      // "open tickets" keeps meaning the screen: *open* is the navigation verb.
      !/^open\s+(?:the\s+)?tickets?$/.test(f))
  )
    return { kind: 'tickets' };

  // Stop a task, or everything.
  m = f.match(/^(?:para|parar|pare|deten|detene|detener|frena|frenar|corta|stop|halt|cancela|cancelar|cancel|kill)\s+(?:la\s+|el\s+|the\s+)?(?:tarea\s+|task\s+|run\s+(?:de\s+)?)?(t\s?-?\s?\d+|todo|todos|todas|all|everything|las tareas|los runs|all tasks|all runs)$/);
  if (m) {
    const id = /^t/.test(m[1]) && /\d/.test(m[1]) ? `T${m[1].replace(/\D/g, '')}` : null;
    return { kind: 'stop', taskId: id };
  }

  // The spec a Build command is about: the one named, else the one open, else
  // the only one in Build.
  const buildSpec = (named?: string): SpecMeta | string => {
    const building = ctx.specs.filter((s) => s.phase === 'build');
    if (named) {
      const hit = findSpec(building, named);
      return hit ?? 'No spec in Build matches that.';
    }
    const spec = building.find((s) => s.id === ctx.activeSpecId) ?? (building.length === 1 ? building[0] : null);
    if (spec) return spec;
    return building.length === 0 ? 'No spec is in Build.' : `${building.length} specs are in Build. Open one first.`;
  };
  const RUN = '(?:corre|correr|ejecuta|ejecutar|lanza|lanzar|arranca|arrancar|empeza|empezar|inicia|iniciar|run|start|execute|launch)';
  const CONTINUE = '(?:continua|continuar|continue|resume|retoma|retomar|segui|seguir|sigamos|go on|carry on)';

  // One task by its id: "run T3", "retry T2", "continuá con T4".
  m = f.match(new RegExp(`^(?:${RUN}|${CONTINUE}|retry|rerun|reintenta|reintentar|repeti|repetir)\\s+(?:con\\s+|with\\s+)?(?:la\\s+|el\\s+|the\\s+)?(?:tarea\\s+|task\\s+)?t\\s?-?\\s?(\\d+)$`));
  if (m) {
    const spec = buildSpec();
    if (typeof spec === 'string') return { kind: 'blocked', reason: spec };
    return { kind: 'run-task', specId: spec.id, specName: spec.name, taskId: `T${m[1]}` };
  }

  // The next task: "continue", "continuar tarea", "run the next task".
  if (
    new RegExp(`^${CONTINUE}(?:\\s+(?:con\\s+|with\\s+)?(?:la\\s+|las\\s+|el\\s+|the\\s+)?(?:tarea|tareas|task|tasks|trabajo|work|build|plan|siguiente(?:\\s+tarea)?|proxima(?:\\s+tarea)?|next(?:\\s+task)?))?$`).test(f) ||
    new RegExp(`^(?:${RUN}\\s+)?(?:la\\s+|the\\s+)?(?:siguiente|proxima|next)\\s+(?:tarea|task)$`).test(f) ||
    new RegExp(`^${RUN}\\s+(?:la\\s+|the\\s+)?(?:siguiente|proxima|next(?:\\s+one)?)$`).test(f)
  ) {
    const spec = buildSpec();
    if (typeof spec === 'string') return { kind: 'blocked', reason: spec };
    return { kind: 'run-task', specId: spec.id, specName: spec.name, taskId: null };
  }

  // Run a plan's tasks: "run all", "ejecutar plan", "run the plan for invoices".
  m = f.match(new RegExp(`^${RUN}\\s+(?:todas?\\s+las\\s+tareas|todo|las\\s+tareas|(?:el\\s+)?plan|(?:el\\s+)?build|all(?:\\s+(?:the\\s+)?tasks)?|the\\s+tasks|(?:the\\s+)?plan|everything)(?:\\s+(?:de|del|of|for|para)\\s+(?:(?:el|la|the)\\s+)?(.+))?$`));
  if (m) {
    const spec = buildSpec(m[1]);
    if (typeof spec === 'string') return { kind: 'blocked', reason: spec };
    return { kind: 'run-all', specId: spec.id, specName: spec.name };
  }

  // Approving happens on the gate bar — it knows what blocks it. Open it there.
  if (/^(?:aproba|aprobar|aprueba|aprobalo|apruebo|approve|approve it)(?:\s+.+)?$/.test(f)) {
    const spec = ctx.specs.find((s) => s.id === ctx.activeSpecId);
    if (!spec || spec.phase === 'done') return { kind: 'blocked', reason: 'Open the spec to approve first.' };
    return { kind: 'approve', specId: spec.id, specName: spec.name, stage: STAGE_FOR_PHASE[spec.phase] };
  }

  // "Make the plan", with no requirement after it: the plan of the spec that is open.
  if (/^(?:arma|armame|hace|haceme|hacer|crea|crear|genera|generar|redacta|redactar|escribi|escribir|prepara|preparar|make|create|draft|write|prepare)\s+(?:me\s+)?(?:(?:un|el|a|the)\s+)?plan(?:\s+(?:de|del|of|for)\s+(?:este|this|the|el)\s+spec)?$/.test(f)) {
    const spec = ctx.specs.find((s) => s.id === ctx.activeSpecId);
    if (!spec) return { kind: 'blocked', reason: 'Plan what? Say “plan”, then the work.' };
    if (spec.phase === 'build' || spec.phase === 'done') return { kind: 'blocked', reason: 'That plan is approved. Say “run the plan”.' };
    return { kind: 'draft-plan', specId: spec.id, specName: spec.name };
  }

  // A hotfix or a bugfix: the short path.
  m = f.match(/^(hotfix|bugfix|arregla|arreglame|arreglar|corregi|corrige|corregir|repara|reparar|fix)\b[\s:,]*(?:(?:el|la|los|las|un|una|the|a|an)\s+)?(?:(?:bug|error|problema|issue)\s+(?:(?:de|del|en|con|in|of|with|where|que)\s+)?)?(.+)$/);
  if (m && m[2]) return { kind: 'fix', text: tail(m, 2), hotfix: m[1] === 'hotfix' || /\bhotfix\b/.test(f) };

  // Make a plan.
  m = f.match(/^(?:(?:arma|armame|arme|hace|haceme|hacer|crea|creame|crear|genera|generame|redacta|prepara|make|create|draft|write|prepare|build)\s+)?(?:me\s+)?(?:(?:un|el|a|the)\s+)?plan\s+(?:para|de|sobre|for|to|about|que)\s+(.+)$/);
  if (m) return { kind: 'plan', text: tail(m, 1) };
  m = f.match(/^(?:planifica|planificar|planea|planear|plan)\s+(.+)$/);
  if (m) return { kind: 'plan', text: tail(m, 1) };

  // Ask the Assistant.
  m = f.match(/^(?:pregunta|preguntale|preguntar|consulta|consultale|ask)\s+(?:(?:al|a|the|el)\s+)?(?:(?:assistant|asistente|claude)\b[\s,:]*)?(.+)$/);
  if (m) return { kind: 'ask', text: tail(m, 1) };

  // Open a document of a spec: "open the plan for invoices".
  m = f.match(new RegExp(`^${OPEN}\\s+(?:(?:el|la|los|las|the)\\s+)?(spec|plan|requirements|requisitos|requerimientos|build|tareas|tasks)\\s+(?:(?:de|del|of|for|para)\\s+)?(.+)$`));
  if (m) {
    const spec = findSpec(ctx.specs, m[2]);
    if (spec) {
      const stage: SpecStage =
        m[1] === 'plan' ? 'plan' : /^(?:build|tareas|tasks)$/.test(m[1]) ? 'build' : /^(?:requirements|requisitos|requerimientos)$/.test(m[1]) ? 'define' : STAGE_FOR_PHASE[spec.phase];
      return { kind: 'open-spec', specId: spec.id, specName: spec.name, stage };
    }
    return { kind: 'blocked', reason: 'No spec matches that.' };
  }

  // Open a screen.
  m = f.match(new RegExp(`^${OPEN}\\s+(.+)$`));
  if (m) {
    const hit = TARGETS.find((t) => t.re.test(m![1]));
    if (hit) return { kind: 'open', target: hit.target, label: hit.label };
    const spec = findSpec(ctx.specs, m[1]);
    if (spec) return { kind: 'open-spec', specId: spec.id, specName: spec.name, stage: STAGE_FOR_PHASE[spec.phase] };
  }

  return { kind: 'unknown', text };
}

/** `T3` out of a run, however the registry spelled it. */
export function runTaskId(run: ActiveRun): string | null {
  return run.taskId ? run.taskId.toUpperCase() : null;
}
