import { eq } from "drizzle-orm";
import { getDb } from "./db.js";
import { admins } from "./schema.js";
import { config } from "../config.js";

export function isSuperAdmin(openId: string): boolean {
  return config.adminOpenIds.includes(openId);
}

export function isAdmin(openId: string): boolean {
  if (isSuperAdmin(openId)) return true;
  const db = getDb();
  const row = db
    .select()
    .from(admins)
    .where(eq(admins.feishuOpenId, openId))
    .get();
  return !!row;
}

export function addAdmin(openId: string, grantedBy: string) {
  const db = getDb();
  return db
    .insert(admins)
    .values({ feishuOpenId: openId, grantedBy })
    .onConflictDoNothing()
    .run();
}

export function removeAdmin(openId: string) {
  const db = getDb();
  return db
    .delete(admins)
    .where(eq(admins.feishuOpenId, openId))
    .run();
}

export function listAdmins() {
  const db = getDb();
  return db.select().from(admins).all();
}
