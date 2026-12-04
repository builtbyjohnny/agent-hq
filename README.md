# Agent HQ

A live pane beside the chat that shows your agents as superheroes working in an office.
Each subagent or background agent walks to a desk on the floor when it starts and stays
there until it reports back. The desk's status pill and monitor glow lime (working),
yellow (needs you: a permission prompt or a question), blue (done) or grey (idle).

The hero is picked from the agent's type and task: Lens researches, Inkblade writes, Sigma
analyses, Gearhead builds, and The Conductor is your main session. Repeat heroes get a number badge.

Click "Inspect" under a desk for its task, progress and recent moves, with Peek (open
its transcript), Reply (send it a message) and Stop. The top bar counts agents and tracks
HQ level: each completed quest is worth +100 XP. XP and the quest log
are kept on the machine the session runs on, so a new cloud session starts at level 1.
The quest log at the bottom lists events with timestamps. Run `/hq` to reopen the pane.

Agents that aren't working (done, idle, and the Conductor between your requests) go to the
break room: two play ping pong, one gets coffee, others pace around or nap on the couch. Heroes
with no task stay there on standby, so the whole team is always in the office.

Agent HQ also writes a snapshot of the office as a standalone web page to
`/home/user/agent-hq-page/index.html` whenever something changes, with a "Meet the team" table
describing each hero. Ask Claude to publish it to view it on a device that can't show panels,
such as a tablet.

## Install

In Claude Code:

```
/plugin marketplace add builtbyjohnny/agent-hq
/plugin install agent-hq@agent-hq
```

Or from a shell (for example a cloud environment's setup script):

```
git clone --depth 1 https://github.com/builtbyjohnny/agent-hq ~/agent-hq
claude plugin marketplace add ~/agent-hq
claude plugin install agent-hq@agent-hq
```
