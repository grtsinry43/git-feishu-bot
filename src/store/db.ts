import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "../config.js";
import * as schema from "./schema.js";

let db: ReturnType<typeof drizzle<typeof schema>>;

export function getDb() {
  if (!db) {
    mkdirSync(dirname(config.database.path), { recursive: true });
    const sqlite = new Database(config.database.path);
    sqlite.pragma("journal_mode = WAL");
    db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: "./migrations" });
  }
  return db;
}
