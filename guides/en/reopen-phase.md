---
id: reopen-phase
title: Reopen a finished spec, and see who runs each step
summary: Reopen Build puts a done spec back in Build when the code has moved on; the briefing aside shows which agent and skills each step uses.
track: howto
order: 7
area: specs
minutes: 3
goto: spec:build
---

A spec that reached **done** is not frozen. When the code drifts from it, or a follow-up turns up, you can put it back in Build and run more tasks against the same documents.

## Reopen Build

1. Open the spec. Earlier steps stay reachable from the step row at any time; their gate bar shows **Continue** instead of Approve, because that gate is already passed, and edits save as usual.
2. Decide what Build should do. Add task lines, or untick the ones to redo, under **Edit tasks.md** in the Build step. You can do it before or after reopening: a reopened spec with every task still ticked stays in Build and offers **All complete — open Ship** instead of advancing on its own.
3. Open the **More actions** menu (`⋯`, at the right end of the spec's header) and, under **Move this spec to**, choose **Build**. The spec goes back to Build and you land on the task board. **Reopen Build** in Ship does the same.
4. Run the tasks. When the last one completes, the spec advances to done again and opens **Ship**. The old `summary.md` is kept; regenerate it there to cover the new work.

## Move a spec to any stage

**Move this spec to** lists all four stages — **Requirements**, **Plan**, **Build** and **Shipped** — and the one the spec is in. Pick any of them, back or forward:

- **Back** reopens that stage: its gate bar shows **Approve** again. The later documents are kept as they are.
- **Forward** skips the gates in between. Nothing is approved for you: the documents stay as written, and a stage reached this way gets the file its gate would have created (`tasks.md` is derived from the plan's `## Tasks`, or starts from a placeholder list when the plan has none).
- **Shipped** marks the spec done and opens Ship, whatever the task boxes say.

A move made by hand rewrites no document, starts no Claude run and fires no hook. The step row gives the same control: a step the spec has not reached is dimmed but opens, onto a screen with **Move the spec to … now**. **Ship** can be opened as soon as the spec is in Build, to commit or open a pull request for what exists so far.

## See who runs this step

On Requirements or Plan, press the panel icon at the right of the toolbar (**Show who writes this**). The briefing aside shows:

- **Who writes this** — the agent the router will pick for this step, and why: **Bundled default**, **Pinned**, **Chat override** or **Best specialist**. Click it to open the agent file.
- **Instructions it carries** — the skills injected into the run, labelled **Stages and gates**, **Document shape** or **Domain match**.
- **How it works** — what the run actually does, step by step.

It is the same decision **Library › Routing** explains, shown where it lands. The aside needs a window at least 1180px wide.
