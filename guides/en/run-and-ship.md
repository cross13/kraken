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

1. Open the **Build** step. Tasks are grouped into waves — a wave is a set of tasks that can run in parallel, and waves run in order. The header shows how many tasks are done and which wave you are on. The switch at its left, **Tasks | Edit tasks.md**, shows the same list as a file you can edit by hand.
2. Press **Run all**, the one filled button. It runs every remaining wave in order and waits for blocking hooks between waves; the bundled code-review hook is one. **Unblock** cancels a hook that is holding you up, **Stop Run all** halts the whole thing. Home's **Run a plan** job does both steps at once: it lists the specs whose plan you approved with their done/total tasks and waves, lets you set **Agents at once**, and **Run …** opens Build with Run all already started.
3. Or go step by step: **Start task** on a card runs that task, **Run wave** on a wave's header runs its ready tasks, and **More ▾ › Run next task** runs just the first one that is ready. **More ▾** also holds **Improve tasks with Claude** and **Parallel agents** (1 to 8) — how many tasks of a wave run at once, each as its own Claude run.
4. Watch the cards. A running card shows how long it has been going and the tool it is using right now (`Edit src/…`, `Bash npm test`), with **Stop** for that task alone. A failed card turns red with the error and a **Retry** button, and a line under the header says which task stopped the run. Click any card for the agent, the run details and — once it finishes — the full transcript.
5. When the last task completes, the spec advances to `done` on its own and the **Ship** step opens. It writes a summary of the work into `summary.md` the first time you arrive.
6. Follow Ship's steps in order: create a branch if you are on `main` or `master`, commit (and push, with an `origin` remote), then open the pull request, whose title and body are drafted from the branch. Octo calls your local `gh`, so the PR is opened as whoever `gh auth login` signed in, and no GitHub token is stored in the app.

## Tip

Keep the tasks in one wave on different files. They run at the same time, and two agents editing the same file will undo each other. Move one to the next wave before you press **Run all**. If the code drifts from the spec later, **Reopen Build** in the `⋯` menu puts the spec back in Build.
