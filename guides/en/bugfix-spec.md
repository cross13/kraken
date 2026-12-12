---
id: bugfix-spec
title: Start a bugfix spec instead of a feature
summary: Describe a bug on Home and Octo opens a bugfix spec — bugfix.md instead of requirements.md, with regression guards built in.
track: howto
order: 1
area: specs
minutes: 3
goto: spec:define
---

A bugfix spec runs the same three stages as a feature, but its first document is `bugfix.md`: a reproduction and a defect to pin down, not stories to gather. The stage is called **Bug analysis** instead of **Requirements**.

1. On **Home**, pick **Make a plan**, then **Write a requirement**, and describe the bug in the box. Octo picks the kind from the words you use: `bug`, `fix`, `crash`, `error`, `broken`, `regression`, `fail` (or `fails`, `failing`, `failed`), `doesn't work` and `not working` make it a bugfix. Anything else is a feature.
2. Look at the `feature` / `bugfix` switch under the box before you press anything. If it guessed wrong, click the other option.
3. Press **Create and draft**, in the text actions under the filled button. The spec opens on **Bug analysis** with `bugfix.md` as its first document, and the draft starts. **Create spec** opens the same spec empty instead; from there, **Draft with Claude** on the empty document starts the draft when you want it.
4. Let the draft finish. The run goes to the bundled `bug-analyzer` agent when it is installed, carries the `sdd-bugfix` skill (reproduce, root cause, minimal fix) plus `spec-bugfix-format`, and writes five sections: Reproduction, Current Behavior, Expected Behavior, Unchanged Behavior and Environment.
5. Read **Unchanged Behavior** closely. Those `WHEN … THEN … SHALL CONTINUE TO` lines are the regression guards, and `sdd-bugfix` tells the plan to make them explicit under `## Verification`.
6. Press **Approve bug analysis**. From there it is the usual loop: Clarify, `plan.md`, Tasks, Build.

## The short path: Bugfix / Hotfix

When the bug cannot wait for approvals, use Home's fourth job instead. Pick **Bugfix / Hotfix**, write what broke, and press **Start the bugfix** (or `⌘Enter`). It is always a bugfix spec: Claude writes the bug analysis and then the fix plan back to back, with no stops, and leaves the spec on **Build** ready to run. Nobody approved either document, so read the plan before **Run all**.

Under **Urgency**, **Hotfix, on its own branch** does the same and first creates a branch named `hotfix/<short-name>` from the base branch — pick `main` in **Work on** above the form, or in the question Home asks before starting, where **Pull first** also brings it up to date; the line under the button reminds you when you are on something else. Uncommitted changes come along when they apply cleanly; when they do not, git refuses — the line under the button shows the exact name before you press **Start the hotfix**. If git refuses the branch, Home says why and the drafting goes on in the branch you were in.

## Tip

The Review view and the format check work on `bugfix.md` too. With no user stories to group by, Review groups criteria by the section they sit in, and still flags anything that is not EARS or uses untestable wording.
