---
id: revise-improve
title: Revise, improve, or edit a spec document by hand
summary: One menu holds every way Claude can change a draft — critique itself, apply your feedback, fix the format — and Edit is for the fix you type yourself.
track: howto
order: 5
area: specs
minutes: 3
goto: spec:define
---

Once a document has a draft, every Claude action on it is in one menu — **Improve with Claude ▾** in the toolbar above the document — and the mode switch beside it has the other way in: your own keyboard.

## With my feedback…

1. Open **Improve with Claude ▾** and choose **With my feedback…**. The gate bar at the bottom turns into an input.
2. Say what should change, specifically: "split the export flow into its own story", "drop the offline mode".
3. Press `Enter` or **Revise**. Claude applies targeted changes and is told to keep everything else intact.

Use it when you know what is wrong.

## Self-review

Choose **Self-review**. Claude reads the document as a critical reviewer — untestable criteria, stories with no criteria, contradictions, missing edge cases; on the plan, uncited `AC-n` ids, wave ordering and invented file paths — and edits in place. Anything only you can decide goes into `## Open Questions` instead of being guessed. Its reply in the Assistant lists what it changed, or says the document is already solid.

Use it when you suspect something is off but can't name it. In Build the same idea is **More ▾ › Improve tasks with Claude**, which reviews `tasks.md`.

## Generate tasks

Shown only on a plan with no usable `## Tasks` section, typically one written with another tool. It adds that section from the plan's own steps and changes nothing else. The same action is the filled button in the gate bar; once it finishes, read the tasks and approve.

## Fix format (n)

Shown only when the format check found something mechanical. It hands exactly those findings to Claude as a targeted revision.

None of these runs stops to ask clarifying questions; each comes back with the document changed or confirmed.

## The skills a run carries

The foot of the menu lists the skills every run from it injects. On the plan it also lists the skills **detected** from what the spec is about; click one to leave it out of the next run, click again to put it back.

## Edit by hand

Pick **Edit** in the mode switch, press `⌘E`, or double-click the text in **Preview**. `⌘E` again takes you back to **Review**. Changes save automatically as you type.

Use it for anything you could fix faster than you could describe: a number, a name, a sentence. It costs no run.
