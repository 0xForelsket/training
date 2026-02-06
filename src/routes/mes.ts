import {
  IntegrationSyncStatus,
  NonconformanceStatus,
  Prisma,
  ProductionEventType,
  QualityCheckResult,
  ScopeType,
  SignatureMeaning,
  SignatureMethod,
  WorkOrderOperationStatus,
  WorkOrderStatus
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { assertLineScope, requireAuthContext } from "../auth/permissions.js";
import { verifySecret } from "../auth/secret.js";
import { AppError } from "../lib/errors.js";
import { sha256 } from "../lib/hash.js";
import { prisma } from "../lib/prisma.js";
import { requirePermission } from "../middleware/rbac.js";
import { createAuditEvent } from "../services/audit-service.js";
import { fetchMesKpiSnapshot } from "../services/mes-kpi-adapter.js";

const queryBooleanSchema = z.preprocess((value) => {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") {
      return true;
    }
    if (normalized === "false" || normalized === "0" || normalized === "") {
      return false;
    }
  }
  return value;
}, z.boolean());

const mesKpiQuerySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  windowMinutes: z.coerce.number().int().min(5).max(720).default(60)
});

const workOrderCreateBodySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  orderCode: z.string().min(1).max(80),
  partNumber: z.string().min(1).max(120),
  description: z.string().max(2_000).optional(),
  targetQuantity: z.coerce.number().int().positive(),
  scheduledStartAt: z.coerce.date().optional(),
  operations: z.array(
    z.object({
      sequence: z.coerce.number().int().min(1).max(9_999),
      code: z.string().min(1).max(80),
      name: z.string().min(1).max(160),
      assignedUserId: z.string().min(1).optional()
    })
  ).min(1).max(50)
});

const workOrderListQuerySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  status: z.nativeEnum(WorkOrderStatus).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

const workOrderParamsSchema = z.object({
  workOrderId: z.string().min(1)
});

const workOrderStatusBodySchema = z.object({
  status: z.nativeEnum(WorkOrderStatus),
  reason: z.string().max(1_000).optional(),
  credential: z.string().min(1).optional(),
  method: z.nativeEnum(SignatureMethod).optional(),
  deviceId: z.string().max(120).optional()
});

const operationParamsSchema = z.object({
  workOrderId: z.string().min(1),
  operationId: z.string().min(1)
});

const operationStatusBodySchema = z.object({
  status: z.nativeEnum(WorkOrderOperationStatus),
  assignedUserId: z.string().min(1).nullable().optional()
});

const productionEventBodySchema = z.object({
  type: z.nativeEnum(ProductionEventType),
  quantity: z.coerce.number().int().positive().optional(),
  note: z.string().max(1_000).optional(),
  machineId: z.string().min(1).optional(),
  occurredAt: z.coerce.date().optional(),
  metadata: z.unknown().optional()
});

const downtimeCreateBodySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  workOrderId: z.string().min(1).optional(),
  reasonCode: z.string().min(1).max(80),
  comment: z.string().max(1_000).optional(),
  startedAt: z.coerce.date().optional(),
  endedAt: z.coerce.date().optional()
});

const downtimeCloseParamsSchema = z.object({
  eventId: z.string().min(1)
});

const downtimeCloseBodySchema = z.object({
  endedAt: z.coerce.date().optional(),
  comment: z.string().max(1_000).optional()
});

const oeeQuerySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  windowMinutes: z.coerce.number().int().min(5).max(1_440).default(60)
});

const qualityCheckCreateBodySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  workOrderId: z.string().min(1).optional(),
  checkpoint: z.string().min(1).max(160),
  result: z.nativeEnum(QualityCheckResult),
  measuredValue: z.coerce.number().finite().optional(),
  measuredUnit: z.string().max(40).optional(),
  note: z.string().max(1_000).optional()
});

const qualityCheckListQuerySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  workOrderId: z.string().min(1).optional(),
  result: z.nativeEnum(QualityCheckResult).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const nonconformanceCreateBodySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  workOrderId: z.string().min(1).optional(),
  lotId: z.string().min(1).optional(),
  category: z.string().min(1).max(120),
  severity: z.string().min(1).max(40),
  description: z.string().min(1).max(2_000)
});

