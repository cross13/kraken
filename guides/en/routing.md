---
id: routing
title: See which agent will run a step, and why
summary: Library › Routing shows the automatic choice for any step or task text, every candidate's score, and is where an agent is pinned.
track: howto
order: 5
area: library
minutes: 4
goto: library:routing
---

Library › Routing sits under **Advanced** in the Library's list because you do not need it to use the app: agents and skills are picked automatically. It is a preview of that decision — the same logic a real run uses, with nothing run and nothing changed — for the day you want to know who would get a task, or why the wrong agent keeps getting it.

1. Open **Library › Routing**. Under **Try a step**, pick a **Step**: **Requirements**, **Bug analysis**, **Plan**, **Running a task**, **Adjusting a task**, **Polish**, **Audit** or **Code review**, and a **Kind of spec**.
2. For **Running a task** and **Adjusting a task**, type a real task line into **Task description**. Agents are compared with that text.
3. Read **What would run**: the agent, with a badge saying why (**Best match**, **Octo's default**, **Pinned**, **Plain Claude**, …), and the **skills added to the prompt**: the one describing the spec workflow, the one with that document's format, and one more if it clearly fits the task.
4. Read **How each agent scored**: the words taken from the step, then every installed agent that matched any of them, with the words it hit, its `project` or `global` chip, and its score. Project agents carry a 0.5 bonus. If the wrong agent wins, its hit words tell you which word in its description to remove.
5. If a step still gets the wrong agent, open **Advanced** and choose an agent under **Agent pins** instead of **Automatic**. A pin beats everything except an `@agent` written on the task and an agent you chose with **Use in the Assistant**. This is the only place pins are set; an agent's own page shows what it is pinned to and links here.
6. **Add skills to runs automatically** in the same section turns all automatic skills on or off. Skills you turned off one by one are listed under it.

## Tip

**Reset routing settings**, at the bottom of **Advanced**, puts all of it back to how it started — pins, the automatic-skills switch and the list of skills you turned off — and tells you so before it does.
