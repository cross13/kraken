import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useWorkspace } from '../../stores/workspace';
import { useUi, stageForPhase } from '../../stores/ui';
import { useOrchestrator } from '../../stores/orchestrator';
import { SidebarHeader, SidebarButton, SidebarEmpty } from '../SidebarShell';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { STEP_LABEL, sinceClock, useActivityVerb, useWorkingSpecs } from '../../lib/specActivity';
import { useTick } from '../views/DraftActivity';
import type { SpecMeta } from '../../../electron/shared/types';

const PHASES: { phase: SpecMeta['phase']; label: string }[] = [
  { phase: 'requirements', label: 'Requirements' },
  { phase: 'plan', label: 'Plan' },
  { phase: 'build', label: 'Build' },
];

/**
 * Home's board as a side view: every spec under the phase it is in, so you can
 * move between specs without leaving the file you have open. A phase heading
 * turns to the "waits on you" colour only when a spec in it has no run going —
 * the same rule the board's column rules follow.
 */
export function SpecsSideView() {
  const root = useWorkspace((s) => s.root);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const t = useT();
  const specs = useWorkspace((s) => s.specs);
  const activeSpecId = useUi((s) => s.activeSpecId);
  const onSpec = useUi((s) => s.activeTabId === null && s.surface === 'spec');
  const openSpec = useUi((s) => s.openSpec);
  const focusComposer = useUi((s) => s.focusComposer);
  const runs = useOrchestrator((s) => s.runs);
  const [doneOpen, setDoneOpen] = useState(false);
  const working = useWorkingSpecs();
  const verb = useActivityVerb();
  const now = useTick(1000);

  const runningSpecs = new Set(
    Object.values(runs)
      .filter((r) => r.status === 'running' || r.status === 'queued')
      .map((r) => r.specId)
  );
  const done = specs.filter((s) => s.phase === 'done');

  // A spec Claude is working on moves: a shimmer crosses its row, three dots
  // stand beside its name and a second line says which step and for how long.
  const row = (s: SpecMeta) => {
    const live = working.get(s.id);
    return (
      <button
        key={s.id}
        onClick={() => openSpec(s.id, stageForPhase(s.phase))}
        title={
          live
            ? t(
                `Claude is working on ${live.step ? STEP_LABEL[live.step] : 'this spec'}`,
                `Claude está trabajando en ${live.step ? STEP_LABEL[live.step] : 'este spec'}`
              )
            : s.id
        }
        className={cn(
          'w-full flex flex-col text-left text-[12.5px] rounded-md px-2 py-1.5 transition',
          live && 'k-work-row',
          onSpec && activeSpecId === s.id
            ? 'bg-ink-50/[0.07] text-ink-50 font-medium'
            : 'text-ink-200 hover:bg-ink-50/[0.04]'
        )}
      >
        <span className="w-full flex items-center gap-2">
          <span className="flex-1 truncate">{s.name || s.id}</span>
          {live && (
            <span className="k-work-dots text-ink-50 shrink-0" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </span>
        {live && (
          <span className="text-[10.5px] font-mono text-ink-100 truncate">
            {live.step ? `${STEP_LABEL[live.step]} · ` : ''}
            {verb(live.step, live.count)} · {sinceClock(live.since, now)}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      <SidebarHeader
        title="Specs"
        actions={
          <SidebarButton
            onClick={() => focusComposer()}
            title={t('New spec — describe it on Home', 'Nuevo spec — describilo en Home')}
          >
            <Plus size={13} />
          </SidebarButton>
        }
      />
      <div className="flex-1 overflow-y-auto py-2">
        {!root ? (
          <SidebarEmpty
            title={t('No folder open', 'No hay carpeta abierta')}
            description={t('Open a folder to see its specs.', 'Abrí una carpeta para ver sus specs.')}
            action={
              <button
                onClick={pickWorkspace}
                className="text-xs px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
              >
                {t('Open folder', 'Abrir carpeta')}
              </button>
            }
          />
        ) : specs.length === 0 ? (
          <SidebarEmpty
            title={t('No specs yet', 'Todavía no hay specs')}
            description={t(
              'Describe what to build on Home and it lands here.',
              'Describí qué construir en Home y aparece acá.'
            )}
            action={
              <button
                onClick={() => focusComposer()}
                className="text-xs px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
              >
                {t('New spec', 'Nuevo spec')}
              </button>
            }
          />
        ) : (
          <>
            {PHASES.map(({ phase, label }) => {
              const list = specs.filter((s) => s.phase === phase);
              const waiting = list.some((s) => !runningSpecs.has(s.id));
              const running = list.some((s) => runningSpecs.has(s.id));
              return (
                <section key={phase} className="px-1.5 pb-2">
                  <div
                    className={cn(
                      'flex items-center gap-2 px-2 py-1 text-[12px] font-semibold',
                      list.length === 0 ? 'text-ink-600' : waiting ? 'text-agent-text' : 'text-ink-50'
                    )}
                  >
                    {list.length > 0 && waiting && (
                      <span className="w-[7px] h-[7px] rounded-full bg-agent shrink-0" />
                    )}
                    <span className="flex-1">{label}</span>
                    <span className="font-normal text-[11.5px]">
                      {list.length === 0
                        ? t('empty', 'vacío')
                        : running && !waiting
                          ? t('running', 'corriendo')
                          : list.length}
                    </span>
                  </div>
                  {list.map(row)}
                </section>
              );
            })}

            {done.length > 0 && (
              <section className="px-1.5 pt-1 border-t border-ink-50/[0.06]">
                <button
                  onClick={() => setDoneOpen((o) => !o)}
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 text-[12px] font-semibold text-faint hover:text-ink-100"
                >
                  {doneOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <span className="flex-1 text-left">{t('Shipped', 'Entregado')}</span>
                  <span className="font-normal text-[11.5px]">{done.length}</span>
                </button>
                {doneOpen && done.map(row)}
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
