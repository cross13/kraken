---
id: run-and-ship
title: Run the tasks and ship
summary: Run the plan's tasks with Run all, or wave by wave, then commit and open a PR from the Ship step.
track: start
order: 5
area: build
minutes: 10
goto: spec:build
---

You turn `tasks.md` into code, then commit it and open a pull request without leaving the spec.

1. Open the **Build** step. The plan is drawn as a flow: one column per wave — a wave is a set of tasks that can run in parallel, and waves run in order — one block per task, and a line from each task to the ones that wait for it. The header shows how many tasks are done and which wave you are on. The switch at its left, **Tasks | Edit tasks.md**, shows the same tasks as a file you can edit by hand.
2. Press **Run all**, the one filled button. It runs every remaining wave in order and waits for blocking hooks between waves; the bundled code-review hook is one. **Unblock** cancels a hook that is holding you up, **Stop Run all** halts the whole thing. It also stops by itself, and says which task, when a run fails or ends without ticking its box in `tasks.md` — read what the run did, then start the task again or tick it by hand. Home's **Run a plan** job does both steps at once: it lists the specs whose plan you approved with their done/total tasks and waves, lets you set **Agents at once**, and **Run …** opens Build with Run all already started.
3. Or go step by step: **Start task** on a block runs that task, **Run wave** above a wave's column runs its ready tasks, and **More ▾ › Run next task** runs just the first one that is ready. **More ▾** also holds **Improve tasks with Claude** and **Parallel agents** (1 to 8) — how many tasks of a wave run at once, each as its own Claude run.
4. Watch the flow. An orange dot lands on each task a run takes, and the block shows how long it has been going and the last lines of what Claude is doing there (`Edit src/…`, `Bash npm test`, and what it writes), with **Stop** for that task alone. When a task finishes it gets a tick and its lines to the tasks that waited on it turn green. A failed block shows the error and a **Retry** button, and a line under the header says which task stopped the run. The panel on the right follows the running task and shows its lines in full; click a block to hold the panel on that task, and use **Open the task** (or double-click the block) for the agent, the run details and — once it finishes — the full transcript. **Refine** on a completed task is in that panel too. For a task that is not done and cannot be built as written — or that turned out to be wrong — the same panel has **Change the task**: say what cannot be done or what should change, and one Claude run rewrites that task in `tasks.md` and the plan (keeping its id) and records why under the plan's Critical Decisions. It writes no code; run the task afterwards. To drop a task altogether, **Cancel task** in the same panel takes it out of the flow after a confirmation: nothing waits for it any more, its line stays in `tasks.md` marked `[-]`, and **Restore** in the *Cancelled* list under the flow brings it back. To add one, press **New task** in the toolbar: write what has to be done, pick the wave (or a new one after the last), optionally an agent and the tasks it waits for, check the line it is about to write, and press **Add task**. It is added to `tasks.md` and the plan, not started.
5. When the last task completes, the spec advances to `done` on its own and the **Ship** step opens. It writes a summary of the work into `summary.md` the first time you arrive.
6. Follow Ship's steps in order: create a branch if you are on `main` or `master`, commit (and push, with an `origin` remote), then open the pull request, whose title and body are drafted from the branch. Octo calls your local `gh`, so the PR is opened as whoever `gh auth login` signed in, and no GitHub token is stored in the app.

## Tip

Keep the tasks in one wave on different files. They run at the same time, and two agents editing the same file will undo each other. Move one to the next wave before you press **Run all**. If the code drifts from the spec later, **Reopen Build** in the `⋯` menu puts the spec back in Build.
