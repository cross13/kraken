---
id: skills
title: Use skills, and keep them worth their cost
summary: Skills are pasted into the system prompt whole. Know when each one gets in, and how to cut the ones that don't help.
track: howto
order: 3
area: library
minutes: 5
goto: library:skills
---

A skill is a `SKILL.md` in `.claude/skills/<name>/` (or `~/.claude/skills/` for every project). When one is used, its entire body is added to the instructions Claude runs with. It is not a label on the run; it is part of what Claude reads.

1. Open **Library › Skills**. Octo's own skills come from **Install or update Octo's defaults**, in the strip at the top of the Library, which also installs the default agents, hooks and steering docs and reports what it did. For your own, press **New skill**, fill **Name** and **Description — when it applies**, and press **Create and edit**: the file opens in an editor tab, where you write the body.
2. Change a skill later with **Edit file** on its page. **Delete** removes the skill's whole folder after asking once, naming the path. Both work for project skills and for the ones in `~/.claude/skills/`.
3. Know how each one gets in:
   - **Workflow skill** — `sdd-feature` or `sdd-bugfix`, by kind of spec. Added to every run that drafts a document or runs a task of that kind.
   - **Format skills** — `spec-requirements-format`, `spec-plan-format`, `spec-tasks-format`, `spec-bugfix-format`. They carry the exact document shape the app reads, and go along whenever that document is written. Task runs get the tasks one.
   - **A clear match** — on a task run, the skill whose name and description best fit the task text, but only if it matches at least two words. When drafting a plan, matched skills appear as chips next to the draft button; click one to leave it out of that draft.
   - **Assistant** — in the Assistant (`⌘J`), start a message with `/skill-name` and that skill's body is added for that message.
4. Treat the body as a cost. It is sent on every run it matches. Cut what Claude already knows and keep what is specific to this project.
5. To keep a skill out of automatic use, open it and click **Automatic use: on** so it reads **Automatic use: off**. It is then skipped unless you name it.
6. To switch all automatic skills off, go to **Library › Routing › Advanced** and turn off **Add skills to runs automatically**. Leave it on unless you know why: without the format skills, drafts drift from the shape the app can read.

## Tip

Open **Quick start guide** from `⌘K` and scroll to **Sharpen your own skills**. Each of your own skills (not the bundled `sdd-` and `spec-` ones) has a **Review & improve** button: Claude checks it against this repository and rewrites it in place, and says so if it thinks the skill should be deleted instead.
