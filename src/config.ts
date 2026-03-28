import "dotenv/config";

function env(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const config = {
  github: {
    webhookSecret: env("GITHUB_WEBHOOK_SECRET"),
    token: env("GITHUB_TOKEN", ""),
    org: env("GITHUB_ORG", ""),
  },
  gitlab: {
    webhookSecret: env("GITLAB_WEBHOOK_SECRET"),
    token: env("GITLAB_TOKEN", ""),
    url: env("GITLAB_URL", "https://gitlab.com"),
    rawUrl: env("GITLAB_RAW_URL", env("GITLAB_URL", "https://gitlab.com")),
    projectWebhookUrl: env("GITLAB_PROJECT_WEBHOOK_URL", ""),
    accessClientId: env("GITLAB_ACCESS_CLIENT_ID", ""),
    accessClientSecret: env("GITLAB_ACCESS_CLIENT_SECRET", ""),
    internalUrl: env("GITLAB_INTERNAL_URL", ""),
    proxyPort: parseInt(env("GITLAB_PROXY_PORT", "8787"), 10),
  },
  feishu: {
    appId: env("FEISHU_APP_ID"),
    appSecret: env("FEISHU_APP_SECRET"),
    encryptKey: env("FEISHU_ENCRYPT_KEY", ""),
    verificationToken: env("FEISHU_VERIFICATION_TOKEN"),
  },
  database: {
    path: env("DATABASE_PATH", "./data/bot.db"),
  },
  redis: {
    url: env("REDIS_URL", "redis://localhost:6379"),
  },
  adminOpenIds: env("ADMIN_OPEN_IDS", "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  timezone: env("TIMEZONE", "Asia/Shanghai"),
  port: parseInt(env("PORT", "3003"), 10),
} as const;
