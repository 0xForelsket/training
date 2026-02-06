import request from "supertest";
import { IssuePriority } from "@prisma/client";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { seedDatabase } from "../prisma/seed.js";
import {
  clearInMemoryNotificationJobs,
  getInMemoryNotificationJobs
} from "../src/services/notification-queue.js";

function authHeader(userId: string, secret: string): string {
  return `Bearer ${userId}:${secret}`;
}

describe("R1 thin slice with auth and scoped RBAC", () => {
  let operatorId = "";
  let supervisorId = "";
  let outsiderId = "";
  let instructionId = "";

  beforeAll(async () => {
    const seed = await seedDatabase();
    operatorId = seed.operatorId;
    supervisorId = seed.supervisorId;
    outsiderId = seed.outsiderId;
    instructionId = seed.instructionId;
  });

  beforeEach(() => {
    clearInMemoryNotificationJobs();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("rejects requests with missing auth header", async () => {
    await request(app).get("/api/v1/scan/machine/M-100").expect(401);
  });

  it("resolves scan context for an in-scope user", async () => {
    const response = await request(app)
      .get("/api/v1/scan/machine/M-100")
      .set("Authorization", authHeader(operatorId, "1234"))
      .expect(200);

    expect(response.body.asset.id).toBe("M-100");
    expect(response.body.instructions.length).toBeGreaterThanOrEqual(1);
  });

  it("blocks out-of-scope user from line-restricted asset", async () => {
    await request(app)
      .get("/api/v1/scan/machine/M-100")
      .set("Authorization", authHeader(outsiderId, "2222"))
      .expect(403);
  });

  it("returns published work instruction details for in-scope user", async () => {
    const response = await request(app)
      .get(`/api/v1/work-instructions/${instructionId}`)
      .set("Authorization", authHeader(operatorId, "1234"))
      .expect(200);

    expect(response.body.publishedVersion.version).toBe(3);
    expect(response.body.signatureRequirement.required).toBe(true);
  });

  it("creates signature with re-auth and writes audit event", async () => {
    const signResponse = await request(app)
      .post(`/api/v1/work-instructions/${instructionId}/signatures`)
      .set("Authorization", authHeader(operatorId, "1234"))
      .send({
        method: "pin",
        credential: "1234",
        meaning: "Completed By",
        deviceId: "tablet-a-01"
      })
      .expect(201);

    expect(signResponse.body.signatureId).toBeTruthy();

    const auditResponse = await request(app)
      .get("/api/v1/audit-events")
      .set("Authorization", authHeader(supervisorId, "9999"))
      .query({ entityType: "work_instruction", entityId: instructionId })
      .expect(200);

    const signatureEvent = auditResponse.body.items.find((item: { action: string }) => item.action === "signature.created");
    expect(signatureEvent).toBeTruthy();
  });

  it("blocks operator from audit endpoint without audit permission", async () => {
    await request(app)
      .get("/api/v1/audit-events")
      .set("Authorization", authHeader(operatorId, "1234"))
      .query({ entityType: "work_instruction", entityId: instructionId })
      .expect(403);
  });

  it("creates issue and corresponding audit event", async () => {
    const issueResponse = await request(app)
      .post("/api/v1/issues")
      .set("Authorization", authHeader(operatorId, "1234"))
      .send({
        machineId: "M-100",
        category: "safety",
        priority: IssuePriority.high,
        title: "Loose guard",
        description: "Observed loose guard at startup"
      })
      .expect(201);

    expect(issueResponse.body.status).toBe("open");
    expect(issueResponse.body.notificationQueued).toBe(true);
    expect(issueResponse.body.notificationDriver).toBe("memory");

    const auditResponse = await request(app)
      .get("/api/v1/audit-events")
      .set("Authorization", authHeader(supervisorId, "9999"))
      .query({ entityType: "issue", entityId: issueResponse.body.issueId })
      .expect(200);

    const issueEvent = auditResponse.body.items.find((item: { action: string }) => item.action === "issue.created");
    const notificationEvent = auditResponse.body.items.find(
      (item: { action: string }) => item.action === "issue.notification_enqueued"
    );
    expect(issueEvent).toBeTruthy();
    expect(notificationEvent).toBeTruthy();

    const memoryJobs = getInMemoryNotificationJobs();
    expect(memoryJobs).toHaveLength(1);
    expect(memoryJobs[0].issueId).toBe(issueResponse.body.issueId);
  });
});
