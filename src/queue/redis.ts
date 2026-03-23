import Redis from "ioredis";
import { config } from "../config.js";

let connection: Redis | null = null;

/**
 * Get a shared ioredis instance for general Redis operations.
 */
export function getRedis(): Redis {
  if (!connection) {
    connection = new Redis(config.redis.url, {
      maxRetriesPerRequest: null, // required by BullMQ
    });
    connection.on("error", (err) => {
      console.error("[redis] Connection error:", err.message);
    });
    connection.on("connect", () => {
      console.log("[redis] Connected");
    });
  }
  return connection;
}

/**
 * Create a new ioredis connection for BullMQ (avoids version mismatch issues).
 * BullMQ requires its own connections that it manages independently.
 */
export function createBullMQConnection(): Redis {
  return new Redis(config.redis.url, {
    maxRetriesPerRequest: null,
  });
}

export async function closeRedis(): Promise<void> {
  if (connection) {
    await connection.quit();
    connection = null;
  }
}
