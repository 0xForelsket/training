import { Router } from "express";
import { z } from "zod";
import { assertLineScope } from "../auth/permissions.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { requirePermission } from "../middleware/rbac.js";
import { fetchMesKpiSnapshot } from "../services/mes-kpi-adapter.js";

const mesKpiQuerySchema = z.object({
  line: z.string().min(1),
  machineId: z.string().min(1).optional(),
  windowMinutes: z.coerce.number().int().min(5).max(720).default(60)
});

export const mesRouter = Router();

mesRouter.get("/mes/kpis", requirePermission("mes:read"), async (req, res, next) => {
  try {
    const query = mesKpiQuerySchema.parse(req.query);
    assertLineScope(req, query.line);

    if (query.machineId) {
      const machine = await prisma.machine.findUnique({
        where: {
          id: query.machineId
        }
      });

      if (!machine) {
        throw new AppError(404, "MACHINE_NOT_FOUND", `Machine ${query.machineId} not found`);
      }

      if (machine.line !== query.line) {
        throw new AppError(409, "MACHINE_LINE_MISMATCH", `Machine ${query.machineId} is assigned to ${machine.line}, not ${query.line}`);
      }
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
