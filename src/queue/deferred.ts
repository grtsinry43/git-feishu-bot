import type { GitEvent } from "../types.js";
import { getRedis } from "./redis.js";
import { sendCard } from "../notify/client.js";
import { buildCard } from "../notify/cards/index.js";

const DEFERRED_KEY_PREFIX = "deferred:";

/**
 * Store an event for later delivery (during DND).
 * Uses a Redis sorted set keyed by user, scored by timestamp.
 */
export async function deferEvent(
  feishuOpenId: string,
  event: GitEvent
): Promise<void> {
  const redis = getRedis();
  const key = `${DEFERRED_KEY_PREFIX}${feishuOpenId}`;
  const score = Date.now();
  await redis.zadd(key, score, JSON.stringify(event));
  console.log(`[deferred] Stored event ${event.eventType} for ${feishuOpenId}`);
}

/**
 * Flush all deferred events for a user — send them and clear the set.
 * Called by the cron job when DND period ends.
 */
export async function flushDeferred(feishuOpenId: string): Promise<number> {
  const redis = getRedis();
  const key = `${DEFERRED_KEY_PREFIX}${feishuOpenId}`;

  // Get all deferred events
  const items = await redis.zrangebyscore(key, "-inf", "+inf");
  if (items.length === 0) return 0;

  let sent = 0;
  for (const item of items) {
    try {
      const event = JSON.parse(item) as GitEvent;
      const card = buildCard(event);
      await sendCard(feishuOpenId, card);
      sent++;
    } catch (err) {
      console.error(`[deferred] Failed to send deferred event:`, err);
    }
  }

  // Clear the set
  await redis.del(key);
  console.log(`[deferred] Flushed ${sent}/${items.length} deferred events for ${feishuOpenId}`);
  return sent;
}

/**
 * Get all user IDs that have deferred events.
 */
export async function getDeferredUserIds(): Promise<string[]> {
  const redis = getRedis();
  const keys = await redis.keys(`${DEFERRED_KEY_PREFIX}*`);
  return keys.map((k) => k.slice(DEFERRED_KEY_PREFIX.length));
}
