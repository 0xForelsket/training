import { Router } from "express";
import { InstructionVersionStatus, SignatureMeaning, SignatureMethod } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { sha256 } from "../lib/hash.js";
import { createAuditEvent } from "../services/audit-service.js";
import { requirePermission } from "../middleware/rbac.js";
import { assertLineScope, requireAuthContext } from "../auth/permissions.js";
import { verifySecret } from "../auth/secret.js";
import { env } from "../config.js";
import { signatureReauthRateLimit } from "../middleware/rate-limit-policies.js";

const getParamsSchema = z.object({
  instructionId: z.string().min(1)
});

const signatureBodySchema = z.object({
  method: z.nativeEnum(SignatureMethod),
  credential: z.string().min(1),
  meaning: z.string().min(1),
  deviceId: z.string().min(1)
});

const meaningMap: Record<string, SignatureMeaning> = {
  AUTHOR: SignatureMeaning.AUTHOR,
  REVIEWER: SignatureMeaning.REVIEWER,
  APPROVER: SignatureMeaning.APPROVER,
  COMPLETED_BY: SignatureMeaning.COMPLETED_BY,
  VERIFIED_BY: SignatureMeaning.VERIFIED_BY,
  "Completed By": SignatureMeaning.COMPLETED_BY,
  "Verified By": SignatureMeaning.VERIFIED_BY,
  "Author": SignatureMeaning.AUTHOR,
  "Reviewer": SignatureMeaning.REVIEWER,
  "Approver": SignatureMeaning.APPROVER
};

function normalizeMeaning(input: string): SignatureMeaning {
  const mapped = meaningMap[input];
  if (!mapped) {
    throw new AppError(400, "INVALID_SIGNATURE_MEANING", `Unsupported signature meaning: ${input}`);
  }
  return mapped;
}

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60 * 1000);
}

export const workInstructionRouter = Router();

workInstructionRouter.get("/work-instructions/:instructionId", requirePermission("work_instruction:read"), async (req, res, next) => {
  try {
    const { instructionId } = getParamsSchema.parse(req.params);

    const instruction = await prisma.workInstruction.findUnique({
      where: { id: instructionId },
      include: {
        machine: true,
        versions: {
          where: { status: InstructionVersionStatus.published },
          orderBy: { version: "desc" },
          take: 1
        }
      }
    });

    if (!instruction) {
      throw new AppError(404, "INSTRUCTION_NOT_FOUND", `Instruction ${instructionId} not found`);
    }

    assertLineScope(req, instruction.machine.line);

    const publishedVersion = instruction.versions[0];
    if (!publishedVersion) {
      throw new AppError(409, "NO_PUBLISHED_VERSION", "Instruction has no published version");
    }

    res.json({
      instructionId: instruction.id,
      title: instruction.title,
      machineId: instruction.machineId,
      publishedVersion: {
        version: publishedVersion.version,
        content: publishedVersion.content,
        publishedAt: publishedVersion.publishedAt
      },
      signatureRequirement: {
        required: true,
        meaning: "Completed By"
      }
    });
  } catch (error) {
    next(error);
  }
});

workInstructionRouter.post(
  "/work-instructions/:instructionId/signatures",
  requirePermission("signature:create"),
  signatureReauthRateLimit,
  async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    const { instructionId } = getParamsSchema.parse(req.params);
    const body = signatureBodySchema.parse(req.body);
    const meaning = normalizeMeaning(body.meaning);

    const [currentUser, instruction] = await Promise.all([
      prisma.user.findUnique({
        where: { id: auth.user.id },
        select: {
          authSecret: true,
          signatureFailedAttempts: true,
          signatureLockedUntil: true
        }
      }),
      prisma.workInstruction.findUnique({
        where: { id: instructionId },
        include: {
          machine: true,
          versions: {
            where: { status: InstructionVersionStatus.published },
            orderBy: { version: "desc" },
            take: 1
          }
        }
      })
    ]);

    if (!currentUser) {
      throw new AppError(401, "REAUTH_FAILED", "Signature re-authentication failed");
    }

    if (currentUser.signatureLockedUntil && currentUser.signatureLockedUntil > new Date()) {
      throw new AppError(423, "SIGNATURE_REAUTH_LOCKED", "Signature re-authentication is temporarily locked");
    }

    const credentialsValid = await verifySecret(body.credential, currentUser.authSecret);
    if (!credentialsValid) {
      const nextAttempts = currentUser.signatureFailedAttempts + 1;
      const reachedThreshold = nextAttempts >= env.AUTH_SIGNATURE_MAX_ATTEMPTS;
      const lockedUntil = reachedThreshold ? addMinutes(new Date(), env.AUTH_SIGNATURE_LOCKOUT_MINUTES) : null;

      await prisma.user.update({
        where: { id: auth.user.id },
        data: {
          signatureFailedAttempts: reachedThreshold ? 0 : nextAttempts,
          signatureLockedUntil: lockedUntil
        }
      });

      await createAuditEvent(prisma, {
        actorUserId: auth.user.id,
        action: "signature.reauth_failed",
        entityType: "work_instruction",
        entityId: instructionId,
        metadata: {
          failedAttempts: nextAttempts,
          lockedUntil: lockedUntil?.toISOString() ?? null
        }
      });

      throw new AppError(401, "REAUTH_FAILED", "Signature re-authentication failed");
    }

    if (!instruction) {
      throw new AppError(404, "INSTRUCTION_NOT_FOUND", `Instruction ${instructionId} not found`);
    }

    if (currentUser.signatureFailedAttempts > 0 || currentUser.signatureLockedUntil) {
      await prisma.user.update({
        where: { id: auth.user.id },
        data: {
          signatureFailedAttempts: 0,
          signatureLockedUntil: null
        }
      });
    }

    const publishedVersion = instruction.versions[0];
    if (!publishedVersion) {
      throw new AppError(409, "NO_PUBLISHED_VERSION", "Instruction has no published version");
    }

    assertLineScope(req, instruction.machine.line);

    const contentHash = sha256(JSON.stringify(publishedVersion.content));

    const signature = await prisma.$transaction(async (tx) => {
      const created = await tx.eSignature.create({
        data: {
          userId: auth.user.id,
          documentType: "work_instruction",
          documentId: instruction.id,
          documentVersion: publishedVersion.version,
          meaning,
          method: body.method,
          ipAddress: req.ip ?? "unknown",
          deviceId: body.deviceId,
          contentHash,
          metadata: {
            instructionVersionId: publishedVersion.id,
            line: instruction.machineId
          }
        }
      });

      await createAuditEvent(tx, {
        actorUserId: auth.user.id,
        action: "signature.created",
        entityType: "work_instruction",
        entityId: instruction.id,
        metadata: {
          signatureId: created.id,
          documentVersion: publishedVersion.version,
          meaning: created.meaning
        }
      });

      return created;
    });

    res.status(201).json({
      signatureId: signature.id,
      documentType: signature.documentType,
      documentId: signature.documentId,
      documentVersion: signature.documentVersion,
      meaning: signature.meaning,
      signedAt: signature.signedAt
    });
  } catch (error) {
    next(error);
  }
});
