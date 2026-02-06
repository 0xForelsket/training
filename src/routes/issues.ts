import { Router } from "express";
import { IssuePriority, IssueStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { createAuditEvent } from "../services/audit-service.js";
import { requirePermission } from "../middleware/rbac.js";
import { assertLineScope, requireAuthContext } from "../auth/permissions.js";
import { enqueueIssueCreatedNotification } from "../services/notification-queue.js";

const issueBodySchema = z.object({
  machineId: z.string().min(1),
  category: z.string().min(1),
  priority: z.nativeEnum(IssuePriority),
  title: z.string().min(1),
  description: z.string().min(1)
});

const issueListQuerySchema = z.object({
  machineId: z.string().min(1),
  status: z.nativeEnum(IssueStatus).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

export const issueRouter = Router();

issueRouter.get("/issues", requirePermission("issue:read"), async (req, res, next) => {
  try {
    const query = issueListQuerySchema.parse(req.query);
    const machine = await prisma.machine.findUnique({ where: { id: query.machineId } });

    if (!machine) {
      throw new AppError(404, "MACHINE_NOT_FOUND", `Machine ${query.machineId} not found`);
    }

    assertLineScope(req, machine.line);

    const items = await prisma.issue.findMany({
      where: {
        machineId: query.machineId,
        status: query.status
      },
      orderBy: { createdAt: "desc" },
      take: query.limit,
      include: {
        reporter: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        }
      }
    });

    res.status(200).json({
      items: items.map((item) => ({
        issueId: item.id,
        machineId: item.machineId,
        category: item.category,
        priority: item.priority,
        title: item.title,
        description: item.description,
        status: item.status,
        createdAt: item.createdAt,
        reporter: item.reporter
      }))
    });
  } catch (error) {
    next(error);
  }
});

issueRouter.post("/issues", requirePermission("issue:create"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = issueBodySchema.parse(req.body);

    const machine = await prisma.machine.findUnique({ where: { id: body.machineId } });

    if (!machine) {
      throw new AppError(404, "MACHINE_NOT_FOUND", `Machine ${body.machineId} not found`);
    }

    assertLineScope(req, machine.line);

    const issue = await prisma.$transaction(async (tx) => {
      const created = await tx.issue.create({
        data: {
          reporterUserId: auth.user.id,
          machineId: body.machineId,
          category: body.category,
          priority: body.priority,
          title: body.title,
          description: body.description
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "issue.created",
        entityType: "issue",
        entityId: created.id,
        metadata: {
          machineId: body.machineId,
          category: body.category,
          priority: body.priority
        }
      });

      return created;
    });

    let notificationQueued = false;
    let notificationJobId: string | undefined;
    let notificationDriver: string | undefined;

    try {
      const result = await enqueueIssueCreatedNotification({
        issueId: issue.id,
        reporterUserId: auth.user.id,
        machineId: issue.machineId,
        category: issue.category,
        priority: issue.priority,
        createdAt: issue.createdAt.toISOString()
      });

      notificationQueued = true;
      notificationJobId = result.jobId;
      notificationDriver = result.driver;

      await createAuditEvent(prisma, {
        actorUserId: auth.user.id,
        action: "issue.notification_enqueued",
        entityType: "issue",
        entityId: issue.id,
        metadata: {
          jobId: result.jobId,
          driver: result.driver
        }
      });
    } catch (queueError) {
      await createAuditEvent(prisma, {
        actorUserId: auth.user.id,
        action: "issue.notification_enqueue_failed",
        entityType: "issue",
        entityId: issue.id,
        metadata: {
          message: queueError instanceof Error ? queueError.message : "Unknown queue error"
        }
      });
    }

    res.status(201).json({
      issueId: issue.id,
      status: issue.status,
      createdAt: issue.createdAt,
      notificationQueued,
      notificationJobId,
      notificationDriver
    });
  } catch (error) {
    next(error);
  }
});
