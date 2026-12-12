---
id: approve-and-clarify
title: Review requirements and clarify the plan
summary: Read the requirements, fix what the format check finds, approve, answer the open questions in Clarify, then approve the plan and its tasks.
track: start
order: 4
area: specs
minutes: 8
goto: spec:plan
check: spec
---

You go from a drafted `requirements.md` to an approved `plan.md` and an approved `tasks.md`, deciding the open questions yourself instead of letting Claude guess. Approving only approves: no approval starts a Claude run.

The spec's header has one row of steps — **Requirements · Clarify · Plan · Tasks · Build · Ship**. A finished step shows a check and can be reopened; a step you have not reached is dimmed and its tooltip says what unlocks it; it still opens, onto a screen that offers to move the spec there by hand. Beside every document sits the Claude panel, headed with the step's name (**Claude in Plan**, for example): each Claude action is its own row with its own button, and each one is one run that neither approves nor starts another.

1. Read the requirements. A drafted document opens in **Review**, which groups each criterion under the user story it answers and flags criteria that are not in EARS form (the `WHEN … THE SYSTEM SHALL …` sentence shape) or cannot be tested. **Edit** is the markdown itself; `⌘E` switches between the two, and **Read** opens the document full screen.
2. Look at the left of the gate bar at the bottom. If it says **N format issues**, press **show**. Items tagged `fixable` have one correct answer, and **Fix format (n)** in the Claude panel hands them over as a revision; `judgement` items are yours.
3. To change the draft, use the Claude panel: **Self-review** has Claude critique and refine the document in place; the prompt box under the actions takes a sentence, and **Optimize with this prompt** applies only that.
4. Press **Approve requirements**, the one filled button in the gate bar (or `⌘Enter` — it presses whichever filled button the bar shows, and never drafts). If the requirements have open questions the button reads **→ Clarify** and you land there; with none it reads **→ Plan** and you land on the Plan step. A strip at the top says *Requirements approved · No run was started*, with **Undo approval**, which moves the spec back exactly one gate.
5. On **Clarify**, each question is a card with options: click one, press `1`–`9` to answer the first unanswered question, use **Other…** for your own answer, or **Ask Claude** for a recommendation. Then press **Apply N decisions → Plan**. The answers are written into the requirements as `## Resolved Decisions` and the Plan step opens; nothing is drafted. With no questions, the button is **Continue → Plan**. Clarify's own Claude panel has **Find open decisions again**, and **Ask with a prompt** adds questions about what you write there.
6. An empty **Plan** shows a card with three options: **Draft with Claude**, **Draft with a prompt** (it focuses the panel's prompt box) and **Write it yourself** (it focuses the editor). Nothing starts by itself. On requirements and plan, the Claude panel also has **Find open decisions**: it asks Claude what should be settled before planning and takes you to Clarify to answer it.
7. Check `plan.md` in **Review**: each acceptance criterion sits beside the parts of the plan that satisfy it. Then press **Approve plan → Tasks**. **← Requirements**, left of it, takes you back a step.
8. On **Tasks**, read `tasks.md` (Edit | Preview, like the other documents) and change any line by hand in **Edit**. Then press **Approve tasks → Build**. The Build step is the task board; nothing runs until you press **Run all** or start a task.

## Why it matters

Approving the plan writes `tasks.md` from its `## Tasks` section. A plan without one cannot be approved, and the gate bar says so in place; **Generate tasks with Claude** takes the place of Approve there (the same action is **Generate tasks** in the Claude panel). It adds the section from what the plan says and leaves the rest alone, which is what you need for a plan written with another tool and pasted in. A plan run that hits an unsettled decision writes its questions and stops instead of guessing: you are moved to **Clarify**, and a strip there says *Claude stopped before planning to ask N questions*. If a run ends without writing the plan and without a question, the screen says so, and **Draft** in the Claude panel then drafts without stopping.

If you change the requirements after the plan was written, Plan gets an orange dot in the step row and a strip offering **Regenerate**, **Update only what changed** or **Keep as it is** — see *Revise, improve, or edit a spec document by hand*.

**Next:** Run the tasks and ship
