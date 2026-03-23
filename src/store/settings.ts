import { eq } from "drizzle-orm";
import { getDb } from "./db.js";
import { botSettings } from "./schema.js";

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db
    .select()
    .from(botSettings)
    .where(eq(botSettings.key, key))
    .get();
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  const existing = getSetting(key);
  if (existing !== null) {
    db.update(botSettings)
      .set({ value, updatedAt: new Date().toISOString() })
      .where(eq(botSettings.key, key))
      .run();
  } else {
    db.insert(botSettings)
      .values({ key, value })
      .run();
  }
}
