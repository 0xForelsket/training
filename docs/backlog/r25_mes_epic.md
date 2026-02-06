# R2.5 Full MES Epic

Use this tracker for the full in-app MES scope (scope expansion beyond R2 adapter/dashboard work).

## Status Legend
- `[x]` Done
- `[-]` In Progress
- `[ ]` Not Started
- `[!]` Blocked

## Epic Checklist

| Status | ID | Task | Depends On | Notes |
|---|---|---|---|---|
| [ ] | R2.5-001 | MES core execution model (work orders, operations, production events) | R2-004 | Define canonical execution entities and write paths |
| [ ] | R2.5-002 | Downtime + OEE engine | R2.5-001 | Shift window rollups and reason-code taxonomy |
| [ ] | R2.5-003 | Quality workflows (checks, nonconformance, dispositions) | R2.5-001 | Include supervisor resolution loop |
| [ ] | R2.5-004 | Traceability/genealogy and e-sign checkpoints | R2.5-001 | Material lot genealogy and signatures at critical transitions |
| [ ] | R2.5-005 | Dispatch/scheduling board and line execution UX | R2.5-001 | Supervisor-oriented execution board |
| [ ] | R2.5-006 | ERP/external integration hardening + reconciliation | R2.5-001 | Contracts, retries, and reconciliation reports |

## Boundary
- `R2-004` remains a read-only KPI adapter + dashboard slice.
- `R2.5` is the full MES product scope inside this app.
