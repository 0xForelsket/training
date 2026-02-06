import { Request, Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { createSessionTokens, revokeSession, rotateSessionTokens } from "../services/session-service.js";
import { createAuditEvent } from "../services/audit-service.js";
import { authenticate } from "../middleware/auth.js";
import { requireAuthContext } from "../auth/permissions.js";

const loginBodySchema = z.object({
  email: z.string().email(),
  secret: z.string().min(1)
});

const refreshBodySchema = z.object({
  refreshToken: z.string().min(32)
});

const logoutBodySchema = z
  .object({
    refreshToken: z.string().min(32).optional()
  })
  .optional();

function getRequestMetadata(req: Request): { ipAddress?: string; userAgent?: string } {
  return {
    ipAddress: req.ip ?? "unknown",
    userAgent: req.get("user-agent") ?? undefined
  };
}

export const authRouter = Router();

authRouter.post("/auth/login", async (req, res, next) => {
  try {
    const body = loginBodySchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: body.email },
      include: { scopes: true }
    });

    if (!user || user.authSecret !== body.secret) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials");
    }

    const session = await createSessionTokens(prisma, user, getRequestMetadata(req));

    await createAuditEvent(prisma, {
      actorUserId: user.id,
      action: "auth.login",
      entityType: "user",
      entityId: user.id,
      metadata: {
        sessionId: session.sessionId
      }
    });

    res.status(200).json(session);
  } catch (error) {
    next(error);
  }
});

authRouter.post("/auth/refresh", async (req, res, next) => {
  try {
    const body = refreshBodySchema.parse(req.body);
    const session = await rotateSessionTokens(prisma, body.refreshToken, getRequestMetadata(req));

    await createAuditEvent(prisma, {
      actorUserId: session.user.id,
      action: "auth.refresh",
      entityType: "session",
      entityId: session.sessionId,
      metadata: {}
    });

    res.status(200).json(session);
  } catch (error) {
    next(error);
  }
});

authRouter.get("/auth/me", authenticate, async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    res.status(200).json({
      sessionId: auth.sessionId,
      user: auth.user,
      scopes: auth.scopes
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/auth/logout", authenticate, async (req, res, next) => {
  try {
    const auth = requireAuthContext(req);
    logoutBodySchema.parse(req.body);

    await revokeSession(prisma, auth.sessionId);

    await createAuditEvent(prisma, {
      actorUserId: auth.user.id,
      action: "auth.logout",
      entityType: "session",
      entityId: auth.sessionId,
      metadata: {}
    });

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
