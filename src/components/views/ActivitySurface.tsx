import { Workflow, BarChart3, FileSearch, Gauge, type LucideIcon } from 'lucide-react';
import { useUi, ACTIVITY_VIEWS, ACTIVITY_LABEL, type ActivityView } from '../../stores/ui';
import { AgentGraphView } from './AgentGraphView';
import { SpecsStudio } from './SpecsStudio';
import { ContextStudio } from './ContextStudio';
import { PrReviewStudio } from '../review/PrReviewStudio';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';

/** The surface's tabs — also what ⌘K lists, so the two cannot drift. */
export const ACTIVITY_ICON: Record<ActivityView, LucideIcon> = {
  specs: BarChart3,
  context: Gauge,
  reviews: FileSearch,
  graph: Workflow,
};

/**
 * Activity — what the runs added up to: **Analytics** (per-spec run analytics),
 * **Context** (what every run carries before its prompt, against what it used),
 * **Reviews** (code review of open pull requests) and the agent **Graph**.
 *
 * Live runs, their history and the terminals are *not* here: they have one
 * home, the panel under the editor area (`shell/BottomPanel`), beside the code
 * they act on. `openActivity('runs' | 'history' | 'terminals')` opens that panel.
 *
 * Analytics lives here rather than on Home because it answers a question about
 * *runs* — where the effort went — and Home is the board you start work from.
 */
export function ActivitySurface() {
  const stored = useUi((s) => s.activityTab);
  const openActivity = useUi((s) => s.openActivity);
  const t = useT();
  const tab: ActivityView = (ACTIVITY_VIEWS as readonly string[]).includes(stored)
    ? (stored as ActivityView)
    : 'specs';

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <div role="tablist" className="flex items-center gap-1 px-4 h-[44px] shrink-0">
        {ACTIVITY_VIEWS.map((id) => {
          const Icon = ACTIVITY_ICON[id];
          return (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => openActivity(id)}
              className={cn(
                'flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg transition',
                tab === id
                  ? 'bg-accent/12 text-accent font-semibold'
                  : 'text-dim hover:text-ink-50 hover:bg-elev'
              )}
            >
              <Icon size={13} />
              {t(...ACTIVITY_LABEL[id])}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 relative">
        {/* Each tab owns its own scroller + `k-wide` container — the surface
            no longer pins them into a fixed centre column. */}
        {/* Mounted only while open: it queries the history DB on mount, and
            Activity is a surface that stays mounted for the whole session. */}
        {tab === 'specs' && (
          <div className="absolute inset-0">
            <SpecsStudio />
          </div>
        )}
        {/* Mounted only while open, like Analytics: it reads files and the DB on mount. */}
        {tab === 'context' && (
          <div className="absolute inset-0">
            <ContextStudio />
          </div>
        )}
        {/* Kept mounted so a review in flight survives switching tabs. */}
        <div
          className="absolute inset-0"
          style={{ display: tab === 'reviews' ? 'block' : 'none' }}
        >
          <PrReviewStudio />
        </div>
        {tab === 'graph' && (
          <div className="absolute inset-0">
            <AgentGraphView />
          </div>
        )}
      </div>
    </div>
  );
}
