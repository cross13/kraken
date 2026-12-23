import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Cpu,
  FolderGit2,
  Mic,
  Plug,
  Settings as SettingsIcon,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { SettingsView } from '../sidebar/SettingsView';
import { Kbd } from '../ui/kbd-clean';
import { TipsPanel, type Tip } from '../ui/tips-panel-clean';
import { cn } from '../../lib/cn';
import { useT, type Translate } from '../../lib/i18n';
import { SETTINGS_LABEL, SETTINGS_SECTIONS, useUi, type SettingsSection } from '../../stores/ui';
import { openQuickStart } from '../../stores/quickStartDock';

/**
 * Settings — a page of its own, one section on screen at a time, each written
 * as a how-to: what the section decides, the steps in the order you take them,
 * the controls themselves (`SettingsView`, one section of it), and where to go
 * next. The steps name the controls by the words on them, so a renamed control
 * means a step to update here.
 */

interface SectionCopy {
  Icon: LucideIcon;
  /** one line in the index: what you decide here */
  decides: string;
  lead: string;
  steps: { title: string; body: ReactNode }[];
  tips: Tip[];
}

const code = (s: string) => (
  <code className="font-mono text-[12px] px-1 py-0.5 rounded bg-ink-800 text-ink-100">{s}</code>
);

