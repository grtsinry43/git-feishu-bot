import { eq, and } from "drizzle-orm";
import { getDb } from "./db.js";
import { userMapping } from "./schema.js";
import type { GitSource } from "../types.js";

export function findByGitUsername(username: string, source: GitSource) {
  const db = getDb();
  return db
    .select()
    .from(userMapping)
    .where(
      and(
        eq(userMapping.gitUsername, username),
        eq(userMapping.gitSource, source)
      )
    )
    .get();
}

export function bindUser(params: {
  gitUsername: string;
  gitSource: GitSource | "both";
  feishuOpenId: string;
  feishuName?: string;
  gitEmail?: string;
}) {
  const db = getDb();
  const now = new Date().toISOString();

  // Upsert: try to find existing mapping
  const existing = db
    .select()
    .from(userMapping)
    .where(
      and(
        eq(userMapping.gitUsername, params.gitUsername),
        eq(userMapping.gitSource, params.gitSource)
      )
    )
    .get();

  if (existing) {
    db.update(userMapping)
      .set({
        feishuOpenId: params.feishuOpenId,
        feishuName: params.feishuName ?? existing.feishuName,
        gitEmail: params.gitEmail ?? existing.gitEmail,
        updatedAt: now,
      })
      .where(eq(userMapping.id, existing.id))
      .run();
    return { ...existing, feishuOpenId: params.feishuOpenId, updatedAt: now };
  }

  return db
    .insert(userMapping)
    .values({
      gitUsername: params.gitUsername,
      gitSource: params.gitSource,
      feishuOpenId: params.feishuOpenId,
      feishuName: params.feishuName,
      gitEmail: params.gitEmail,
    })
    .returning()
    .get();
}

export function unbindUser(gitUsername: string, gitSource: GitSource | "both") {
  const db = getDb();
  return db
    .delete(userMapping)
    .where(
      and(
        eq(userMapping.gitUsername, gitUsername),
        eq(userMapping.gitSource, gitSource)
      )
    )
    .run();
}

export function findByFeishuOpenId(feishuOpenId: string) {
  const db = getDb();
  return db
    .select()
    .from(userMapping)
    .where(eq(userMapping.feishuOpenId, feishuOpenId))
    .all();
}
