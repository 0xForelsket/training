import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const defaultQueueDriver = process.env.NODE_ENV === "test" ? "memory" : "redis";

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  QUEUE_DRIVER: z.enum(["redis", "memory"]).default(defaultQueueDriver),
  AUTH_JWT_SECRET: z.string().min(32).default("local-dev-only-auth-secret-change-me"),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7)
});

export const env = envSchema.parse(process.env);
