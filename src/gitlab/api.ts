import { config } from "../config.js";

const GITLAB_API_TIMEOUT_MS = 15000;

export function getGitLabApiBase(): string {
  return `${config.gitlab.url.replace(/\/$/, "")}/api/v4`;
}

export function getGitLabHeaders(
  extraHeaders?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    "PRIVATE-TOKEN": config.gitlab.token,
    ...extraHeaders,
  };

  if (config.gitlab.accessClientId && config.gitlab.accessClientSecret) {
    headers["CF-Access-Client-Id"] = config.gitlab.accessClientId;
    headers["CF-Access-Client-Secret"] = config.gitlab.accessClientSecret;
  }

  return headers;
}

export async function gitlabApi<T = any>(
  path: string,
  options?: { method?: string; body?: Record<string, any> }
): Promise<T> {
  const url = `${getGitLabApiBase()}${path}`;
  const method = options?.method ?? "GET";
  const usingCfAccess = Boolean(
    config.gitlab.accessClientId && config.gitlab.accessClientSecret
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GITLAB_API_TIMEOUT_MS);

  console.log(
    `[GitLab API] 发起请求：method=${method} path=${path} base=${config.gitlab.url} cfAccess=${usingCfAccess ? "on" : "off"}`
  );

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: getGitLabHeaders({ "Content-Type": "application/json" }),
      body: options?.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === "AbortError") {
      console.error(
        `[GitLab API] 请求超时：method=${method} path=${path} timeoutMs=${GITLAB_API_TIMEOUT_MS}`
      );
      throw new Error(`GitLab API timeout after ${GITLAB_API_TIMEOUT_MS}ms: ${path}`);
    }

    console.error(
      `[GitLab API] 请求失败：method=${method} path=${path} cfAccess=${usingCfAccess ? "on" : "off"}`,
      err
    );
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  if (!res.ok) {
    const text = await res.text();
    if (res.status === 401 || res.status === 403) {
      console.error(
        `[GitLab API] 认证或授权失败：status=${res.status} path=${path} cfAccess=${usingCfAccess ? "on" : "off"} body=${text}`
      );
    } else {
      console.error(
        `[GitLab API] 响应异常：status=${res.status} path=${path} body=${text}`
      );
    }
    throw new Error(`GitLab API ${res.status}: ${text}`);
  }

  console.log(
    `[GitLab API] 请求成功：method=${method} path=${path} status=${res.status}`
  );

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
