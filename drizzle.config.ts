import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/store/schema.ts",
  out: "./migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_PATH || "./data/bot.db",
  },
});
