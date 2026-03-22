import { desc, eq, and } from "drizzle-orm";
import { getDb } from "./db.js";
import { events } from "./schema.js";
import type { GitEvent, GitSource, EventType } from "../types.js";

export function saveEvent(event: GitEvent) {
  const db = getDb();
  return db
    .insert(events)
    .values({
      id: event.id,
      source: event.source,
      eventType: event.eventType,
      actorUsername: event.actor.username,
      actorEmail: event.actor.email,
      targets: JSON.stringify(event.targets),
      repoName: event.repo.name,
      repoUrl: event.repo.url,
      payload: JSON.stringify(event.payload),
      timestamp: event.timestamp,
    })
    .run();
}

export function queryEvents(filters?: {
  source?: GitSource;
  eventType?: EventType;
  limit?: number;
}) {
  const db = getDb();
  const conditions = [];
  if (filters?.source) {
    conditions.push(eq(events.source, filters.source));
  }
  if (filters?.eventType) {
    conditions.push(eq(events.eventType, filters.eventType));
  }

  const query = db
    .select()
    .from(events)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(events.createdAt))
    .limit(filters?.limit ?? 50);

  return query.all();
}
