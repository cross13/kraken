import { isMultiRepo } from '../../../electron/shared/repos';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  PanelRight,
  Check,
  ChevronDown,
  FileText,
  ListChecks,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Stethoscope,
  HelpCircle,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useChat } from '../../stores/chat';
import { useOrchestrator } from '../../stores/orchestrator';
import { useUi } from '../../stores/ui';
import { cn } from '../../lib/cn';
import { isEditable, isMod } from '../../lib/shortcut';
import { tr, useT } from '../../lib/i18n';
import { TaskRunner } from './TaskRunner';
import { EmptyDocCard, SpecDocument } from './SpecDocument';
import { SpecReview } from './SpecReview';
import { RequirementsReview } from './RequirementsReview';
import { ZenReader } from './ZenReader';
import { StageBriefing } from './StageBriefing';
import { DraftActivity, useTick } from './DraftActivity';
import { STEP_LABEL, sinceClock, useActivityVerb, useSpecActivity } from '../../lib/specActivity';
import { ShipView } from './ShipView';
import { MarkdownEditor } from '../MarkdownEditor';
import { OctoMark } from '../OctoMark';
import {
  draftSpecDoc,
  firstStageFile,
  groundingText,
  skillsFor,
  type SpecDocFile,
} from '../../lib/specActions';
import { isStubDoc } from '../../lib/specDoc';
import { checkDocument, fixInstructions } from '../../lib/formatCheck';
import { matchingSkills, routeAgent } from '../../lib/agentRouter';
import { resolveAgent } from '../../lib/verifyLibrary';
import { hasDecisionsSection, parseOpenQuestions } from '../../lib/openQuestions';
import { surfaceQuestions } from '../../lib/specQuestions';
import { QuestionsView } from './QuestionsView';
import type { SkillMeta, SpecMeta, SpecPhase } from '../../../electron/shared/types';
import { extractTasksSection } from '../../../electron/shared/planTasks';
import { planBasis, tasksBasis, tasksMatchPlan } from '../../../electron/shared/docBasis';
import { ClaudePanel, STEP_PROMPT_ID, type PanelAction } from './ClaudePanel';
import { RunVisual } from './RunVisual';

const PHASE_ORDER: SpecPhase[] = ['requirements', 'plan', 'build', 'done'];

/** The file each document key is called on disk — what Read shows as its name. */
const DOC_FILE_NAMES: Record<SpecDocFile, string> = {
  requirements: 'requirements.md',
  bugfix: 'bugfix.md',
  plan: 'plan.md',
  tasks: 'tasks.md',
};

/**
 * The spec's steps, in the order the header lists them. It is the one switch on
 * this screen: the three documents, plus the two stops that used to hide in
 * sub-tab rows (Clarify inside Plan, Ship inside Build).
 *
 * The `ui` store still knows only three stages (`define` / `plan` / `build`);
 * Clarify and Ship are local refinements of `plan` and `build`, so
 * `openSpec(id, stage)` keeps working for every caller.
 */
type Step = 'requirements' | 'clarify' | 'plan' | 'tasks' | 'build' | 'ship';

/**
 * How a document is shown: hand-editing the markdown, or reviewing it.
 *
 * There used to be four (Source, Cards, Review, Edit) plus Zen. Source was a
 * read-only Edit, and Cards and Zen were both "rendered reading" — so what is
 * left is the two things you *do* to a document, and **Read** (Zen) as a button.
 */
type DocView = 'edit' | 'review';

/**
 * Which view a document opens on: **Edit** while it is empty (there is nothing
 * to review, and Edit is where the work is), **Review** once it has content.
 */
function defaultViewFor(content: string): DocView {
  return content.trim() ? 'review' : 'edit';
}

const openQuestionsIn = (md: string) =>
  parseOpenQuestions(md).questions.filter((q) => !q.resolved).length;

/** True while the Spec surface is what the editor area shows (no file/diff tab over it). */
function specOnScreen(): boolean {
  const ui = useUi.getState();
  return ui.surface === 'spec' && ui.activeTabId === null;
}

/**
 * The Spec surface — one continuous guided flow per spec.
 *
 * One header (the spec + the step row), one toolbar that exists only while a
 * document is on screen, the document, and one gate bar whose single filled
 * button moves the spec forward. Build executes inline; Ship is the last step.
 */
