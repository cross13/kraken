import { useMemo, useState } from 'react';
import { Palette, Check, Plus, Trash2, Hash, WrapText, Search, Lock, Download } from 'lucide-react';
import { useSyntax } from '../../stores/syntax';
import { useTheme, THEME_ORDER, THEME_LABEL, THEME_SWATCH, type Theme } from '../../stores/theme';
import { useT } from '../../lib/i18n';
import {
  BUILTIN_THEMES,
  THEME_SLOTS,
  themeToCssVars,
  type SyntaxTheme,
} from '../../lib/syntaxThemes';
import {
  CORE_LANGUAGES,
  INSTALLABLE_LANGUAGES,
  ensureLanguage,
  highlight,
} from '../../lib/prism';
import { cn } from '../../lib/cn';
import { ConfirmButton } from '../ConfirmButton';
import { ModuleHeader, ModuleSection, Explainer, Callout } from '../ModuleShell';
import { LibDialogShell, LibField } from './AgentsStudio';

const SAMPLE = `// fits the best agent to each task
function route(task: Task): Agent {
  const score = agents.map(a => a.match(task));
  return best(score) ?? fallback;  // local-first
}`;

const SAMPLE_HTML = highlight(SAMPLE, 'typescript');

/**
 * Library › Appearance — the app's palette first (it re-skins everything), then
 * the colours of code in the file viewer, which are a separate choice.
 */
