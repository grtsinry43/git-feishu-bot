import { config } from "../config.js";

async function gitlabApi<T>(path: string): Promise<T> {
  const base = config.gitlab.url.replace(/\/$/, "");
  const res = await fetch(`${base}/api/v4${path}`, {
    headers: {
      "PRIVATE-TOKEN": config.gitlab.token,
    },
  });
  if (!res.ok) {
    throw new Error(`GitLab API error: ${res.status} ${path}`);
  }
  return res.json() as Promise<T>;
}

export interface GitLabMR {
  iid: number;
  title: string;
  web_url: string;
  author: { username: string };
  assignees: { username: string }[];
  reviewers: { username: string }[];
  source_branch: string;
  target_branch: string;
  created_at: string;
  updated_at: string;
  draft: boolean;
  labels: string[];
}

export interface GitLabIssue {
  iid: number;
  title: string;
  web_url: string;
  author: { username: string };
  assignees: { username: string }[];
  labels: string[];
  created_at: string;
  state: string;
}

export interface GitLabPipeline {
  id: number;
  status: string;
  ref: string;
  web_url: string;
  created_at: string;
  updated_at: string;
  user: { username: string };
}

/**
 * Get all open MRs across accessible projects.
 */
export async function getOpenMRs(): Promise<GitLabMR[]> {
  return gitlabApi<GitLabMR[]>(
    `/merge_requests?state=opened&scope=all&per_page=100&order_by=updated_at`
  );
}

/**
 * Get open MRs for a specific project.
 */
export async function getProjectOpenMRs(projectId: string | number): Promise<GitLabMR[]> {
  return gitlabApi<GitLabMR[]>(
    `/projects/${encodeURIComponent(projectId)}/merge_requests?state=opened&per_page=100`
  );
}

/**
 * Get MRs where a user is author or assignee.
 */
export async function getMyMRs(username: string): Promise<GitLabMR[]> {
  const [authored, assigned, reviewing] = await Promise.all([
    gitlabApi<GitLabMR[]>(
      `/merge_requests?state=opened&scope=all&author_username=${username}&per_page=50`
    ),
    gitlabApi<GitLabMR[]>(
      `/merge_requests?state=opened&scope=all&assignee_username=${username}&per_page=50`
    ),
    gitlabApi<GitLabMR[]>(
      `/merge_requests?state=opened&scope=all&reviewer_username=${username}&per_page=50`
    ),
  ]);

  // Deduplicate by iid
  const seen = new Set<number>();
  const result: GitLabMR[] = [];
  for (const mr of [...authored, ...assigned, ...reviewing]) {
    if (!seen.has(mr.iid)) {
      seen.add(mr.iid);
      result.push(mr);
    }
  }
  return result;
}

/**
 * Get issues assigned to a user.
 */
export async function getMyIssues(username: string): Promise<GitLabIssue[]> {
  return gitlabApi<GitLabIssue[]>(
    `/issues?state=opened&assignee_username=${username}&per_page=50`
  );
}

/**
 * Get recent failed pipelines.
 */
export async function getFailedPipelines(
  projectId: string | number
): Promise<GitLabPipeline[]> {
  return gitlabApi<GitLabPipeline[]>(
    `/projects/${encodeURIComponent(projectId)}/pipelines?status=failed&per_page=10&order_by=updated_at`
  );
}
