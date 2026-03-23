import { sqliteTable, text, integer, uniqueIndex } from "drizzle-orm/sqlite-core";

export const userMapping = sqliteTable(
  "user_mapping",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    gitUsername: text("git_username").notNull(),
    gitEmail: text("git_email"),
    gitSource: text("git_source", { enum: ["github", "gitlab", "both"] }).notNull(),
    feishuOpenId: text("feishu_openid").notNull(),
    feishuName: text("feishu_name"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    updatedAt: text("updated_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (table) => [
    uniqueIndex("idx_git_user_source").on(table.gitUsername, table.gitSource),
  ]
);

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  source: text("source", { enum: ["github", "gitlab"] }).notNull(),
  eventType: text("event_type").notNull(),
  actorUsername: text("actor_username"),
  actorEmail: text("actor_email"),
  targets: text("targets").notNull(), // JSON array
  repoName: text("repo_name"),
  repoUrl: text("repo_url"),
  payload: text("payload").notNull(), // JSON
  timestamp: text("timestamp").notNull(),
  createdAt: text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

export const botSettings = sqliteTable("bot_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

export const admins = sqliteTable("admins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  feishuOpenId: text("feishu_openid").notNull().unique(),
  grantedBy: text("granted_by").notNull(),
  createdAt: text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});

export const silenceRules = sqliteTable("silence_rules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  feishuOpenId: text("feishu_openid").notNull(),
  ruleType: text("rule_type").notNull(),
  ruleValue: text("rule_value").notNull(), // JSON
  expiresAt: text("expires_at"),
  createdAt: text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
});
