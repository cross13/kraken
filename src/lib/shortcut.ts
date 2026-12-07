/**
 * One definition of "the app shortcut modifier", shared by every global key
 * handler.
 *
 * The handlers used to test `e.metaKey || e.ctrlKey`, which on macOS makes
 * Ctrl-K, Ctrl-J, Ctrl-W and Ctrl-E app shortcuts too — and those are exactly
 * the keys a shell and the Claude CLI use (kill line, newline, delete word, end
 * of line). Typed inside a terminal pane they opened the palette, toggled the
 * Assistant or closed the editor tab. On macOS the modifier is ⌘ alone; on the
 * other platforms it is Ctrl, so a shortcut is ignored while focus is inside a
 * terminal, where Ctrl belongs to the program running in it.
 */
const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

function inTerminal(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.xterm') !== null;
}

/** Is this key event carrying the app's shortcut modifier, outside a terminal? */
export function isMod(e: KeyboardEvent): boolean {
  if (IS_MAC) return e.metaKey && !e.ctrlKey;
  return e.ctrlKey && !inTerminal(e.target);
}

/** Is the event's target something the user types into? */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}