function copy(t: Translate, id: SettingsSection): SectionCopy {
  const ui = useUi.getState;
  const guide = (gid: string, title: string, description: ReactNode, primary?: boolean): Tip => ({
    id: `guide:${gid}`,
    title,
    description,
    action: t('Open the guide', 'Abrir la guía'),
    doneLabel: t('Opened', 'Abierta'),
    primary,
    onAction: () => ui().openOverlay({ kind: 'guide', id: gid }),
  });

  switch (id) {
    case 'connection':
      return {
        Icon: Plug,
        decides: t('how Octo reaches Claude', 'cómo llega Octo a Claude'),
        lead: t(
          'Octo does not think by itself: every draft, task and review is a Claude run. This section decides where those runs go. One of the two ways has to work before anything can start.',
          'Octo no piensa solo: cada borrador, tarea y review es un run de Claude. Esta sección decide a dónde van esos runs. Una de las dos formas tiene que funcionar antes de poder empezar nada.'
        ),
        steps: [
          {
            title: t('Choose how to run Claude', 'Elegí cómo correr Claude'),
            body: t(
              'Claude on this computer uses the claude command you already have, on your Claude Pro or Max plan. Anthropic API bills what you use and needs a key. If you use Claude Code today, keep the first.',
              'Claude en esta computadora usa el comando claude que ya tenés, con tu plan Claude Pro o Max. Anthropic API cobra lo que usás y necesita una clave. Si hoy usás Claude Code, quedate con la primera.'
            ),
          },
          {
            title: t('On this computer: check that it was found', 'En esta computadora: revisá que lo encontró'),
            body: (
              <>
                {t(
                  'The box under the two cards has to say Claude CLI found. If it does not, install Claude Code, run',
                  'El recuadro debajo de las dos tarjetas tiene que decir Se encontró la CLI de Claude. Si no, instalá Claude Code, corré'
                )}{' '}
                {code('claude')}{' '}
                {t('once in a terminal to sign in, and press Look again.', 'una vez en una terminal para iniciar sesión, y tocá Buscar de nuevo.')}
              </>
            ),
          },
          {
            title: t('With the API: paste the key', 'Con la API: pegá la clave'),
            body: t(
              'Paste it and press Save and check. Octo asks Anthropic whether the key is accepted and tells you right there; a refused key stays stored but every run will fail until you replace it. The key is kept encrypted in your system keychain.',
              'Pegala y tocá Guardar y verificar. Octo le pregunta a Anthropic si la clave es aceptada y te lo dice ahí mismo; una clave rechazada queda guardada pero todos los runs van a fallar hasta que la reemplaces. La clave se guarda cifrada en el llavero del sistema.'
            ),
          },
          {
            title: t('Confirm it from the title bar', 'Confirmalo desde la barra de título'),
            body: t(
              'The model pill at the top of the window names the model and the way in use. If it says what you chose, you are done here.',
              'La píldora del modelo, arriba en la ventana, nombra el modelo y la forma en uso. Si dice lo que elegiste, acá ya terminaste.'
            ),
          },
        ],
        tips: [
          guide('install-connect', t('Install and connect', 'Instalar y conectar'), t('The full walkthrough, from a new install.', 'El recorrido completo, desde una instalación nueva.'), true),
          {
            id: 'quickstart',
            title: 'Quick Start',
            description: t('The setup checklist, checked against what is really installed.', 'La lista de configuración, verificada contra lo que de verdad está instalado.'),
            action: t('Open Quick Start', 'Abrir Quick Start'),
            doneLabel: t('Opened', 'Abierto'),
            onAction: () => openQuickStart(),
          },
        ],
      };
    case 'models':
      return {
        Icon: Cpu,
        decides: t('which model does which work', 'qué modelo hace qué trabajo'),
        lead: t(
          'One model is enough to use Octo. The other two choices exist to spend less or wait less: a second model for the steps that are mostly thinking, and a small one for the runs that write a paragraph and stop.',
          'Con un modelo alcanza para usar Octo. Las otras dos opciones existen para gastar o esperar menos: un segundo modelo para los pasos que son sobre todo pensar, y uno chico para los runs que escriben un párrafo y terminan.'
        ),
        steps: [
          {
            title: t('Pick the Model', 'Elegí el Modelo'),
            body: t(
              'It runs the tasks and the Assistant. The chip on each row says how Octo knows the model exists: listed by Anthropic, named in your Claude Code configuration, or from the list that ships with Octo. Only the first is a verified answer.',
              'Corre las tareas y el Assistant. La etiqueta de cada fila dice cómo sabe Octo que el modelo existe: listado por Anthropic, nombrado en tu configuración de Claude Code, o de la lista que trae Octo. Solo la primera es una respuesta verificada.'
            ),
          },
          {
            title: t('Optional: a Planning model', 'Opcional: un Modelo para planificar'),
            body: t(
              'Used for Requirements, the Plan, its tasks and the audits. A common split is the strongest model here and a faster one as the Model. Leave it on Same as the model if you do not want to think about it.',
              'Se usa para Requirements, el Plan, sus tareas y las auditorías. Una división común es el modelo más fuerte acá y uno más rápido como Modelo. Dejalo en El mismo que el modelo si no querés pensarlo.'
            ),
          },
          {
            title: t('Leave short runs on Haiku', 'Dejá los runs cortos en Haiku'),
            body: t(
              'The completion summary, a pull request description, a ticket draft and the list of open questions use it. Nothing that writes code or a spec document does. Change it only if those short texts read poorly.',
              'Lo usan el resumen de cierre, la descripción de un pull request, el borrador de un ticket y la lista de preguntas abiertas. Nada que escriba código o un documento del spec lo usa. Cambialo solo si esos textos cortos salen flojos.'
            ),
          },
          {
            title: t('A model is missing?', '¿Falta un modelo?'),
            body: t(
              'Press the round arrow beside Model to look again. With an API key stored the list comes from Anthropic; without one Octo can only read your Claude Code configuration, and it will not start a paid run just to test a name.',
              'Tocá la flecha circular al lado de Modelo para volver a buscar. Con una API key guardada la lista viene de Anthropic; sin ella Octo solo puede leer tu configuración de Claude Code, y no va a arrancar un run pago solo para probar un nombre.'
            ),
          },
        ],
        tips: [
          guide('models', t('Choosing models', 'Elegir modelos'), t('What each choice costs and when it pays off.', 'Qué cuesta cada opción y cuándo conviene.'), true),
          {
            id: 'analytics',
            title: t('What each run cost', 'Cuánto costó cada run'),
            description: t('Tokens, cost and context per task, in Activity.', 'Tokens, costo y contexto por tarea, en Activity.'),
            action: t('Open Analytics', 'Abrir Analíticas'),
            doneLabel: t('Opened', 'Abierta'),
            onAction: () => ui().openActivity('specs'),
          },
        ],
      };
    case 'repository':
      return {
        Icon: FolderGit2,
        decides: t('the project folder and GitHub', 'la carpeta del proyecto y GitHub'),
        lead: t(
          'Octo works inside one folder: Claude runs there, and the specs are plain files saved in it. This section picks that folder, lists its repositories and checks the link to GitHub that pull requests and reviews go through.',
          'Octo trabaja dentro de una carpeta: Claude corre ahí, y los specs son archivos comunes guardados adentro. Esta sección elige esa carpeta, lista sus repositorios y revisa el vínculo con GitHub por el que pasan los pull requests y las reviews.'
        ),
        steps: [
          {
            title: t('Open the project folder', 'Abrí la carpeta del proyecto'),
            body: (
              <>
                {t('Press Open a folder… and pick the root of your project. Specs are saved in', 'Tocá Abrir una carpeta… y elegí la raíz de tu proyecto. Los specs se guardan en')}{' '}
                {code('.octo/specs/')}
                {t(', so they travel with the repository and can be committed.', ', así que viajan con el repositorio y se pueden commitear.')}
              </>
            ),
          },
          {
            title: t('Several repositories? List them', '¿Varios repositorios? Listalos'),
            body: t(
              'If the folder holds more than one repository (an API and a web app, say), add each under Repositories in this workspace. From then on every task names the repository it works in, and Ship makes one commit and one pull request per repository.',
              'Si la carpeta tiene más de un repositorio (una API y una web, por ejemplo), agregá cada uno en Repositorios de este workspace. Desde ahí cada tarea nombra el repositorio en el que trabaja, y Ship hace un commit y un pull request por repositorio.'
            ),
          },
          {
            title: t('Check GitHub', 'Revisá GitHub'),
            body: (
              <>
                {t('The GitHub box has to say Connected through gh. If it does not, run', 'El recuadro de GitHub tiene que decir Conectado a través de gh. Si no, corré')}{' '}
                {code('gh auth login')}{' '}
                {t(
                  'in a terminal and press Check again. Octo uses that command as the account it is signed in to and stores no GitHub token.',
                  'en una terminal y tocá Volver a revisar. Octo usa ese comando con la cuenta que tenga iniciada y no guarda ningún token de GitHub.'
                )}
              </>
            ),
          },
        ],
        tips: [
          guide('open-workspace', t('Open a workspace', 'Abrir un workspace'), t('What Octo writes in the folder, and what it leaves alone.', 'Qué escribe Octo en la carpeta y qué no toca.'), true),
          guide('github-setup', t('Set up GitHub', 'Configurar GitHub'), t('Install gh, sign in, check it from here.', 'Instalar gh, iniciar sesión, revisarlo desde acá.')),
          guide('multi-repo-workspace', t('Several repositories', 'Varios repositorios'), t('One workspace over an API, a web app and more.', 'Un workspace sobre una API, una web y más.')),
        ],
      };
    case 'advanced':
      return {
        Icon: SlidersHorizontal,
        decides: t('how much Claude does on its own', 'cuánto hace Claude por su cuenta'),
        lead: t(
          'How many tasks run at the same time, and what a run is allowed to touch. The defaults are right to start with; come here when a task says it could not run a command, or when a wave feels slow.',
          'Cuántas tareas corren a la vez, y qué puede tocar un run. Los valores por defecto están bien para empezar; vení acá cuando una tarea diga que no pudo correr un comando, o cuando una wave se sienta lenta.'
        ),
        steps: [
          {
            title: t('Set Agents working at once', 'Ajustá Agents trabajando a la vez'),
            body: t(
              'A wave is a group of tasks that do not depend on each other. This is how many of them run together, from 1 to 8. Raise it for speed; set it to 1 to read every run as it happens. More at once uses more of your plan at once.',
              'Una wave es un grupo de tareas que no dependen entre sí. Esto es cuántas corren juntas, de 1 a 8. Subilo para ir más rápido; ponelo en 1 para leer cada run mientras pasa. Más a la vez gasta más de tu plan a la vez.'
            ),
          },
          {
            title: t('Keep Edit and write files on', 'Dejá encendido Editar y escribir archivos'),
            body: t(
              'Without it Claude cannot write the spec documents or the code, and every draft ends with nothing on disk. It only reaches inside the project folder.',
              'Sin eso Claude no puede escribir los documentos del spec ni el código, y cada borrador termina sin nada en disco. Solo alcanza a la carpeta del proyecto.'
            ),
          },
          {
            title: t('Turn on Run shell commands when tasks need it', 'Encendé Correr comandos de shell cuando las tareas lo necesiten'),
            body: t(
              'Tasks that must run the tests, install a package or run a migration need it. It is off by default because a command can change anything your user can: turn it on for a project you trust and read what the tasks ran in the panel.',
              'Las tareas que tienen que correr los tests, instalar un paquete o correr una migración lo necesitan. Viene apagado porque un comando puede cambiar todo lo que puede tu usuario: encendelo en un proyecto en el que confiás y leé en el panel qué corrieron las tareas.'
            ),
          },
          {
            title: t('MCP servers only if a task uses one', 'Servidores MCP solo si una tarea usa alguno'),
            body: t(
              'Every connected server adds its tool definitions to every run, used or not, which makes each run heavier. Leave it off unless a task needs a database or a browser. Trackers such as Jira are not set here: they are in Library › Tickets.',
              'Cada servidor conectado suma las definiciones de sus herramientas a cada run, se usen o no, y eso hace más pesado cada run. Dejalo apagado salvo que una tarea necesite una base de datos o un navegador. Los trackers como Jira no se configuran acá: están en Library › Tickets.'
            ),
          },
        ],
        tips: [
          guide('waves-concurrency', t('Waves and agents at once', 'Waves y agents a la vez'), t('How tasks are grouped and scheduled.', 'Cómo se agrupan y programan las tareas.'), true),
          {
            id: 'context',
            title: t('What every run carries', 'Qué carga cada run'),
            description: t('See the weight of MCP servers, steering and skills before the prompt.', 'Mirá el peso de los servidores MCP, steering y skills antes del prompt.'),
            action: t('Open Context', 'Abrir Contexto'),
            doneLabel: t('Opened', 'Abierto'),
            onAction: () => ui().openActivity('context'),
          },
          {
            id: 'tickets',
            title: 'Trackers',
            description: t('Connect Jira or another tracker over MCP.', 'Conectá Jira u otro tracker por MCP.'),
            action: t('Open Tickets', 'Abrir Tickets'),
            doneLabel: t('Opened', 'Abierto'),
            onAction: () => ui().openLibrary('tickets'),
          },
        ],
      };
    case 'voice':
      return {
        Icon: Mic,
        decides: t('what voice mode hears and says', 'qué escucha y dice el modo voz'),
        lead: t(
          'Voice mode starts the same jobs as the buttons, spoken. What you say is turned into text on this computer by a transcriber you install; Octo ships none and keeps no recording. This section checks the pieces and picks the voice that answers.',
          'El modo voz arranca los mismos trabajos que los botones, hablando. Lo que decís se pasa a texto en esta computadora con un transcriptor que instalás vos; Octo no trae ninguno y no guarda grabaciones. Esta sección revisa las piezas y elige la voz que responde.'
        ),
        steps: [
          {
            title: t('Get Hearing to say Found', 'Lográ que Escuchar diga Encontrado'),
            body: t(
              'Install whisper.cpp and download a model file, then press Detect. If the model is somewhere unusual, point at it with Choose…. The guide has the exact commands.',
              'Instalá whisper.cpp y bajá un archivo de modelo, después tocá Detectar. Si el modelo está en un lugar raro, señalalo con Elegir…. La guía tiene los comandos exactos.'
            ),
          },
          {
            title: t('Allow the microphone', 'Permití el micrófono'),
            body: t(
              'Press Ask now, or just talk once: the system asks the first time. If it says refused, allow Octo in System Settings › Privacy › Microphone.',
              'Tocá Pedir ahora, o simplemente hablá una vez: el sistema pregunta la primera vez. Si dice rechazado, permití Octo en Ajustes del Sistema › Privacidad › Micrófono.'
            ),
          },
          {
            title: t('Choose who speaks', 'Elegí quién habla'),
            body: t(
              'With the local voice pack installed, pick a voice from the list and press Test to hear it. Without it the system voice answers. Replies are a few English words; the detail is always on screen.',
              'Con el paquete de voz local instalado, elegí una voz de la lista y tocá Probar para escucharla. Sin él responde la voz del sistema. Las respuestas son pocas palabras en inglés; el detalle siempre está en pantalla.'
            ),
          },
          {
            title: t('Talk', 'Hablá'),
            body: (
              <>
                {t('Open voice mode with', 'Abrí el modo voz con')} <Kbd keys={['mod', 'shift', 'V']} />
                {t(', hold', ', mantené')} <Kbd keys="space" />
                {t(
                  ', say the job and release. Conversation, off by default, makes Octo listen again after each reply: it is the one case where the microphone opens without a key.',
                  ', decí el trabajo y soltá. Conversación, apagada por defecto, hace que Octo vuelva a escuchar después de cada respuesta: es el único caso en que el micrófono se abre sin una tecla.'
                )}
              </>
            ),
          },
        ],
        tips: [
          guide('voice-mode', t('Voice mode', 'Modo voz'), t('Install steps and every command you can say.', 'Pasos de instalación y todos los comandos que podés decir.'), true),
          {
            id: 'open-voice',
            title: t('Try it now', 'Probalo ahora'),
            description: t('Open voice mode; typing a command works too.', 'Abrí el modo voz; escribir un comando también funciona.'),
            action: t('Open voice mode', 'Abrir modo voz'),
            doneLabel: t('Opened', 'Abierto'),
            onAction: () => ui().setVoice(true),
          },
        ],
      };
    case 'danger':
      return {
        Icon: AlertTriangle,
        decides: t('delete specs and run history', 'borrar specs e historial de runs'),
        lead: t(
          "Deletes this project's specs on disk and its run history in Octo's database. It never touches settings, the API key, agents, skills, hooks or steering. There is no undo inside Octo.",
          'Borra los specs de este proyecto en disco y su historial de runs en la base de Octo. Nunca toca los ajustes, la API key, agents, skills, hooks ni steering. No hay deshacer dentro de Octo.'
        ),
        steps: [
          {
            title: t('Read what would go', 'Leé qué se iría'),
            body: t(
              'Each row says what it deletes and how much of it there is for this project: the spec files, and the run history. The run history can also be deleted for every project at once; that choice is marked in red.',
              'Cada fila dice qué borra y cuánto hay de eso en este proyecto: los archivos de specs y el historial de runs. El historial también se puede borrar para todos los proyectos a la vez; esa opción está marcada en rojo.'
            ),
          },
          {
            title: t('Commit what you want to keep', 'Commiteá lo que quieras conservar'),
            body: (
              <>
                {t('Specs are files under', 'Los specs son archivos en')} {code('.octo/specs/')}
                {t(
                  '. Anything committed can be brought back with git; the run history cannot.',
                  '. Lo que esté commiteado se recupera con git; el historial de runs no.'
                )}
              </>
            ),
          },
          {
            title: t('Type RESET and delete', 'Escribí RESET y borrá'),
            body: t(
              'Tick what to delete, type RESET in the box and press Delete permanently. Octo then reports what it removed.',
              'Marcá qué borrar, escribí RESET en el campo y tocá Borrar para siempre. Octo después informa qué sacó.'
            ),
          },
        ],
        tips: [guide('danger-zone', t('Danger zone', 'Zona de peligro'), t('Exactly which files and rows are deleted.', 'Exactamente qué archivos y filas se borran.'), true)],
      };
  }
}

