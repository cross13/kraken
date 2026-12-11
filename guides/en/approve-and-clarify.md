---
id: approve-and-clarify
title: Review requirements and clarify the plan
summary: Read the requirements, fix what the format check finds, approve, answer the open questions in Clarify and approve the plan.
track: start
order: 4
area: specs
minutes: 8
goto: spec:plan
check: spec
---

You go from a drafted `requirements.md` to an approved `plan.md` and a `tasks.md` derived from it, deciding the open questions yourself instead of letting Claude guess.

The spec's header has one row of steps — **Requirements · Clarify · Plan · Build · Ship**. A finished step shows a check and can be reopened; a step you have not reached is dimmed and its tooltip says what unlocks it; it still opens, onto a screen that offers to move the spec there by hand.

1. Read the requirements. A drafted document opens in **Review**, which groups each criterion under the user story it answers and flags criteria that are not in EARS form (the `WHEN … THE SYSTEM SHALL …` sentence shape) or cannot be tested. **Edit** is the markdown itself; `⌘E` switches between the two, and **Read** opens the document full screen.
2. Look at the left of the gate bar at the bottom. If it says **N format issues**, press **show**. Items tagged `fixable` have one correct answer, and **Improve with Claude ▾ › Fix format** hands them over as a revision; `judgement` items are yours.
3. To change the draft, open **Improve with Claude ▾** in the toolbar: **Self-review** has Claude critique and refine the document in place, **With my feedback…** takes a sentence and applies only that.
4. Press **Approve requirements**, the one filled button in the gate bar. If the requirements have open questions the button reads **→ Clarify** and you land there; with none it reads **→ draft the plan**: you go straight to the Plan step and one Claude run starts writing `plan.md`.
5. On **Clarify**, each question is a card with options: click one, press `1`–`9` to answer the first unanswered question, use **Other…** for your own answer, or **Ask Claude** for a recommendation. Then press **Apply N decisions and draft the plan**. The answers are written into the requirements as `## Resolved Decisions`, and one Claude run drafts `plan.md`.
6. On an empty **Plan** step the gate bar offers **Draft plan with Claude** and, beside it, **Find open decisions first**: that one asks Claude what should be settled before planning and takes you to Clarify to answer it. Clarify stays reachable from the step row at any time; with nothing to answer there, its one filled button is **Draft the plan**.
7. Check `plan.md` in **Review**: each acceptance criterion sits beside the parts of the plan that satisfy it. Then press **Approve plan → Build**.

## Why it matters

Approving the plan writes `tasks.md` from its `## Tasks` section. A plan without one cannot be approved, and the gate bar says so in place; **Generate tasks with Claude** takes the place of Approve there. It adds the section from what the plan says and leaves the rest alone, which is what you need for a plan written with another tool and pasted in. A plan run that hits an unsettled decision writes its questions and stops instead of guessing: you are moved to **Clarify**, and a strip there says *Claude stopped before planning to ask N questions*. If a run ends without writing the plan and without a question, the gate bar says so, and **Draft plan with Claude** then drafts without stopping.

**Next:** Run the tasks and ship
