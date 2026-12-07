---
id: review-view
title: Check a spec with the Review view
summary: Review answers the gate question for each document — can these criteria be planned, and does this plan cover every one of them.
track: howto
order: 3
area: specs
minutes: 4
goto: spec:plan
---

A spec document has two modes, switched in the toolbar above it or with `⌘E`: **Edit** and **Review**. A document with content opens in Review — also right after Claude finishes drafting it — and an empty one opens in Edit. Review asks a different question of each file. (While the requirements have no acceptance criteria yet, the second mode is called **Preview** and shows the document as section cards.)

## On requirements.md

1. Open the **Requirements** step. The header line reads **Ready to plan**.
2. The user stories come first, each with a count of its criteria. A story showing **no criteria** is one nothing will test, so Build will quietly drop it.
3. Click a story to see only the criteria that answer it, or click a criterion to check it. Each one is classified by EARS form (WHEN / THEN, WHILE / SHALL, IF / THEN, WHERE / SHALL) or flagged **not EARS**, and wording like "fast", "intuitive" or "robust" is flagged as untestable. Hover a badge such as `AC-3`, `US-2` or **EARS** for what it means.
4. Press **Needs a look** to list only the flagged ones: not EARS, untestable, or answering no story.

In a narrow pane the stories stack above the criteria instead of sitting beside them, so nothing scrolls sideways.

## On plan.md

1. Open the **Plan** step. The **Coverage** line counts criteria as confirmed, inferred and uncovered.
2. Click a criterion. The plan sections that satisfy it light up, and the card lists its **plan** sections, **tasks** and **files**. Click a file to open it.
3. Use **Uncovered** to see criteria no task reaches, and **Inferred** to see the guesses.

## Why it matters

Coverage is only *confirmed* when the plan writes the id — `AC-3` in a section or on a task line. Without it, Review matches on shared vocabulary, which is a guess and can be wrong. If the plan cites nothing, **Improve with Claude ▾ › Self-review** adds the missing `AC-n` citations to the sections and tasks that already satisfy them.
