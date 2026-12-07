---
id: github-setup
title: Connect GitHub and open a PR
summary: GitHub goes through your local gh CLI, no token stored; Ship walks you through Branch, Commit, Code review and Pull request in order.
track: howto
order: 3
area: ship
minutes: 4
goto: spec:build
---

Everything GitHub-side — pull requests, reviews, the repo lookup — runs as `gh api …` through your local GitHub CLI. Octo stores no GitHub token, and acts as whichever account `gh` is signed in to.

1. Install `gh` from cli.github.com and run `gh auth login` in a terminal.
2. Open **Library › Settings** and find the **GitHub** section. It should say **Connected through gh** with your login. If it doesn't, fix `gh` and press **Check again**.
3. The repo needs a github.com `origin` remote. Without one you can still commit locally, but there is no PR to open — the **Pull request** step says so.
4. Finish a spec and open **Ship**. It is a list of numbered steps in the order you act: **Branch**, **Commit**, **Code review** (optional), **Pull request**, and **Tracker** when a tracker is connected. One step at a time has the filled button; the ones after it say what they are waiting for, and a finished step folds to one line with its result. Click any step to open it again.
5. **Branch**: if you are on `main` or `master`, press **Create branch feat/…**. To ship from the default branch anyway, choose **Ship from main instead**.
6. **Commit**: the message is prefilled from the summary beside the steps. The line under it says what will go in — the staged files, or all changed files when nothing is staged. Leave **Push after commit** ticked to push as well; the button then reads **Commit and push**. ⌘⏎ commits.
7. **Pull request**: pick the base branch if the suggested one is wrong, and tick **Create as draft** if you want a draft. **Write overview** has Claude draft the opening paragraphs from the branch's commits and diff. Edit the body if you like, then press **Create pull request**: it pushes the branch and opens the PR.
8. The step folds to **PR #…** with **Open on GitHub** and **Merge…**. Merge asks once, in place, before it squashes and merges.

The branch, last commit and PR link are written back into the spec, so the board and the tracker sync know where it stands.

## Tip

For anything outside a spec — pull, push and fetch, switching branches, other people's PRs — open **Repository**: click the branch name in the command bar or pick **Repository** from ⌘K. Its **New PR** is the same form as Ship's, and its commit box is the same one as in Changes and Ship.
