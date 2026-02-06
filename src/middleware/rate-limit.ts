import { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";

interface RateLimitEntry {
  count: number;
  resetAtMs: number;
}

export interface RateLimitOptions {
  name: string;
  max: number;
  windowMs: number;
  keyGenerator?: (req: Request) => string;
}

const stores = new Map<string, Map<string, RateLimitEntry>>();

function getStore(name: string): Map<string, RateLimitEntry> {
  const existing = stores.get(name);
  if (existing) {
    return existing;
  }

  const created = new Map<string, RateLimitEntry>();
  stores.set(name, created);
  return created;
}

function cleanupExpiredEntries(store: Map<string, RateLimitEntry>, nowMs: number): void {
  for (const [key, entry] of store.entries()) {
    if (entry.resetAtMs <= nowMs) {
      store.delete(key);
    }
  }
}

export function createRateLimiter(options: RateLimitOptions) {
  const keyGenerator =
    options.keyGenerator ??
    ((req: Request) => {
      const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
      return `${ip}`;
    });

  return (req: Request, res: Response, next: NextFunction): void => {
    const nowMs = Date.now();
    const store = getStore(options.name);

    cleanupExpiredEntries(store, nowMs);

    const key = keyGenerator(req);
    const current = store.get(key);

    if (!current || current.resetAtMs <= nowMs) {
      store.set(key, {
        count: 1,
        resetAtMs: nowMs + options.windowMs
      });
      next();
      return;
    }

    if (current.count >= options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAtMs - nowMs) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      next(
        new AppError(429, "RATE_LIMITED", `${options.name} rate limit exceeded`, {
          retryAfterSeconds
        })
      );
      return;
    }

    current.count += 1;
    store.set(key, current);
    next();
  };
}

export function resetRateLimitStores(): void {
  stores.clear();
}
