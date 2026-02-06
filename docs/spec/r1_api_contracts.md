# R1 API Contracts (Thin Slice)

## Conventions
- Base URL: `/api/v1`
- Auth: `Authorization: Bearer <userId>:<secret>`
- Content type: `application/json`
- Time format: ISO 8601 UTC
- Error format:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human readable summary",
    "details": []
  }
}
```

## Endpoints

### GET `/api/v1/health`
- Purpose: readiness probe
- Response `200`:

```json
{ "status": "ok", "time": "2026-02-06T00:00:00.000Z" }
```

### GET `/api/v1/scan/:assetType/:assetId`
- Purpose: resolve QR deep link context
- Params:
  - `assetType`: `machine | workstation | line`
  - `assetId`: string
- Response `200`:

```json
{
  "asset": {
    "type": "machine",
    "id": "M-100",
    "name": "Filler 1",
    "line": "Line A"
  },
  "instructions": [
    {
      "instructionId": "wi_123",
      "title": "Start-up Checklist",
      "version": 3,
      "status": "published"
    }
  ],
  "quickActions": ["report_issue", "start_checklist"]
}
```
- Errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 ASSET_NOT_FOUND`, `422 VALIDATION_ERROR`

### GET `/api/v1/work-instructions/:instructionId`
- Purpose: fetch published instruction details
- Response `200`:

```json
{
  "instructionId": "wi_123",
  "title": "Start-up Checklist",
  "machineId": "M-100",
  "publishedVersion": {
    "version": 3,
    "content": "Step-by-step markdown or structured content",
    "publishedAt": "2026-02-06T00:00:00.000Z"
  },
  "signatureRequirement": {
    "required": true,
    "meaning": "Completed By"
  }
}
```

### POST `/api/v1/work-instructions/:instructionId/signatures`
- Purpose: record Part 11 e-signature for published instruction version
- Request:

```json
{
  "method": "pin",
  "credential": "1234",
  "meaning": "Completed By",
  "deviceId": "tablet-a-03"
}
```

- Response `201`:

```json
{
  "signatureId": "sig_001",
  "documentType": "work_instruction",
  "documentId": "wi_123",
  "documentVersion": 3,
  "meaning": "Completed By",
  "signedAt": "2026-02-06T00:00:00.000Z"
}
```
- Errors:
  - `400 INVALID_SIGNATURE_MEANING`
  - `401 UNAUTHORIZED`
  - `401 REAUTH_FAILED`
  - `403 FORBIDDEN`
  - `409 NO_PUBLISHED_VERSION`

### GET `/api/v1/audit-events`
- Purpose: retrieve audit records by entity scope
- Query:
  - `entityType` (required)
  - `entityId` (required)
  - `action` (optional)
  - `from`, `to` (optional)
  - `limit` (default 50, max 500)
- Response `200`:

```json
{
  "items": [
    {
      "id": "aud_001",
      "entityType": "work_instruction",
      "entityId": "wi_123",
      "action": "signature.created",
      "actorUserId": "u_001",
      "occurredAt": "2026-02-06T00:00:00.000Z",
      "metadata": {
        "signatureId": "sig_001",
        "documentVersion": 3
      }
    }
  ]
}
```
- Errors: `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 ENTITY_NOT_FOUND`, `400 UNSUPPORTED_ENTITY_TYPE`

### POST `/api/v1/issues`
- Purpose: create issue from scan context (R1 thin slice)
- Request:

```json
{
  "machineId": "M-100",
  "category": "safety",
  "priority": "high",
  "title": "Guard loose",
  "description": "Observed loose guard on left side"
}
```
- Response `201`:

```json
{
  "issueId": "iss_001",
  "status": "open",
  "createdAt": "2026-02-06T00:00:00.000Z",
  "notificationQueued": true,
  "notificationJobId": "issue-created-iss_001",
  "notificationDriver": "redis"
}
```

## Versioning Rule
- Contract changes must be additive in v1.
- Breaking changes require v2 path and migration notes.
