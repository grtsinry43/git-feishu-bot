import { config } from "../config.js";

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
  const res = await fetch(url, {
    method: options?.method ?? "GET",
    headers: getGitLabHeaders({ "Content-Type": "application/json" }),
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitLab API ${res.status}: ${text}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
