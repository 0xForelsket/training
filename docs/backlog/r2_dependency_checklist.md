# R2 Dependency Checklist

Use this as the execution tracker for post-R1 rollout work.

Note:
- Full in-app MES scope (beyond the R2-004 adapter/dashboard) is tracked as `R2.5` in `docs/backlog/r25_mes_epic.md`.
- `R2.5` implementation references: `prisma/migrations/20260206101022_r25_full_mes_epic/`, `src/routes/mes.ts`, `tests/post-r25-mes-full.test.ts`.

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
| [x] | R2-003 | Huddle board core API (shift cards, blockers, owner, due) | R1 feed + issues | `src/routes/huddle.ts`, `tests/post-r1-huddle.test.ts`, `tests/e2e/r2-skills-huddle.spec.ts` |
| [x] | R2-004 | MES KPI read-only feed adapter (mock contract first) | R2-003 | `src/routes/mes.ts`, `src/services/mes-kpi-adapter.ts`, `tests/post-r1-mes-kpi.test.ts`, `tests/mes-kpi-adapter.test.ts`, `docs/spec/r2_mes_kpi_api_contracts.md` |
| [ ] | R2-005 | Expand offline queue contract to issue status/feed writes | R1-074 | Add idempotency keys for additional write paths |

## Critical Path (Current)
- R2-005
