import { Worker } from "bullmq";
import { env } from "../config.js";
import { getRedisConnectionOptions } from "../lib/redis-connection.js";

if (env.QUEUE_DRIVER !== "redis") {
  throw new Error("Notification worker requires QUEUE_DRIVER=redis");
}

const connection = getRedisConnectionOptions();

const worker = new Worker(
  "issue-notifications",
  async (job) => {
    // Placeholder processor: in R1 we only verify enqueue + worker pipeline wiring.
    // Downstream channels (email/push/webhook) are added in later stories.
    // eslint-disable-next-line no-console
    console.log("Processing issue notification job", job.id, job.data);
  },
  { connection }
);

worker.on("completed", (job) => {
  // eslint-disable-next-line no-console
  console.log("Issue notification job completed", job.id);
});

worker.on("failed", (job, err) => {
  // eslint-disable-next-line no-console
  console.error("Issue notification job failed", job?.id, err.message);
});

process.on("SIGINT", async () => {
  await worker.close();
  process.exit(0);
});

// eslint-disable-next-line no-console
console.log("Issue notification worker started");
