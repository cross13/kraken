import { useState } from 'react';
import {
  Bot,
  Sparkles,
  Zap,
  Compass,
  Route,
  Ticket,
  Palette,
  Settings,
  Download,
  Loader2,
} from 'lucide-react';
import { useUi, type LibrarySection } from '../../stores/ui';
import { useWorkspace } from '../../stores/workspace';
import { AgentsStudio } from './AgentsStudio';
import { SkillsStudio } from './SkillsStudio';
import { HooksStudio } from './HooksStudio';
import { SteeringStudio } from './SteeringStudio';
import { RouterStudio } from './RouterStudio';
import { TicketsStudio } from './TicketsStudio';
import { SyntaxStudio } from './SyntaxStudio';
import { SettingsView } from '../sidebar/SettingsView';
import { seedSummary } from '../../lib/library';
import { useT, type Translate } from '../../lib/i18n';
import { cn } from '../../lib/cn';

type Entry = { section: LibrarySection; label: string; hint: string; icon: React.ReactNode };

const sections = (t: Translate): Entry[] => [
  { section: 'agents', label: 'Agents', hint: t('who does the work', 'quién hace el trabajo'), icon: <Bot size={15} /> },
  { section: 'skills', label: 'Skills', hint: t('instructions added to runs', 'instrucciones que se suman a los runs'), icon: <Sparkles size={15} /> },
  { section: 'hooks', label: 'Hooks', hint: t('runs that start on their own', 'runs que arrancan solos'), icon: <Zap size={15} /> },
  { section: 'steering', label: 'Steering', hint: t('what Claude knows about the project', 'lo que Claude sabe del proyecto'), icon: <Compass size={15} /> },
  { section: 'tickets', label: 'Tickets', hint: t('your issue tracker', 'tu tracker de tickets'), icon: <Ticket size={15} /> },
  { section: 'appearance', label: t('Appearance', 'Apariencia'), hint: t('app theme & code colours', 'tema de la app y colores de código'), icon: <Palette size={15} /> },
  { section: 'settings', label: t('Settings', 'Ajustes'), hint: t('connection, models, repository', 'conexión, modelos, repositorio'), icon: <Settings size={15} /> },
];

// Routing explains a decision the app already makes well on its own; it sits
// apart so nobody takes it for a step of the setup.
const advanced = (t: Translate): Entry[] => [
  { section: 'routing', label: 'Routing', hint: t('why an agent gets picked', 'por qué se elige un agent'), icon: <Route size={15} /> },
];

/** The four sections whose content Octo ships defaults for. */
const SEEDED: LibrarySection[] = ['agents', 'skills', 'hooks', 'steering'];

/**
 * Library — the consolidated background-config surface. The spec workflow is
 * the star of the app; everything that tunes it lives here, one section each.
 */
export function LibrarySurface() {
  const t = useT();
  const section = useUi((s) => s.librarySection);
  const openLibrary = useUi((s) => s.openLibrary);

  const item = (s: Entry) => (
    <button
      key={s.section}
      onClick={() => openLibrary(s.section)}
      aria-current={section === s.section ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition mb-0.5',
        section === s.section ? 'bg-accent/12 text-accent' : 'text-ink-300 hover:text-ink-50 hover:bg-elev'
      )}
    >
      <span className={section === s.section ? 'text-accent' : 'text-faint'}>{s.icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] font-medium leading-tight">{s.label}</span>
        <span
          className={cn(
            'block text-[10px] leading-tight',
            section === s.section ? 'text-accent/70' : 'text-faint'
          )}
        >
          {s.hint}
        </span>
      </span>
    </button>
  );

  return (
    <div className="h-full flex bg-ink-950">
      <aside className="w-[200px] shrink-0 flex flex-col py-4 px-2.5 bg-rail/60 overflow-y-auto">
        <div className="font-mono text-[10px] tracking-[0.16em] text-faint px-2.5 pb-3 uppercase">
          {t('Library', 'Librería')}
        </div>
        {sections(t).map(item)}
        <div className="font-mono text-[10px] tracking-[0.16em] text-faint px-2.5 pt-4 pb-2 uppercase">
          {t('Advanced', 'Avanzado')}
        </div>
        {advanced(t).map(item)}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {SEEDED.includes(section) && <DefaultsStrip />}
        <div className="flex-1 min-h-0">
          {section === 'agents' && <AgentsStudio />}
          {section === 'skills' && <SkillsStudio />}
          {section === 'hooks' && <HooksStudio />}
          {section === 'steering' && <SteeringStudio />}
          {section === 'routing' && <RouterStudio />}
          {section === 'tickets' && <TicketsStudio />}
          {section === 'appearance' && <SyntaxStudio />}
          {section === 'settings' && <SettingsView variant="page" />}
        </div>
      </div>
    </div>
  );
}

/**
 * The one place Octo's bundled defaults are installed from. It used to be a
 * button in each of the four studios, each of which installed all four kinds;
 * one action that says so, and always reports what it did, is the honest shape.
 */
function DefaultsStrip() {
  const t = useT();
  const root = useWorkspace((s) => s.root);
  const seedDefaults = useWorkspace((s) => s.seedDefaults);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  if (!root) return null;

  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setNote(seedSummary(await seedDefaults()));
    } catch (e) {
      setFailed(true);
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shrink-0 flex items-center gap-3 px-7 py-2 border-b border-ink-800/40 bg-elev/30 text-[12px]">
      <span className="min-w-0 flex-1 text-dim" role="status">
        {note ? (
          <span className={failed ? 'text-bad' : 'text-ink-100'}>{note}</span>
        ) : (
          t(
            'Octo ships a set of agents, skills, hooks and steering docs. Installing them never overwrites one you edited.',
            'Octo trae un conjunto de agents, skills, hooks y docs de steering. Instalarlos nunca pisa uno que hayas editado.'
          )
        )}
      </span>
      <button
        onClick={() => void run()}
        disabled={busy}
        title={t(
          'Installs the agents, skills, hooks and steering docs Octo ships, and updates the ones you have not edited',
          'Instala los agents, skills, hooks y docs de steering que trae Octo, y actualiza los que no editaste'
        )}
        className="shrink-0 flex items-center gap-1.5 px-3 h-7 rounded-lg bg-elev text-dim hover:text-ink-50 disabled:opacity-50"
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
        {t("Install or update Octo's defaults", 'Instalar o actualizar los defaults de Octo')}
      </button>
    </div>
  );
}
