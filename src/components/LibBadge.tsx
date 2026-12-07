import { Bot, Sparkles, Check, Globe, AlertTriangle } from 'lucide-react';
import { cn } from '../lib/cn';
import { useWorkspace } from '../stores/workspace';
import { useUi } from '../stores/ui';
import { resolveAgent, resolveSkill, scopeLabel } from '../lib/verifyLibrary';
import { useT } from '../lib/i18n';

/**
 * A verified agent/skill chip: resolves the name against the installed library
 * and shows whether it's installed, from the root workspace `.claude/` or the
 * global `~/.claude/`. Click to open the resolved file. Falls back to a neutral
 * "generic" chip when no specific agent was routed.
 */
export function LibBadge({
  kind,
  name,
}: {
  kind: 'agent' | 'skill';
  name: string | null | undefined;
}) {
  const agents = useWorkspace((s) => s.agents);
  const skills = useWorkspace((s) => s.skills);
  const openOverlay = useUi((s) => s.openOverlay);
  const t = useT();

  const Icon = kind === 'agent' ? Bot : Sparkles;

  // Generic (no specific agent routed) — nothing to verify.
  if (!name) {
    return (
      <span
        title={
          kind === 'skill'
            ? t(
                'No skill matched this run — none was added to the prompt.',
                'Ningún skill coincidió con este run — no se agregó ninguno al prompt.'
              )
            : t(
                'No specialised agent — Claude runs with its plain prompt.',
                'Sin agent especializado — Claude corre con su prompt de siempre.'
              )
        }
        className="text-[9px] px-1.5 py-0.5 rounded bg-ink-700 text-ink-400 flex items-center gap-1"
      >
        <Icon size={9} /> {kind === 'skill' ? t('no skill', 'sin skill') : t('plain Claude', 'Claude sin agent')}
      </span>
    );
  }

  const res = kind === 'agent' ? resolveAgent(name, agents) : resolveSkill(name, skills);

  if (!res.installed) {
    return (
      <span
        title={t(
          `"${name}" is not installed in this project's .claude/${kind}s or in ~/.claude — the run falls back to plain Claude.`,
          `"${name}" no está instalado en .claude/${kind}s de este proyecto ni en ~/.claude — el run vuelve a Claude sin agent.`
        )}
        className="text-[9px] px-1.5 py-0.5 rounded bg-warn/15 text-warn flex items-center gap-1"
      >
        <AlertTriangle size={9} />
        {name}
        <span className="opacity-70">· {t('missing', 'falta')}</span>
      </span>
    );
  }

  const inRoot = res.scope === 'workspace';

  const open = () => res.path && openOverlay({ kind, path: res.path });

  return (
    <button
      onClick={open}
      title={t(
        `${name} — installed in ${scopeLabel(res.scope)} (${res.path}). Click to open.`,
        `${name} — instalado en ${scopeLabel(res.scope)} (${res.path}). Clic para abrir.`
      )}
      className={cn(
        'text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1 hover:brightness-125 transition',
        kind === 'agent'
          ? 'bg-agent/15 text-agent-text'
          : 'bg-ink-50/[0.06] text-dim'
      )}
    >
      <Icon size={9} />
      {name}
      <span className="flex items-center gap-0.5 opacity-80">
        {inRoot ? <Check size={8} /> : <Globe size={8} />}
        {scopeLabel(res.scope)}
      </span>
    </button>
  );
}
