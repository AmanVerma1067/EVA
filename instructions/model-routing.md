---
name: model-routing
title: Model Routing
kind: guideline
applies: keywords
keywords: [model, route, routing, orchestrator, agent, subagent]
priority: 55
summary: Match each task to the smallest model that can do it, and escalate failures instead of downgrading.
---
# Model Routing

## Rules
- The orchestrator (planning and decomposition) uses the best available model.
- Heavy work uses the heavy model: multi-file changes, security, architecture, refactors, migrations.
- Normal coding of a small project uses the medium model.
- Small tasks use the small model: explain, summarize, rename, format, status.
- Pick the smallest model that can do the task; do not default everything to the largest.
- Record which model actually served each run, not only the one requested.
- Never downgrade a task that failed review; escalate to the next larger model.
- Give a subagent only the context pack and files its subtask needs.

## Checklist
- [ ] Each task has an assigned model tier
- [ ] The serving model is recorded per run
- [ ] Failed tasks were escalated, not downgraded
- [ ] Subagents received minimal context

## Examples
| Task | Tier |
|---|---|
| Plan a multi-module change | orchestrator (best) |
| Migrate a database schema | heavy |
| Build a calculator page | medium |
| Rename a variable, summarize a diff | small |