export function SpecFlow({ specId }: { specId: string }) {
  const t = useT();
  const root = useWorkspace((s) => s.root)!;
  const refreshSpecs = useWorkspace((s) => s.refreshSpecs);
  const deleteSpec = useWorkspace((s) => s.deleteSpec);
  const stage = useUi((s) => s.specStage);
  const setStage = useUi((s) => s.setSpecStage);
  const closeSpec = useUi((s) => s.closeSpec);
  const openOverlay = useUi((s) => s.openOverlay);
  const zenOpen = useUi((s) => s.zenOpen);
  const setZen = useUi((s) => s.setZen);
  const specAsideOpen = useUi((s) => s.specAsideOpen);
  const toggleSpecAside = useUi((s) => s.toggleSpecAside);

  const [meta, setMeta] = useState<SpecMeta | null>(null);
  const [files, setFiles] = useState<Record<string, string>>({});
  // Each document remembers how it was last shown. Empty until a document is
  // actually opened, because the default depends on what is in it.
  const [views, setViews] = useState<Record<string, DocView>>({});
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [surfacing, setSurfacing] = useState(false);
  const [surfaceNote, setSurfaceNote] = useState<string | null>(null);
  // The build phase's three steps: Tasks (tasks.md, read before anything runs —
  // `doc`), Build (the board — `tasks`) and Ship.
  const [buildTab, setBuildTab] = useState<'tasks' | 'doc' | 'ship'>('tasks');
  // The gate just passed, so the step it opened can say so and offer the way
  // back. Approving never starts a run: this strip is how the user learns that.
  const [justApproved, setJustApproved] = useState<{ from: Step; to: Step } | null>(null);
  // Plan's two: the Clarify step and the plan document.
  const [planTab, setPlanTab] = useState<'clarify' | 'doc'>('doc');
  // Set when a plan run came back with questions instead of a plan, so the jump
  // to Clarify is explained instead of just happening.
  const [clarifyNote, setClarifyNote] = useState<number | null>(null);
  // The plan's one round of asking is spent — a run stopped without drafting,
  // or the question finder came back empty — so the next draft must not stop.
  const [planAsked, setPlanAsked] = useState(false);

  const debounceRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  /** The keystrokes the 400 ms autosave has not written yet. */
  const pendingRef = useRef<{ file: SpecDocFile; value: string } | null>(null);

  // Reads race: a task finishing, a draft finishing and a phase change can each
  // ask for one within a few ms, and an older answer landing last used to put
  // the screen back a step. Only the newest read is applied — and only when it
  // differs, so a reload that changes nothing re-renders nothing (the board, the
  // review and the format check all hang off `files`).
  const loadSeq = useRef(0);
  const load = async () => {
    const seq = ++loadSeq.current;
    const res = await window.octo.specs.read(root, specId);
    if (seq === loadSeq.current) {
      setMeta((prev) => (prev && JSON.stringify(prev) === JSON.stringify(res.meta) ? prev : res.meta));
      setFiles((prev) => (sameFiles(prev, res.files) ? prev : res.files));
    }
    return res;
  };

  // The reloads nobody waits on (a run finished somewhere, the store's phase
  // moved) are collapsed into one: a wave of four tasks used to read the spec
  // eight times in a burst, re-rendering the whole flow each time.
  const reloadTimer = useRef<number | null>(null);
  const reloadSoon = () => {
    if (reloadTimer.current !== null) window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => {
      reloadTimer.current = null;
      if (!dirtyRef.current) void load();
    }, 120);
  };
  useEffect(
    () => () => {
      if (reloadTimer.current !== null) window.clearTimeout(reloadTimer.current);
    },
    []
  );

  /** Write what the autosave is still holding — before anything reads the file from disk. */
  const writePending = async () => {
    const p = pendingRef.current;
    if (!p) return;
    pendingRef.current = null;
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const updated = await window.octo.specs.writeFile(root, specId, p.file, p.value);
    setMeta(updated);
    setSaving(false);
    setSavedAt(Date.now());
    if (!pendingRef.current) dirtyRef.current = false;
  };

  useEffect(() => {
    load();
  }, [root, specId]);

  // A phase can move with no run finishing after it — *Run a plan › From a
  // ticket* and Quick plan advance the spec themselves and then navigate. The
  // workspace store hears about it (`refreshAll`); without this the flow kept
  // its old phase and showed "Build is locked" over a spec already in Build.
  const storePhase = useWorkspace((s) => s.specs.find((x) => x.id === specId)?.phase);
  useEffect(() => {
    if (storePhase) reloadSoon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storePhase]);

  // Agents edit spec files from anywhere (Home drafts, hooks, the Assistant).
  // Reload from disk when a Claude run finishes, unless the user has unsaved
  // local edits. Reloading is all this does — it never navigates. A run the
  // registry knows belongs to *another* spec cannot have touched this one, so it
  // is not a reason to re-read; hook runs (started by main) are not in the
  // registry and still count.
  useEffect(() => {
    const off = window.octo.claude.onEvent((ev) => {
      if (ev.type !== 'done' && ev.type !== 'error') return;
      const o = useOrchestrator.getState();
      const run = o.runs[ev.requestId] ?? o.log.find((r) => r.requestId === ev.requestId);
      if (run?.specId && run.specId !== specId) return;
      reloadSoon();
    });
    return () => {
      off();
    };
  }, [root, specId]);

  const reqMd = meta ? (files[firstStageFile(meta.kind)] ?? '') : '';
  const openQuestionCount = useMemo(() => openQuestionsIn(reqMd), [reqMd]);
  const openCountRef = useRef(0);
  openCountRef.current = openQuestionCount;

  // Where Claude is working on this spec right now — the step row, the
  // "elsewhere" strip and the activity bar all read the same live runs.
  const activity = useSpecActivity(specId);
  const activityVerb = useActivityVerb();
  const nowTick = useTick(1000);

  // What this spec waits on you for, when nothing runs on it: the activity
  // bar's Spec button shows it as a still orange dot.
  const setSpecWaiting = useUi((s) => s.setSpecWaiting);
  const waitingFor: string | null = !meta || activity.count > 0
    ? null
    : meta.phase === 'requirements' && !isStubDoc(reqMd)
      ? t(`approve ${firstStageFile(meta.kind) === 'bugfix' ? 'the bug analysis' : 'Requirements'}`, `aprobar ${firstStageFile(meta.kind) === 'bugfix' ? 'el análisis del bug' : 'Requirements'}`)
      : meta.phase === 'plan' && openQuestionCount > 0
        ? t(`${openQuestionCount} open questions`, `${openQuestionCount} preguntas abiertas`)
        : meta.phase === 'plan' && !isStubDoc(files.plan ?? '')
          ? t('approve the Plan', 'aprobar el Plan')
          : meta.phase === 'build' &&
              !meta.tasksApprovedAt &&
              !isStubDoc(files.tasks ?? '') &&
              !/^\s*-\s*\[[xX]\]/m.test(files.tasks ?? '')
            ? t('approve the Tasks', 'aprobar las Tasks')
            : null;
  useEffect(() => {
    setSpecWaiting(waitingFor);
  }, [waitingFor, setSpecWaiting]);
  useEffect(() => () => setSpecWaiting(null), [setSpecWaiting]);

  // How many questions were open when this spec's plan run started — the
  // baseline that tells "the run asked something" from "questions were already
  // sitting there".
  const planRunId = useOrchestrator(
    (s) =>
      Object.values(s.runs).find((r) => r.specId === specId && r.source === 'spec:plan')
        ?.requestId ?? null
  );
  const openAtStartRef = useRef(0);
  useEffect(() => {
    if (planRunId) openAtStartRef.current = openCountRef.current;
  }, [planRunId]);

  // React to **this spec's drafting runs** finishing — not to any run anywhere.
  //
  // 1. Re-resolve the view: an empty document opens on Edit, and without this it
  //    stayed on Edit after Claude wrote it, so the draft was read as raw markdown.
  // 2. A plan run may stop to ask instead of drafting. Only when it actually
  //    wrote new questions does the flow move to Clarify, and it says why.
  const lastSpecRun = useOrchestrator(
    (s) =>
      s.log.find((r) => r.specId === specId && r.source.startsWith('spec:')) ?? null
  );
  const seenRunRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const id = lastSpecRun?.requestId ?? null;
    if (seenRunRef.current === undefined) {
      // Whatever finished before this screen mounted is history, not news.
      seenRunRef.current = id;
      return;
    }
    if (id === seenRunRef.current || !lastSpecRun) return;
    seenRunRef.current = id;
    if (lastSpecRun.status !== 'done') return;
    const written = lastSpecRun.source.slice('spec:'.length) as SpecDocFile;
    void (async () => {
      const dirty = dirtyRef.current;
      const res = dirty ? await window.octo.specs.read(root, specId) : await load();
      if (!dirty && res.files[written]?.trim()) {
        setViews((prev) => ({ ...prev, [written]: 'review' }));
      }
      if (written === 'plan' && isStubDoc(res.files.plan ?? '')) {
        // The run ended without a plan. Either way the screen has to say so:
        // a finished run over a still-empty document reads as a hang.
        const pending = openQuestionsIn(res.files[firstStageFile(res.meta.kind)] ?? '');
        setPlanAsked(true);
        if (pending > 0) {
          // Its questions — new ones, or the ones it found still unanswered.
          setPlanTab('clarify');
          setClarifyNote(pending);
        } else {
          setSurfaceNote(
            t(
              'Claude finished without writing the plan and left no question to answer. Draft again — this time it will not stop to ask.',
              'Claude terminó sin escribir el plan y no dejó ninguna pregunta para responder. Redactá de nuevo — esta vez no va a frenar a preguntar.'
            )
          );
        }
      } else if (written === 'plan') {
        setSurfaceNote(null);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastSpecRun]);

  useEffect(() => {
    if (meta?.phase === 'done') setBuildTab('ship');
  }, [meta?.phase]);

  // Which document is on screen right now — null over Clarify, the task board
  // and Ship. It doubles as the key the per-document view is remembered under.
  const docKey: SpecDocFile | null = !meta
    ? null
    : stage === 'define'
      ? firstStageFile(meta.kind)
      : stage === 'plan' && planTab === 'doc'
        ? 'plan'
        : stage === 'build' && buildTab === 'doc'
          ? 'tasks'
          : null;
  const docContent = docKey ? (files[docKey] ?? '') : '';
  const view: DocView = !docContent.trim()
    ? 'edit'
    : ((docKey && views[docKey]) ?? defaultViewFor(docContent));
  const setView = (v: DocView) => {
    if (docKey) setViews((prev) => ({ ...prev, [docKey]: v }));
  };

  // Resolve each document's opening view **once**, the first time it is shown.
  //
  // It has to be latched rather than derived: the default for an empty document
  // is Edit, and a derived one would stop being empty at the first keystroke and
  // close the editor under the user's hands. (A finished draft re-resolves it,
  // above.)
  useEffect(() => {
    if (!docKey || views[docKey]) return;
    setViews((prev) =>
      prev[docKey] ? prev : { ...prev, [docKey]: defaultViewFor(files[docKey] ?? '') }
    );
  }, [docKey, files, views]);

  // ⌘E toggles Edit ↔ Review. (⌘⇧E is the Explorer, hence no shift.)
  useEffect(() => {
    if (!docKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isMod(e) || e.shiftKey || e.key.toLowerCase() !== 'e') return;
      // This component stays mounted behind Home and behind an editor tab;
      // its shortcuts belong to it only while it is what the user is looking at.
      if (!specOnScreen()) return;
      e.preventDefault();
      setViews((prev) => {
        const cur = prev[docKey] ?? defaultViewFor(files[docKey] ?? '');
        return { ...prev, [docKey]: cur === 'edit' ? 'review' : 'edit' };
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // ⌘⇧Z opens Read — the full-window reading mode. Not bound while
  // hand-editing, where the same chord is the textarea's redo.
  const canRead = !!docKey && !!docContent.trim();
  useEffect(() => {
    if (!canRead || view === 'edit') return;
    const onKey = (e: KeyboardEvent) => {
      if (!isMod(e) || !e.shiftKey || e.key.toLowerCase() !== 'z') return;
      // ⌘⇧Z is redo in every text field of the app — never take it from one —
      // and reading only makes sense while the spec is on screen.
      if (!specOnScreen() || isEditable(e.target)) return;
      e.preventDefault();
      setZen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canRead, view, setZen]);

  // Read shows the document on screen, so it leaves with it.
  useEffect(() => {
    if (!docKey && zenOpen) setZen(false);
  }, [docKey, zenOpen, setZen]);

  const audit = useAudit(meta, files, load);

  if (!meta) return <div className="p-6 text-sm text-ink-400">{t('Loading spec…', 'Cargando spec…')}</div>;

  const phaseIdx = PHASE_ORDER.indexOf(meta.phase);
  const shipReady = meta.phase === 'done';
  const firstLabel =
    meta.kind === 'feature' ? 'Requirements' : t('Bug analysis', 'Análisis del bug');

  const step: Step =
    stage === 'define'
      ? 'requirements'
      : stage === 'plan'
        ? planTab === 'clarify'
          ? 'clarify'
          : 'plan'
        : // Ship opens before the last task too: it says what is still open.
          phaseIdx >= 2 && buildTab === 'ship'
          ? 'ship'
          : buildTab === 'doc'
            ? 'tasks'
            : 'build';

  const goStep = (s: Step) => {
    if (s === 'requirements') setStage('define');
    else if (s === 'clarify') {
      setPlanTab('clarify');
      setStage('plan');
    } else if (s === 'plan') {
      setPlanTab('doc');
      setStage('plan');
    } else if (s === 'tasks') {
      setBuildTab('doc');
      setStage('build');
    } else if (s === 'build') {
      setBuildTab('tasks');
      setStage('build');
    } else {
      setBuildTab('ship');
      setStage('build');
    }
  };

  const approveFirst = t(`Approve ${firstLabel} to unlock this step`, `Aprobá ${firstLabel} para habilitar este paso`);
  const reqFile = firstStageFile(meta.kind);
  // The Tasks gate. Advisory: a spec that reached Build another way (Home's
  // *Run a plan*, a task already ticked) has its list read by definition.
  const tasksApproved =
    !!meta.tasksApprovedAt || phaseIdx >= 3 || /^\s*-\s*\[[xX]\]/m.test(files.tasks ?? '');
  // A later document is out of date when its source changed after it was
  // written. Only a recorded basis counts — nothing is guessed for a spec that
  // has none — and nothing is ever rewritten because of it.
  const planStale =
    !!meta.docBasis?.plan &&
    !isStubDoc(files.plan ?? '') &&
    planBasis(files[reqFile] ?? '') !== meta.docBasis.plan;
  const tasksStale =
    !!meta.docBasis?.tasks &&
    !isStubDoc(files.tasks ?? '') &&
    tasksBasis(files.plan ?? '') !== meta.docBasis.tasks &&
    !tasksMatchPlan(files.plan ?? '', files.tasks ?? '');
  /** *Keep as it is*: this document stays, and its source as it is now becomes its basis. */
  const keepStale = async (file: 'plan' | 'tasks') => {
    const updated = await window.octo.specs.setFlow(root, specId, {
      docBasis:
        file === 'plan' ? { plan: planBasis(files[reqFile] ?? '') } : { tasks: tasksBasis(files.plan ?? '') },
    });
    if (updated) setMeta(updated);
  };
  const steps: StepItem[] = [
    { key: 'requirements', label: firstLabel, done: phaseIdx > 0, reachable: true },
    {
      key: 'clarify',
      label: 'Clarify',
      // Optional by nature: it counts as done once its answers are written, or
      // once the plan it exists to inform has been approved.
      done: phaseIdx >= 2 || (phaseIdx >= 1 && openQuestionCount === 0 && hasDecisionsSection(reqMd)),
      reachable: phaseIdx >= 1,
      locked: approveFirst,
      badge: phaseIdx >= 1 && phaseIdx < 2 ? openQuestionCount : 0,
      hint: t(
        'Clarify — the decisions that would change the plan, answered before it is drafted',
        'Clarify — las decisiones que cambiarían el plan, respondidas antes de redactarlo'
      ),
    },
    { key: 'plan', label: 'Plan', done: phaseIdx >= 2, reachable: phaseIdx >= 1, locked: approveFirst, stale: planStale },
    {
      key: 'tasks',
      label: 'Tasks',
      done: tasksApproved,
      reachable: phaseIdx >= 2,
      locked: t('Approve the Plan to unlock Tasks', 'Aprobá el Plan para habilitar Tasks'),
      stale: tasksStale,
      hint: t(
        'Tasks — the task list derived from the plan, read before anything runs',
        'Tasks — la lista de tareas derivada del plan, leída antes de correr nada'
      ),
    },
    {
      key: 'build',
      label: 'Build',
      done: shipReady,
      reachable: phaseIdx >= 2,
      locked: t('Approve the Plan to unlock Build', 'Aprobá el Plan para habilitar Build'),
    },
    {
      key: 'ship',
      label: 'Ship',
      done: !!meta.prUrl,
      reachable: phaseIdx >= 2,
      locked: t('Approve the Plan to unlock Build and Ship', 'Aprobá el Plan para habilitar Build y Ship'),
    },
  ];

  // The live signal on the step row: what moves is Claude working on that step;
  // a still orange dot on the step that waits on you.
  const waitingStep: Step | null = !waitingFor
    ? null
    : meta.phase === 'requirements'
      ? 'requirements'
      : meta.phase === 'plan'
        ? openQuestionCount > 0
          ? 'clarify'
          : 'plan'
        : 'tasks';
  for (const s of steps) {
    s.working = activity.steps.has(s.key);
    s.waiting = s.key === waitingStep;
  }

  const onChange = (v: string) => {
    if (!docKey) return;
    const file = docKey;
    setFiles((prev) => ({ ...prev, [file]: v }));
    dirtyRef.current = true;
    pendingRef.current = { file, value: v };
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    setSaving(true);
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void writePending();
    }, 400);
  };

  // The gate moves the spec, then the screen moves with it — **without** waiting
  // for the rest of the app to catch up. It used to await `refreshAll` (the
  // whole file tree, every agent, skill and hook re-read from disk) before
  // navigating, so on a real repository Approve sat spinning for seconds and
  // read as a hang. Only the spec list changes here; it refreshes behind.
  const approve = async () => {
    const from = stage;
    // An edit typed in the last 400 ms is part of what is being approved, and
    // the next draft reads this document from disk.
    await writePending();
    const updated = await window.octo.specs.advance(root, specId);
    setMeta(updated);
    const res = await load();
    void refreshSpecs();
    // Approving only approves. It used to start the next document's draft as
    // well, so one click did two things and the second could not be declined;
    // drafting is now its own option on the step it opens.
    if (from === 'define') {
      // Clarify is a stop only when there is something to answer.
      const pending = openQuestionsIn(res.files[firstStageFile(updated.kind)] ?? '');
      const to: Step = pending > 0 ? 'clarify' : 'plan';
      goStep(to);
      setJustApproved({ from: 'requirements', to });
    } else if (from === 'plan') {
      goStep('tasks');
      setJustApproved({ from: 'plan', to: 'tasks' });
    }
  };

  /** The Tasks gate: the list was read; Build can run it. */
  const approveTasks = async () => {
    await writePending();
    const updated = await window.octo.specs.setFlow(root, specId, {
      tasksApprovedAt: new Date().toISOString(),
    });
    if (updated) setMeta(updated);
    goStep('build');
    setJustApproved({ from: 'tasks', to: 'build' });
  };

  /** The transition strip's *Undo approval*: the spec goes back exactly one gate. */
  const undoApproval = async () => {
    const ja = justApproved;
    if (!ja) return;
    setJustApproved(null);
    if (ja.from === 'tasks') {
      const updated = await window.octo.specs.setFlow(root, specId, { tasksApprovedAt: null });
      if (updated) setMeta(updated);
      goStep('tasks');
      return;
    }
    const phase: SpecPhase = ja.from === 'requirements' ? 'requirements' : 'plan';
    const updated = await window.octo.specs.setPhase(root, specId, phase);
    setMeta(updated);
    await load();
    void refreshSpecs();
    goStep(ja.from);
  };

  const reopenTasks = async () => {
    const updated = await window.octo.specs.setPhase(root, specId, 'build');
    setMeta(updated);
    await load();
    void refreshSpecs();
    setBuildTab('tasks');
    setStage('build');
  };

  /**
   * Put the spec in any phase by hand — forward past a gate or back to reopen
   * one. Documents are never rewritten; a phase reached this way gets the file
   * its gate would have created (main does that), and no hook fires.
   */
  const moveTo = async (phase: SpecPhase) => {
    if (phase === meta.phase) return;
    await writePending();
    const updated = await window.octo.specs.setPhase(root, specId, phase);
    setMeta(updated);
    await load();
    void refreshSpecs();
    if (phase === 'requirements') goStep('requirements');
    else if (phase === 'plan') goStep('plan');
    else if (phase === 'build') {
      setBuildTab('tasks');
      setStage('build');
    } else goStep('ship');
  };

  // Ask Claude which decisions are still open, then take the user to where they
  // are answered: the Clarify step, or the slide-over while Requirements is
  // still being written (Clarify unlocks with its approval).
  const findQuestions = async (focus?: string) => {
    if (surfacing) return;
    setSurfacing(true);
    setSurfaceNote(null);
    let added = 0;
    try {
      added = await surfaceQuestions(meta, files, firstStageFile(meta.kind), root, focus);
    } finally {
      setSurfacing(false);
    }
    await load();
    if (added > 0) {
      if (meta.phase === 'requirements') openOverlay({ kind: 'questions', specId: meta.id });
      else goStep('clarify');
    } else {
      setPlanAsked(true);
      setSurfaceNote(
        t(
          'Claude found no open decision that would change the plan.',
          'Claude no encontró ninguna decisión abierta que cambie el plan.'
        )
      );
    }
  };

  /**
   * Clarify → Plan: the decisions are written; the plan is drafted only when
   * the user picks that on the Plan step. Its draft will not stop to ask again.
   */
  const clarifyDone = async () => {
    await load();
    setClarifyNote(null);
    setPlanAsked(true);
    goStep('plan');
  };

  const removeSpec = async () => {
    await deleteSpec(meta.id);
    closeSpec();
  };

  // The Plan gate is the one gate with a hard precondition: approving it derives
  // tasks.md from the plan's `## Tasks` section, so a plan without one would land
  // the user in an empty Build stage. A plan written with another tool usually
  // lacks it, so the bar offers *Generate tasks* where Approve would be. Past the
  // gate there is nothing to block: tasks.md is already Build's own copy.
  const gateBlocked =
    docKey === 'plan' && phaseIdx === 1 && !!files.plan?.trim() && extractTasksSection(files.plan) === null
      ? t(
          'This plan has no task list Build can run. Generate tasks with Claude adds a ## Tasks section from the plan and leaves the rest as it is.',
          'Este plan no tiene una lista de tareas que Build pueda ejecutar. Generar tareas con Claude agrega una sección ## Tasks a partir del plan y deja el resto como está.'
        )
      : null;

  // Where each gate leads, and whether it has already been passed.
  const gate: Gate | null = !docKey
    ? null
    : stage === 'define'
      ? {
          label: firstLabel,
          next: openQuestionCount > 0 ? 'Clarify' : 'Plan',
          atGate: phaseIdx === 0,
          blocked: null,
          onApprove: approve,
          onContinue: () => goStep(openQuestionCount > 0 && phaseIdx === 1 ? 'clarify' : 'plan'),
        }
      : docKey === 'plan'
        ? {
            label: 'Plan',
            next: 'Tasks',
            atGate: phaseIdx === 1,
            blocked: gateBlocked,
            onApprove: approve,
            onContinue: () => goStep('tasks'),
            back: { label: 'Clarify', go: () => goStep('clarify') },
          }
        : {
            label: 'Tasks',
            next: 'Build',
            atGate: phaseIdx === 2 && !tasksApproved,
            blocked: null,
            onApprove: approveTasks,
            onContinue: () => goStep('build'),
            back: { label: 'Plan', go: () => goStep('plan') },
          };

  // The step after this document, by name, for "if this changes".
  const impact =
    docKey === reqFile
      ? !isStubDoc(files.plan ?? '')
        ? t(
            'Plan will show as out of date (and Tasks, once the plan changes). Nothing later is rewritten by itself.',
            'Plan se va a mostrar desactualizado (y Tasks, cuando cambie el plan). Nada de lo que sigue se reescribe solo.'
          )
        : t('Nothing later is written yet.', 'Todavía no hay nada escrito después de este paso.')
      : docKey === 'plan'
        ? !isStubDoc(files.tasks ?? '')
          ? t(
              'Tasks will show as out of date when the plan\'s ## Tasks changes. Nothing is rewritten by itself.',
              'Tasks se va a mostrar desactualizado cuando cambie el ## Tasks del plan. Nada se reescribe solo.'
            )
          : t('Tasks are derived from this plan when you approve it.', 'Las tareas se derivan de este plan cuando lo aprobás.')
        : t(
            'Build runs what this list says. A task already done keeps its tick.',
            'Build corre lo que dice esta lista. Una tarea ya hecha conserva su tilde.'
          );

  const stale =
    docKey === 'plan' && planStale
      ? { from: DOC_FILE_NAMES[reqFile], onKeep: () => void keepStale('plan') }
      : docKey === 'tasks' && tasksStale
        ? { from: 'plan.md', onKeep: () => void keepStale('tasks') }
        : null;

  const stageReached = (stage === 'define' ? 0 : stage === 'plan' ? 1 : 2) <= phaseIdx;

  const docStage = docKey ? (
    <DocStage
      meta={meta}
      files={files}
      file={docKey}
      content={docContent}
      view={view}
      onView={setView}
      onChange={onChange}
      gate={gate}
      asideOpen={specAsideOpen}
      onToggleAside={toggleSpecAside}
      onRead={() => setZen(true)}
      saving={saving}
      savedAt={savedAt}
      onFindQuestions={docKey === 'plan' || docKey === reqFile ? () => void findQuestions() : undefined}
      surfacing={surfacing}
      note={surfaceNote}
      noStops={docKey === 'plan' && planAsked}
      stale={stale}
      impact={impact}
      onReload={() => void load()}
    />
  ) : null;

  // What just happened at a gate, on the step it opened — with the way back.
  const transition =
    justApproved && justApproved.to === step ? (
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2 bg-ink-900 border-b border-ink-50/[0.05] text-[12px] shrink-0"
      >
        <Check size={13} className="text-ok shrink-0" />
        <span className="font-semibold text-ink-50">
          {justApproved.from === 'requirements' ? firstLabel : justApproved.from === 'plan' ? 'Plan' : 'Tasks'}{' '}
          {t('approved', 'aprobado')}
        </span>
        <span className="text-dim flex-1 min-w-[20ch]">
          {justApproved.to === 'build'
            ? t(
                'Nothing runs until you press Run all or start a task.',
                'No corre nada hasta que aprietes Run all o empieces una tarea.'
              )
            : t(
                'No run was started. Pick what to do with this step on the right.',
                'No se inició ninguna corrida. Elegí qué hacer con este paso a la derecha.'
              )}
        </span>
        <button
          type="button"
          onClick={() => void undoApproval()}
          className="shrink-0 text-[11.5px] px-2.5 py-1 rounded-md bg-elev text-ink-100 hover:bg-line transition"
        >
          {t('Undo approval', 'Deshacer aprobación')}
        </button>
        <button
          type="button"
          onClick={() => setJustApproved(null)}
          aria-label={t('Dismiss', 'Descartar')}
          className="shrink-0 text-dim hover:text-ink-100"
        >
          <X size={13} />
        </button>
      </div>
    ) : null;

  return (
    <div className="h-full flex flex-col bg-ink-950">
      {/* Read — the full-window reading mode for the document on screen. It takes
          the whole viewport (fixed), so the rest of the flow stays mounted
          underneath and comes back exactly as it was on Esc. */}
      {zenOpen && docKey && (
        <ZenReader
          meta={meta}
          file={docKey}
          fileName={DOC_FILE_NAMES[docKey]}
          content={docContent}
          files={files}
          gate={
            gate && gate.atGate
              ? {
                  label: `${t('Approve', 'Aprobar')} ${gate.label.toLowerCase()}`,
                  next: gate.next,
                  blocked: gate.blocked,
                  onApprove: approve,
                }
              : null
          }
          onClose={() => setZen(false)}
        />
      )}

      {/* The one header: which spec this is, and where you are in it. */}
      <div className="flex items-center gap-3 px-5 py-2 shrink-0 min-w-0 border-b border-ink-50/[0.05]">
        <FileText size={14} className="text-accent shrink-0" />
        <span
          className="text-[13.5px] font-semibold text-ink-50 truncate min-w-[6ch]"
          title={`${meta.name} · ${meta.id}`}
        >
          {meta.name}
        </span>
        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-ink-50/[0.06] text-faint shrink-0">
          {meta.kind}
        </span>
        <div className="ml-auto shrink-0 max-w-full overflow-x-auto">
          <StepRow steps={steps} current={step} onNavigate={goStep} />
        </div>
        <div className="relative shrink-0">
          <button
            onClick={() => setMenuOpen((o) => !o)}
            title={t('More actions', 'Más acciones')}
            aria-label={t('More actions', 'Más acciones')}
            aria-expanded={menuOpen}
            className="w-8 h-8 grid place-items-center rounded-lg text-ink-300 hover:text-ink-50 hover:bg-ink-800 transition"
          >
            <MoreHorizontal size={15} />
          </button>
          {menuOpen && (
            <>
              <button
                aria-hidden
                tabIndex={-1}
                className="fixed inset-0 z-20 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-9 z-30 w-[280px] rounded-xl bg-elev ring-1 ring-ink-50/[0.07] shadow-card p-1.5">
                <MenuItem
                  icon={<Stethoscope size={13} />}
                  label={t('Check spec against the code', 'Revisar el spec contra el código')}
                  hint={t(
                    'Read-only. Claude reports where they disagree, in the Assistant.',
                    'Solo lectura. Claude informa dónde no coinciden, en el Assistant.'
                  )}
                  onClick={() => {
                    setMenuOpen(false);
                    audit();
                  }}
                />
                {stage === 'define' && (
                  <MenuItem
                    icon={
                      surfacing ? <Loader2 size={13} className="animate-spin" /> : <HelpCircle size={13} />
                    }
                    label={t('Find open decisions', 'Buscar decisiones abiertas')}
                    hint={t(
                      'Claude lists what to settle before the plan. Starts one run.',
                      'Claude lista qué cerrar antes del plan. Inicia una corrida.'
                    )}
                    onClick={() => {
                      setMenuOpen(false);
                      void findQuestions();
                    }}
                  />
                )}
                <div role="group" aria-label={t('Move this spec to', 'Mover este spec a')} className="my-1 py-1 border-y border-ink-50/[0.06]">
                  <div className="px-2.5 pt-1 pb-0.5 text-[10.5px] uppercase tracking-wider text-faint">
                    {t('Move this spec to', 'Mover este spec a')}
                  </div>
                  {(
                    [
                      ['requirements', firstLabel, t('Reopen the first document. Later ones are kept.', 'Reabre el primer documento. Los posteriores se conservan.')],
                      ['plan', 'Plan', t('The plan is open for approval again.', 'El plan vuelve a estar abierto para aprobar.')],
                      ['build', 'Build', t('The task board. tasks.md is created from the plan if missing.', 'El tablero de tareas. tasks.md se crea desde el plan si falta.')],
                      ['done', t('Shipped', 'Entregado'), t('Marks it done and opens Ship, whatever the tasks say.', 'Lo marca terminado y abre Ship, digan lo que digan las tareas.')],
                    ] as [SpecPhase, string, string][]
                  ).map(([phase, label, hint], i) => {
                    const here = meta.phase === phase;
                    return (
                      <MenuItem
                        key={phase}
                        icon={
                          here ? (
                            <Check size={13} />
                          ) : i < phaseIdx ? (
                            <RotateCcw size={13} />
                          ) : (
                            <ArrowRight size={13} />
                          )
                        }
                        label={here ? `${label} · ${t('it is here', 'está acá')}` : label}
                        hint={here ? undefined : hint}
                        disabled={here}
                        onClick={() => {
                          setMenuOpen(false);
                          void moveTo(phase);
                        }}
                      />
                    );
                  })}
                  <p className="px-2.5 pt-1 pb-0.5 text-[11px] leading-snug text-faint">
                    {t(
                      'By hand: no document is rewritten, no run starts, no hook fires.',
                      'A mano: no se reescribe ningún documento, no arranca ninguna corrida, no se dispara ningún hook.'
                    )}
                  </p>
                </div>
                <MenuItem
                  icon={<Trash2 size={13} />}
                  label={t('Delete spec…', 'Borrar spec…')}
                  hint={t('The folder on disk and its run history.', 'La carpeta en disco y su historial de corridas.')}
                  danger
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {transition}

      {/* Claude is working on another step than the one on screen: say where,
          and offer the way there — the user can keep reading here. */}
      {activity.count > 0 && activity.step && activity.step !== step && (
        <div
          role="status"
          className="flex items-center gap-2.5 px-5 py-1.5 bg-ink-900 border-b border-ink-50/[0.05] text-[12px] shrink-0"
        >
          <span className="k-work-dots text-ink-50" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="flex-1 min-w-0 truncate text-ink-100">
            {t(
              `Claude is working on ${STEP_LABEL[activity.step]} — ${activityVerb(activity.step, activity.count)} · ${sinceClock(activity.since, nowTick)}. You can keep working here.`,
              `Claude está trabajando en ${STEP_LABEL[activity.step]} — ${activityVerb(activity.step, activity.count)} · ${sinceClock(activity.since, nowTick)}. Podés seguir trabajando acá.`
            )}
          </span>
          <button
            type="button"
            onClick={() => goStep(activity.step as Step)}
            className="shrink-0 text-[11.5px] px-2.5 py-1 rounded-md bg-elev text-ink-100 hover:bg-line transition"
          >
            {t(`See ${STEP_LABEL[activity.step]}`, `Ver ${STEP_LABEL[activity.step]}`)}
          </button>
        </div>
      )}

      {/* Step body */}
      <div className="flex-1 min-h-0 flex flex-col">
        {!stageReached ? (
          <LockedStage
            label={step === 'tasks' ? 'Tasks' : stage === 'build' ? 'Build' : 'Plan'}
            hint={
              phaseIdx === 0
                ? approveFirst
                : t('Approve the Plan to unlock Build', 'Aprobá el Plan para habilitar Build')
            }
            consequence={
              stage === 'build'
                ? extractTasksSection(files.plan ?? '')
                  ? t(
                      'tasks.md is derived from the plan as it is now. Nothing is approved for you and no hook fires.',
                      'tasks.md se deriva del plan tal como está ahora. No se aprueba nada por vos y no se dispara ningún hook.'
                    )
                  : t(
                      'The plan has no ## Tasks section, so Build starts from a placeholder task list. To get real ones, go to the Plan step first and use Generate tasks with Claude.',
                      'El plan no tiene una sección ## Tasks, así que Build arranca con una lista de ejemplo. Para tener las reales, andá primero al paso Plan y usá Generar tareas con Claude.'
                    )
                : t(
                    `${firstLabel} stays as it is, unapproved. No run is started and no hook fires.`,
                    `${firstLabel} queda como está, sin aprobar. No se inicia ninguna corrida ni se dispara ningún hook.`
                  )
            }
            onMove={() => void moveTo(stage === 'build' ? 'build' : 'plan')}
          />
        ) : step === 'ship' ? (
          <ShipView meta={meta} onReopen={reopenTasks} />
        ) : step === 'build' ? (
          <TaskRunner
            meta={meta}
            tasksMd={files.tasks ?? ''}
            planMd={files.plan ?? ''}
            requirementsMd={files.requirements ?? files.bugfix ?? ''}
            onReload={reloadSoon}
            onShip={() => setBuildTab('ship')}
          />
        ) : step === 'clarify' ? (
          <>
            {clarifyNote !== null && (
              <div className="flex items-center gap-2.5 px-5 py-2 bg-agent/10 text-agent-text text-[12px] shrink-0">
                <HelpCircle size={14} className="shrink-0" />
                <span className="flex-1">
                  {clarifyNote === 1
                    ? t(
                        'Claude stopped before planning to ask 1 question. Answer it here and the plan gets drafted.',
                        'Claude se detuvo antes de planificar para hacer 1 pregunta. Respondela acá y se redacta el plan.'
                      )
                    : t(
                        `Claude stopped before planning to ask ${clarifyNote} questions. Answer them here and the plan gets drafted.`,
                        `Claude se detuvo antes de planificar para hacer ${clarifyNote} preguntas. Respondelas acá y se redacta el plan.`
                      )}
                </span>
                <button
                  onClick={() => setClarifyNote(null)}
                  aria-label={t('Dismiss', 'Descartar')}
                  className="shrink-0 text-dim hover:text-ink-100"
                >
                  <X size={13} />
                </button>
              </div>
            )}
            <div className="flex-1 min-h-0 flex">
              <div className="flex-1 min-w-0">
                <QuestionsView
                  specId={meta.id}
                  variant="stage"
                  onSkip={() => goStep('plan')}
                  onDone={() => void clarifyDone()}
                />
              </div>
              <ClaudePanel
                heading={t('Claude in Clarify', 'Claude en Clarify')}
                actions={[
                  {
                    key: 'find',
                    title: t('Find open decisions again', 'Buscar decisiones abiertas de nuevo'),
                    desc: t(
                      'Reads the requirements again and adds any decision still open. Answered ones stay.',
                      'Vuelve a leer los requirements y agrega las decisiones que sigan abiertas. Las respondidas quedan.'
                    ),
                    button: t('Find', 'Buscar'),
                    icon: surfacing ? <Loader2 size={13} className="animate-spin" /> : <HelpCircle size={13} />,
                    run: () => void findQuestions(),
                    disabled: surfacing ? t('Claude is looking…', 'Claude está buscando…') : null,
                  },
                ]}
                prompt={{
                  title: t('Ask with a prompt', 'Preguntar con un prompt'),
                  desc: t(
                    'Say what else should be decided before the plan; Claude adds those questions.',
                    'Decí qué más hay que decidir antes del plan; Claude agrega esas preguntas.'
                  ),
                  button: t('Add questions', 'Agregar preguntas'),
                  placeholder: t('e.g. "Ask about time zones too"', 'ej. «Preguntá también por el huso horario»'),
                  onSubmit: (text) => void findQuestions(text),
                  disabled: surfacing ? t('Claude is looking…', 'Claude está buscando…') : null,
                }}
                impact={t(
                  'Answers are written into the requirements as Resolved Decisions — an existing plan then shows as out of date.',
                  'Las respuestas se escriben en los requirements como Resolved Decisions — un plan que ya exista pasa a mostrarse desactualizado.'
                )}
              />
            </div>
          </>
        ) : (
          docStage
        )}
      </div>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 grid place-items-center"
          onClick={() => setConfirmDelete(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-[400px] rounded-xl bg-ink-900 ring-1 ring-ink-50/[0.08] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-ink-50 mb-1.5">
              {t(`Delete “${meta.name}”?`, `¿Borrar “${meta.name}”?`)}
            </h3>
            <p className="text-[12px] text-ink-400 mb-4">
              {t(
                `Removes .octo/specs/${meta.id} from disk and its run history. This can't be undone.`,
                `Borra .octo/specs/${meta.id} del disco y su historial de corridas. No se puede deshacer.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                autoFocus
                onClick={() => setConfirmDelete(false)}
                className="text-xs px-3 py-1.5 rounded-md text-ink-300 hover:bg-ink-800"
              >
                {t('Cancel', 'Cancelar')}
              </button>
              <button
                onClick={removeSpec}
                className="text-xs px-3 py-1.5 rounded-md bg-bad/20 text-bad hover:bg-bad/30"
              >
                {t('Delete spec', 'Borrar spec')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Same documents, same text — a reload that would change nothing on screen. */
function sameFiles(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k]);
}

interface StepItem {
  key: Step;
  label: string;
  done: boolean;
  reachable: boolean;
  /** what unlocks it, shown while it is not reachable */
  locked?: string;
  /** a count that waits on the user (open questions) */
  badge?: number;
  /** its source changed after it was written — it waits on the user to decide */
  stale?: boolean;
  /** Claude is working on this step right now */
  working?: boolean;
  /** the step the spec waits on you at */
  waiting?: boolean;
  /** what the step is, for a name that does not explain itself */
  hint?: string;
}

/**
 * The spec's steps as one ordered row: a done step shows ✓ and can be revisited,
 * the current one reads as a raised pill, and a step not reached yet is dimmed
 * with a tooltip saying what unlocks it — it still opens, onto a screen that
 * offers to move the spec there by hand.
 */
function StepRow({
  steps,
  current,
  onNavigate,
}: {
  steps: StepItem[];
  current: Step;
  onNavigate: (s: Step) => void;
}) {
  const t = useT();
  return (
    <nav aria-label={t('Spec steps', 'Pasos del spec')} className="flex items-center gap-1 min-w-0">
      {steps.map((s, i) => {
        const viewing = s.key === current;
        const title = s.working
          ? t(`Claude is working on ${s.label}`, `Claude está trabajando en ${s.label}`)
          : s.reachable
          ? (s.hint ?? `${t('Open', 'Abrir')} ${s.label}`)
          : `${s.locked} — ${t('open it to move the spec here anyway', 'abrilo para mover el spec acá igual')}`;
        return (
          // The tooltip lives on a wrapper: a disabled button swallows hover.
          <span key={s.key} title={title} className="shrink-0">
            <button
              type="button"
              aria-current={viewing ? 'step' : undefined}
              onClick={() => onNavigate(s.key)}
              className={cn(
                'relative flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-lg transition',
                viewing
                  ? 'bg-elev text-ink-50 ring-1 ring-ink-50/[0.08]'
                  : s.reachable
                    ? 'text-dim hover:bg-ink-50/[0.05] hover:text-ink-100'
                    : 'text-ink-600 hover:text-dim'
              )}
            >
              <span
                className={cn(
                  'w-[19px] h-[19px] grid place-items-center rounded-full text-[10.5px] font-semibold shrink-0',
                  viewing
                    ? 'bg-accent text-accent-fg'
                    : s.done
                      ? 'bg-ok/15 text-ok'
                      : 'bg-ink-50/[0.07] text-faint'
                )}
              >
                {s.working ? (
                  <span className="k-work-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : s.done ? (
                  <Check size={11} />
                ) : (
                  i + 1
                )}
              </span>
              <span className="text-[12.5px] font-medium whitespace-nowrap">{s.label}</span>
              {s.working && (
                <>
                  <span className="sr-only">{t('— Claude is working here', '— Claude está trabajando acá')}</span>
                  <span className="k-work-under" aria-hidden="true" />
                </>
              )}
              {s.waiting && !s.working && !s.badge && (
                <span
                  title={t('Waits on you', 'Te espera')}
                  className="w-[7px] h-[7px] rounded-full bg-agent shrink-0"
                />
              )}
              {s.stale && s.reachable && (
                <span
                  title={t(
                    'Out of date: what it was written from has changed. Open it to decide.',
                    'Desactualizado: cambió aquello de lo que se escribió. Abrilo para decidir.'
                  )}
                  className="w-[7px] h-[7px] rounded-full bg-agent shrink-0"
                />
              )}
              {!!s.badge && (
                <span
                  title={
                    s.badge === 1
                      ? t('1 open question waits on you', '1 pregunta abierta te espera')
                      : t(`${s.badge} open questions wait on you`, `${s.badge} preguntas abiertas te esperan`)
                  }
                  className="px-1.5 py-px rounded-full bg-agent/20 text-agent-text text-[10px] tabular-nums"
                >
                  {s.badge}
                </span>
              )}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

/** A two- or three-way labelled switch; the pressed one reads as a raised pill. */
function Segmented<K extends string>({
  value,
  onChange,
  items,
}: {
  value: K;
  onChange: (k: K) => void;
  items: { key: K; label: string; title: string }[];
}) {
  return (
    <div className="flex items-center rounded-lg bg-ink-50/[0.04] p-0.5 shrink-0">
      {items.map((it) => {
        const active = value === it.key;
        return (
          <button
            key={it.key}
            type="button"
            onClick={() => onChange(it.key)}
            title={it.title}
            aria-pressed={active}
            className={cn(
              'px-2.5 py-1 rounded-md text-[12px] transition whitespace-nowrap',
              active ? 'bg-elev text-ink-50' : 'text-faint hover:text-ink-100'
            )}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

interface Gate {
  /** the step this document belongs to, as the header names it */
  label: string;
  /** the step approving it opens */
  next: string;
  /** true while this is the document the spec is waiting on */
  atGate: boolean;
  /** why it can't be approved yet, or null */
  blocked: string | null;
  onApprove: () => Promise<void>;
  onContinue: () => void;
  /** the step before, offered as the bar's way back */
  back?: { label: string; go: () => void };
}

/**
 * One spec document: its toolbar, the document beside **Claude in this step**
 * (every Claude action as its own always-visible option), and the gate bar.
 *
 * Approving only approves, and no Claude action approves: the two are never one
 * click. A document whose source changed since it was written says so above it,
 * with three equal options — none of which happens by itself.
 */
function DocStage({
  meta,
  files,
  file,
  content,
  view,
  onView,
  onChange,
  gate,
  asideOpen,
  onToggleAside,
  onRead,
  saving,
  savedAt,
  onFindQuestions,
  surfacing,
  note,
  noStops,
  stale,
  impact,
  onReload,
}: {
  meta: SpecMeta;
  files: Record<string, string>;
  file: SpecDocFile;
  content: string;
  view: DocView;
  onView: (v: DocView) => void;
  onChange: (v: string) => void;
  gate: Gate | null;
  /** show the briefing aside — who writes this document and how */
  asideOpen: boolean;
  onToggleAside: () => void;
  onRead: () => void;
  saving: boolean;
  savedAt: number | null;
  /** requirements and plan: run the question finder */
  onFindQuestions?: () => void;
  surfacing: boolean;
  /** a one-line result to show in the status line (e.g. "no open decision found") */
  note: string | null;
  /** the asking round is already spent: this draft must write the document */
  noStops: boolean;
  /** the source changed after this document was written */
  stale: { from: string; onKeep: () => void } | null;
  /** what changing this document does to the later steps */
  impact: string;
  /** re-read the spec (after restoring a version) */
  onReload: () => void;
}) {
  const t = useT();
  const [approving, setApproving] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const root = useWorkspace((s) => s.root);

  // The run drafting this file, no matter where it was started (Home composer,
  // Quick Plan, this screen) — and the last one that *failed*. A failed draft
  // used to be reported only in the Assistant, which is usually closed: the
  // banner vanished and the document simply never changed.
  const draftRun = useOrchestrator(
    (s) =>
      Object.values(s.runs).find(
        (r) =>
          r.specId === meta.id &&
          r.source === `spec:${file}` &&
          (r.status === 'running' || r.status === 'queued')
      ) ?? null
  );
  const drafting = draftRun !== null;
  const stopDraft = () => {
    if (!draftRun) return;
    void window.octo.claude.cancel(draftRun.requestId);
    useOrchestrator.getState().finishRun(draftRun.requestId, 'cancelled');
  };
  // The last run on this document once it has ended — the panel's picture
  // holds its finished state for a few seconds (RunVisual folds it away).
  const lastDraft = useOrchestrator(
    (s) => s.log.find((r) => r.specId === meta.id && r.source === `spec:${file}`) ?? null
  );
  // The document as it was when the current run started: the minimap marks
  // what the run changed against it.
  const baselineRef = useRef<{ id: string; text: string } | null>(null);
  if (draftRun && baselineRef.current?.id !== draftRun.requestId) {
    baselineRef.current = { id: draftRun.requestId, text: content };
  }
  const draftError = useOrchestrator((s) => {
    const last = s.log.find((r) => r.specId === meta.id && r.source === `spec:${file}`);
    return last && last.status === 'error' ? last : null;
  });
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const openLibrary = useUi((s) => s.openLibrary);

  // "Has content" isn't "has been written": specs created before Octo stopped
  // writing templates still carry placeholders. A stub is drafted, not revised.
  const stub = isStubDoc(content);
  const empty = !content.trim();
  const fileName = DOC_FILE_NAMES[file];
  const stepLabel = (gate?.label ?? 'tasks').toLowerCase();
  const isFirst = file === firstStageFile(meta.kind);
  const reqName = DOC_FILE_NAMES[firstStageFile(meta.kind)];

  // What a draft of this document carries: the two base skills every spec run
  // injects, plus — on the plan, the document whose quality turns on domain
  // knowledge — the skills this particular work matches. Detection is a
  // suggestion: the scoring is substring-based, so a chip can be switched off.
  const skills = useWorkspace((s) => s.skills);
  const baseSkills = useMemo(() => skillsFor(meta, file, skills), [meta, file, skills]);
  const detected = useMemo(
    () => (file === 'plan' ? matchingSkills(groundingText(meta, files), skills) : []),
    [file, meta, files, skills]
  );
  const [dropped, setDropped] = useState<string[]>([]);
  const domainSkills = detected.filter((s) => !dropped.includes(s.name)).map((s) => s.name);

  // Format check — computed from the same parsers the app reads these documents
  // with, so it costs nothing and can't invent a violation. A stub is not
  // checked: flagging an unwritten document would be noise on every new spec.
  const repos = useWorkspace((s) => s.repos);
  const repoIds = useMemo(() => (isMultiRepo(repos) ? repos.map((r) => r.id) : undefined), [repos]);
  const report = useMemo(
    () => checkDocument(file, content, { planMd: files.plan, tasksMd: files.tasks, repoIds }),
    [file, content, files.plan, files.tasks, repoIds]
  );
  const findings = stub ? [] : report.findings;
  const fixable = stub ? 0 : report.fixable;

  // ---- The Claude actions: each one run, each its own button -------------
  // The composer text that created this spec grounds every draft of the first document.
  const brief = isFirst ? meta.brief : undefined;
  const draft = () => void draftSpecDoc({ meta, files, file, brief, domainSkills, noStops });
  const regenerate = () => void draftSpecDoc({ meta, files, file, brief, domainSkills, fresh: true });
  const selfReview = () => void draftSpecDoc({ meta, files, file, improve: true, domainSkills });
  const fixFormat = () =>
    void draftSpecDoc({ meta, files, file, feedback: fixInstructions(report), domainSkills });
  // Only the plan's gate is ever blocked, and only for want of a task list.
  const needsTasks = !!gate?.blocked && !stub;
  const generateTasks = () => void draftSpecDoc({ meta, files, file, addTasks: true, domainSkills });

  const source =
    file === 'plan' ? reqName : file === 'tasks' ? 'plan.md' : meta.ticket?.key ?? t('the brief', 'el pedido');
  const canUpdate = isFirst ? !!meta.brief?.trim() : true;
  const update = () =>
    void draftSpecDoc({
      meta,
      files,
      file,
      brief,
      domainSkills,
      versionLabel: `${t('Before updating from', 'Antes de actualizar desde')} ${source}`,
      feedback:
        file === 'plan'
          ? `Update this plan to match the current ${reqName}. Read it, find what changed since the plan was written, and change only the parts of the plan that change affects — keep everything else exactly as it is.`
          : file === 'tasks'
            ? `Update tasks.md to match the current \`## Tasks\` section of plan.md: add, remove or reword only the tasks that differ. Keep ticked tasks ticked and leave everything else as it is.`
            : `Update this document to match the work as described below (the original brief${meta.ticket ? ` from ${meta.ticket.key}` : ''}). Change only what it no longer reflects.`,
    });

  const writing = t('Claude is writing this document.', 'Claude está escribiendo este documento.');
  const busy = drafting ? writing : surfacing ? t('Claude is looking for open decisions.', 'Claude está buscando decisiones abiertas.') : null;
  const needsDraft = stub ? t('Needs a draft first.', 'Primero necesita un borrador.') : null;

  const actions: PanelAction[] = [
    stub
      ? {
          key: 'draft',
          title: t('Draft with Claude', 'Redactar con Claude'),
          desc: t(`Writes ${fileName} from ${source}.`, `Escribe ${fileName} a partir de ${source}.`),
          button: t('Draft', 'Redactar'),
          icon: <Sparkles size={13} />,
          run: draft,
          disabled: busy,
        }
      : {
          key: 'regenerate',
          title: t('Regenerate', 'Regenerar'),
          desc: t(
            `Writes ${fileName} again from scratch, from ${source}. This version is kept in Versions.`,
            `Vuelve a escribir ${fileName} de cero, a partir de ${source}. Esta versión queda en Versiones.`
          ),
          button: t('Regenerate', 'Regenerar'),
          icon: <RefreshCw size={13} />,
          run: regenerate,
          disabled: busy,
        },
    {
      key: 'update',
      title: `${t('Update from', 'Actualizar desde')} ${source}`,
      desc: t(`Changes only what ${source} changed; the rest stays.`, `Cambia solo lo que cambió en ${source}; el resto queda.`),
      button: t('Update', 'Actualizar'),
      icon: <ArrowLeftRight size={13} />,
      run: update,
      disabled:
        busy ??
        needsDraft ??
        (canUpdate ? null : t('There is no brief or ticket to update from.', 'No hay pedido ni ticket desde donde actualizar.')),
    },
    {
      key: 'review',
      title: t('Self-review', 'Auto-revisión'),
      desc: t(
        'Claude looks for gaps, ambiguities and contradictions, and fixes them in place.',
        'Claude busca huecos, ambigüedades y contradicciones, y los corrige en el lugar.'
      ),
      button: t('Review', 'Revisar'),
      icon: <Wand2 size={13} />,
      run: selfReview,
      disabled: busy ?? needsDraft,
    },
    {
      key: 'format',
      title: fixable > 0 ? `${t('Fix format', 'Arreglar formato')} (${fixable})` : t('Fix format', 'Arreglar formato'),
      desc: t(
        'Only what Octo cannot parse. The content is not changed.',
        'Solo lo que Octo no puede leer. El contenido no cambia.'
      ),
      button: t('Fix', 'Arreglar'),
      icon: <AlertTriangle size={13} />,
      run: fixFormat,
      disabled:
        busy ?? needsDraft ?? (fixable > 0 ? null : t('No fixable format issue.', 'No hay problemas de formato arreglables.')),
    },
  ];
  if (file === 'plan') {
    actions.push({
      key: 'tasks',
      title: t('Generate tasks', 'Generar tareas'),
      desc: t(
        'Adds the ## Tasks section Build runs, from what the plan says. Nothing else changes.',
        'Agrega la sección ## Tasks que corre Build, a partir de lo que dice el plan. No cambia nada más.'
      ),
      button: t('Generate', 'Generar'),
      icon: <ListChecks size={13} />,
      run: generateTasks,
      disabled:
        busy ??
        needsDraft ??
        (extractTasksSection(content) === null
          ? null
          : t('The plan already has a ## Tasks section.', 'El plan ya tiene una sección ## Tasks.')),
    });
  }
  if (onFindQuestions) {
    actions.push({
      key: 'questions',
      title: t('Find open decisions', 'Buscar decisiones abiertas'),
      desc: t(
        'Lists what to settle before the plan, in Clarify. Changes no document but the open questions.',
        'Lista qué cerrar antes del plan, en Clarify. No cambia ningún documento salvo las preguntas abiertas.'
      ),
      button: t('Find', 'Buscar'),
      icon: surfacing ? <Loader2 size={13} className="animate-spin" /> : <HelpCircle size={13} />,
      run: onFindQuestions,
      disabled: busy,
    });
  }

  const prompt = stub
    ? {
        title: t('Draft with a prompt', 'Redactar con un prompt'),
        desc: t(
          'Claude writes the first draft following your instructions.',
          'Claude escribe el primer borrador siguiendo tus instrucciones.'
        ),
        button: t('Draft with this prompt', 'Redactar con este prompt'),
        onSubmit: (text: string) =>
          void draftSpecDoc({ meta, files, file, brief, domainSkills, noStops, instructions: text }),
      }
    : {
        title: t('Optimize with a prompt', 'Optimizar con un prompt'),
        desc: t('Claude changes only what you ask; the rest stays.', 'Claude cambia solo lo que pedís; el resto queda.'),
        button: t('Optimize with this prompt', 'Optimizar con este prompt'),
        onSubmit: (text: string) => void draftSpecDoc({ meta, files, file, feedback: text, domainSkills }),
      };

  const skillsFooter =
    baseSkills.length > 0 || detected.length > 0 ? (
      <>
        <div className="text-[11px] text-faint mb-1.5">
          {t('Every run here carries these skills', 'Cada corrida de acá lleva estos skills')}
        </div>
        <div className="flex flex-wrap gap-1">
          {baseSkills.map((s) => (
            <span
              key={s.name}
              title={t('Injected into every spec run', 'Se inyecta en todas las corridas del spec')}
              className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-ink-800 text-ink-300"
            >
              {s.name}
            </span>
          ))}
          {detected.map((s) => {
            const on = !dropped.includes(s.name);
            return (
              <button
                key={s.name}
                onClick={() =>
                  setDropped((d) => (d.includes(s.name) ? d.filter((n) => n !== s.name) : [...d, s.name]))
                }
                aria-pressed={on}
                title={`${s.description}\n\n${
                  on
                    ? t('Detected from what this spec is about. Click to leave it out.', 'Detectado por el tema de este spec. Clic para dejarlo afuera.')
                    : t('Left out. Click to include it again.', 'Quedó afuera. Clic para volver a incluirlo.')
                }`}
                className={cn(
                  'text-[10.5px] font-mono px-1.5 py-0.5 rounded transition',
                  on ? 'bg-accent/15 text-accent hover:bg-accent/25' : 'bg-ink-800 text-ink-600 line-through hover:text-ink-400'
                )}
              >
                {s.name}
              </button>
            );
          })}
        </div>
      </>
    ) : null;

  const approveClick = async () => {
    if (!gate) return;
    setApproving(true);
    try {
      await gate.onApprove();
    } finally {
      setApproving(false);
    }
  };

  // ⌘↵ presses the gate bar's one filled button, whichever it is right now —
  // Generate tasks, Approve or Continue. Never a draft: on an empty document the
  // ways to write it are separate options, and none of them is the default.
  // Not from a text field (the prompt box has its own ⌘↵) except the
  // document's own editor, where finishing an edit and approving is the
  // natural next move.
  const primary: (() => void) | null = !gate || stub
    ? null
    : needsTasks
      ? drafting || saving
        ? null
        : generateTasks
      : gate.atGate
        ? approving || drafting || gate.blocked
          ? null
          : () => void approveClick()
        : gate.onContinue;
  const primaryRef = useRef(primary);
  primaryRef.current = primary;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !isMod(e) || e.shiftKey || e.altKey) return;
      if (!specOnScreen() || useUi.getState().zenOpen) return;
      const inDoc = e.target instanceof HTMLElement && !!e.target.closest('[data-spec-doc]');
      if (isEditable(e.target) && !inDoc) return;
      const fn = primaryRef.current;
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const focusPrompt = () => document.getElementById(STEP_PROMPT_ID)?.focus();
  const focusEditor = () => {
    onView('edit');
    window.setTimeout(() => document.getElementById('octo-spec-editor')?.focus(), 0);
  };
  // Review needs acceptance criteria to group; a document without any (one just
  // imported from a ticket, say) is shown as rendered section cards instead.
  const reviewable = file !== 'tasks' && /\bSHALL\b/.test(files.requirements ?? files.bugfix ?? '');
  const showBar = gate !== null || findings.length > 0;

  return (
    <>
      {/* The one toolbar — it exists only because a document is on screen. */}
      <div className="flex items-center gap-2 px-5 py-1.5 shrink-0 border-b border-ink-50/[0.05]">
        <Segmented
          value={view}
          onChange={onView}
          items={[
            {
              key: 'edit',
              label: t('Edit', 'Editar'),
              title: t('Edit the markdown by hand  (⌘E)', 'Editá el markdown a mano  (⌘E)'),
            },
            {
              key: 'review',
              label: reviewable ? 'Review' : t('Preview', 'Vista previa'),
              title: !reviewable
                ? t(
                    'The document rendered as section cards.  (⌘E)',
                    'El documento renderizado en tarjetas por sección.  (⌘E)'
                  )
                : file === 'plan'
                  ? t(
                      'Review — each acceptance criterion beside the plan that satisfies it  (⌘E)',
                      'Review — cada criterio de aceptación al lado del plan que lo cumple  (⌘E)'
                    )
                  : t(
                      'Review — each criterion under the user story it answers, and whether it can be tested  (⌘E)',
                      'Review — cada criterio bajo la user story que responde, y si se puede verificar  (⌘E)'
                    ),
            },
          ]}
        />
        <button
          onClick={onRead}
          disabled={empty}
          title={t(
            'Read — this document full screen, nothing else  (⌘⇧Z)',
            'Leer — este documento a pantalla completa, sin nada más  (⌘⇧Z)'
          )}
          className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[12px] text-ink-300 hover:text-ink-50 hover:bg-ink-800 transition disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <BookOpen size={13} /> {t('Read', 'Leer')}
        </button>
        <SaveStatus saving={saving} savedAt={savedAt} />
        <div className="flex-1" />
        {gate && file !== 'tasks' && (
          <button
            onClick={onToggleAside}
            title={
              asideOpen
                ? t('Hide who writes this', 'Ocultar quién escribe esto')
                : t(
                    'Show who writes this — the agent and skills a draft would use',
                    'Mostrar quién escribe esto — el agent y los skills que usaría un borrador'
                  )
            }
            aria-label={t('Toggle the briefing aside', 'Mostrar u ocultar el panel de contexto')}
            aria-pressed={asideOpen}
            className={cn(
              'w-8 h-8 grid place-items-center rounded-lg transition',
              asideOpen ? 'text-accent bg-accent/12' : 'text-ink-300 hover:text-ink-50 hover:bg-ink-800'
            )}
          >
            <PanelRight size={14} />
          </button>
        )}
      </div>

      {stale && !drafting && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-6 py-2 bg-agent/10 text-agent-text text-[12px] shrink-0">
          <span className="w-2 h-2 rounded-full bg-agent shrink-0" />
          <span className="flex-1 min-w-[24ch]">
            <b className="font-semibold">
              {t(`${stale.from} changed after this was written.`, `${stale.from} cambió después de que se escribió esto.`)}
            </b>{' '}
            {t('Nothing was rewritten by itself — pick one:', 'No se reescribió nada solo — elegí una opción:')}
          </span>
          <button
            type="button"
            onClick={regenerate}
            className="shrink-0 text-[11.5px] px-2.5 py-1 rounded-md bg-elev text-ink-100 hover:bg-line transition"
          >
            {t('Regenerate', 'Regenerar')}
          </button>
          <button
            type="button"
            onClick={update}
            className="shrink-0 text-[11.5px] px-2.5 py-1 rounded-md bg-elev text-ink-100 hover:bg-line transition"
          >
            {t('Update only what changed', 'Actualizar solo lo afectado')}
          </button>
          <button
            type="button"
            onClick={stale.onKeep}
            className="shrink-0 text-[11.5px] px-2.5 py-1 rounded-md bg-elev text-ink-100 hover:bg-line transition"
          >
            {t('Keep as it is', 'Mantener como está')}
          </button>
        </div>
      )}

      {draftRun && !(empty || stub) && (
        <DraftActivity run={draftRun} fileName={fileName} variant="strip" onStop={stopDraft} />
      )}

      {!drafting && draftError && draftError.requestId !== dismissedError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-6 py-2 bg-bad/10 text-bad text-[12px] shrink-0"
        >
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span className="flex-1 min-w-0 break-words">
            <b className="font-semibold">
              {t(`Claude could not write ${fileName}.`, `Claude no pudo escribir ${fileName}.`)}
            </b>{' '}
            {(draftError.error ?? t('The run failed.', 'La corrida falló.')).split('\n')[0].slice(0, 300)}
          </span>
          <button
            onClick={() => setAssistantOpen(true)}
            className="shrink-0 underline underline-offset-2 hover:text-ink-100"
          >
            {t('See the run', 'Ver la corrida')}
          </button>
          <button
            onClick={() => openLibrary('settings')}
            className="shrink-0 underline underline-offset-2 hover:text-ink-100"
          >
            {t('Open Settings', 'Abrir Settings')}
          </button>
          <button
            onClick={() => setDismissedError(draftError.requestId)}
            aria-label={t('Dismiss', 'Descartar')}
            className="shrink-0 text-dim hover:text-ink-100"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0" data-spec-doc>
          {draftRun && (empty || stub) ? (
            <DraftActivity run={draftRun} fileName={fileName} variant="stage" onStop={stopDraft} />
          ) : (
            <DocBody
              meta={meta}
              files={files}
              file={file}
              content={content}
              view={view}
              reviewable={reviewable}
              onChange={onChange}
              onEdit={() => onView('edit')}
              empty={
                gate
                  ? { onDraft: draft, onPrompt: focusPrompt, onHand: focusEditor, disabled: !!busy }
                  : null
              }
            />
          )}
        </div>
        {/* Hidden below 1180px, the same breakpoint `.k-split` uses to decide a
            window is wide enough for a primary column plus an aside. */}
        {gate && asideOpen && file !== 'tasks' && (
          <div className="hidden [@media(min-width:1180px)]:block shrink-0">
            <StageBriefing meta={meta} files={files} file={file} content={content} drafting={drafting} />
          </div>
        )}
        <ClaudePanel
          heading={`${t('Claude in', 'Claude en')} ${gate?.label ?? 'Tasks'}`}
          actions={actions}
          prompt={{
            ...prompt,
            placeholder: PROMPT_EXAMPLES[file](t),
            disabled: busy,
          }}
          impact={impact}
          history={
            root
              ? { root, specId: meta.id, file, content, busy: drafting, onRestored: onReload }
              : null
          }
          footer={skillsFooter}
          live={
            root && (draftRun || lastDraft) ? (
              <RunVisual
                key={(draftRun ?? lastDraft)!.requestId}
                root={root}
                specId={meta.id}
                file={file}
                fileName={fileName}
                requestId={(draftRun ?? lastDraft)!.requestId}
                startedAt={(draftRun ?? lastDraft)!.startedAt}
                finished={draftRun ? null : { status: lastDraft!.status, endedAt: lastDraft!.endedAt }}
                baseline={
                  baselineRef.current?.id === (draftRun ?? lastDraft)!.requestId ? baselineRef.current.text : content
                }
                onStop={draftRun ? stopDraft : undefined}
              />
            ) : null
          }
        />
      </div>

      {/* What the format check found, opened from its line in the bar below. */}
      {formatOpen && findings.length > 0 && (
        <div className="shrink-0 border-t border-ink-50/[0.06] bg-ink-900/40 max-h-[32vh] overflow-y-auto">
          <ul className="px-6 py-3 space-y-1.5">
            {findings.map((f) => (
              <li key={f.code} className="flex gap-2 text-[11.5px] leading-snug">
                <span
                  title={
                    f.fixable
                      ? t(
                          'Fixable — mechanical, with one correct answer. Fix format on the right hands it to Claude.',
                          'Arreglable — mecánico, con una sola respuesta correcta. Arreglar formato, a la derecha, se lo pasa a Claude.'
                        )
                      : t(
                          'Judgement — there is no single right fix; it needs a decision from you.',
                          'Criterio — no hay un único arreglo correcto; necesita una decisión tuya.'
                        )
                  }
                  className={cn(
                    'shrink-0 mt-[3px] px-1.5 py-px rounded text-[10px] font-medium cursor-help',
                    f.fixable ? 'bg-accent/15 text-accent' : 'bg-agent/15 text-agent-text'
                  )}
                >
                  {f.fixable ? t('fixable', 'arreglable') : t('judgement', 'criterio')}
                </span>
                <span className="text-dim">{f.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Gate bar — on the left what waits on you, on the right the way back
          and the one button that moves the spec forward. */}
      {showBar && (
        <div className="shrink-0 flex items-center gap-3 px-6 py-2.5 bg-ink-900/50 border-t border-ink-50/[0.05]">
          <div className="flex-1 min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap text-[12px] leading-snug">
            {gate?.blocked && !drafting && !stub ? (
              <span className="text-warn/90 max-w-[72ch]">{gate.blocked}</span>
            ) : note && empty ? (
              <span className="text-dim">{note}</span>
            ) : (
              <span className="text-dim">{statusLine(t, { gate, empty, stub, drafting, fileName })}</span>
            )}
            {findings.length > 0 && (
              <button
                onClick={() => setFormatOpen((v) => !v)}
                aria-expanded={formatOpen}
                title={t(
                  'Things in this document Octo cannot parse — found by the same parsers the app reads it with',
                  'Cosas de este documento que Octo no puede leer — detectadas por los mismos parsers con los que la app lo lee'
                )}
                className="flex items-center gap-1.5 text-warn/90 hover:text-warn transition"
              >
                <AlertTriangle size={12} className="shrink-0" />
                {findings.length === 1
                  ? t('1 format issue', '1 problema de formato')
                  : t(`${findings.length} format issues`, `${findings.length} problemas de formato`)}
                <span className="underline underline-offset-2">
                  {formatOpen ? t('hide', 'ocultar') : t('show', 'mostrar')}
                </span>
              </button>
            )}
          </div>
          {gate?.back && (
            <button
              onClick={gate.back.go}
              className="shrink-0 flex items-center gap-1.5 text-[12px] px-3 py-2 rounded-lg text-dim hover:bg-elev hover:text-ink-100 transition"
            >
              <ArrowLeft size={12} /> {gate.back.label}
            </button>
          )}
          {gate && stub && !empty && gate.atGate && (
            <button
              onClick={approveClick}
              disabled={approving || drafting || !!gate.blocked}
              title={t(
                'This document still has template placeholders. Approve it anyway, as it is.',
                'Este documento todavía tiene placeholders de la plantilla. Aprobalo igual, como está.'
              )}
              className="shrink-0 text-[12px] px-3 py-2 rounded-lg text-dim hover:bg-elev hover:text-ink-100 transition disabled:opacity-50"
            >
              {t('Approve as written', 'Aprobar como está')}
            </button>
          )}
          {gate &&
            !stub &&
            (needsTasks ? (
              <button
                onClick={generateTasks}
                // The run reads plan.md from disk: wait for a paste to land.
                disabled={drafting || saving}
                title={t(
                  'Starts one Claude run that adds the ## Tasks section to plan.md. Nothing is approved: you read the tasks and approve after.  (⌘↵)',
                  'Inicia una corrida de Claude que agrega la sección ## Tasks a plan.md. No se aprueba nada: leés las tareas y aprobás después.  (⌘↵)'
                )}
                className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition disabled:opacity-50"
              >
                {drafting ? <Loader2 size={13} className="animate-spin" /> : <ListChecks size={13} />}
                {t('Generate tasks with Claude', 'Generar tareas con Claude')}
              </button>
            ) : gate.atGate ? (
              <button
                onClick={approveClick}
                disabled={approving || drafting || !!gate.blocked}
                title={
                  gate.blocked ??
                  t(
                    `Marks ${stepLabel} approved and opens ${gate.next}. No run is started.  (⌘↵)`,
                    `Marca ${stepLabel} como aprobado y abre ${gate.next}. No inicia ninguna corrida.  (⌘↵)`
                  )
                }
                className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition disabled:opacity-50"
              >
                {approving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                {t('Approve', 'Aprobar')} {stepLabel} <ArrowRight size={12} /> {gate.next}
              </button>
            ) : (
              <button
                onClick={gate.onContinue}
                title={t(`Open ${gate.next}  (⌘↵)`, `Abrir ${gate.next}  (⌘↵)`)}
                className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 transition"
              >
                {t('Continue', 'Continuar')} <ArrowRight size={12} /> {gate.next}
              </button>
            ))}
        </div>
      )}
    </>
  );
}

/** One example per document for the prompt box — what a useful instruction looks like. */
const PROMPT_EXAMPLES: Record<SpecDocFile, (t: (en: string, es: string) => string) => string> = {
  requirements: (t) => t('e.g. "Add a criterion for cancelled invoices"', 'ej. «Agregá un criterio para facturas anuladas»'),
  bugfix: (t) => t('e.g. "It also happens on Safari 17"', 'ej. «También pasa en Safari 17»'),
  plan: (t) => t('e.g. "Don\'t touch the monthly report; duplicate the query"', 'ej. «No toques el reporte mensual; duplicá la consulta»'),
  tasks: (t) => t('e.g. "Split T3 into the endpoint and its test"', 'ej. «Partí T3 en el endpoint y su test»'),
};

/** The gate bar's left side: what, if anything, this document is waiting on. */
function statusLine(
  t: (en: string, es: string) => string,
  s: { gate: Gate | null; empty: boolean; stub: boolean; drafting: boolean; fileName: string }
): string {
  if (!s.gate) return '';
  if (s.drafting) return t('Claude is writing — nothing to do yet.', 'Claude está escribiendo — todavía no hay nada que hacer.');
  if (s.empty)
    return t(
      `Nothing to approve yet: ${s.fileName} is empty. Pick how to write it — above or on the right.`,
      `Todavía no hay nada que aprobar: ${s.fileName} está vacío. Elegí cómo escribirlo — arriba o a la derecha.`
    );
  if (s.stub) return t('Still has template placeholders — draft it, or approve it as written.', 'Todavía tiene placeholders de la plantilla — redactalo, o aprobalo como está.');
  if (s.gate.atGate)
    return t(
      `Waiting on you: read it, change what is wrong, then approve to open ${s.gate.next}.`,
      `Te espera: leelo, cambiá lo que esté mal y aprobá para abrir ${s.gate.next}.`
    );
  return t(
    'Approved. Changing it shows the later steps as out of date.',
    'Aprobado. Cambiarlo muestra los pasos siguientes como desactualizados.'
  );
}

/** One spec document, in whichever view is selected. */
function DocBody({
  meta,
  files,
  file,
  content,
  view,
  reviewable,
  onChange,
  onEdit,
  empty: emptyOptions,
}: {
  meta: SpecMeta;
  files: Record<string, string>;
  file: SpecDocFile;
  content: string;
  view: DocView;
  /** false while the requirements have no criteria for Review to group */
  reviewable: boolean;
  onChange: (v: string) => void;
  onEdit: () => void;
  /** the empty card's three options; null where there is no gate */
  empty: { onDraft: () => void; onPrompt: () => void; onHand: () => void; disabled: boolean } | null;
}) {
  const t = useT();
  const empty = !content.trim();
  if (view === 'edit' || empty) {
    // What a draft would be written from. Only the first document has a brief:
    // the plan is drafted from the approved requirements, a step away.
    const source =
      (file === 'requirements' || file === 'bugfix') && meta.brief?.trim()
        ? {
            label: meta.ticket?.key
              ? `${t('From', 'De')} ${meta.ticket.key}`
              : t('What you asked for', 'Lo que pediste'),
            text: meta.brief.trim(),
          }
        : null;
    // The card is a conditional *sibling* so the editor keeps its place in the
    // tree — and its focus — when the first keystroke makes the card go away.
    return (
      <div className="h-full flex flex-col">
        {empty && emptyOptions && (
          <EmptyDocCard
            source={source}
            fileName={DOC_FILE_NAMES[file]}
            from={
              file === 'plan'
                ? t('from the approved requirements', 'a partir de los requirements aprobados')
                : file === 'tasks'
                  ? t('from the plan\'s ## Tasks', 'a partir del ## Tasks del plan')
                  : undefined
            }
            {...emptyOptions}
          />
        )}
        <div className="flex-1 min-h-0">
          <MarkdownEditor
            value={content}
            onChange={onChange}
            placeholder={t('Start writing…', 'Empezá a escribir…')}
          />
        </div>
      </div>
    );
  }
  if (!reviewable) return <SpecDocument md={content} onEdit={onEdit} />;
  // Same mode, two questions: on the plan "is every criterion covered?", on
  // the requirements "can this be planned?".
  return file === 'plan' ? (
    <SpecReview
      requirementsMd={files.requirements ?? files.bugfix ?? ''}
      planMd={content}
      tasksMd={files.tasks ?? ''}
      reqLabel={meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md'}
    />
  ) : (
    <RequirementsReview
      meta={meta}
      requirementsMd={content}
      planMd={files.plan ?? ''}
      tasksMd={files.tasks ?? ''}
    />
  );
}

function LockedStage({
  label,
  hint,
  consequence,
  onMove,
}: {
  label: string;
  hint: string;
  /** what moving here by hand does and does not do */
  consequence: string;
  onMove: () => void;
}) {
  const t = useT();
  return (
    <div className="h-full grid place-items-center px-6">
      <div className="max-w-sm text-center">
        <div className="w-12 h-12 mx-auto grid place-items-center rounded-2xl bg-ink-800 text-ink-500 mb-4">
          <Check size={20} />
        </div>
        <h3 className="text-sm font-semibold text-ink-100 mb-1">
          {t(`The spec has not reached ${label}`, `El spec todavía no llegó a ${label}`)}
        </h3>
        <p className="text-[12px] text-ink-400 leading-relaxed">{hint}</p>
        <button
          type="button"
          onClick={onMove}
          className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] px-3.5 py-2 rounded-lg bg-elev text-ink-100 hover:bg-line transition"
        >
          <ArrowRight size={12} /> {t(`Move the spec to ${label} now`, `Mover el spec a ${label} ahora`)}
        </button>
        <p className="mt-2 text-[11.5px] text-faint leading-relaxed">{consequence}</p>
      </div>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  danger,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left transition disabled:cursor-default',
        disabled ? 'text-dim' : danger ? 'text-bad hover:bg-bad/10' : 'text-ink-100 hover:bg-ink-50/[0.06]'
      )}
    >
      <span className={cn('mt-0.5', danger ? 'text-bad' : 'text-faint')}>{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[12.5px]">{label}</span>
        {hint && <span className="block text-[11px] text-faint leading-snug mt-0.5">{hint}</span>}
      </span>
    </button>
  );
}

function SaveStatus({ saving, savedAt }: { saving: boolean; savedAt: number | null }) {
  const t = useT();
  if (saving) {
    return (
      <span className="flex items-center gap-1 text-[11px] text-ink-400">
        <Loader2 size={11} className="animate-spin" /> {t('Saving…', 'Guardando…')}
      </span>
    );
  }
  if (savedAt) {
    return (
      <span className="flex items-center gap-1 text-[11px] text-ink-500">
        <Check size={11} className="text-ok" /> {t('Saved', 'Guardado')}
      </span>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Audit (spec-doctor) — unchanged behavior, reported through the Assistant.

function useAudit(meta: SpecMeta | null, files: Record<string, string>, onReload?: () => void) {
  const push = useChat((s) => s.push);
  const setBusy = useChat((s) => s.setBusy);
  const appendDelta = useChat((s) => s.appendDelta);
  const finish = useChat((s) => s.finish);
  const fail = useChat((s) => s.fail);
  const selectedAgent = useChat((s) => s.selectedAgent);
  const agents = useWorkspace((s) => s.agents);
  const root = useWorkspace((s) => s.root);
  const startRun = useOrchestrator((s) => s.startRun);
  const finishRun = useOrchestrator((s) => s.finishRun);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);

  return () => {
    if (!meta) return;
    const specRel = meta.path.replace(root ? root + '/' : '', '');
    const reqLabel = meta.kind === 'feature' ? 'requirements.md' : 'bugfix.md';
    const userText = `Audit the spec "${meta.name}" for inconsistencies (SDD re-sync).

Read \`${specRel}/${reqLabel}\`, \`${specRel}/plan.md\`, and \`${specRel}/tasks.md\`, then inspect the actual code in the workspace. Report:
1. Acceptance criteria with no corresponding task or implementation.
2. Tasks or code with no backing requirement (scope creep).
3. Places where the code contradicts the spec (drift).
4. A concrete recommendation: which spec phase to reopen (if any) and what to change.

Be specific — cite file:line. Do not edit anything; this is a read-only audit.`;

    push({ id: crypto.randomUUID(), role: 'user', content: userText, createdAt: Date.now() });
    setAssistantOpen(true);

    const routed = routeAgent({ kind: 'audit' }, agents, selectedAgent);
    const requestId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    push({
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      streaming: true,
      agent: routed.name ?? 'spec-doctor',
    });
    setBusy(true, requestId);
    startRun({
      requestId,
      agent: routed.name ?? 'spec-doctor',
      source: 'audit',
      kind: 'audit',
      title: `${tr('Check', 'Revisar')} ${meta.name}`,
      specId: meta.id,
      startedAt: Date.now(),
      status: 'running',
      routeReason: routed.reason,
      agentScope: resolveAgent(routed.name, agents).scope ?? null,
    });

    const off = window.octo.claude.onEvent((ev) => {
      if (ev.requestId !== requestId) return;
      if (ev.type === 'delta' && ev.text) appendDelta(assistantId, ev.text, ev.channel);
      if (ev.type === 'done') {
        finish(assistantId);
        off();
        finishRun(requestId, 'done');
        onReload?.();
      }
      if (ev.type === 'error') {
        fail(assistantId, ev.error ?? 'Unknown error');
        off();
        finishRun(requestId, 'error');
      }
    });

    const base = `You are the Octo SDD agent auditing a ${meta.kind} spec titled "${meta.name}". Current phase: ${meta.phase}.`;
    const context = [
      files.requirements && `# requirements.md\n${files.requirements}`,
      files.bugfix && `# bugfix.md\n${files.bugfix}`,
      files.plan && `# plan.md\n${files.plan}`,
      files.tasks && `# tasks.md\n${files.tasks}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const system = [routed.body, base, context && `# Current spec files\n\n${context}`]
      .filter(Boolean)
      .join('\n\n---\n\n');

    window.octo.claude.stream({
      requestId,
      system,
      messages: [{ role: 'user', content: userText }],
      cwd: root,
      source: 'audit',
      specId: meta.id,
      agent: routed.name,
      kind: 'audit',
      routeReason: routed.reason,
      agentScope: resolveAgent(routed.name, agents).scope ?? null,
    });
  };
}