export function SyntaxStudio() {
  const t = useT();
  const appTheme = useTheme((s) => s.theme);
  const setAppTheme = useTheme((s) => s.setTheme);
  const config = useSyntax((s) => s.config);
  const setTheme = useSyntax((s) => s.setTheme);
  const removeTheme = useSyntax((s) => s.removeTheme);
  const setLineNumbers = useSyntax((s) => s.setLineNumbers);
  const setWrap = useSyntax((s) => s.setWrap);
  const activeTheme = useSyntax((s) => s.activeTheme);
  const [installing, setInstalling] = useState(false);
  const [langQuery, setLangQuery] = useState('');

  const customEntries = Object.entries(config.customThemes);

  const installedCount = config.languages.length + CORE_LANGUAGES.length;
  const filteredLangs = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    return q
      ? INSTALLABLE_LANGUAGES.filter((l) => l.label.toLowerCase().includes(q) || l.id.includes(q))
      : INSTALLABLE_LANGUAGES;
  }, [langQuery]);

  const explainer = [
    {
      heading: t('Code themes', 'Temas de código'),
      body: t(
        'Pick a built-in scheme, or add your own by choosing its ten colours.',
        'Elegí un esquema incluido, o sumá el tuyo eligiendo sus diez colores.'
      ),
    },
    {
      heading: t('Languages', 'Lenguajes'),
      body: t(
        'The common ones are always on. The extras (Java, C#, PHP, Kotlin…) are added here, or with one click from a file tab the first time you open such a file.',
        'Los comunes están siempre. Los extra (Java, C#, PHP, Kotlin…) se suman acá, o con un clic desde una pestaña de archivo la primera vez que abrís uno.'
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col bg-ink-950">
      <ModuleHeader
        icon={<Palette size={18} />}
        title={t('Appearance', 'Apariencia')}
        subtitle={t(
          `${THEME_LABEL[appTheme]} · app theme and code colours`,
          `${THEME_LABEL[appTheme]} · tema de la app y colores de código`
        )}
      />
      <div className="flex-1 overflow-y-auto">
        <div className="k-wide py-6">
          <ModuleSection
            title={t('App theme', 'Tema de la app')}
            desc={t(
              'The colours of the whole app. Applies at once and is remembered.',
              'Los colores de toda la app. Se aplica al instante y queda guardado.'
            )}
          >
            <div className="k-cards" role="radiogroup" aria-label={t('App theme', 'Tema de la app')}>
              {THEME_ORDER.map((id) => (
                <AppThemeCard
                  key={id}
                  id={id}
                  active={appTheme === id}
                  onSelect={() => setAppTheme(id)}
                />
              ))}
            </div>
          </ModuleSection>

          <h2 className="font-display text-[16px] font-bold text-ink-50 mt-9 mb-1">
            {t('Code syntax', 'Sintaxis del código')}
          </h2>
          <p className="text-[12px] text-dim mb-4 leading-relaxed">
            {t(
              'How code looks in file tabs — its own colour theme and the languages that get highlighted. It does not change how specs and markdown look.',
              'Cómo se ve el código en las pestañas de archivo — su propio tema de colores y los lenguajes que se resaltan. No cambia cómo se ven los specs ni el markdown.'
            )}
          </p>
          <Explainer points={explainer} />

          {/* live preview */}
          <ModuleSection
            title={t('Preview', 'Vista previa')}
            desc={t(
              'The active code theme, exactly as a file tab shows it.',
              'El tema de código activo, tal como lo muestra una pestaña de archivo.'
            )}
          >
            <ThemePreview theme={activeTheme()} lineNumbers={config.lineNumbers} wrap={config.wrap} large />
          </ModuleSection>

          {/* themes */}
          <ModuleSection
            title={t('Code themes', 'Temas de código')}
            desc={t(
              'Click one to use it. Add a custom theme to choose your own colours.',
              'Hacé clic en uno para usarlo. Sumá un tema propio para elegir tus colores.'
            )}
            actions={
              <button
                onClick={() => setInstalling(true)}
                className="flex items-center gap-1.5 text-[12px] px-3 h-8 rounded-lg bg-elev text-dim hover:text-ink-50"
              >
                <Plus size={13} /> {t('Add a custom theme', 'Sumar un tema propio')}
              </button>
            }
          >
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {BUILTIN_THEMES.map((b) => (
                <ThemeCard
                  key={b.id}
                  label={b.label}
                  theme={b.theme}
                  active={config.theme === b.id}
                  onSelect={() => setTheme(b.id)}
                />
              ))}
              {customEntries.map(([name, theme]) => (
                <ThemeCard
                  key={name}
                  label={name}
                  theme={theme}
                  active={config.theme === name}
                  custom
                  onSelect={() => setTheme(name)}
                  onRemove={() => removeTheme(name)}
                />
              ))}
            </div>
          </ModuleSection>

          {/* preferences */}
          <ModuleSection
            title={t('Preferences', 'Preferencias')}
            desc={t('How a file tab lays code out.', 'Cómo dispone el código una pestaña de archivo.')}
          >
            <div className="space-y-1.5">
              <PrefToggle
                icon={<Hash size={14} />}
                label={t('Line numbers', 'Números de línea')}
                hint={t(
                  'Show line numbers beside the code (hidden while long lines wrap).',
                  'Mostrar los números de línea al lado del código (ocultos mientras se ajustan las líneas largas).'
                )}
                value={config.lineNumbers}
                onChange={setLineNumbers}
              />
              <PrefToggle
                icon={<WrapText size={14} />}
                label={t('Wrap long lines', 'Ajustar líneas largas')}
                hint={t(
                  'Continue a long line on the next row instead of scrolling sideways.',
                  'Seguir una línea larga en la fila siguiente en vez de desplazar hacia el costado.'
                )}
                value={config.wrap}
                onChange={setWrap}
              />
            </div>
          </ModuleSection>

          {/* languages */}
          <ModuleSection
            title={t('Languages', 'Lenguajes')}
            desc={t(
              'The common languages are always highlighted. Add the extras you use.',
              'Los lenguajes comunes siempre se resaltan. Sumá los extra que uses.'
            )}
          >
            <div className="flex items-center gap-2 px-2.5 h-8 rounded-lg bg-elev mb-3 max-w-xs">
              <Search size={13} className="text-faint" />
              <input
                value={langQuery}
                onChange={(e) => setLangQuery(e.target.value)}
                placeholder={t('Search languages…', 'Buscar lenguajes…')}
                aria-label={t('Search languages', 'Buscar lenguajes')}
                className="flex-1 bg-transparent text-[12.5px] text-ink-50 outline-none placeholder:text-faint"
              />
            </div>

            {!langQuery && (
              <>
                <div className="font-mono text-[9.5px] tracking-[0.16em] text-ink-600 mb-1.5 uppercase">
                  {t('Always on', 'Siempre activos')}
                </div>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {CORE_LANGUAGES.map((l) => (
                    <span
                      key={l.id}
                      className="flex items-center gap-1.5 text-[11.5px] px-2.5 py-1 rounded-lg bg-elev/60 text-dim"
                    >
                      <Lock size={10} className="text-faint" /> {l.label}
                    </span>
                  ))}
                </div>
              </>
            )}

            <div className="font-mono text-[9.5px] tracking-[0.16em] text-ink-600 mb-1.5 uppercase">
              {t(`Extras · ${config.languages.length} added`, `Extra · ${config.languages.length} sumados`)}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {filteredLangs.map((l) => (
                <LanguageRow key={l.id} id={l.id} label={l.label} />
              ))}
            </div>
            {config.languages.length > 0 && (
              <Callout>
                {t(
                  'An added language starts working the first time you open a file in it. Removing one only stops the highlighting — nothing is downloaded or deleted.',
                  'Un lenguaje sumado empieza a funcionar la primera vez que abrís un archivo de ese tipo. Sacarlo solo detiene el resaltado — no se descarga ni se borra nada.'
                )}
              </Callout>
            )}
          </ModuleSection>
        </div>
      </div>

      {installing && (
        <InstallThemeDialog base={activeTheme()} onClose={() => setInstalling(false)} />
      )}
    </div>
  );
}

function ThemePreview({
  theme,
  lineNumbers,
  wrap,
  large,
}: {
  theme: SyntaxTheme;
  lineNumbers: boolean;
  wrap?: boolean;
  large?: boolean;
}) {
  const numbers = SAMPLE.split('\n')
    .map((_, i) => i + 1)
    .join('\n');
  return (
    <div
      className={cn(
        'code-view flex rounded-xl overflow-hidden ring-1 ring-ink-800/60 px-4 py-3',
        wrap && 'wrap'
      )}
      style={{ ...themeToCssVars(theme), fontSize: large ? 12.5 : 10 }}
    >
      {lineNumbers && !wrap && <pre className="code-ln m-0">{numbers}</pre>}
      <pre className="code-lc m-0">
        <code dangerouslySetInnerHTML={{ __html: SAMPLE_HTML }} />
      </pre>
    </div>
  );
}

function ThemeCard({
  label,
  theme,
  active,
  custom,
  onSelect,
  onRemove,
}: {
  label: string;
  theme: SyntaxTheme;
  active: boolean;
  custom?: boolean;
  onSelect: () => void;
  onRemove?: () => void;
}) {
  const t = useT();
  return (
    <div
      className={cn(
        'relative rounded-xl transition ring-1',
        active ? 'ring-accent/60 bg-accent/[0.06]' : 'ring-ink-800/50 hover:ring-ink-700'
      )}
    >
      <button onClick={onSelect} aria-pressed={active} className="block w-full p-2.5 text-left">
        <span className="flex items-center gap-1.5 mb-2 pr-5">
          <span className="text-[12px] font-medium text-ink-100 flex-1 truncate">{label}</span>
          {custom && (
            <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-ink-700/60 text-ink-300 uppercase">
              {t('yours', 'tuyo')}
            </span>
          )}
          {active && <Check size={13} className="text-accent" />}
        </span>
        <ThemePreview theme={theme} lineNumbers={false} />
      </button>
      {custom && onRemove && (
        <span className="absolute top-2 right-2">
          <ConfirmButton
            onConfirm={onRemove}
            detail={t(`Remove the theme "${label}"?`, `¿Sacar el tema "${label}"?`)}
            confirmLabel={t('Yes, remove', 'Sí, sacar')}
            className="text-faint hover:text-bad"
            title={t('Remove theme', 'Sacar tema')}
            stack
          >
            <Trash2 size={12} aria-label={t('Remove theme', 'Sacar tema')} />
          </ConfirmButton>
        </span>
      )}
    </div>
  );
}

/** One of the six app palettes, drawn from a few of its own colours. */
function AppThemeCard({ id, active, onSelect }: { id: Theme; active: boolean; onSelect: () => void }) {
  const t = useT();
  const sw = THEME_SWATCH[id];
  return (
    <button
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        'rounded-xl p-2.5 text-left transition ring-1',
        active ? 'ring-accent/60 bg-accent/[0.06]' : 'ring-ink-800/50 hover:ring-ink-700'
      )}
    >
      <span
        aria-hidden
        className="block rounded-lg p-2 mb-2 ring-1 ring-ink-800/40"
        style={{ background: sw.frame }}
      >
        <span className="block rounded-md p-2.5" style={{ background: sw.panel }}>
          <span className="block h-1.5 w-2/3 rounded-full mb-1.5" style={{ background: sw.ink }} />
          <span className="block h-1.5 w-1/2 rounded-full mb-2.5 opacity-40" style={{ background: sw.ink }} />
          <span className="flex items-center gap-1.5">
            <span className="block h-3 w-9 rounded" style={{ background: sw.accent }} />
            <span className="block h-3 w-3 rounded-full" style={{ background: sw.mark }} />
          </span>
        </span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-[12.5px] font-medium text-ink-100 flex-1 truncate">{THEME_LABEL[id]}</span>
        {active && (
          <span className="flex items-center gap-1 text-[11px] text-accent">
            <Check size={13} /> {t('In use', 'En uso')}
          </span>
        )}
      </span>
    </button>
  );
}