const nonconformanceListQuerySchema = z.object({
  line: z.string().min(1),
  status: z.nativeEnum(NonconformanceStatus).optional(),
  machineId: z.string().min(1).optional(),
  workOrderId: z.string().min(1).optional(),
  lotId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const nonconformanceParamsSchema = z.object({
  nonconformanceId: z.string().min(1)
});

const nonconformanceStatusBodySchema = z.object({
  status: z.nativeEnum(NonconformanceStatus),
  disposition: z.string().max(1_000).optional()
});

const materialLotCreateBodySchema = z.object({
  line: z.string().min(1),
  lotCode: z.string().min(1).max(120),
  partNumber: z.string().min(1).max(120),
  supplier: z.string().max(120).optional(),
  quantityReceived: z.coerce.number().int().positive()
});

const materialLotListQuerySchema = z.object({
  line: z.string().min(1),
  partNumber: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const lotConsumptionBodySchema = z.object({
  lotId: z.string().min(1),
  quantity: z.coerce.number().int().positive(),
  consumedAt: z.coerce.date().optional()
});

const dispatchBoardQuerySchema = z.object({
  line: z.string().min(1),
  includeCompleted: queryBooleanSchema.optional().default(false),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const dispatchScheduleBodySchema = z.object({
  machineId: z.string().min(1).nullable().optional(),
  scheduledStartAt: z.coerce.date().nullable().optional()
});

const integrationCreateBodySchema = z.object({
  line: z.string().min(1),
  system: z.string().min(1).max(80),
  direction: z.string().min(1).max(40),
  entityType: z.string().min(1).max(80),
  entityId: z.string().min(1).max(120),
  workOrderId: z.string().min(1).optional(),
  payload: z.unknown().optional()
});

const integrationListQuerySchema = z.object({
  line: z.string().min(1),
  system: z.string().min(1).optional(),
  status: z.nativeEnum(IntegrationSyncStatus).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100)
});

const integrationJobParamsSchema = z.object({
  jobId: z.string().min(1)
});

const integrationReconciliationQuerySchema = z.object({
  line: z.string().min(1),
  system: z.string().min(1).optional(),
  windowMinutes: z.coerce.number().int().min(15).max(10_080).default(1_440)
});

const validWorkOrderTransitions: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  planned: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};

const validOperationTransitions: Record<WorkOrderOperationStatus, WorkOrderOperationStatus[]> = {
  planned: ["in_progress", "completed", "skipped"],
  in_progress: ["completed", "skipped"],
  completed: [],
  skipped: []
};

const validNonconformanceTransitions: Record<NonconformanceStatus, NonconformanceStatus[]> = {
  open: ["contained", "resolved", "closed"],
  contained: ["resolved", "closed"],
  resolved: ["closed"],
  closed: []
};

function canTransitionStatus<T extends string>(from: T, to: T, transitions: Record<T, T[]>): boolean {
  if (from === to) {
    return true;
  }
  return transitions[from].includes(to);
}

async function assertMachineMatchesLine(machineId: string, line: string): Promise<void> {
  const machine = await prisma.machine.findUnique({ where: { id: machineId } });
  if (!machine) {
    throw new AppError(404, "MACHINE_NOT_FOUND", `Machine ${machineId} not found`);
  }

  if (machine.line !== line) {
    throw new AppError(409, "MACHINE_LINE_MISMATCH", `Machine ${machineId} is assigned to ${machine.line}, not ${line}`);
  }
}

async function isUserEligibleForLine(userId: string, line: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      scopes: {
        select: {
          scopeType: true,
          scopeValue: true
        }
      }
    }
  });

  if (!user) {
    return false;
  }

  if (user.role === "plant_admin" || user.role === "system_admin") {
    return true;
  }

  return user.scopes.some((scope) => {
    if (scope.scopeType === ScopeType.site && (scope.scopeValue === "*" || scope.scopeValue === "main")) {
      return true;
    }
    return scope.scopeType === ScopeType.line && scope.scopeValue === line;
  });
}

function mapWorkOrder(order: {
  id: string;
  line: string;
  machineId: string | null;
  orderCode: string;
  partNumber: string;
  description: string | null;
  targetQuantity: number;
  producedQuantity: number;
  scrapQuantity: number;
  status: WorkOrderStatus;
  scheduledStartAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  machine: { id: string; name: string; line: string } | null;
  createdBy: { id: string; displayName: string; email: string };
  startedBy: { id: string; displayName: string; email: string } | null;
  completedBy: { id: string; displayName: string; email: string } | null;
  operations: Array<{
    id: string;
    sequence: number;
    code: string;
    name: string;
    status: WorkOrderOperationStatus;
    assignedUser: { id: string; displayName: string; email: string } | null;
    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
}) {
  return {
    workOrderId: order.id,
    line: order.line,
    machineId: order.machineId,
    machine: order.machine,
    orderCode: order.orderCode,
    partNumber: order.partNumber,
    description: order.description,
    targetQuantity: order.targetQuantity,
    producedQuantity: order.producedQuantity,
    scrapQuantity: order.scrapQuantity,
    status: order.status,
    scheduledStartAt: order.scheduledStartAt,
    startedAt: order.startedAt,
    completedAt: order.completedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    createdBy: order.createdBy,
    startedBy: order.startedBy,
    completedBy: order.completedBy,
    operations: order.operations.map((operation) => ({
      operationId: operation.id,
      sequence: operation.sequence,
      code: operation.code,
      name: operation.name,
      status: operation.status,
      assignedUser: operation.assignedUser,
      startedAt: operation.startedAt,
      completedAt: operation.completedAt,
      createdAt: operation.createdAt,
      updatedAt: operation.updatedAt
    }))
  };
}

export const mesRouter = Router();

mesRouter.get("/mes/kpis", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = mesKpiQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      await assertMachineMatchesLine(query.machineId, query.line);
    }

    const snapshot = await fetchMesKpiSnapshot({
      line: query.line,
      machineId: query.machineId,
      windowMinutes: query.windowMinutes
    });

    res.status(200).json(snapshot);
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/work-orders", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = workOrderCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    if (body.machineId) {
      await assertMachineMatchesLine(body.machineId, body.line);
    }

    const sequences = new Set<number>();
    for (const operation of body.operations) {
      if (sequences.has(operation.sequence)) {
        throw new AppError(409, "DUPLICATE_OPERATION_SEQUENCE", `Duplicate operation sequence ${operation.sequence}`);
      }
      sequences.add(operation.sequence);

      if (operation.assignedUserId) {
        const eligible = await isUserEligibleForLine(operation.assignedUserId, body.line);
        if (!eligible) {
          throw new AppError(409, "ASSIGNEE_OUT_OF_SCOPE", `User ${operation.assignedUserId} does not have access to ${body.line}`);
        }
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const workOrder = await tx.workOrder.create({
        data: {
          line: body.line,
          machineId: body.machineId,
          orderCode: body.orderCode.trim(),
          partNumber: body.partNumber.trim(),
          description: body.description?.trim(),
          targetQuantity: body.targetQuantity,
          scheduledStartAt: body.scheduledStartAt,
          createdByUserId: auth.user.id,
          operations: {
            create: body.operations.map((operation) => ({
              sequence: operation.sequence,
              code: operation.code.trim(),
              name: operation.name.trim(),
              assignedUserId: operation.assignedUserId
            }))
          }
        },
        include: {
          machine: {
            select: {
              id: true,
              name: true,
              line: true
            }
          },
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          startedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          completedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          operations: {
            orderBy: { sequence: "asc" },
            include: {
              assignedUser: {
                select: {
                  id: true,
                  displayName: true,
                  email: true
                }
              }
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.work_order_created",
        entityType: "work_order",
        entityId: workOrder.id,
        metadata: {
          line: workOrder.line,
          machineId: workOrder.machineId,
          orderCode: workOrder.orderCode,
          targetQuantity: workOrder.targetQuantity,
          operationCount: workOrder.operations.length
        }
      });

      return workOrder;
    });

    res.status(201).json(mapWorkOrder(created));
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/work-orders", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = workOrderListQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      await assertMachineMatchesLine(query.machineId, query.line);
    }

    const items = await prisma.workOrder.findMany({
      where: {
        line: query.line,
        machineId: query.machineId,
        status: query.status
      },
      orderBy: [
        { status: "asc" },
        { scheduledStartAt: "asc" },
        { createdAt: "desc" }
      ],
      take: query.limit,
      include: {
        machine: {
          select: {
            id: true,
            name: true,
            line: true
          }
        },
        createdBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        startedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        completedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        operations: {
          orderBy: { sequence: "asc" },
          include: {
            assignedUser: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        }
      }
    });

    res.status(200).json({
      items: items.map(mapWorkOrder)
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/work-orders/:workOrderId", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const { workOrderId } = workOrderParamsSchema.parse(req.params);

    const workOrder = await prisma.workOrder.findUnique({
      where: { id: workOrderId },
      include: {
        machine: {
          select: {
            id: true,
            name: true,
            line: true
          }
        },
        createdBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        startedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        completedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        operations: {
          orderBy: { sequence: "asc" },
          include: {
            assignedUser: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        },
        productionEvents: {
          orderBy: { occurredAt: "desc" },
          take: 50,
          include: {
            actor: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        },
        lotConsumptions: {
          orderBy: { consumedAt: "desc" },
          include: {
            lot: {
              select: {
                id: true,
                lotCode: true,
                partNumber: true
              }
            },
            actor: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        }
      }
    });

    if (!workOrder) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }

    assertLineScope(req, workOrder.line);

    res.status(200).json({
      ...mapWorkOrder(workOrder),
      productionEvents: workOrder.productionEvents.map((event) => ({
        eventId: event.id,
        type: event.type,
        quantity: event.quantity,
        note: event.note,
        metadata: event.metadata,
        occurredAt: event.occurredAt,
        machineId: event.machineId,
        actor: event.actor
      })),
      consumedLots: workOrder.lotConsumptions.map((consumption) => ({
        consumptionId: consumption.id,
        quantity: consumption.quantity,
        consumedAt: consumption.consumedAt,
        lot: consumption.lot,
        actor: consumption.actor
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.patch("/mes/work-orders/:workOrderId/status", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { workOrderId } = workOrderParamsSchema.parse(req.params);
    const body = workOrderStatusBodySchema.parse(req.body);

    const [workOrder, currentUser] = await Promise.all([
      prisma.workOrder.findUnique({
        where: { id: workOrderId },
        include: {
          machine: {
            select: {
              id: true,
              name: true,
              line: true
            }
          },
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          startedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          completedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          operations: {
            orderBy: { sequence: "asc" },
            include: {
              assignedUser: {
                select: {
                  id: true,
                  displayName: true,
                  email: true
                }
              }
            }
          }
        }
      }),
      prisma.user.findUnique({
        where: { id: auth.user.id },
        select: {
          authSecret: true
        }
      })
    ]);

    if (!workOrder) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }

    if (!currentUser) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    assertLineScope(req, workOrder.line);

    if (!canTransitionStatus(workOrder.status, body.status, validWorkOrderTransitions)) {
      throw new AppError(409, "INVALID_WORK_ORDER_STATUS_TRANSITION", `Cannot transition ${workOrder.status} -> ${body.status}`);
    }

    if ((body.status === WorkOrderStatus.completed || body.status === WorkOrderStatus.cancelled) && workOrder.status !== body.status) {
      if (!body.credential) {
        throw new AppError(422, "MES_SIGNATURE_REQUIRED", "Credential is required to complete or cancel a work order");
      }

      const validCredential = await verifySecret(body.credential, currentUser.authSecret);
      if (!validCredential) {
        throw new AppError(401, "REAUTH_FAILED", "Signature re-authentication failed");
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.workOrder.update({
        where: { id: workOrderId },
        data: {
          status: body.status,
          startedAt:
            body.status === WorkOrderStatus.in_progress && !workOrder.startedAt
              ? new Date()
              : workOrder.startedAt,
          startedByUserId:
            body.status === WorkOrderStatus.in_progress && !workOrder.startedByUserId
              ? auth.user.id
              : workOrder.startedByUserId,
          completedAt:
            body.status === WorkOrderStatus.completed || body.status === WorkOrderStatus.cancelled
              ? new Date()
              : workOrder.completedAt,
          completedByUserId:
            body.status === WorkOrderStatus.completed || body.status === WorkOrderStatus.cancelled
              ? auth.user.id
              : workOrder.completedByUserId
        },
        include: {
          machine: {
            select: {
              id: true,
              name: true,
              line: true
            }
          },
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          startedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          completedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          operations: {
            orderBy: { sequence: "asc" },
            include: {
              assignedUser: {
                select: {
                  id: true,
                  displayName: true,
                  email: true
                }
              }
            }
          }
        }
      });

      if ((body.status === WorkOrderStatus.completed || body.status === WorkOrderStatus.cancelled) && workOrder.status !== body.status) {
        const contentHash = sha256(JSON.stringify({
          workOrderId: next.id,
          status: next.status,
          targetQuantity: next.targetQuantity,
          producedQuantity: next.producedQuantity,
          scrapQuantity: next.scrapQuantity
        }));

        await tx.eSignature.create({
          data: {
            userId: auth.user.id,
            documentType: "work_order",
            documentId: next.id,
            documentVersion: 1,
            meaning: body.status === WorkOrderStatus.completed ? SignatureMeaning.COMPLETED_BY : SignatureMeaning.APPROVER,
            method: body.method ?? SignatureMethod.pin,
            ipAddress: req.ip ?? "unknown",
            deviceId: body.deviceId ?? "mes-console",
            contentHash,
            metadata: {
              orderCode: next.orderCode,
              status: next.status,
              reason: body.reason ?? null
            }
          }
        });
      }

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.work_order_status_updated",
        entityType: "work_order",
        entityId: next.id,
        metadata: {
          fromStatus: workOrder.status,
          toStatus: next.status,
          reason: body.reason ?? null
        }
      });

      return next;
    });

    res.status(200).json(mapWorkOrder(updated));
  } catch (error) {
    next(error);
  }
});

mesRouter.patch(
  "/mes/work-orders/:workOrderId/operations/:operationId",
  requirePermission("mes:execute"),
  async (req, res, next) => {
    try {
      const auth = requireAuthContext(req);
      const { workOrderId, operationId } = operationParamsSchema.parse(req.params);
      const body = operationStatusBodySchema.parse(req.body);

      const operation = await prisma.workOrderOperation.findFirst({
        where: {
          id: operationId,
          workOrderId
        },
        include: {
          workOrder: {
            select: {
              id: true,
              line: true
            }
          },
          assignedUser: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      if (!operation) {
        throw new AppError(404, "WORK_ORDER_OPERATION_NOT_FOUND", `Operation ${operationId} not found`);
      }

      assertLineScope(req, operation.workOrder.line);

      if (!canTransitionStatus(operation.status, body.status, validOperationTransitions)) {
        throw new AppError(409, "INVALID_OPERATION_STATUS_TRANSITION", `Cannot transition ${operation.status} -> ${body.status}`);
      }

      if (body.assignedUserId) {
        const eligible = await isUserEligibleForLine(body.assignedUserId, operation.workOrder.line);
        if (!eligible) {
          throw new AppError(409, "ASSIGNEE_OUT_OF_SCOPE", `User ${body.assignedUserId} does not have access to ${operation.workOrder.line}`);
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const next = await tx.workOrderOperation.update({
          where: { id: operation.id },
          data: {
            status: body.status,
            assignedUserId: body.assignedUserId === undefined ? undefined : body.assignedUserId,
            startedAt:
              body.status === WorkOrderOperationStatus.in_progress && !operation.startedAt
                ? new Date()
                : operation.startedAt,
            completedAt:
              body.status === WorkOrderOperationStatus.completed || body.status === WorkOrderOperationStatus.skipped
                ? new Date()
                : operation.completedAt
          },
          include: {
            assignedUser: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        });

        await createAuditEvent(tx, {
          actorUserId: auth.user.id,
          action: "mes.work_order_operation_updated",
          entityType: "work_order_operation",
          entityId: next.id,
          metadata: {
            workOrderId: next.workOrderId,
            fromStatus: operation.status,
            toStatus: next.status,
            assignedUserId: next.assignedUserId
          }
        });

        return next;
      });

      res.status(200).json({
        operationId: updated.id,
        workOrderId: updated.workOrderId,
        sequence: updated.sequence,
        code: updated.code,
        name: updated.name,
        status: updated.status,
        assignedUser: updated.assignedUser,
        startedAt: updated.startedAt,
        completedAt: updated.completedAt,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt
      });
    } catch (error) {
      next(error);
    }
  }
);

mesRouter.post("/mes/work-orders/:workOrderId/events", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { workOrderId } = workOrderParamsSchema.parse(req.params);
    const body = productionEventBodySchema.parse(req.body);

    const workOrder = await prisma.workOrder.findUnique({
      where: { id: workOrderId },
      select: {
        id: true,
        line: true,
        machineId: true,
        status: true,
        producedQuantity: true,
        scrapQuantity: true
      }
    });

    if (!workOrder) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }

    assertLineScope(req, workOrder.line);

    if (body.machineId) {
      await assertMachineMatchesLine(body.machineId, workOrder.line);
    }

    if ((body.type === ProductionEventType.good_count || body.type === ProductionEventType.scrap_count) && !body.quantity) {
      throw new AppError(422, "EVENT_QUANTITY_REQUIRED", "Quantity is required for good_count and scrap_count events");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const event = await tx.productionEvent.create({
        data: {
          workOrderId: workOrder.id,
          line: workOrder.line,
          machineId: body.machineId ?? workOrder.machineId,
          actorUserId: auth.user.id,
          type: body.type,
          quantity: body.quantity,
          note: body.note?.trim(),
          metadata: body.metadata as Prisma.InputJsonValue | undefined,
          occurredAt: body.occurredAt ?? new Date()
        }
      });

      let nextProduced = workOrder.producedQuantity;
      let nextScrap = workOrder.scrapQuantity;

      if (event.type === ProductionEventType.good_count) {
        nextProduced += event.quantity ?? 0;
      }

      if (event.type === ProductionEventType.scrap_count) {
        nextScrap += event.quantity ?? 0;
      }

      const order = await tx.workOrder.update({
        where: { id: workOrder.id },
        data: {
          producedQuantity: nextProduced,
          scrapQuantity: nextScrap
        },
        include: {
          machine: {
            select: {
              id: true,
              name: true,
              line: true
            }
          },
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          startedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          completedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          operations: {
            orderBy: { sequence: "asc" },
            include: {
              assignedUser: {
                select: {
                  id: true,
                  displayName: true,
                  email: true
                }
              }
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.production_event_logged",
        entityType: "work_order",
        entityId: workOrder.id,
        metadata: {
          eventId: event.id,
          type: event.type,
          quantity: event.quantity,
          producedQuantity: order.producedQuantity,
          scrapQuantity: order.scrapQuantity
        }
      });

      return {
        event,
        order
      };
    });

    res.status(201).json({
      event: {
        eventId: updated.event.id,
        workOrderId: updated.event.workOrderId,
        line: updated.event.line,
        machineId: updated.event.machineId,
        actorUserId: updated.event.actorUserId,
        type: updated.event.type,
        quantity: updated.event.quantity,
        note: updated.event.note,
        metadata: updated.event.metadata,
        occurredAt: updated.event.occurredAt,
        createdAt: updated.event.createdAt
      },
      workOrder: mapWorkOrder(updated.order)
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/downtime-events", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = downtimeCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    if (body.machineId) {
      await assertMachineMatchesLine(body.machineId, body.line);
    }

    if (body.workOrderId) {
      const workOrder = await prisma.workOrder.findUnique({
        where: { id: body.workOrderId },
        select: {
          id: true,
          line: true
        }
      });

      if (!workOrder) {
        throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${body.workOrderId} not found`);
      }

      if (workOrder.line !== body.line) {
        throw new AppError(409, "WORK_ORDER_LINE_MISMATCH", `Work order ${body.workOrderId} is assigned to ${workOrder.line}, not ${body.line}`);
      }
    }

    const startedAt = body.startedAt ?? new Date();
    const endedAt = body.endedAt;
    if (endedAt && endedAt < startedAt) {
      throw new AppError(422, "INVALID_DOWNTIME_WINDOW", "endedAt must be greater than or equal to startedAt");
    }

    const created = await prisma.$transaction(async (tx) => {
      const downtime = await tx.downtimeEvent.create({
        data: {
          line: body.line,
          machineId: body.machineId,
          workOrderId: body.workOrderId,
          reasonCode: body.reasonCode.trim(),
          comment: body.comment?.trim(),
          startedAt,
          endedAt,
          createdByUserId: auth.user.id
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.downtime_created",
        entityType: "downtime_event",
        entityId: downtime.id,
        metadata: {
          line: downtime.line,
          machineId: downtime.machineId,
          workOrderId: downtime.workOrderId,
          reasonCode: downtime.reasonCode
        }
      });

      return downtime;
    });

    res.status(201).json({
      eventId: created.id,
      line: created.line,
      machineId: created.machineId,
      workOrderId: created.workOrderId,
      reasonCode: created.reasonCode,
      comment: created.comment,
      startedAt: created.startedAt,
      endedAt: created.endedAt,
      createdByUserId: created.createdByUserId,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.patch("/mes/downtime-events/:eventId/close", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { eventId } = downtimeCloseParamsSchema.parse(req.params);
    const body = downtimeCloseBodySchema.parse(req.body);

    const event = await prisma.downtimeEvent.findUnique({
      where: { id: eventId }
    });

    if (!event) {
      throw new AppError(404, "DOWNTIME_EVENT_NOT_FOUND", `Downtime event ${eventId} not found`);
    }

    assertLineScope(req, event.line);

    const endedAt = body.endedAt ?? new Date();
    if (endedAt < event.startedAt) {
      throw new AppError(422, "INVALID_DOWNTIME_WINDOW", "endedAt must be greater than or equal to startedAt");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.downtimeEvent.update({
        where: { id: event.id },
        data: {
          endedAt,
          comment: body.comment === undefined ? event.comment : body.comment.trim()
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.downtime_closed",
        entityType: "downtime_event",
        entityId: next.id,
        metadata: {
          line: next.line,
          endedAt: next.endedAt
        }
      });

      return next;
    });

    res.status(200).json({
      eventId: updated.id,
      line: updated.line,
      machineId: updated.machineId,
      workOrderId: updated.workOrderId,
      reasonCode: updated.reasonCode,
      comment: updated.comment,
      startedAt: updated.startedAt,
      endedAt: updated.endedAt,
      createdByUserId: updated.createdByUserId,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/oee/summary", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = oeeQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      await assertMachineMatchesLine(query.machineId, query.line);
    }

    const now = new Date();
    const windowStart = new Date(now.getTime() - query.windowMinutes * 60_000);

    const [productionTotals, downtimeEvents, targetAggregate] = await Promise.all([
      prisma.productionEvent.groupBy({
        by: ["type"],
        where: {
          line: query.line,
          machineId: query.machineId,
          occurredAt: {
            gte: windowStart
          },
          type: {
            in: [ProductionEventType.good_count, ProductionEventType.scrap_count]
          }
        },
        _sum: {
          quantity: true
        }
      }),
      prisma.downtimeEvent.findMany({
        where: {
          line: query.line,
          machineId: query.machineId,
          startedAt: {
            lt: now
          },
          OR: [
            { endedAt: null },
            {
              endedAt: {
                gt: windowStart
              }
            }
          ]
        },
        select: {
          startedAt: true,
          endedAt: true,
          reasonCode: true
        }
      }),
      prisma.workOrder.aggregate({
        _sum: {
          targetQuantity: true
        },
        where: {
          line: query.line,
          machineId: query.machineId,
          OR: [
            { status: WorkOrderStatus.in_progress },
            { startedAt: { gte: windowStart } },
            { completedAt: { gte: windowStart } }
          ]
        }
      })
    ]);

    let goodCount = 0;
    let scrapCount = 0;
    for (const item of productionTotals) {
      if (item.type === ProductionEventType.good_count) {
        goodCount += item._sum.quantity ?? 0;
      } else if (item.type === ProductionEventType.scrap_count) {
        scrapCount += item._sum.quantity ?? 0;
      }
    }

    let downtimeMinutes = 0;
    for (const event of downtimeEvents) {
      const startMs = Math.max(event.startedAt.getTime(), windowStart.getTime());
      const endMs = Math.min((event.endedAt ?? now).getTime(), now.getTime());
      if (endMs > startMs) {
        downtimeMinutes += (endMs - startMs) / 60_000;
      }
    }

    const totalCount = goodCount + scrapCount;
    const totalTarget = targetAggregate._sum.targetQuantity ?? 0;

    const availability = Math.max(0, Math.min(1, (query.windowMinutes - downtimeMinutes) / query.windowMinutes));
    const performance = totalTarget > 0 ? Math.max(0, Math.min(1, totalCount / totalTarget)) : (totalCount > 0 ? 1 : 0);
    const quality = totalCount > 0 ? goodCount / totalCount : 1;
    const oee = availability * performance * quality;

    res.status(200).json({
      line: query.line,
      machineId: query.machineId ?? null,
      windowMinutes: query.windowMinutes,
      capturedAt: now,
      counts: {
        good: goodCount,
        scrap: scrapCount,
        total: totalCount,
        target: totalTarget
      },
      downtime: {
        minutes: Number(downtimeMinutes.toFixed(2)),
        events: downtimeEvents.length
      },
      factors: {
        availability: Number(availability.toFixed(4)),
        performance: Number(performance.toFixed(4)),
        quality: Number(quality.toFixed(4))
      },
      percentages: {
        availability: Number((availability * 100).toFixed(2)),
        performance: Number((performance * 100).toFixed(2)),
        quality: Number((quality * 100).toFixed(2)),
        oee: Number((oee * 100).toFixed(2))
      }
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/quality-checks", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = qualityCheckCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    if (body.machineId) {
      await assertMachineMatchesLine(body.machineId, body.line);
    }

    if (body.workOrderId) {
      const workOrder = await prisma.workOrder.findUnique({
        where: { id: body.workOrderId },
        select: {
          id: true,
          line: true
        }
      });

      if (!workOrder) {
        throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${body.workOrderId} not found`);
      }

      if (workOrder.line !== body.line) {
        throw new AppError(409, "WORK_ORDER_LINE_MISMATCH", `Work order ${body.workOrderId} is assigned to ${workOrder.line}, not ${body.line}`);
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const qualityCheck = await tx.qualityCheck.create({
        data: {
          line: body.line,
          machineId: body.machineId,
          workOrderId: body.workOrderId,
          checkpoint: body.checkpoint.trim(),
          result: body.result,
          measuredValue: body.measuredValue,
          measuredUnit: body.measuredUnit?.trim(),
          note: body.note?.trim(),
          createdByUserId: auth.user.id
        },
        include: {
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.quality_check_logged",
        entityType: "quality_check",
        entityId: qualityCheck.id,
        metadata: {
          line: qualityCheck.line,
          machineId: qualityCheck.machineId,
          result: qualityCheck.result
        }
      });

      return qualityCheck;
    });

    res.status(201).json({
      checkId: created.id,
      line: created.line,
      machineId: created.machineId,
      workOrderId: created.workOrderId,
      checkpoint: created.checkpoint,
      result: created.result,
      measuredValue: created.measuredValue,
      measuredUnit: created.measuredUnit,
      note: created.note,
      checkedAt: created.checkedAt,
      createdAt: created.createdAt,
      createdBy: created.createdBy
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/quality-checks", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = qualityCheckListQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      await assertMachineMatchesLine(query.machineId, query.line);
    }

    const items = await prisma.qualityCheck.findMany({
      where: {
        line: query.line,
        machineId: query.machineId,
        workOrderId: query.workOrderId,
        result: query.result
      },
      orderBy: { checkedAt: "desc" },
      take: query.limit,
      include: {
        createdBy: {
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
        checkId: item.id,
        line: item.line,
        machineId: item.machineId,
        workOrderId: item.workOrderId,
        checkpoint: item.checkpoint,
        result: item.result,
        measuredValue: item.measuredValue,
        measuredUnit: item.measuredUnit,
        note: item.note,
        checkedAt: item.checkedAt,
        createdAt: item.createdAt,
        createdBy: item.createdBy
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/nonconformances", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = nonconformanceCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    if (body.machineId) {
      await assertMachineMatchesLine(body.machineId, body.line);
    }

    if (body.workOrderId) {
      const workOrder = await prisma.workOrder.findUnique({
        where: { id: body.workOrderId },
        select: {
          line: true
        }
      });
      if (!workOrder) {
        throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${body.workOrderId} not found`);
      }
      if (workOrder.line !== body.line) {
        throw new AppError(409, "WORK_ORDER_LINE_MISMATCH", `Work order ${body.workOrderId} is assigned to ${workOrder.line}, not ${body.line}`);
      }
    }

    if (body.lotId) {
      const lot = await prisma.materialLot.findUnique({
        where: { id: body.lotId },
        select: {
          line: true
        }
      });
      if (!lot) {
        throw new AppError(404, "LOT_NOT_FOUND", `Material lot ${body.lotId} not found`);
      }
      if (lot.line !== body.line) {
        throw new AppError(409, "LOT_LINE_MISMATCH", `Lot ${body.lotId} is assigned to ${lot.line}, not ${body.line}`);
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const nonconformance = await tx.nonconformance.create({
        data: {
          line: body.line,
          machineId: body.machineId,
          workOrderId: body.workOrderId,
          lotId: body.lotId,
          category: body.category.trim(),
          severity: body.severity.trim(),
          description: body.description.trim(),
          createdByUserId: auth.user.id
        },
        include: {
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          resolvedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.nonconformance_created",
        entityType: "nonconformance",
        entityId: nonconformance.id,
        metadata: {
          line: nonconformance.line,
          machineId: nonconformance.machineId,
          workOrderId: nonconformance.workOrderId,
          lotId: nonconformance.lotId,
          severity: nonconformance.severity
        }
      });

      return nonconformance;
    });

    res.status(201).json({
      nonconformanceId: created.id,
      line: created.line,
      machineId: created.machineId,
      workOrderId: created.workOrderId,
      lotId: created.lotId,
      category: created.category,
      severity: created.severity,
      status: created.status,
      description: created.description,
      disposition: created.disposition,
      resolvedAt: created.resolvedAt,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      createdBy: created.createdBy,
      resolvedBy: created.resolvedBy
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/nonconformances", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = nonconformanceListQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      await assertMachineMatchesLine(query.machineId, query.line);
    }

    const items = await prisma.nonconformance.findMany({
      where: {
        line: query.line,
        status: query.status,
        machineId: query.machineId,
        workOrderId: query.workOrderId,
        lotId: query.lotId
      },
      orderBy: { createdAt: "desc" },
      take: query.limit,
      include: {
        createdBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        resolvedBy: {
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
        nonconformanceId: item.id,
        line: item.line,
        machineId: item.machineId,
        workOrderId: item.workOrderId,
        lotId: item.lotId,
        category: item.category,
        severity: item.severity,
        status: item.status,
        description: item.description,
        disposition: item.disposition,
        resolvedAt: item.resolvedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        createdBy: item.createdBy,
        resolvedBy: item.resolvedBy
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.patch("/mes/nonconformances/:nonconformanceId/status", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { nonconformanceId } = nonconformanceParamsSchema.parse(req.params);
    const body = nonconformanceStatusBodySchema.parse(req.body);

    const existing = await prisma.nonconformance.findUnique({
      where: { id: nonconformanceId }
    });

    if (!existing) {
      throw new AppError(404, "NONCONFORMANCE_NOT_FOUND", `Nonconformance ${nonconformanceId} not found`);
    }

    assertLineScope(req, existing.line);

    if (!canTransitionStatus(existing.status, body.status, validNonconformanceTransitions)) {
      throw new AppError(409, "INVALID_NONCONFORMANCE_STATUS_TRANSITION", `Cannot transition ${existing.status} -> ${body.status}`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.nonconformance.update({
        where: { id: existing.id },
        data: {
          status: body.status,
          disposition: body.disposition === undefined ? existing.disposition : body.disposition?.trim(),
          resolvedAt:
            body.status === NonconformanceStatus.resolved || body.status === NonconformanceStatus.closed
              ? new Date()
              : existing.resolvedAt,
          resolvedByUserId:
            body.status === NonconformanceStatus.resolved || body.status === NonconformanceStatus.closed
              ? auth.user.id
              : existing.resolvedByUserId
        },
        include: {
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          resolvedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.nonconformance_status_updated",
        entityType: "nonconformance",
        entityId: next.id,
        metadata: {
          fromStatus: existing.status,
          toStatus: next.status,
          disposition: next.disposition
        }
      });

      return next;
    });

    res.status(200).json({
      nonconformanceId: updated.id,
      line: updated.line,
      machineId: updated.machineId,
      workOrderId: updated.workOrderId,
      lotId: updated.lotId,
      category: updated.category,
      severity: updated.severity,
      status: updated.status,
      description: updated.description,
      disposition: updated.disposition,
      resolvedAt: updated.resolvedAt,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      createdBy: updated.createdBy,
      resolvedBy: updated.resolvedBy
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/material-lots", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = materialLotCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    const created = await prisma.$transaction(async (tx) => {
      const lot = await tx.materialLot.create({
        data: {
          line: body.line,
          lotCode: body.lotCode.trim(),
          partNumber: body.partNumber.trim(),
          supplier: body.supplier?.trim(),
          quantityReceived: body.quantityReceived,
          quantityRemaining: body.quantityReceived,
          receivedByUserId: auth.user.id
        },
        include: {
          receivedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.material_lot_received",
        entityType: "material_lot",
        entityId: lot.id,
        metadata: {
          line: lot.line,
          lotCode: lot.lotCode,
          partNumber: lot.partNumber,
          quantityReceived: lot.quantityReceived
        }
      });

      return lot;
    });

    res.status(201).json({
      lotId: created.id,
      line: created.line,
      lotCode: created.lotCode,
      partNumber: created.partNumber,
      supplier: created.supplier,
      quantityReceived: created.quantityReceived,
      quantityRemaining: created.quantityRemaining,
      receivedAt: created.receivedAt,
      createdAt: created.createdAt,
      receivedBy: created.receivedBy
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/material-lots", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = materialLotListQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    const items = await prisma.materialLot.findMany({
      where: {
        line: query.line,
        partNumber: query.partNumber
      },
      orderBy: { receivedAt: "desc" },
      take: query.limit,
      include: {
        receivedBy: {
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
        lotId: item.id,
        line: item.line,
        lotCode: item.lotCode,
        partNumber: item.partNumber,
        supplier: item.supplier,
        quantityReceived: item.quantityReceived,
        quantityRemaining: item.quantityRemaining,
        receivedAt: item.receivedAt,
        createdAt: item.createdAt,
        receivedBy: item.receivedBy
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/work-orders/:workOrderId/lot-consumptions", requirePermission("mes:execute"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { workOrderId } = workOrderParamsSchema.parse(req.params);
    const body = lotConsumptionBodySchema.parse(req.body);

    const [workOrder, lot] = await Promise.all([
      prisma.workOrder.findUnique({
        where: { id: workOrderId },
        select: {
          id: true,
          line: true
        }
      }),
      prisma.materialLot.findUnique({
        where: { id: body.lotId },
        select: {
          id: true,
          line: true,
          quantityRemaining: true
        }
      })
    ]);

    if (!workOrder) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }
    if (!lot) {
      throw new AppError(404, "LOT_NOT_FOUND", `Material lot ${body.lotId} not found`);
    }

    assertLineScope(req, workOrder.line);

    if (lot.line !== workOrder.line) {
      throw new AppError(409, "LOT_LINE_MISMATCH", `Lot ${lot.id} is assigned to ${lot.line}, not ${workOrder.line}`);
    }

    if (lot.quantityRemaining < body.quantity) {
      throw new AppError(409, "LOT_INSUFFICIENT_QUANTITY", `Lot ${lot.id} has only ${lot.quantityRemaining} remaining`);
    }

    const consumed = await prisma.$transaction(async (tx) => {
      const consumption = await tx.lotConsumption.create({
        data: {
          lotId: lot.id,
          workOrderId: workOrder.id,
          quantity: body.quantity,
          actorUserId: auth.user.id,
          consumedAt: body.consumedAt ?? new Date()
        },
        include: {
          lot: {
            select: {
              id: true,
              lotCode: true,
              partNumber: true
            }
          },
          actor: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      });

      await tx.materialLot.update({
        where: { id: lot.id },
        data: {
          quantityRemaining: {
            decrement: body.quantity
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.material_lot_consumed",
        entityType: "work_order",
        entityId: workOrder.id,
        metadata: {
          lotId: lot.id,
          quantity: body.quantity
        }
      });

      return consumption;
    });

    res.status(201).json({
      consumptionId: consumed.id,
      workOrderId: consumed.workOrderId,
      quantity: consumed.quantity,
      consumedAt: consumed.consumedAt,
      lot: consumed.lot,
      actor: consumed.actor
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/work-orders/:workOrderId/genealogy", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const { workOrderId } = workOrderParamsSchema.parse(req.params);

    const workOrder = await prisma.workOrder.findUnique({
      where: { id: workOrderId },
      select: {
        id: true,
        line: true,
        orderCode: true,
        partNumber: true
      }
    });

    if (!workOrder) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }

    assertLineScope(req, workOrder.line);

    const [consumptions, nonconformances] = await Promise.all([
      prisma.lotConsumption.findMany({
        where: {
          workOrderId: workOrder.id
        },
        orderBy: {
          consumedAt: "asc"
        },
        include: {
          lot: {
            select: {
              id: true,
              lotCode: true,
              partNumber: true,
              supplier: true
            }
          },
          actor: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      }),
      prisma.nonconformance.findMany({
        where: {
          OR: [
            { workOrderId: workOrder.id },
            {
              lotId: {
                in: (
                  await prisma.lotConsumption.findMany({
                    where: { workOrderId: workOrder.id },
                    select: { lotId: true }
                  })
                ).map((item) => item.lotId)
              }
            }
          ]
        },
        orderBy: {
          createdAt: "desc"
        },
        include: {
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          }
        }
      })
    ]);

    res.status(200).json({
      workOrder: {
        workOrderId: workOrder.id,
        line: workOrder.line,
        orderCode: workOrder.orderCode,
        partNumber: workOrder.partNumber
      },
      lots: consumptions.map((item) => ({
        consumptionId: item.id,
        quantity: item.quantity,
        consumedAt: item.consumedAt,
        lot: item.lot,
        actor: item.actor
      })),
      nonconformances: nonconformances.map((item) => ({
        nonconformanceId: item.id,
        status: item.status,
        category: item.category,
        severity: item.severity,
        description: item.description,
        lotId: item.lotId,
        createdAt: item.createdAt,
        createdBy: item.createdBy
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/dispatch/board", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = dispatchBoardQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    const items = await prisma.workOrder.findMany({
      where: {
        line: query.line,
        status: query.includeCompleted ? undefined : { notIn: [WorkOrderStatus.completed, WorkOrderStatus.cancelled] }
      },
      orderBy: [
        { status: "asc" },
        { scheduledStartAt: "asc" },
        { createdAt: "desc" }
      ],
      take: query.limit,
      include: {
        machine: {
          select: {
            id: true,
            name: true,
            line: true
          }
        },
        createdBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        startedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        completedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        operations: {
          orderBy: { sequence: "asc" },
          include: {
            assignedUser: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        }
      }
    });

    const summary = items.reduce(
      (acc, item) => {
        if (item.status === WorkOrderStatus.planned) {
          acc.planned += 1;
        } else if (item.status === WorkOrderStatus.in_progress) {
          acc.inProgress += 1;
        } else if (item.status === WorkOrderStatus.completed) {
          acc.completed += 1;
        } else if (item.status === WorkOrderStatus.cancelled) {
          acc.cancelled += 1;
        }
        acc.totalTarget += item.targetQuantity;
        acc.totalProduced += item.producedQuantity;
        return acc;
      },
      {
        planned: 0,
        inProgress: 0,
        completed: 0,
        cancelled: 0,
        totalTarget: 0,
        totalProduced: 0
      }
    );

    res.status(200).json({
      line: query.line,
      summary,
      items: items.map(mapWorkOrder)
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.patch("/mes/dispatch/work-orders/:workOrderId/schedule", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { workOrderId } = workOrderParamsSchema.parse(req.params);
    const body = dispatchScheduleBodySchema.parse(req.body);

    const existing = await prisma.workOrder.findUnique({
      where: { id: workOrderId },
      include: {
        machine: {
          select: {
            id: true,
            name: true,
            line: true
          }
        },
        createdBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        startedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        completedBy: {
          select: {
            id: true,
            displayName: true,
            email: true
          }
        },
        operations: {
          orderBy: { sequence: "asc" },
          include: {
            assignedUser: {
              select: {
                id: true,
                displayName: true,
                email: true
              }
            }
          }
        }
      }
    });

    if (!existing) {
      throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${workOrderId} not found`);
    }

    assertLineScope(req, existing.line);

    const machineId = body.machineId === undefined ? undefined : body.machineId;
    if (machineId) {
      await assertMachineMatchesLine(machineId, existing.line);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.workOrder.update({
        where: { id: existing.id },
        data: {
          machineId,
          scheduledStartAt: body.scheduledStartAt === undefined ? undefined : body.scheduledStartAt
        },
        include: {
          machine: {
            select: {
              id: true,
              name: true,
              line: true
            }
          },
          createdBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          startedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          completedBy: {
            select: {
              id: true,
              displayName: true,
              email: true
            }
          },
          operations: {
            orderBy: { sequence: "asc" },
            include: {
              assignedUser: {
                select: {
                  id: true,
                  displayName: true,
                  email: true
                }
              }
            }
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.dispatch_schedule_updated",
        entityType: "work_order",
        entityId: next.id,
        metadata: {
          machineId: next.machineId,
          scheduledStartAt: next.scheduledStartAt
        }
      });

      return next;
    });

    res.status(200).json(mapWorkOrder(updated));
  } catch (error) {
    next(error);
  }
});

mesRouter.post("/mes/integration-sync", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const body = integrationCreateBodySchema.parse(req.body);
    assertLineScope(req, body.line);

    if (body.workOrderId) {
      const workOrder = await prisma.workOrder.findUnique({
        where: { id: body.workOrderId },
        select: {
          line: true
        }
      });
      if (!workOrder) {
        throw new AppError(404, "WORK_ORDER_NOT_FOUND", `Work order ${body.workOrderId} not found`);
      }
      if (workOrder.line !== body.line) {
        throw new AppError(409, "WORK_ORDER_LINE_MISMATCH", `Work order ${body.workOrderId} is assigned to ${workOrder.line}, not ${body.line}`);
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const job = await tx.integrationSyncJob.create({
        data: {
          line: body.line,
          system: body.system.trim(),
          direction: body.direction.trim(),
          entityType: body.entityType.trim(),
          entityId: body.entityId.trim(),
          workOrderId: body.workOrderId,
          payload: body.payload as Prisma.InputJsonValue | undefined,
          status: IntegrationSyncStatus.queued,
          triggeredByUserId: auth.user.id
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.integration_sync_queued",
        entityType: "integration_sync_job",
        entityId: job.id,
        metadata: {
          line: job.line,
          system: job.system,
          entityType: job.entityType,
          entityId: job.entityId
        }
      });

      return job;
    });

    res.status(201).json({
      jobId: created.id,
      line: created.line,
      system: created.system,
      direction: created.direction,
      status: created.status,
      entityType: created.entityType,
      entityId: created.entityId,
      workOrderId: created.workOrderId,
      payload: created.payload,
      attemptCount: created.attemptCount,
      nextRetryAt: created.nextRetryAt,
      lastError: created.lastError,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/integration-sync", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = integrationListQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    const items = await prisma.integrationSyncJob.findMany({
      where: {
        line: query.line,
        system: query.system,
        status: query.status
      },
      orderBy: { createdAt: "desc" },
      take: query.limit
    });

    res.status(200).json({
      items: items.map((item) => ({
        jobId: item.id,
        line: item.line,
        system: item.system,
        direction: item.direction,
        status: item.status,
        entityType: item.entityType,
        entityId: item.entityId,
        workOrderId: item.workOrderId,
        payload: item.payload,
        attemptCount: item.attemptCount,
        nextRetryAt: item.nextRetryAt,
        lastError: item.lastError,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.get("/mes/integration-sync/reconciliation", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = integrationReconciliationQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    const windowStart = new Date(Date.now() - query.windowMinutes * 60_000);

    const [counts, failedJobs] = await Promise.all([
      prisma.integrationSyncJob.groupBy({
        by: ["status"],
        where: {
          line: query.line,
          system: query.system,
          createdAt: {
            gte: windowStart
          }
        },
        _count: {
          _all: true
        }
      }),
      prisma.integrationSyncJob.findMany({
        where: {
          line: query.line,
          system: query.system,
          status: IntegrationSyncStatus.failed,
          createdAt: {
            gte: windowStart
          }
        },
        orderBy: { updatedAt: "desc" },
        take: 25
      })
    ]);

    const summary = {
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0
    };

    for (const row of counts) {
      summary[row.status] = row._count._all;
    }

    res.status(200).json({
      line: query.line,
      system: query.system ?? null,
      windowMinutes: query.windowMinutes,
      summary,
      failedJobs: failedJobs.map((job) => ({
        jobId: job.id,
        system: job.system,
        direction: job.direction,
        entityType: job.entityType,
        entityId: job.entityId,
        status: job.status,
        attemptCount: job.attemptCount,
        nextRetryAt: job.nextRetryAt,
        lastError: job.lastError,
        updatedAt: job.updatedAt
      }))
    });
  } catch (error) {
    next(error);
  }
});

mesRouter.patch("/mes/integration-sync/:jobId/retry", requirePermission("mes:manage"), async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { jobId } = integrationJobParamsSchema.parse(req.params);

    const existing = await prisma.integrationSyncJob.findUnique({
      where: { id: jobId }
    });

    if (!existing) {
      throw new AppError(404, "INTEGRATION_SYNC_JOB_NOT_FOUND", `Integration sync job ${jobId} not found`);
    }

    assertLineScope(req, existing.line);

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.integrationSyncJob.update({
        where: { id: existing.id },
        data: {
          status: IntegrationSyncStatus.queued,
          attemptCount: {
            increment: 1
          },
          nextRetryAt: null,
          lastError: null,
          triggeredByUserId: auth.user.id
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "mes.integration_sync_retried",
        entityType: "integration_sync_job",
        entityId: next.id,
        metadata: {
          line: next.line,
          system: next.system,
          attemptCount: next.attemptCount
        }
      });

      return next;
    });

    res.status(200).json({
      jobId: updated.id,
      line: updated.line,
      system: updated.system,
      direction: updated.direction,
      status: updated.status,
      entityType: updated.entityType,
      entityId: updated.entityId,
      workOrderId: updated.workOrderId,
      payload: updated.payload,
      attemptCount: updated.attemptCount,
      nextRetryAt: updated.nextRetryAt,
      lastError: updated.lastError,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt
    });
  } catch (error) {
    next(error);
  }
});
