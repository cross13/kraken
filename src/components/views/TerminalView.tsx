import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { useWorkspace } from '../../stores/workspace';
import { useUi } from '../../stores/ui';
import { tr } from '../../lib/i18n';

// Theme tuned to match the app's ink palette (see tailwind.config / index.css).
const THEME = {
  background: '#0c0e16',
  foreground: '#d7dceb',
  cursor: '#7c93ff',
  cursorAccent: '#0c0e16',
  selectionBackground: '#2a3158',
  black: '#0c0e16',
  brightBlack: '#4b5275',
};

export function TerminalView({
  tabId,
  profile,
}: {
  tabId: string;
  profile: 'shell' | 'claude';
}) {
  const root = useWorkspace((s) => s.root);
  const isActive = useUi(
    (s) => s.activeTerminalId === tabId && s.panelOpen && s.panelTab === 'terminals'
  );
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  // Latest root without re-running the mount effect (the PTY's cwd is fixed at
  // creation; we only read root once).
  const rootRef = useRef(root);
  rootRef.current = root;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      fontFamily:
        'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
      fontSize: 12.5,
      cursorBlink: true,
      theme: THEME,
      scrollback: 5000,
      allowProposedApi: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    // Clicking a URL Claude emits opens it in Chrome via the main process.
    term.loadAddon(
      new WebLinksAddon((_e, uri) => {
        void window.octo.shell.openUrl(uri);
      })
    );
    term.open(host);
    termRef.current = term;

    const safeFit = () => {
      try {
        fit.fit();
      } catch {
        // Host not laid out yet — ignore.
      }
    };
    safeFit();
    term.focus();

    // Renderer → PTY keystrokes.
    const inputDisposable = term.onData((data) => {
      window.octo.terminal.write(tabId, data);
    });

    // PTY → renderer output.
    const offData = window.octo.terminal.onData((ev) => {
      if (ev.termId === tabId) term.write(ev.data);
    });
    const offExit = window.octo.terminal.onExit((ev) => {
      if (ev.termId !== tabId) return;
      const code = ev.exitCode ? ` (${tr('code', 'código')} ${ev.exitCode})` : '';
      term.write(`\r\n\x1b[2m[${tr('process exited', 'el proceso terminó')}${code}]\x1b[0m\r\n`);
    });

    // Keep the PTY size in sync with the panel.
    const ro = new ResizeObserver(() => {
      safeFit();
      window.octo.terminal.resize(tabId, term.cols, term.rows);
    });
    ro.observe(host);

    window.octo.terminal
      .create({
        termId: tabId,
        cwd: rootRef.current,
        cols: term.cols,
        rows: term.rows,
        profile,
      })
      .then((res) => {
        if (!res.ok) {
          term.write(
            `\r\n\x1b[31m${tr('Failed to start terminal', 'No se pudo iniciar la terminal')}: ${res.error ?? tr('unknown error', 'error desconocido')}\x1b[0m\r\n`
          );
        }
      })
      .catch((err) => {
        term.write(
          `\r\n\x1b[31m${tr('Failed to start terminal', 'No se pudo iniciar la terminal')}: ${String(err)}\x1b[0m\r\n`
        );
      });

    return () => {
      ro.disconnect();
      inputDisposable.dispose();
      offData();
      offExit();
      window.octo.terminal.kill(tabId);
      termRef.current = null;
      term.dispose();
    };
  }, [tabId, profile]);

  // Terminals stay mounted across tab switches via `display:none`, which drops
  // keyboard focus from xterm's hidden textarea. Re-focus when this terminal
  // becomes the active tab so typing works without an extra click.
  useEffect(() => {
    if (isActive) termRef.current?.focus();
  }, [isActive]);

  return <div ref={hostRef} className="h-full w-full bg-ink-950 p-2 overflow-hidden" />;
}