function LanguageRow({ id, label }: { id: string; label: string }) {
  const installed = useSyntax((s) => s.config.languages.includes(id));
  const installLanguage = useSyntax((s) => s.installLanguage);
  const removeLanguage = useSyntax((s) => s.removeLanguage);
  const t = useT();

  const toggle = () => {
    if (installed) {
      removeLanguage(id);
    } else {
      installLanguage(id);
      ensureLanguage(id); // warm the grammar
    }
  };

  return (
    <button
      onClick={toggle}
      aria-pressed={installed}
      className={cn(
        'flex items-center gap-2 px-3 py-2 rounded-lg text-left transition',
        installed ? 'bg-good/[0.08] ring-1 ring-good/25' : 'bg-elev/50 hover:bg-elev'
      )}
    >
      <span
        className={cn(
          'w-5 h-5 grid place-items-center rounded shrink-0',
          installed ? 'bg-good/20 text-good' : 'bg-ink-800 text-faint'
        )}
      >
        {installed ? <Check size={12} /> : <Download size={12} />}
      </span>
      <span className="text-[12.5px] text-ink-100 flex-1 truncate">{label}</span>
      <span className="text-[10px] text-faint">{installed ? t('added', 'sumado') : t('add', 'sumar')}</span>
    </button>
  );
}

