```toml
key = "lesson-1"
kind = "lesson"
number = 1
state = "active"
version = "v-4d0885f38edec7a5"
seq = 2
base = "v-af3e3821bd293998"
author = "foreman"
human = false
adr = false
title = "role: foreman; failure: ticket.red"
short = "When the only red line is 'spruce cannot merge <branch> onto main' but main is already an ancestor of the branch, read `git show refs/spruce/branches/<branch>:branch.toml` before another fix Run. If `parent` names a branch whose own record has status = merged, the conflict is false and a Worker cannot clear it: do not retry, but squash merge the work into a new Ticket that starts from main and has no blockers."
cue_failure = "ticket.red"
cue_role = "foreman"
at = 2026-12-24T21:02:10Z
```

Cue: role: foreman; failure: ticket.red
Lesson: When the only red line is 'spruce cannot merge <branch> onto main' but main is already an ancestor of the branch, read `git show refs/spruce/branches/<branch>:branch.toml` before another fix Run. If `parent` names a branch whose own record has status = merged, the conflict is false and a Worker cannot clear it: do not retry, but squash merge the work into a new Ticket that starts from main and has no blockers.
Evidence: Ticket gardenplay#02, Runs 192 and 195: the same conflict twice with all four check lines green; the parent gardenplay#01 had landed and was set again as Run 195 ended.

