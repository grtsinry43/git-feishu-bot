import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";

function env(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

const proxyConfig = {
  internalUrl: env("GITLAB_INTERNAL_URL"),
  port: parseInt(env("GITLAB_PROXY_PORT", "8787"), 10),
} as const;

const app = new Hono();

function getInternalGitLabBase(): string {
  return proxyConfig.internalUrl.replace(/\/$/, "");
}

function rewriteLocationHeader(location: string, incomingUrl: URL): string {
  try {
    const parsed = new URL(location);
    parsed.protocol = incomingUrl.protocol;
    parsed.host = incomingUrl.host;
    return parsed.toString();
  } catch {
    return location;
  }
}

function buildUpstreamHeaders(requestHeaders: Headers): Headers {
  const headers = new Headers();

  const allowedHeaders = [
    "accept",
    "content-type",
    "private-token",
    "user-agent",
  ];

  for (const header of allowedHeaders) {
    const value = requestHeaders.get(header);
    if (value) {
      headers.set(header, value);
    }
  }

  return headers;
}

function buildResponseHeaders(upstreamHeaders: Headers, incomingUrl: URL): Headers {
  const headers = new Headers();

  const allowedHeaders = [
    "content-type",
    "content-length",
    "location",
    "cache-control",
    "etag",
  ];

  for (const header of allowedHeaders) {
    const value = upstreamHeaders.get(header);
    if (value) {
      headers.set(
        header,
        header === "location" ? rewriteLocationHeader(value, incomingUrl) : value
      );
    }
  }

  return headers;
}

app.get("/health", (c) => {
  return c.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    upstream: proxyConfig.internalUrl,
  });
});

app.all("/api/v4/*", async (c) => {
  const incomingUrl = new URL(c.req.url);
  const upstreamUrl = `${getInternalGitLabBase()}${incomingUrl.pathname}${incomingUrl.search}`;
  const method = c.req.method;

  console.log(
    `[GitLab Proxy] 转发请求：method=${method} upstream=${upstreamUrl}`
  );

  try {
    const upstream = await fetch(upstreamUrl, {
      method,
      headers: buildUpstreamHeaders(c.req.raw.headers),
      body: method === "GET" || method === "HEAD"
        ? undefined
        : await c.req.arrayBuffer(),
      redirect: "manual",
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      console.warn(
        `[GitLab Proxy] 上游返回重定向：status=${upstream.status} location=${upstream.headers.get("location") ?? "-"}`
      );
    } else {
      console.log(
        `[GitLab Proxy] 上游响应：status=${upstream.status} method=${method} upstream=${upstreamUrl}`
      );
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: buildResponseHeaders(upstream.headers, incomingUrl),
    });
  } catch (err) {
    console.error(
      `[GitLab Proxy] 请求上游失败：method=${method} upstream=${upstreamUrl}`,
      err
    );
    return c.json(
      {
        error: "Upstream request failed",
        message: err instanceof Error ? err.message : String(err),
      },
      502
    );
  }
});

app.all("*", (c) => {
  return c.json({ error: "Not found" }, 404);
});

console.log(
  `[GitLab Proxy] 启动中：port=${proxyConfig.port} upstream=${proxyConfig.internalUrl}`
);

serve({
  fetch: app.fetch,
  port: proxyConfig.port,
});

console.log(
  `[GitLab Proxy] 已启动：http://localhost:${proxyConfig.port}`
);