function PrefToggle({
  icon,
  label,
  hint,
  value,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!value)}
      role="switch"
      aria-checked={value}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-elev/40 text-left"
    >
      <span className="text-dim shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] text-ink-100">{label}</div>
        <div className="text-[11px] text-faint">{hint}</div>
      </div>
      <span className={cn('w-9 h-5 rounded-full p-0.5 transition shrink-0', value ? 'bg-accent' : 'bg-ink-700')}>
        <span className={cn('block w-4 h-4 rounded-full bg-white transition-transform', value && 'translate-x-4')} />
      </span>
    </button>
  );
}

function InstallThemeDialog({ base, onClose }: { base: SyntaxTheme; onClose: () => void }) {
  const installTheme = useSyntax((s) => s.installTheme);
  const existing = useSyntax((s) => s.config.customThemes);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<SyntaxTheme>({ ...base });
  const t = useT();

  const taken = name.trim().length > 0 && !!existing[name.trim()];
  const patch = (k: keyof SyntaxTheme, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const install = () => {
    const n = name.trim();
    if (!n || taken) return;
    installTheme(n, draft);
    onClose();
  };

  return (
    <LibDialogShell title={t('Add a custom theme', 'Sumar un tema propio')} onClose={onClose}>
      <p className="text-[12px] text-dim mb-4">
        {t(
          'Choose the ten colours. It starts from the current theme, so you can change a few and save.',
          'Elegí los diez colores. Arranca del tema actual, así que podés cambiar algunos y guardar.'
        )}
      </p>
      <LibField label={t('Theme name', 'Nombre del tema')}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('e.g. My Midnight', 'ej. Mi Medianoche')}
          className="lib-input"
        />
      </LibField>
      {taken && (
        <p className="text-[11px] text-bad -mt-2 mb-3">
          {t('A theme with that name exists.', 'Ya existe un tema con ese nombre.')}
        </p>
      )}

      <div className="mb-4">
        <ThemePreview theme={draft} lineNumbers />
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4 max-h-[240px] overflow-y-auto pr-1">
        {THEME_SLOTS.map((slot) => (
          <div key={slot.key} className="flex items-center gap-2">
            <input
              type="color"
              value={normalizeColor(draft[slot.key])}
              onChange={(e) => patch(slot.key, e.target.value)}
              className="w-7 h-7 rounded bg-transparent border border-ink-700 shrink-0 cursor-pointer"
              title={slot.label}
              aria-label={slot.label}
            />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-dim">{slot.label}</div>
              <input
                value={draft[slot.key]}
                onChange={(e) => patch(slot.key, e.target.value)}
                aria-label={slot.label}
                className="w-full bg-transparent text-[11px] font-mono text-ink-200 outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="text-[12px] px-3 h-8 rounded-lg text-dim hover:text-ink-50">
          {t('Cancel', 'Cancelar')}
        </button>
        <button
          onClick={install}
          disabled={!name.trim() || taken}
          className="text-[12px] font-semibold px-4 h-8 rounded-lg bg-accent text-accent-fg disabled:opacity-40"
        >
          {t('Save theme', 'Guardar tema')}
        </button>
      </div>
    </LibDialogShell>
  );
}

// <input type="color"> only accepts #rrggbb — coerce 'transparent'/named values.
function normalizeColor(v: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : '#1a1f2b';
}
