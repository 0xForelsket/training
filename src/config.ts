import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const defaultQueueDriver = process.env.NODE_ENV === "test" ? "memory" : "redis";

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  QUEUE_DRIVER: z.enum(["redis", "memory"]).default(defaultQueueDriver)
});

export const env = envSchema.parse(process.env);
