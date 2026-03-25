import { config } from "../config.js";

const HOOK_EVENTS = {
  deployment_events: true,
  issues_events: true,
  note_events: true,
  merge_requests_events: false, // Handled by System Hook
  pipeline_events: true,
  push_events: false,
};

/**
 * Register a project-level webhook for events not covered by System Hook
 * (issues, notes/comments). System Hook handles merge_request and push.
 */
export async function registerWebhookForProject(projectId: number): Promise<void> {
  const webhookUrl = config.gitlab.projectWebhookUrl;
  if (!webhookUrl) {
    console.warn("[gitlab-setup] GITLAB_PROJECT_WEBHOOK_URL not set, skipping registration");
    return;
  }

  // Check if webhook already exists
  const existing = await gitlabApi<Array<{ url: string; id: number }>>(
    `projects/${projectId}/hooks`
  );
  const existingHook = existing.find((h) => h.url === webhookUrl);
  if (existingHook) {
    await gitlabApi(`projects/${projectId}/hooks/${existingHook.id}`, {
      method: "PUT",
      body: {
        url: webhookUrl,
        token: config.gitlab.webhookSecret,
        ...HOOK_EVENTS,
        enable_ssl_verification: true,
      },
    });
    console.log(`[gitlab-setup] Webhook already exists, updated triggers for project ${projectId}`);
    return;
  }

  await gitlabApi(`projects/${projectId}/hooks`, {
    method: "POST",
    body: {
      url: webhookUrl,
      token: config.gitlab.webhookSecret,
      ...HOOK_EVENTS,
      enable_ssl_verification: true,
    },
  });

  console.log(`[gitlab-setup] Registered webhook for project ${projectId}`);
}

/**
 * Batch-register webhooks for all accessible projects.
 * Run this once during initial setup.
 */
export async function registerWebhookForAllProjects(): Promise<void> {
  console.log("[gitlab-setup] Registering webhooks for all projects...");

  let page = 1;
  let registered = 0;

  while (true) {
    const projects = await gitlabApi<Array<{ id: number; path_with_namespace: string }>>(
      `projects?per_page=100&page=${page}&membership=true`
    );

    if (projects.length === 0) break;

    for (const project of projects) {
      try {
        await registerWebhookForProject(project.id);
        registered++;
      } catch (err) {
        console.error(
          `[gitlab-setup] Failed for ${project.path_with_namespace}:`,
          err
        );
      }
    }

    if (projects.length < 100) break;
    page++;
  }

  console.log(`[gitlab-setup] Done. Registered webhooks for ${registered} projects.`);
}

export async function unregisterWebhookForProject(projectId: number): Promise<void> {
  const webhookUrl = config.gitlab.projectWebhookUrl;
  if (!webhookUrl) {
    console.warn("[gitlab-setup] GITLAB_PROJECT_WEBHOOK_URL not set, skipping uninstall");
    return;
  }

  const existing = await gitlabApi<Array<{ url: string; id: number }>>(
    `projects/${projectId}/hooks`
  );
  const existingHook = existing.find((h) => h.url === webhookUrl);
  if (!existingHook) {
    console.log(`[gitlab-setup] No matching webhook found for project ${projectId}`);
    return;
  }

  await gitlabApi(`projects/${projectId}/hooks/${existingHook.id}`, {
    method: "DELETE",
  });
  console.log(`[gitlab-setup] Removed webhook for project ${projectId}`);
}

export async function unregisterWebhookForAllProjects(): Promise<void> {
  console.log("[gitlab-setup] Uninstalling webhooks for all projects...");

  let page = 1;
  let removed = 0;

  while (true) {
    const projects = await gitlabApi<Array<{ id: number; path_with_namespace: string }>>(
      `projects?per_page=100&page=${page}&membership=true`
    );

    if (projects.length === 0) break;

    for (const project of projects) {
      try {
        await unregisterWebhookForProject(project.id);
        removed++;
      } catch (err) {
        console.error(
          `[gitlab-setup] Uninstall failed for ${project.path_with_namespace}:`,
          err
        );
      }
    }

    if (projects.length < 100) break;
    page++;
  }

  console.log(`[gitlab-setup] Done. Processed uninstall for ${removed} projects.`);
}

async function gitlabApi<T = any>(
  path: string,
  options?: { method?: string; body?: Record<string, any> }
): Promise<T> {
  const url = `${config.gitlab.url}/api/v4/${path}`;
  const res = await fetch(url, {
    method: options?.method ?? "GET",
    headers: {
      "PRIVATE-TOKEN": config.gitlab.token,
      "Content-Type": "application/json",
    },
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
