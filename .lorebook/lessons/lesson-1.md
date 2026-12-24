```toml
key = "lesson-1"
kind = "lesson"
number = 1
state = "active"
version = "v-af3e3821bd293998"
seq = 1
author = "foreman"
human = false
adr = false
title = "role: foreman; failure: ticket.red"
short = "When the only red line is 'spruce cannot merge <branch> onto main' and the Report says main is already merged, compare git with the spruce record before another fix Run. Check that main is an ancestor of the branch, then read `git show refs/spruce/branches/<branch>:branch.toml`. If `parent` names a branch whose own record has status = merged, the conflict is false and the Worker cannot clear it. Do not retry. Move the work with a squash merge to a new Ticket that starts from main and has no blockers."
cue_failure = "ticket.red"
cue_role = "foreman"
at = 2026-12-24T12:37:14Z
```

Cue: role: foreman; failure: ticket.red
Lesson: When the only red line is 'spruce cannot merge <branch> onto main' and the Report says main is already merged, compare git with the spruce record before another fix Run. Check that main is an ancestor of the branch, then read `git show refs/spruce/branches/<branch>:branch.toml`. If `parent` names a branch whose own record has status = merged, the conflict is false and the Worker cannot clear it. Do not retry. Move the work with a squash merge to a new Ticket that starts from main and has no blockers.
Evidence: Ticket gardenplay#02, Runs 192 and 195: the same conflict twice with all four check lines green; the parent gardenplay#01 had landed and was set again as Run 195 ended.

