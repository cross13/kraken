---
id: spec-from-ticket
title: Start a spec from a ticket
summary: Pick open work from Home's inbox, read it without creating anything, and start a spec from it with Plan or Quick plan.
track: howto
order: 2
area: tickets
minutes: 3
goto: home
---

A spec whose brief is the ticket somebody already wrote, linked to that ticket from the moment it exists.

1. Connect a tracker and turn its sync on first. Home shows the **Inbox** pane only when at least one tracker is enabled; an empty board offers **Connect a tracker** as a shortcut to **Library › Tickets**.
2. The inbox has one lane per tracker, each with its own mark, listing open tickets. Tickets that already have a spec sit in the **Already has a spec** lane, collapsed by default; clicking one opens its spec. If a tracker cannot be read, the pane shows the tracker's own error with **Retry**. The **Find a ticket** box above the lanes searches the trackers themselves by key or words — it finds a ticket that is not in the list, closed ones included — and Esc clears it.
3. To read a ticket without starting anything, click its row. The slide-over shows the description, any plan already on the ticket, criteria and comments. Reading creates nothing.
4. To start from the inbox, use the two buttons on the row — the slide-over ends with the same two. Both first ask for the **Base branch** and whether to **Pull first**; if the pull fails, nothing is created:
   - **Plan** creates the spec, seeds its documents from the ticket and stops at every approval.
   - **Quick plan** drafts requirements and plan back to back with no stops, landing ready to run.
5. Or start from the top of Home: pick **Make a plan** and stay on **From a ticket**. The list holds the open tickets that have no spec yet, with a box that filters them and also searches the trackers for one that is not listed. **Make the plan for KEY** seeds and links the spec, drafts the first document and then the plan, and stops at the plan's approval bar; **Open without drafting** only creates the spec from the ticket.
6. When the plan is already written on the ticket, run it instead of drafting it again: pick **Run a plan** and switch to **From a ticket**. Each open ticket with no spec says what it carries — its tasks and waves, **plan not approved**, or **no plan** — read from the tracker task's plan, or in Jira from the ticket's *Plan* sub-task or the comment the plan was posted in. **Read the plan** opens the ticket. **Run KEY** creates the spec from the ticket, copies the plan in and starts Build; a plan with no task list first gets one run that adds the waves and changes nothing else. A plan the tracker has not approved opens on its approval bar instead, and a ticket with no plan offers **Make the plan for KEY**.
7. No ticket yet? **Create a ticket**, the first job, writes one: describe the request, press **Draft the ticket**, edit the title, description and type Claude wrote, expand the line above the button to see the exact call, and press **Create in …**. Once it exists, **Make the plan for KEY** continues from it.
8. As the spec moves — plan approved, branch created, PR opened, tasks done — the **Tracker** panel in the spec's side panel and in Ship lists what the ticket is owed. Expand one to see the exact tool call and its arguments, then press **Send to the tracker**. In Jira an approved plan is proposed as a **sub-task** of the ticket; the tracker preset writes it as the task's plan.

## Why it matters

Nothing is written to a board your team shares until you have seen the literal call. What is pending comes from the spec's own state, so closing the app loses nothing and nothing is sent twice.
