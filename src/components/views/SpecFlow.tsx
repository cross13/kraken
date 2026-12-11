import { isMultiRepo } from '../../../electron/shared/repos';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  PanelRight,
  Check,
  ChevronDown,
  FileText,
  ListChecks,
  Loader2,
  MoreHorizontal,
  PencilLine,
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
import { DraftActivity } from './DraftActivity';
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
type Step = 'requirements' | 'clarify' | 'plan' | 'build' | 'ship';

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
  const refreshAll = useWorkspace((s) => s.refreshAll);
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
  // Build's three faces: the task board, tasks.md by hand, and Ship.
  const [buildTab, setBuildTab] = useState<'tasks' | 'doc' | 'ship'>('tasks');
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

  const load = async () => {
    const res = await window.octo.specs.read(root, specId);
    setMeta(res.meta);
    setFiles(res.files);
    return res;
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
    if (storePhase && !dirtyRef.current) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storePhase]);

  // Agents edit spec files from anywhere (Home drafts, hooks, the Assistant).
  // Reload from disk whenever any Claude run finishes, unless the user has
  // unsaved local edits. Reloading is all this does — it never navigates.
  useEffect(() => {
    const off = window.octo.claude.onEvent((ev) => {
      if (ev.type !== 'done' && ev.type !== 'error') return;
      if (dirtyRef.current) return;
      void load();
    });
    return () => {
      off();
    };
  }, [root, specId]);

  const reqMd = meta ? (files[firstStageFile(meta.kind)] ?? '') : '';
  const openQuestionCount = useMemo(() => openQuestionsIn(reqMd), [reqMd]);
  const openCountRef = useRef(0);
  openCountRef.current = openQuestionCount;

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
  // tasks.md has no Review of its own — the task board is its review — so in
  // Build the choice is the board or the raw file, never a view of the file.
  const view: DocView =
    docKey === 'tasks' || !docContent.trim()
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
    if (!docKey || docKey === 'tasks') return;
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
          : 'build';

  const goStep = (s: Step) => {
    if (s === 'requirements') setStage('define');
    else if (s === 'clarify') {
      setPlanTab('clarify');
      setStage('plan');
    } else if (s === 'plan') {
      setPlanTab('doc');
      setStage('plan');
    } else if (s === 'build') {
      setBuildTab((b) => (b === 'ship' ? 'tasks' : b));
      setStage('build');
    } else {
      setBuildTab('ship');
      setStage('build');
    }
  };

  const approveFirst = t(`Approve ${firstLabel} to unlock this step`, `Aprobá ${firstLabel} para habilitar este paso`);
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
    { key: 'plan', label: 'Plan', done: phaseIdx >= 2, reachable: phaseIdx >= 1, locked: approveFirst },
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

  const onChange = (v: string) => {
    if (!docKey) return;
    const file = docKey;
    setFiles((prev) => ({ ...prev, [file]: v }));
    dirtyRef.current = true;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    setSaving(true);
    debounceRef.current = window.setTimeout(async () => {
      const updated = await window.octo.specs.writeFile(root, specId, file, v);
      setMeta(updated);
      setSaving(false);
      setSavedAt(Date.now());
      debounceRef.current = null;
      dirtyRef.current = false;
    }, 400);
  };

  const approve = async () => {
    const from = stage;
    const updated = await window.octo.specs.advance(root, specId);
    setMeta(updated);
    const res = await load();
    await refreshAll();
    if (from === 'define') {
      // Clarify is a stop only when there is something to answer. With no open
      // question it was a forced empty screen between the user and the plan.
      const pending = openQuestionsIn(res.files[firstStageFile(updated.kind)] ?? '');
      goStep(pending > 0 ? 'clarify' : 'plan');
      // With nothing to answer the plan is the only next thing, so approving
      // starts it: an empty Plan step waiting for a second click read as a hang.
      // The run may still ask once — that lands on Clarify, as it always did.
      if (pending === 0 && isStubDoc(res.files.plan ?? '')) {
        void draftSpecDoc({ meta: res.meta, files: res.files, file: 'plan', noStops: planAsked });
      }
    } else if (from === 'plan') {
      goStep('build');
    }
  };

  const reopenTasks = async () => {
    const updated = await window.octo.specs.setPhase(root, specId, 'build');
    setMeta(updated);
    await load();
    await refreshAll();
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
    const updated = await window.octo.specs.setPhase(root, specId, phase);
    setMeta(updated);
    await load();
    await refreshAll();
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
  const findQuestions = async () => {
    if (surfacing) return;
    setSurfacing(true);
    setSurfaceNote(null);
    let added = 0;
    try {
      added = await surfaceQuestions(meta, files, firstStageFile(meta.kind), root);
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

  /** Clarify → plan: decisions are written, so draft the plan if it's a stub. */
  const clarifyDone = async () => {
    const res = await load();
    setClarifyNote(null);
    goStep('plan');
    if (isStubDoc(res.files.plan ?? '')) {
      // They just answered everything — the drafting prompt must not open a
      // second, invisible round of questions.
      void draftSpecDoc({ meta: res.meta, files: res.files, file: 'plan', noStops: true });
    }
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
  const gate: Gate | null =
    docKey === 'tasks' || !docKey
      ? null
      : stage === 'define'
        ? {
            label: firstLabel,
            next: openQuestionCount > 0 ? 'Clarify' : 'Plan',
            drafts: openQuestionCount === 0 && isStubDoc(files.plan ?? ''),
            atGate: phaseIdx === 0,
            blocked: null,
            onApprove: approve,
            onContinue: () => goStep(openQuestionCount > 0 && phaseIdx === 1 ? 'clarify' : 'plan'),
          }
        : {
            label: 'Plan',
            next: 'Build',
            atGate: phaseIdx === 1,
            blocked: gateBlocked,
            onApprove: approve,
            onContinue: () => goStep('build'),
          };

  // Build's own switch — the board, or the file behind it. It rides in the
  // header the board already has, and in the document toolbar on the other side,
  // so it never costs a row of its own.
  const buildToggle = (
    <Segmented
      value={buildTab === 'doc' ? 'doc' : 'tasks'}
      onChange={(v) => setBuildTab(v)}
      items={[
        {
          key: 'tasks',
          label: t('Tasks', 'Tareas'),
          title: t('The task board — run the tasks', 'El tablero de tareas — ejecutá las tareas'),
        },
        {
          key: 'doc',
          label: t('Edit tasks.md', 'Editar tasks.md'),
          title: t(
            'The file behind the board — edit the task lines by hand',
            'El archivo detrás del tablero — editá las líneas de tareas a mano'
          ),
        },
      ]}
    />
  );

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
      lead={docKey === 'tasks' ? buildToggle : null}
      onFindQuestions={docKey === 'plan' ? () => void findQuestions() : undefined}
      surfacing={surfacing}
      note={surfaceNote}
      noStops={docKey === 'plan' && planAsked}
    />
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

      {/* Step body */}
      <div className="flex-1 min-h-0 flex flex-col">
        {!stageReached ? (
          <LockedStage
            label={stage === 'build' ? 'Build' : 'Plan'}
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
          buildTab === 'doc' ? (
            docStage
          ) : (
            <TaskRunner
              meta={meta}
              tasksMd={files.tasks ?? ''}
              planMd={files.plan ?? ''}
              requirementsMd={files.requirements ?? files.bugfix ?? ''}
              onReload={load}
              onShip={() => setBuildTab('ship')}
              headerExtra={buildToggle}
            />
          )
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
            <div className="flex-1 min-h-0">
              <QuestionsView
                specId={meta.id}
                variant="stage"
                onSkip={() => goStep('plan')}
                onDone={() => void clarifyDone()}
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

interface StepItem {
  key: Step;
  label: string;
  done: boolean;
  reachable: boolean;
  /** what unlocks it, shown while it is not reachable */
  locked?: string;
  /** a count that waits on the user (open questions) */
  badge?: number;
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
        const title = s.reachable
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
                'flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-lg transition',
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
                {s.done ? <Check size={11} /> : i + 1}
              </span>
              <span className="text-[12.5px] font-medium whitespace-nowrap">{s.label}</span>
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
  /** approving also starts the run that drafts the next document */
  drafts?: boolean;
  /** true while this is the document the spec is waiting on */
  atGate: boolean;
  /** why it can't be approved yet, or null */
  blocked: string | null;
  onApprove: () => Promise<void>;
  onContinue: () => void;
}

/**
 * One document of the spec: its toolbar, the document, and the gate bar.
 *
 * `gate` is null for `tasks.md`, which is edited from Build and has no gate of
 * its own — the task board is where that document is acted on.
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
  lead,
  onFindQuestions,
  surfacing,
  note,
  noStops,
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
  /** replaces the view switch (Build's Tasks | Edit tasks.md) */
  lead?: React.ReactNode;
  /** plan only: run the question finder before drafting */
  onFindQuestions?: () => void;
  surfacing: boolean;
  /** a one-line result to show in the status line (e.g. "no open decision found") */
  note: string | null;
  /** the asking round is already spent: this draft must write the document */
  noStops: boolean;
}) {
  const t = useT();
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [approving, setApproving] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);

  // The run drafting this file, no matter where it was started (Home composer,
  // Quick Plan, the gate bar) — and the last one that *failed*. A failed draft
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
  const draftError = useOrchestrator((s) => {
    const last = s.log.find((r) => r.specId === meta.id && r.source === `spec:${file}`);
    return last && last.status === 'error' ? last : null;
  });
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const setAssistantOpen = useUi((s) => s.setAssistantOpen);
  const openLibrary = useUi((s) => s.openLibrary);

  // "Has content" isn't "has been written": specs created before Octo stopped
  // writing templates still carry placeholders. A stub gets Draft as its action.
  const stub = isStubDoc(content);
  const empty = !content.trim();
  const fileName = DOC_FILE_NAMES[file];
  const stepLabel = (gate?.label ?? 'tasks').toLowerCase();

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

  const draft = () => {
    // The composer text that created this spec grounds the very first draft.
    const isFirst = file === firstStageFile(meta.kind);
    void draftSpecDoc({ meta, files, file, brief: isFirst ? meta.brief : undefined, domainSkills, noStops });
  };
  const selfReview = () => void draftSpecDoc({ meta, files, file, improve: true, domainSkills });
  // Only the plan's gate is ever blocked, and only for want of a task list.
  const needsTasks = !!gate?.blocked && !stub;
  const generateTasks = () => void draftSpecDoc({ meta, files, file, addTasks: true, domainSkills });
  const fixFormat = () =>
    void draftSpecDoc({ meta, files, file, feedback: fixInstructions(report), domainSkills });

  const submitRevision = () => {
    const fb = feedback.trim();
    if (!fb) return;
    setRevising(false);
    setFeedback('');
    void draftSpecDoc({ meta, files, file, feedback: fb, domainSkills });
  };

  const approveClick = async () => {
    if (!gate) return;
    setApproving(true);
    try {
      await gate.onApprove();
    } finally {
      setApproving(false);
    }
  };

  const draftLabel = `${t('Draft', 'Redactar')} ${stepLabel} ${t('with Claude', 'con Claude')}`;
  // Review needs acceptance criteria to group; a document without any (one just
  // imported from a ticket, say) is shown as rendered section cards instead.
  const reviewable = /\bSHALL\b/.test(files.requirements ?? files.bugfix ?? '');
  const showBar = gate !== null || revising || findings.length > 0;

  return (
    <>
      {/* The one toolbar — it exists only because a document is on screen. */}
      <div className="flex items-center gap-2 px-5 py-1.5 shrink-0 border-b border-ink-50/[0.05]">
        {lead ?? (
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
                      'The document rendered as section cards. Review appears once it has acceptance criteria.  (⌘E)',
                      'El documento renderizado en tarjetas por sección. Review aparece cuando tiene criterios de aceptación.  (⌘E)'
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
        )}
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
        <ImproveMenu
          stub={stub}
          drafting={drafting}
          draftLabel={draftLabel}
          fixable={fixable}
          baseSkills={baseSkills}
          detected={detected}
          dropped={dropped}
          onToggleSkill={(name) =>
            setDropped((d) => (d.includes(name) ? d.filter((n) => n !== name) : [...d, name]))
          }
          onDraft={draft}
          onSelfReview={selfReview}
          onFeedback={() => setRevising(true)}
          onFixFormat={fixFormat}
          onGenerateTasks={needsTasks ? generateTasks : null}
        />
        {gate && (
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
        <div className="flex-1 min-w-0">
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
              draftLabel={gate ? draftLabel : null}
            />
          )}
        </div>
        {/* Hidden below 1180px, the same breakpoint `.k-split` uses to decide a
            window is wide enough for a primary column plus an aside. */}
        {gate && asideOpen && (
          <div className="hidden [@media(min-width:1180px)]:block shrink-0">
            <StageBriefing meta={meta} files={files} file={file} content={content} drafting={drafting} />
          </div>
        )}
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
                          'Fixable — mechanical, with one correct answer. Improve with Claude ▾ › Fix format hands it to Claude.',
                          'Arreglable — mecánico, con una sola respuesta correcta. Mejorar con Claude ▾ › Arreglar formato se lo pasa a Claude.'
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

      {/* Gate bar — on the left what waits on you, on the right the one button
          that moves the spec forward. */}
      {showBar && (
        <div className="shrink-0 flex items-center gap-3 px-6 py-2.5 bg-ink-900/50 border-t border-ink-50/[0.05]">
          {revising ? (
            <div className="flex-1 flex items-center gap-2">
              <PencilLine size={14} className="text-accent shrink-0" />
              <input
                autoFocus
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitRevision();
                  if (e.key === 'Escape') setRevising(false);
                }}
                placeholder={t(
                  `What should change in ${fileName}? e.g. "split the export flow into its own story"`,
                  `¿Qué debería cambiar en ${fileName}? ej. "separá el flujo de exportación en su propia story"`
                )}
                className="flex-1 text-[13px] px-3 py-2 rounded-lg bg-bg focus:ring-1 focus:ring-accent outline-none"
              />
              <button
                onClick={() => setRevising(false)}
                className="text-[12px] px-2.5 py-2 rounded-lg text-dim hover:bg-elev"
              >
                <X size={13} className="inline -mt-0.5" /> {t('Cancel', 'Cancelar')}
              </button>
              <button
                onClick={submitRevision}
                disabled={!feedback.trim() || drafting}
                className="text-[12px] flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 disabled:opacity-40 shadow-glow"
              >
                <Sparkles size={12} /> {t('Revise', 'Revisar')}
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap text-[12px] leading-snug">
                {gate?.blocked && !drafting ? (
                  <span className="text-warn/90 max-w-[72ch]">{gate.blocked}</span>
                ) : note && empty ? (
                  <span className="text-dim">{note}</span>
                ) : (
                  <span className="text-dim">
                    {statusLine(t, { gate, empty, stub, drafting, fileName })}
                  </span>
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
              {gate && stub && onFindQuestions && (
                <button
                  onClick={onFindQuestions}
                  disabled={surfacing || drafting}
                  title={t(
                    'Starts one Claude run that lists the decisions worth settling before the plan, then opens Clarify to answer them.',
                    'Inicia una corrida de Claude que lista las decisiones a cerrar antes del plan y después abre Clarify para responderlas.'
                  )}
                  className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-3.5 py-2 rounded-lg bg-elev text-ink-100 hover:bg-line transition disabled:opacity-50"
                >
                  {surfacing ? <Loader2 size={13} className="animate-spin" /> : <HelpCircle size={13} />}
                  {t('Find open decisions first', 'Buscar decisiones abiertas primero')}
                </button>
              )}
              {gate &&
                (stub ? (
                  <button
                    onClick={draft}
                    disabled={drafting}
                    title={t(
                      `Starts one Claude run that writes ${fileName}`,
                      `Inicia una corrida de Claude que escribe ${fileName}`
                    )}
                    className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition disabled:opacity-50"
                  >
                    {drafting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    {draftLabel}
                  </button>
                ) : needsTasks ? (
                  <button
                    onClick={generateTasks}
                    // The run reads plan.md from disk: wait for a paste to land.
                    disabled={drafting || saving}
                    title={t(
                      'Starts one Claude run that adds the ## Tasks section to plan.md. Nothing is approved: you read the tasks and approve after.',
                      'Inicia una corrida de Claude que agrega la sección ## Tasks a plan.md. No se aprueba nada: leés las tareas y aprobás después.'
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
                      (gate.drafts
                        ? t(
                            `Marks ${stepLabel} approved, opens ${gate.next} and starts one Claude run that drafts plan.md.`,
                            `Marca ${stepLabel} como aprobado, abre ${gate.next} e inicia una corrida de Claude que redacta plan.md.`
                          )
                        : t(
                            `Marks ${stepLabel} approved and opens ${gate.next}. No run is started.`,
                            `Marca ${stepLabel} como aprobado y abre ${gate.next}. No inicia ninguna corrida.`
                          ))
                    }
                    className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 shadow-glow transition disabled:opacity-50"
                  >
                    {approving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    {t('Approve', 'Aprobar')} {stepLabel} <ArrowRight size={12} />{' '}
                    {gate.drafts ? t('draft the plan', 'redactar el plan') : gate.next}
                  </button>
                ) : (
                  <button
                    onClick={gate.onContinue}
                    className="shrink-0 flex items-center gap-1.5 text-[12.5px] px-4 py-2 rounded-lg bg-accent text-accent-fg font-semibold hover:opacity-90 transition"
                  >
                    {t('Continue', 'Continuar')} <ArrowRight size={12} /> {gate.next}
                  </button>
                ))}
            </>
          )}
        </div>
      )}
    </>
  );
}

/** The gate bar's left side: what, if anything, this document is waiting on. */
function statusLine(
  t: (en: string, es: string) => string,
  s: { gate: Gate | null; empty: boolean; stub: boolean; drafting: boolean; fileName: string }
): string {
  if (!s.gate) return '';
  if (s.drafting) return t('Claude is writing — nothing to do yet.', 'Claude está escribiendo — todavía no hay nada que hacer.');
  if (s.empty) return t(`${s.fileName} is empty. Draft it with Claude, or write it yourself above.`, `${s.fileName} está vacío. Redactalo con Claude, o escribilo vos arriba.`);
  if (s.stub) return t('Still has template placeholders — draft it, or approve it as written.', 'Todavía tiene placeholders de la plantilla — redactalo, o aprobalo como está.');
  if (s.gate.atGate)
    return t(
      `Waiting on you: read it, change what is wrong, then approve to open ${s.gate.next}.`,
      `Te espera: leelo, cambiá lo que esté mal y aprobá para abrir ${s.gate.next}.`
    );
  return t('Approved. Editing it does not reopen the step.', 'Aprobado. Editarlo no reabre el paso.');
}

/**
 * Every Claude action on a document, in one menu.
 *
 * They used to be four buttons in three places — *Improve with Claude* and
 * *Revise with feedback…* in the gate bar, *Fix with Claude* on the format
 * strip, *Redraft with these skills* on a bar of its own (which sent the same
 * self-review as Improve). The skills a run would carry are the menu's footer,
 * shown before the run, not after: a plan drafted with a skill you did not
 * expect is worse than one drafted without it.
 */
function ImproveMenu({
  stub,
  drafting,
  draftLabel,
  fixable,
  baseSkills,
  detected,
  dropped,
  onToggleSkill,
  onDraft,
  onSelfReview,
  onFeedback,
  onFixFormat,
  onGenerateTasks,
}: {
  stub: boolean;
  drafting: boolean;
  draftLabel: string;
  fixable: number;
  baseSkills: SkillMeta[];
  detected: SkillMeta[];
  dropped: string[];
  onToggleSkill: (name: string) => void;
  onDraft: () => void;
  onSelfReview: () => void;
  onFeedback: () => void;
  onFixFormat: () => void;
  /** set only while the plan has no usable `## Tasks` */
  onGenerateTasks: (() => void) | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={drafting}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1.5 text-[12px] px-3 h-8 rounded-lg bg-accent/12 text-accent hover:bg-accent/20 transition disabled:opacity-50"
      >
        {drafting ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
        {t('Improve with Claude', 'Mejorar con Claude')}
        <ChevronDown size={12} />
      </button>
      {open && (
        <>
          <button
            aria-hidden
            tabIndex={-1}
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 top-9 z-30 w-[320px] rounded-xl bg-elev ring-1 ring-ink-50/[0.07] shadow-card p-1.5"
          >
            {stub ? (
              <MenuItem
                icon={<Sparkles size={13} />}
                label={draftLabel}
                hint={t('Nothing is written yet — this writes the first draft.', 'Todavía no hay nada escrito — esto escribe el primer borrador.')}
                onClick={pick(onDraft)}
              />
            ) : (
              <>
                {onGenerateTasks && (
                  <MenuItem
                    icon={<ListChecks size={13} />}
                    label={t('Generate tasks', 'Generar tareas')}
                    hint={t(
                      'Adds the ## Tasks section Build runs, from what the plan says. Nothing else changes.',
                      'Agrega la sección ## Tasks que ejecuta Build, a partir de lo que dice el plan. No cambia nada más.'
                    )}
                    onClick={pick(onGenerateTasks)}
                  />
                )}
                <MenuItem
                  icon={<Wand2 size={13} />}
                  label={t('Self-review', 'Auto-revisión')}
                  hint={t(
                    'Claude looks for gaps, ambiguities and contradictions, and fixes them in place.',
                    'Claude busca huecos, ambigüedades y contradicciones, y los corrige en el lugar.'
                  )}
                  onClick={pick(onSelfReview)}
                />
                <MenuItem
                  icon={<PencilLine size={13} />}
                  label={t('With my feedback…', 'Con mi feedback…')}
                  hint={t(
                    'Say what should change; Claude changes only that.',
                    'Decí qué debería cambiar; Claude cambia solo eso.'
                  )}
                  onClick={pick(onFeedback)}
                />
                {fixable > 0 && (
                  <MenuItem
                    icon={<AlertTriangle size={13} />}
                    label={`${t('Fix format', 'Arreglar formato')} (${fixable})`}
                    hint={t(
                      'Hands the fixable format issues to Claude as a targeted revision.',
                      'Le pasa a Claude los problemas de formato arreglables como una revisión puntual.'
                    )}
                    onClick={pick(onFixFormat)}
                  />
                )}
              </>
            )}
            {(baseSkills.length > 0 || detected.length > 0) && (
              <div className="mt-1.5 pt-2 px-2.5 pb-1.5 border-t border-ink-50/[0.06]">
                <div className="text-[10.5px] text-faint mb-1.5">
                  {t('Every run above carries these skills', 'Cada corrida de arriba lleva estos skills')}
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
                        onClick={() => onToggleSkill(s.name)}
                        aria-pressed={on}
                        title={`${s.description}\n\n${
                          on
                            ? t(
                                'Detected from what this spec is about. Click to leave it out.',
                                'Detectado por el tema de este spec. Clic para dejarlo afuera.'
                              )
                            : t('Left out. Click to include it again.', 'Quedó afuera. Clic para volver a incluirlo.')
                        }`}
                        className={cn(
                          'text-[10.5px] font-mono px-1.5 py-0.5 rounded transition',
                          on
                            ? 'bg-accent/15 text-accent hover:bg-accent/25'
                            : 'bg-ink-800 text-ink-600 line-through hover:text-ink-400'
                        )}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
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
  draftLabel,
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
  /** the gate's Draft button, named in the empty card; null where there is no gate */
  draftLabel: string | null;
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
        {empty && draftLabel && (
          <EmptyDocCard
            source={source}
            draftLabel={draftLabel}
            from={
              file === 'plan'
                ? t('from the approved requirements', 'a partir de los requirements aprobados')
                : undefined
            }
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
