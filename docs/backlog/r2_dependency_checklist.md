# R2 Dependency Checklist

Use this as the execution tracker for post-R1 rollout work.

## Status Legend
- `[x]` Done
- `[-]` In Progress
- `[ ]` Not Started
- `[!]` Blocked

## Checklist With Dependencies

| Status | ID | Task | Depends On | Evidence / Notes |
|---|---|---|---|---|
| [x] | R2-001 | Skills Matrix core API + DB models + RBAC | R1 complete | `src/routes/skills.ts`, `prisma/schema.prisma`, `tests/post-r1-skills.test.ts`, `docs/spec/r2_skills_matrix_api_contracts.md` |
| [x] | R2-002 | Revision-driven retraining assignments from instruction changes | R2-001 | `POST /work-instructions/:instructionId/publish` + automatic `SkillAssignment` creation tied to `InstructionVersion`; `tests/post-r1-retraining.test.ts` |
| [ ] | R2-003 | Huddle board core API (shift cards, blockers, owner, due) | R1 feed + issues | Line-level visibility for daily management |
| [ ] | R2-004 | MES KPI read-only feed adapter (mock contract first) | R2-003 | Contract tests + retry/timeout controls |
| [ ] | R2-005 | Expand offline queue contract to issue status/feed writes | R1-074 | Add idempotency keys for additional write paths |

## Critical Path (Current)
- R2-003 -> R2-004
