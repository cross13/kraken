---
id: first-spec
title: Your first spec
summary: Describe the work on Home and get a spec with requirements you can review before any code is written.
track: start
order: 3
area: specs
minutes: 4
goto: home
check: spec
---

You type one sentence on Home and get a spec folder under `.octo/specs/<id>/` with a first document you can read and approve before anything touches your code.

1. Go to Home and pick **Make a plan** in the row of four jobs at the top, check the branch in **Work on** at the top of the form (pick another, or type a new name to create one), then **Write a requirement** (shown when a tracker is connected; without one the box is already there). ⌘K → **New spec…** takes you straight to that box. Describe the work in it. Be concrete about the behaviour you want, not the files. When you press a button that starts the work, Home first asks **Where does it start from?**: confirm the **Base branch** and choose **Pull first** to bring it up to date, or **Start as it is**. If the pull fails nothing is started, and you can fix it or **Start without pulling**.
2. Once you have typed something, a `feature` / `bugfix` switch appears under the box, guessed from your words: "bug", "fix", "crash", "broken", "not working" and the like make it a bugfix. If the guess is wrong, click the other option. A feature starts with `requirements.md`; a bugfix starts with `bugfix.md` and its first stage is **Bug analysis** instead of **Requirements**. Typing `@` picks the agent that drafts it.
3. Pick how far to go. The filled button is the default; the others are the text actions under it:
   - **Make the plan** (or `⌘Enter`) creates the spec, drafts the first document and then the plan back to back, and stops at the plan's approval bar. Nothing moves on until you approve the plan.
   - **Create and draft** creates the spec, opens it on its first stage and starts Claude drafting only the first document from your text. When the draft finishes it waits for you: nothing moves on until you approve it.
   - **Quick plan** drafts the requirements and then the plan back to back, with no approval stops, and leaves you in Build with `tasks.md` already derived. Use it when you already know the answers.
   - **Create spec** creates the spec and opens it empty. No Claude run starts. Your text is kept as the spec's brief, and the empty document offers **Draft with Claude**, **Draft with a prompt** or **Write it yourself** when you are ready.
4. To ask instead of creating a spec, press **Ask**. No spec is created; the text goes to the Assistant panel (⌘J) as a question. `Enter` alone only adds a line: the box is a text area.
5. While a draft runs, a strip above the document says Claude is drafting it. The document reloads from disk when the run finishes; you can follow the run itself in the Assistant.

## Tip

Prefer **Create and draft** for your first few specs. It stops after the first document and lets the Plan stage stop and ask you questions, which **Make the plan** and **Quick plan** skip on purpose, and it shows you each approval the loop is built around. On the board under the four jobs, a spec whose document is still empty says **not drafted yet** on its card; its `⋯` menu opens it, shows its runs, or deletes it, confirmed right there.

**Next:** Review requirements and clarify the plan