export function SettingsSurface() {
  const t = useT();
  const section = useUi((s) => s.settingsSection);
  const openSettings = useUi((s) => s.openSettings);
  const c = copy(t, section);
  const danger = section === 'danger';

  return (
    <div className="h-full overflow-y-auto bg-ink-950">
      <div className="k-wide py-8">
        <div className="flex items-center gap-3 mb-7">
          <div className="w-10 h-10 grid place-items-center rounded-xl bg-accent/12 text-accent shrink-0">
            <SettingsIcon size={19} />
          </div>
          <div>
            <h1 className="font-display text-[24px] font-bold text-ink-50 leading-tight">{t('Settings', 'Ajustes')}</h1>
            <p className="text-[12.5px] text-faint">
              {t('One section at a time, each with the steps to set it up.', 'Una sección a la vez, cada una con los pasos para configurarla.')}
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          <nav aria-label={t('Settings sections', 'Secciones de Ajustes')} className="w-full lg:w-[250px] shrink-0 lg:sticky lg:top-0">
            <ul className="flex lg:flex-col gap-1 overflow-x-auto">
              {SETTINGS_SECTIONS.map((id) => {
                const item = copy(t, id);
                const on = id === section;
                return (
                  <li key={id} className="shrink-0">
                    <button
                      onClick={() => openSettings(id)}
                      aria-current={on ? 'page' : undefined}
                      className={cn(
                        'w-full flex items-start gap-2.5 text-left rounded-lg px-3 py-2 transition',
                        on ? 'bg-ink-800 text-ink-50' : 'text-ink-300 hover:bg-ink-800/50 hover:text-ink-100'
                      )}
                    >
                      <item.Icon size={16} className={cn('mt-0.5 shrink-0', id === 'danger' && 'text-bad')} />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold leading-tight">{t(...SETTINGS_LABEL[id])}</span>
                        <span className="hidden lg:block text-[11.5px] text-faint leading-snug">{item.decides}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <article key={section} className="flex-1 min-w-0 space-y-7">
            <header>
              <h2 className={cn('font-display text-[20px] font-bold leading-tight', danger ? 'text-bad' : 'text-ink-50')}>
                {t(...SETTINGS_LABEL[section])}
              </h2>
              <p className="mt-1.5 max-w-[78ch] text-[13.5px] leading-relaxed text-ink-200">{c.lead}</p>
            </header>

            <section aria-label={t('How to', 'Cómo se hace')}>
              <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-300 mb-2.5">
                {t('How to set it up', 'Cómo configurarlo')}
              </h3>
              <ol className="max-w-[86ch] space-y-3">
                {c.steps.map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span
                      aria-hidden
                      className="mt-px shrink-0 w-[22px] h-[22px] grid place-items-center rounded-full bg-ink-800 text-[11.5px] font-semibold tabular-nums text-ink-100"
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-ink-50 leading-snug">{step.title}</div>
                      <p className="text-[13px] leading-relaxed text-ink-300">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section aria-label={t('The settings', 'Los ajustes')}>
              <h3 className="text-[11px] uppercase tracking-wider font-semibold text-ink-300 mb-2.5">
                {t('The settings', 'Los ajustes')}
              </h3>
              <SettingsView variant="page" section={section} />
            </section>

            <TipsPanel title={t('Go further', 'Para seguir')} tips={c.tips} />
          </article>
        </div>
      </div>
    </div>
  );
}
