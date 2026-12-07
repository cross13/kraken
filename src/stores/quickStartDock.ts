import { create } from 'zustand';
import { useUi } from './ui';
import type { StepId } from '../lib/quickStart';

/**
 * Quick Start, docked.
 *
 * Some checklist steps can only be done on another screen (Settings, Steering,
 * Home's composer). Closing Quick Start to get there left no way back, so it
 * stays open and *docks* instead: the full-window checklist steps aside and a
 * small "Back to Quick Start" pill takes its place. `away` is the step the user
 * went off to do; `null` means the checklist is on screen.
 *
 * Its own store rather than a field on `ui`, because only Quick Start and the
 * buttons that open it care.
 */
export const useQuickStartDock = create<{
  away: StepId | null;
  setAway: (id: StepId | null) => void;
}>((set) => ({
  away: null,
  setAway: (away) => set({ away }),
}));

/**
 * Open Quick Start with the checklist on screen — also when it is docked, where
 * `setQuickStart(true)` alone would change nothing.
 */
export function openQuickStart() {
  useQuickStartDock.getState().setAway(null);
  useUi.getState().setQuickStart(true);
}
