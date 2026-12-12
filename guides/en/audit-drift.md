---
id: audit-drift
title: Check a spec against the code
summary: Check spec against the code has an agent compare requirements, plan, tasks and the actual code, and report what no longer lines up.
track: howto
order: 4
area: build
minutes: 3
goto: spec:build
---

Specs and code drift: a task does a little more than it said, a criterion never got a task, the plan says one thing and `main.ts` does another. **Check spec against the code** asks an agent to find those gaps and tell you which step to reopen.

1. Open the spec, at any step.
2. Open the **More actions** menu (`⋯`, at the right end of the spec's header) and choose **Check spec against the code**. It is read-only.
3. The Assistant opens (`⌘J`) and the report streams there. The run also shows up in the **Runs** tab of the panel under the editor as `Check` plus the spec's name.
4. Read the report. It covers:
   - acceptance criteria with no corresponding task or implementation;
   - tasks or code with no backing requirement — scope creep;
   - places where the code contradicts the spec, citing `file:line`;
   - a recommendation of which step to reopen, if any, and what to change.

   With the bundled `spec-doctor` agent it also compares `plan.md` against `tasks.md`, checks the plan's `## Critical Decisions` against the sections above them, and lists Unchanged Behavior statements with no regression test. Blockers and nits come separately.
5. Act on it. Fix a document by hand or with the prompt box in its Claude panel (**Optimize with this prompt**); if the code needs more work, add the tasks in the **Tasks** step's **Edit**, or with **New task** in Build — and if the spec is already done, use **Reopen Build** from the same `⋯` menu.

## Good to know

The check changes nothing. The prompt tells it not to edit, and the bundled `spec-doctor` only has `Read`, `Grep` and `Glob`. If you picked an agent in the chat with `@`, that override applies here too; without one, routing prefers `spec-doctor`, then `code-reviewer`. Install the defaults from **Library › Agents** if neither is there.
