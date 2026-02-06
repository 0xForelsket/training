import request from "supertest";
import { IntegrationSyncStatus, NonconformanceStatus, ProductionEventType, QualityCheckResult } from "@prisma/client";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { seedDatabase } from "../prisma/seed.js";
import { closeRateLimitStores, resetRateLimitStores } from "../src/middleware/rate-limit.js";

interface LoginResponse {
  accessToken: string;
}

function bearer(accessToken: string): string {
  return `Bearer ${accessToken}`;
}

async function login(email: string, secret: string): Promise<LoginResponse> {
  const response = await request(app).post("/api/v1/auth/login").send({ email, secret }).expect(200);
  return { accessToken: response.body.accessToken };
}

describe("R2.5 full MES scope", () => {
  let operatorUserId = "";
  let supervisorUserId = "";
  let workOrderId = "";
  let lotId = "";
  let operatorAccessToken = "";
  let supervisorAccessToken = "";
  let plannerAccessToken = "";
  let outsiderAccessToken = "";

  beforeEach(async () => {
    const seed = await seedDatabase();
    operatorUserId = seed.operatorId;
    supervisorUserId = seed.supervisorId;
    workOrderId = seed.workOrderId;
    lotId = seed.lotId;

    await resetRateLimitStores();

    operatorAccessToken = (await login("operator1@factory.local", "1234")).accessToken;
    supervisorAccessToken = (await login("supervisor1@factory.local", "9999")).accessToken;
    plannerAccessToken = (await login("planner1@factory.local", "5555")).accessToken;
    outsiderAccessToken = (await login("operator2@factory.local", "2222")).accessToken;
  });

  afterAll(async () => {
    await closeRateLimitStores();
    await prisma.$disconnect();
  });

  it("handles execution lifecycle, dispatch board, and signature checkpoint completion", async () => {
    const created = await request(app)
      .post("/api/v1/mes/work-orders")
      .set("Authorization", bearer(supervisorAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        orderCode: `WO-NEW-${Date.now()}`,
        partNumber: "PN-BETA-07",
        targetQuantity: 120,
        operations: [
          { sequence: 10, code: "OP-SET", name: "Setup", assignedUserId: operatorUserId },
          { sequence: 20, code: "OP-RUN", name: "Run", assignedUserId: operatorUserId }
        ]
      })
      .expect(201);

    const newWorkOrderId = created.body.workOrderId as string;
    expect(created.body.operations).toHaveLength(2);

    await request(app)
      .get("/api/v1/mes/work-orders")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({ line: "Line A" })
      .expect(200);

    await request(app)
      .patch(`/api/v1/mes/work-orders/${newWorkOrderId}/status`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({ status: "in_progress" })
      .expect(200);

    const operationId = created.body.operations[0].operationId as string;

    await request(app)
      .patch(`/api/v1/mes/work-orders/${newWorkOrderId}/operations/${operationId}`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        status: "completed"
      })
      .expect(200);

    await request(app)
      .post(`/api/v1/mes/work-orders/${newWorkOrderId}/events`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        type: ProductionEventType.good_count,
        quantity: 88
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/mes/work-orders/${newWorkOrderId}/events`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        type: ProductionEventType.scrap_count,
        quantity: 4
      })
      .expect(201);

    const dispatchBoard = await request(app)
      .get("/api/v1/mes/dispatch/board")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({ line: "Line A" })
      .expect(200);

    expect(dispatchBoard.body.items.some((item: { workOrderId: string }) => item.workOrderId === newWorkOrderId)).toBe(true);

    const completed = await request(app)
      .patch(`/api/v1/mes/work-orders/${newWorkOrderId}/status`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        status: "completed",
        credential: "1234",
        method: "pin",
        deviceId: "mes-test-terminal"
      })
      .expect(200);

    expect(completed.body.status).toBe("completed");
    expect(completed.body.producedQuantity).toBe(88);
    expect(completed.body.scrapQuantity).toBe(4);

    await request(app)
      .get("/api/v1/mes/work-orders")
      .set("Authorization", bearer(outsiderAccessToken))
      .query({ line: "Line A" })
      .expect(403);
  });

  it("allows planner to create and schedule work orders but blocks execution actions", async () => {
    const created = await request(app)
      .post("/api/v1/mes/work-orders")
      .set("Authorization", bearer(plannerAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        orderCode: `WO-PLAN-${Date.now()}`,
        partNumber: "PN-PLAN-01",
        targetQuantity: 90,
        operations: [
          { sequence: 10, code: "OP-SET", name: "Setup", assignedUserId: operatorUserId },
          { sequence: 20, code: "OP-RUN", name: "Run", assignedUserId: operatorUserId }
        ]
      })
      .expect(201);

    const createdWorkOrderId = created.body.workOrderId as string;

    await request(app)
      .patch(`/api/v1/mes/dispatch/work-orders/${createdWorkOrderId}/schedule`)
      .set("Authorization", bearer(plannerAccessToken))
      .send({
        scheduledStartAt: new Date(Date.now() + 1000 * 60 * 45).toISOString()
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/mes/work-orders/${createdWorkOrderId}/status`)
      .set("Authorization", bearer(plannerAccessToken))
      .send({
        status: "in_progress"
      })
      .expect(403);

    const nonconformance = await request(app)
      .post("/api/v1/mes/nonconformances")
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        workOrderId: createdWorkOrderId,
        lotId,
        category: "setup",
        severity: "medium",
        description: "Planner role permission test."
      })
      .expect(201);

    await request(app)
      .patch(`/api/v1/mes/nonconformances/${nonconformance.body.nonconformanceId}/status`)
      .set("Authorization", bearer(plannerAccessToken))
      .send({
        status: NonconformanceStatus.contained,
        disposition: "Planning role cannot disposition."
      })
      .expect(403);

    await request(app)
      .patch(`/api/v1/mes/work-orders/${createdWorkOrderId}/status`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({ status: "in_progress" })
      .expect(200);
  });

  it("handles downtime, oee summary, quality checks, and nonconformance resolution", async () => {
    const startedAt = new Date(Date.now() - 1000 * 60 * 25).toISOString();

    const downtime = await request(app)
      .post("/api/v1/mes/downtime-events")
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        workOrderId,
        reasonCode: "jam",
        startedAt
      })
      .expect(201);

    await request(app)
      .patch(`/api/v1/mes/downtime-events/${downtime.body.eventId}/close`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        endedAt: new Date().toISOString(),
        comment: "Cleared jam and resumed flow."
      })
      .expect(200);

    await request(app)
      .post(`/api/v1/mes/work-orders/${workOrderId}/events`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        type: ProductionEventType.good_count,
        quantity: 45
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/mes/work-orders/${workOrderId}/events`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        type: ProductionEventType.scrap_count,
        quantity: 5
      })
      .expect(201);

    await request(app)
      .post("/api/v1/mes/quality-checks")
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        workOrderId,
        checkpoint: "Seal pressure",
        result: QualityCheckResult.fail,
        measuredValue: 58.3,
        measuredUnit: "psi",
        note: "Below expected range."
      })
      .expect(201);

    const createdNc = await request(app)
      .post("/api/v1/mes/nonconformances")
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        line: "Line A",
        machineId: "M-100",
        workOrderId,
        lotId,
        category: "seal",
        severity: "high",
        description: "Seal variance observed after restart."
      })
      .expect(201);

    const nonconformanceId = createdNc.body.nonconformanceId as string;

    await request(app)
      .patch(`/api/v1/mes/nonconformances/${nonconformanceId}/status`)
      .set("Authorization", bearer(supervisorAccessToken))
      .send({
        status: NonconformanceStatus.contained,
        disposition: "Containment in place."
      })
      .expect(200);

    const closedNc = await request(app)
      .patch(`/api/v1/mes/nonconformances/${nonconformanceId}/status`)
      .set("Authorization", bearer(supervisorAccessToken))
      .send({
        status: NonconformanceStatus.closed,
        disposition: "Resolved and released."
      })
      .expect(200);

    expect(closedNc.body.status).toBe("closed");
    expect(closedNc.body.resolvedBy.id).toBe(supervisorUserId);

    const oee = await request(app)
      .get("/api/v1/mes/oee/summary")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({
        line: "Line A",
        machineId: "M-100",
        windowMinutes: 120
      })
      .expect(200);

    expect(oee.body.percentages.oee).toBeGreaterThanOrEqual(0);
    expect(oee.body.counts.good).toBeGreaterThanOrEqual(45);
    expect(oee.body.downtime.events).toBeGreaterThanOrEqual(1);

    const nonconformances = await request(app)
      .get("/api/v1/mes/nonconformances")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({
        line: "Line A",
        status: "closed"
      })
      .expect(200);

    expect(nonconformances.body.items.some((item: { nonconformanceId: string }) => item.nonconformanceId === nonconformanceId)).toBe(true);
  });

  it("handles material traceability and genealogy lookups", async () => {
    const lot = await request(app)
      .post("/api/v1/mes/material-lots")
      .set("Authorization", bearer(supervisorAccessToken))
      .send({
        line: "Line A",
        lotCode: `LOT-TRACE-${Date.now()}`,
        partNumber: "PN-TRACE-01",
        quantityReceived: 300,
        supplier: "Trace Supplier"
      })
      .expect(201);

    const lotIdForTrace = lot.body.lotId as string;

    const consumption = await request(app)
      .post(`/api/v1/mes/work-orders/${workOrderId}/lot-consumptions`)
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        lotId: lotIdForTrace,
        quantity: 120
      })
      .expect(201);

    expect(consumption.body.lot.id).toBe(lotIdForTrace);

    await request(app)
      .post("/api/v1/mes/nonconformances")
      .set("Authorization", bearer(operatorAccessToken))
      .send({
        line: "Line A",
        workOrderId,
        lotId: lotIdForTrace,
        category: "material",
        severity: "medium",
        description: "Lot segregation required."
      })
      .expect(201);

    const genealogy = await request(app)
      .get(`/api/v1/mes/work-orders/${workOrderId}/genealogy`)
      .set("Authorization", bearer(supervisorAccessToken))
      .expect(200);

    expect(genealogy.body.workOrder.workOrderId).toBe(workOrderId);
    expect(genealogy.body.lots.some((item: { lot: { id: string } }) => item.lot.id === lotIdForTrace)).toBe(true);
    expect(genealogy.body.nonconformances.length).toBeGreaterThanOrEqual(1);
  });

  it("handles integration queueing, reconciliation, and retry workflows", async () => {
    const queued = await request(app)
      .post("/api/v1/mes/integration-sync")
      .set("Authorization", bearer(supervisorAccessToken))
      .send({
        line: "Line A",
        system: "erp",
        direction: "outbound",
        entityType: "work_order",
        entityId: workOrderId,
        workOrderId,
        payload: {
          orderCode: "WO-1001",
          plannedQty: 240
        }
      })
      .expect(201);

    const jobId = queued.body.jobId as string;

    const listed = await request(app)
      .get("/api/v1/mes/integration-sync")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({
        line: "Line A",
        system: "erp"
      })
      .expect(200);

    expect(listed.body.items.some((item: { jobId: string }) => item.jobId === jobId)).toBe(true);

    await prisma.integrationSyncJob.update({
      where: { id: jobId },
      data: {
        status: IntegrationSyncStatus.failed,
        lastError: "Timeout from ERP API"
      }
    });

    const reconciliation = await request(app)
      .get("/api/v1/mes/integration-sync/reconciliation")
      .set("Authorization", bearer(supervisorAccessToken))
      .query({
        line: "Line A",
        system: "erp",
        windowMinutes: 240
      })
      .expect(200);

    expect(reconciliation.body.summary.failed).toBeGreaterThanOrEqual(1);
    expect(reconciliation.body.failedJobs.some((item: { jobId: string }) => item.jobId === jobId)).toBe(true);

    const retried = await request(app)
      .patch(`/api/v1/mes/integration-sync/${jobId}/retry`)
      .set("Authorization", bearer(supervisorAccessToken))
      .expect(200);

    expect(retried.body.status).toBe("queued");
    expect(retried.body.attemptCount).toBeGreaterThanOrEqual(1);
  });
});
