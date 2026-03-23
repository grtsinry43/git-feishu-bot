import { config } from "../config.js";

const GITHUB_API = "https://api.github.com";

async function githubApi<T>(path: string): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      ...(config.github.token
        ? { Authorization: `Bearer ${config.github.token}` }
        : {}),
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${path}`);
  }
  return res.json() as Promise<T>;
}

export interface GitHubPR {
  number: number;
  title: string;
  html_url: string;
  user: { login: string };
  created_at: string;
  updated_at: string;
  draft: boolean;
  labels: { name: string }[];
  requested_reviewers: { login: string }[];
  head: { ref: string };
  base: { ref: string };
}

export interface GitHubIssue {
  number: number;
  title: string;
  html_url: string;
  user: { login: string };
  assignees: { login: string }[];
  labels: { name: string }[];
  created_at: string;
  state: string;
}

export interface GitHubWorkflowRun {
  id: number;
  name: string;
  html_url: string;
  conclusion: string | null;
  status: string;
  run_number: number;
  created_at: string;
  head_branch: string;
  triggering_actor: { login: string };
}

/**
 * Get open PRs for a specific repo.
 */
export async function getOpenPRs(repo: string): Promise<GitHubPR[]> {
  return githubApi<GitHubPR[]>(
    `/repos/${repo}/pulls?state=open&per_page=100&sort=updated&direction=desc`
  );
}

/**
 * Get open PRs across an organization (searches all repos).
 */
export async function getOrgOpenPRs(org: string): Promise<GitHubPR[]> {
  // Use search API to find all open PRs in the org
  const result = await githubApi<{ items: any[] }>(
    `/search/issues?q=org:${org}+type:pr+state:open&per_page=100&sort=updated`
  );
  // Search API returns issue-like objects; fetch full PR data if needed
  return result.items.map((item) => ({
    number: item.number,
    title: item.title,
    html_url: item.html_url,
    user: item.user,
    created_at: item.created_at,
    updated_at: item.updated_at,
    draft: item.draft ?? false,
    labels: item.labels ?? [],
    requested_reviewers: [],
    head: { ref: "" },
    base: { ref: "" },
  }));
}

/**
 * Get PRs where a user is involved (author or reviewer).
 */
export async function getMyPRs(username: string): Promise<GitHubPR[]> {
  const result = await githubApi<{ items: any[] }>(
    `/search/issues?q=type:pr+state:open+involves:${username}&per_page=50&sort=updated`
  );
  return result.items.map((item) => ({
    number: item.number,
    title: item.title,
    html_url: item.html_url,
    user: item.user,
    created_at: item.created_at,
    updated_at: item.updated_at,
    draft: item.draft ?? false,
    labels: item.labels ?? [],
    requested_reviewers: [],
    head: { ref: "" },
    base: { ref: "" },
  }));
}

/**
 * Get issues assigned to a user.
 */
export async function getMyIssues(username: string): Promise<GitHubIssue[]> {
  const result = await githubApi<{ items: GitHubIssue[] }>(
    `/search/issues?q=type:issue+state:open+assignee:${username}&per_page=50&sort=updated`
  );
  return result.items;
}

/**
 * Get recent failed workflow runs for a repo.
 */
export async function getFailedWorkflows(
  repo: string
): Promise<GitHubWorkflowRun[]> {
  const result = await githubApi<{ workflow_runs: GitHubWorkflowRun[] }>(
    `/repos/${repo}/actions/runs?status=failure&per_page=10`
  );
  return result.workflow_runs;
}
