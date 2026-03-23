import { Queue, Worker } from "bullmq";
import type { GitEvent } from "../types.js";
import { getRedis, createBullMQConnection } from "./redis.js";
import { sendCard } from "../notify/client.js";
import { buildCard } from "../notify/cards/index.js";

const QUEUE_NAME = "event-aggregator";
const AGGREGATE_DELAY_MS = 5 * 60 * 1000; // 5 minutes

interface AggregateJob {
  event: GitEvent;
  feishuOpenId: string;
  count: number;
}

let queue: Queue | null = null;
let worker: Worker | null = null;

export function getAggregateQueue(): Queue {
  if (!queue) {
    queue = new Queue(QUEUE_NAME, { connection: createBullMQConnection() as any });
  }
  return queue;
}

/**
 * Enqueue a batchable event. Uses jobId to deduplicate — if the same key
 * already exists in the queue, we increment the counter in Redis instead of
 * adding a new job.
 */
export async function enqueueBatchEvent(
  event: GitEvent,
  feishuOpenId: string
): Promise<void> {
  const q = getAggregateQueue();
  const redis = getRedis();

  // Key: batch-{userId}-{eventType}-{contextId}
  const contextId = event.payload.number ?? event.repo.name;
  const jobId = `batch-${feishuOpenId}-${event.eventType}-${contextId}`;
  const counterKey = `batch-count:${jobId}`;

  // Increment counter
  const count = await redis.incr(counterKey);
  // Set TTL on counter slightly longer than aggregate delay
  await redis.expire(counterKey, Math.ceil(AGGREGATE_DELAY_MS / 1000) + 60);

  if (count === 1) {
    // First event in this window — create the delayed job
    await q.add(
      "aggregate",
      { event, feishuOpenId, count: 1 } satisfies AggregateJob,
      {
        jobId,
        delay: AGGREGATE_DELAY_MS,
        removeOnComplete: true,
        removeOnFail: 100,
      }
    );
    console.log(
      `[aggregator] Created batch job ${jobId} (5min delay)`
    );
  } else {
    console.log(
      `[aggregator] Incremented ${jobId} count to ${count}`
    );
  }
}

export function startAggregateWorker(): Worker {
  if (worker) return worker;

  worker = new Worker<AggregateJob>(
    QUEUE_NAME,
    async (job) => {
      const { event, feishuOpenId } = job.data;
      const redis = getRedis();
      const counterKey = `batch-count:${job.id}`;

      // Read final count and clean up
      const finalCount = parseInt((await redis.get(counterKey)) ?? "1", 10);
      await redis.del(counterKey);

      if (finalCount > 1) {
        // Build aggregated message
        const p = event.payload;
        const summary = buildAggregateText(event, finalCount);
        const card = {
          config: { wide_screen_mode: true },
          header: {
            title: { tag: "plain_text", content: "📦 聚合通知" },
            template: "wathet",
          },
          elements: [
            { tag: "markdown", content: summary },
            {
              tag: "action",
              actions: [
                {
                  tag: "button",
                  text: { tag: "plain_text", content: "查看详情" },
                  url: p.url,
                  type: "primary",
                },
              ],
            },
          ],
        };
        await sendCard(feishuOpenId, card);
      } else {
        // Single event — send normal card
        const card = buildCard(event);
        await sendCard(feishuOpenId, card);
      }

      console.log(
        `[aggregator] Processed batch ${job.id} (${finalCount} events)`
      );
    },
    { connection: createBullMQConnection() as any }
  );

  worker.on("failed", (job, err) => {
    console.error(`[aggregator] Job ${job?.id} failed:`, err.message);
  });

  console.log("[aggregator] Worker started");
  return worker;
}

function buildAggregateText(event: GitEvent, count: number): string {
  const p = event.payload;
  const repo = event.repo.name;
  const number = p.number ? `#${p.number}` : "";

  switch (event.eventType) {
    case "mr_commented":
      return `**${repo}${number}** ${p.title ?? ""}\n收到 **${count}** 条新评论`;
    case "mr_merged":
      return `**${repo}** 有 **${count}** 个 MR 被合并`;
    case "mr_closed":
      return `**${repo}** 有 **${count}** 个 MR 被关闭`;
    default:
      return `**${repo}${number}** 有 **${count}** 条新通知`;
  }
}
