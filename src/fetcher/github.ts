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
  repository_url?: string;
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

export interface GitHubRepoDetail {
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  open_issues_count: number;
  private: boolean;
}

export interface GitHubPullRequestDetail extends GitHubPR {
  state: string;
  merged: boolean;
  draft: boolean;
  changed_files: number;
  additions: number;
  deletions: number;
}

export interface GitHubIssueDetail extends GitHubIssue {
  state: string;
  comments: number;
  pull_request?: { url: string };
}

function extractRepoFromApiUrl(url: string | undefined): string | null {
  if (!url) return null;
  const match = url.match(/\/repos\/([^/]+\/[^/]+)$/);
  return match?.[1] ?? null;
}

/**
 * Get open PRs for a specific repo.
 */
export async function getOpenPRs(repo: string): Promise<GitHubPR[]> {
  return githubApi<GitHubPR[]>(
    `/repos/${repo}/pulls?state=open&per_page=100&sort=updated&direction=desc`
  );
}

export async function getRepository(repo: string): Promise<GitHubRepoDetail> {
  return githubApi<GitHubRepoDetail>(`/repos/${repo}`);
}

export async function getPullRequest(
  repo: string,
  number: number
): Promise<GitHubPullRequestDetail> {
  return githubApi<GitHubPullRequestDetail>(`/repos/${repo}/pulls/${number}`);
}

export async function getIssue(
  repo: string,
  number: number
): Promise<GitHubIssueDetail> {
  return githubApi<GitHubIssueDetail>(`/repos/${repo}/issues/${number}`);
}

export async function getWorkflowRun(
  repo: string,
  runId: number
): Promise<GitHubWorkflowRun> {
  return githubApi<GitHubWorkflowRun>(`/repos/${repo}/actions/runs/${runId}`);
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
    repository_url: item.repository_url,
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
  const baseItems = result.items.map((item) => ({
    number: item.number,
    title: item.title,
    html_url: item.html_url,
    repository_url: item.repository_url,
    user: item.user,
    created_at: item.created_at,
    updated_at: item.updated_at,
    draft: item.draft ?? false,
    labels: item.labels ?? [],
    requested_reviewers: [],
    head: { ref: "" },
    base: { ref: "" },
  }));

  return Promise.all(
    baseItems.map(async (item) => {
      const repo = extractRepoFromApiUrl(item.repository_url);
      if (!repo) return item;

      try {
        const pr = await getPullRequest(repo, item.number);
        return {
          ...item,
          requested_reviewers: pr.requested_reviewers ?? [],
          head: pr.head,
          base: pr.base,
          draft: pr.draft,
        };
      } catch (err) {
        console.error(`[github] Failed to enrich PR ${repo}#${item.number}:`, err);
        return item;
      }
    })
  );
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

export async function getRecentWorkflowRuns(
  repo: string
): Promise<GitHubWorkflowRun[]> {
  const result = await githubApi<{ workflow_runs: GitHubWorkflowRun[] }>(
    `/repos/${repo}/actions/runs?per_page=10`
  );
  return result.workflow_runs;
}
