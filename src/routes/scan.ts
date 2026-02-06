import { Router } from "express";
import { AssetType, InstructionVersionStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { requirePermission } from "../middleware/rbac.js";
import { assertAssetScope } from "../auth/permissions.js";

const paramsSchema = z.object({
  assetType: z.nativeEnum(AssetType),
  assetId: z.string().min(1)
});

export const scanRouter = Router();

scanRouter.get("/scan/:assetType/:assetId", requirePermission("scan:read"), async (req, res, next) => {
  try {
    const params = paramsSchema.parse(req.params);

    if (params.assetType !== AssetType.machine) {
      throw new AppError(404, "ASSET_NOT_FOUND", `Unsupported asset type ${params.assetType} in thin slice`);
    }

    const machine = await prisma.machine.findUnique({
      where: { id: params.assetId },
      include: {
        instructions: {
          include: {
            versions: {
              where: { status: InstructionVersionStatus.published },
              orderBy: { version: "desc" },
              take: 1
            }
          }
        }
      }
    });

    if (!machine) {
      throw new AppError(404, "ASSET_NOT_FOUND", `Asset ${params.assetType}:${params.assetId} not found`);
    }

    assertAssetScope(req, machine.id, machine.line);

    const instructions = machine.instructions
      .filter((instruction) => instruction.versions.length > 0)
      .map((instruction) => {
        const published = instruction.versions[0];
        return {
          instructionId: instruction.id,
          title: instruction.title,
          version: published.version,
          status: published.status
        };
      });

    res.json({
      asset: {
        type: params.assetType,
        id: machine.id,
        name: machine.name,
        line: machine.line
      },
      instructions,
      quickActions: ["report_issue", "start_checklist"]
    });
  } catch (error) {
    next(error);
  }
});
