---
id: revise-improve
title: Revise, improve, or edit a spec document by hand
summary: The Claude panel beside each document holds every way Claude can change it, one button each, and Edit is for the fix you type yourself.
track: howto
order: 5
area: specs
minutes: 3
goto: spec:define
---

Every Claude action on a document is in the Claude panel — **Claude in Plan**, **Claude in Requirements** and so on — the column at the right of the document, always visible. Each action is its own row with its own button, and each one is a single run: none of them approves the document or starts another run. The mode switch above the document has the other way in: your own keyboard.

## Draft or Regenerate

On an empty document the row is **Draft**: one run writes it from the previous step. The empty document also shows a card with **Draft with Claude**, **Draft with a prompt** and **Write it yourself**; nothing starts by itself. Once the document has content the row becomes **Regenerate**, which rewrites it from scratch from the previous step. The current version is kept in **Versions**.

## Update from …

Changes only what changed in the previous step and leaves the rest of the document as it is. Use it after editing the requirements when the plan is mostly right.

## Your own prompt

1. Type in the prompt box below the actions. Say what should change, specifically: "split the export flow into its own story", "drop the offline mode".
2. Press **Optimize with this prompt** (or `⌘Enter` in the box). Claude changes only what you ask and is told to keep everything else intact. On an empty document the button is **Draft with this prompt**.

Use it when you know what is wrong.

## Self-review

Press **Self-review**. Claude reads the document as a critical reviewer — untestable criteria, stories with no criteria, contradictions, missing edge cases; on the plan, uncited `AC-n` ids, wave ordering and invented file paths — and edits in place. Anything only you can decide goes into `## Open Questions` instead of being guessed. Its reply in the Assistant lists what it changed, or says the document is already solid.

Use it when you suspect something is off but can't name it. In Build the same idea is **More ▾ › Improve tasks with Claude**, which reviews `tasks.md`.

## Generate tasks

On `plan.md` only. It adds a `## Tasks` section from the plan's own steps and changes nothing else — what you need for a plan written with another tool. When the plan has no usable `## Tasks`, the same action is the filled button in the gate bar; once it finishes, read the tasks and approve.

## Find open decisions

On requirements and plan. Claude lists what should be settled before planning and takes you to Clarify to answer it.

## Fix format (n)

Hands exactly the format check's findings to Claude as a targeted revision. When nothing is fixable the button is disabled and says why.

Apart from Find open decisions, none of these runs stops to ask clarifying questions; each comes back with the document changed or confirmed.

## If this step changes, and Versions

**If this step changes** says what editing this document does to the later steps. When the requirements change after the plan was written (or the plan's `## Tasks` after `tasks.md`), the later step gets a still orange dot in the step row and a strip above the document with three equal options: **Regenerate**, **Update only what changed** and **Keep as it is**. Nothing is rewritten by itself.

**Versions** lists the document as it was before each Claude run. **Restore** puts one back; the current text is saved as a version first, so nothing is lost.

## The skills a run carries

The foot of the panel lists the skills every run from it injects. On the plan it also lists the skills **detected** from what the spec is about; click one to leave it out of the next run, click again to put it back.

## Edit by hand

Pick **Edit** in the mode switch, press `⌘E`, or double-click the text in **Preview**. `⌘E` again takes you back to **Review**. Changes save automatically as you type.

Use it for anything you could fix faster than you could describe: a number, a name, a sentence. It costs no run.
