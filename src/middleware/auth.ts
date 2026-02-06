import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

function parseAuthorizationHeader(header?: string): { userId: string; secret: string } {
  if (!header) {
    throw new AppError(401, "UNAUTHORIZED", "Missing Authorization header");
  }

  const [scheme, token] = header.split(" ");
  if (!scheme || !token || scheme.toLowerCase() !== "bearer") {
    throw new AppError(401, "UNAUTHORIZED", "Authorization header must use Bearer token");
  }

  const separatorIndex = token.indexOf(":");
  if (separatorIndex < 1 || separatorIndex === token.length - 1) {
    throw new AppError(401, "UNAUTHORIZED", "Bearer token must be formatted as <userId>:<secret>");
  }

  return {
    userId: token.slice(0, separatorIndex),
    secret: token.slice(separatorIndex + 1)
  };
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const { userId, secret } = parseAuthorizationHeader(req.header("authorization"));

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { scopes: true }
    });

    if (!user || user.authSecret !== secret) {
      throw new AppError(401, "UNAUTHORIZED", "Invalid credentials");
    }

    req.auth = {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        authSecret: user.authSecret
      },
      scopes: user.scopes.map((scope) => ({
        scopeType: scope.scopeType,
        scopeValue: scope.scopeValue
      }))
    };

    next();
  } catch (error) {
    next(error);
  }
}
