# R2.5 MES Execution API Contracts

## Conventions
- Base URL: `/api/v1`
- Auth: `Authorization: Bearer <access-token-jwt>`
- Content type: `application/json`
- Time format: ISO 8601 UTC

## Permissions
- `mes:read`
- `mes:plan`
- `mes:execute`
- `mes:manage`

Default role mapping:
- Planner: `mes:read`, `mes:plan`
- Operator: `mes:read`, `mes:execute`
- Supervisor and above: `mes:read`, `mes:plan`, `mes:execute`, `mes:manage`

## Endpoint Groups

### 1) Execution Core
- `POST /mes/work-orders`
- `GET /mes/work-orders`
- `GET /mes/work-orders/:workOrderId`
- `PATCH /mes/work-orders/:workOrderId/status`
- `PATCH /mes/work-orders/:workOrderId/operations/:operationId`
- `POST /mes/work-orders/:workOrderId/events`

Permission split:
- Planning endpoints: `POST /mes/work-orders`, `PATCH /mes/dispatch/work-orders/:workOrderId/schedule` require `mes:plan`.
- Operator execution endpoints require `mes:execute`.
- Manage-only lifecycle endpoints (e.g. nonconformance disposition, integration retry) require `mes:manage`.

### 2) Downtime + OEE
- `POST /mes/downtime-events`
- `PATCH /mes/downtime-events/:eventId/close`
- `GET /mes/oee/summary`

### 3) Quality
- `POST /mes/quality-checks`
- `GET /mes/quality-checks`
- `POST /mes/nonconformances`
- `GET /mes/nonconformances`
- `PATCH /mes/nonconformances/:nonconformanceId/status`

### 4) Traceability/Genealogy
- `POST /mes/material-lots`
- `GET /mes/material-lots`
- `POST /mes/work-orders/:workOrderId/lot-consumptions`
- `GET /mes/work-orders/:workOrderId/genealogy`

Signature checkpoint:
- Work order completion/cancel requires credential re-auth in `PATCH /mes/work-orders/:workOrderId/status`.

### 5) Dispatch
- `GET /mes/dispatch/board`
- `PATCH /mes/dispatch/work-orders/:workOrderId/schedule`

### 6) Integration + Reconciliation
- `POST /mes/integration-sync`
- `GET /mes/integration-sync`
- `GET /mes/integration-sync/reconciliation`
- `PATCH /mes/integration-sync/:jobId/retry`

## Error Families
- `401 UNAUTHORIZED`
- `403 FORBIDDEN`
- `404 *_NOT_FOUND`
- `409 *_MISMATCH | *_OUT_OF_SCOPE | INVALID_*_TRANSITION | *_INSUFFICIENT_QUANTITY`
- `422 VALIDATION_ERROR | MES_SIGNATURE_REQUIRED`
