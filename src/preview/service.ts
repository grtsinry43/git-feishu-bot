import { config } from "../config.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";
import { timeAgo } from "../notify/cards/utils.js";
import type { LinkPreviewData } from "./types.js";

function trimTrailingSlash(value: string): string {
  return value.replace(/\/$/, "");
}

function parseGithubUrl(rawUrl: string): { repo: string; kind: "repo" | "pull" | "issues" | "runs"; number?: number } | null {
  const url = new URL(rawUrl);
  if (url.hostname !== "github.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repo, kind, numberText] = parts;
  if (!config.github.org || owner !== config.github.org) return null;

  if (kind === "pull" || kind === "issues") {
    const number = Number(numberText);
    if (Number.isInteger(number)) {
      return { repo: `${owner}/${repo}`, kind, number };
    }
    return { repo: `${owner}/${repo}`, kind: "repo" };
  }

  if (kind === "actions" && parts[3] === "runs" && parts[4]) {
    const number = Number(parts[4]);
    if (Number.isInteger(number)) {
      return { repo: `${owner}/${repo}`, kind: "runs", number };
    }
  }

  return { repo: `${owner}/${repo}`, kind: "repo" };
}

function parseGitlabUrl(rawUrl: string): { projectPath: string; kind: "repo" | "merge_requests" | "issues" | "pipelines"; number?: number } | null {
  const base = trimTrailingSlash(config.gitlab.rawUrl);
  const url = new URL(rawUrl);
  if (trimTrailingSlash(`${url.protocol}//${url.host}`) !== base) return null;

  const mrMatch = url.pathname.match(/^\/(.+?)\/-\/merge_requests\/(\d+)$/);
  if (mrMatch) {
    return {
      projectPath: mrMatch[1],
      kind: "merge_requests",
      number: Number(mrMatch[2]),
    };
  }

  const issueMatch = url.pathname.match(/^\/(.+?)\/-\/issues\/(\d+)$/);
  if (issueMatch) {
    return {
      projectPath: issueMatch[1],
      kind: "issues",
      number: Number(issueMatch[2]),
    };
  }

  const pipelineMatch = url.pathname.match(/^\/(.+?)\/-\/pipelines\/(\d+)$/);
  if (pipelineMatch) {
    return {
      projectPath: pipelineMatch[1],
      kind: "pipelines",
      number: Number(pipelineMatch[2]),
    };
  }

  const projectPath = url.pathname
    .replace(/^\/+/, "")
    .replace(/\/-\/.*$/, "")
    .replace(/\/+$/, "");
  if (!projectPath) return null;

  return {
    projectPath,
    kind: "repo",
  };
}

export async function getLinkPreviewData(rawUrl: string): Promise<LinkPreviewData> {
  const githubTarget = parseGithubUrl(rawUrl);
  if (githubTarget) {
    if (githubTarget.kind === "repo") {
      const repo = await github.getRepository(githubTarget.repo);
      return {
        source: "github",
        type: "github_repo",
        repo: repo.full_name,
        title: repo.description ?? repo.full_name,
        url: repo.html_url,
        status: repo.private ? "private" : "public",
        statusTone: "neutral",
        branch: repo.default_branch,
        description: repo.description ?? undefined,
        stats: [
          `Language ${repo.language ?? "unknown"}`,
          `Stars ${repo.stargazers_count}`,
          `Open issues ${repo.open_issues_count}`,
        ],
      };
    }

    if (githubTarget.kind === "pull") {
      const pr = await github.getPullRequest(githubTarget.repo, githubTarget.number!);
      return {
        source: "github",
        type: "github_pr",
        repo: githubTarget.repo,
        title: pr.title,
        url: pr.html_url,
        status: pr.merged ? "merged" : pr.state,
        statusTone: pr.merged ? "success" : pr.state === "open" ? "warn" : "neutral",
        number: pr.number,
        actor: pr.user?.login,
        branch: `${pr.head.ref} → ${pr.base.ref}`,
        stats: [`+${pr.additions}`, `-${pr.deletions}`, `${pr.changed_files} files`],
        updatedAt: timeAgo(pr.updated_at),
      };
    }

    if (githubTarget.kind === "issues") {
      const issue = await github.getIssue(githubTarget.repo, githubTarget.number!);
      return {
        source: "github",
        type: "github_issue",
        repo: githubTarget.repo,
        title: issue.title,
        url: issue.html_url,
        status: issue.state,
        statusTone: issue.state === "open" ? "warn" : "neutral",
        number: issue.number,
        actor: issue.user?.login,
        labels: issue.labels?.map((label) => label.name) ?? [],
      };
    }

    const run = await github.getWorkflowRun(githubTarget.repo, githubTarget.number!);
    return {
      source: "github",
      type: "github_run",
      repo: githubTarget.repo,
      title: `${run.name} #${run.run_number}`,
      url: run.html_url,
      status: run.conclusion ?? run.status,
      statusTone:
        run.conclusion === "failure"
          ? "danger"
          : run.conclusion === "success"
            ? "success"
            : run.status === "in_progress"
              ? "warn"
              : "neutral",
      actor: run.triggering_actor?.login,
      branch: run.head_branch,
      updatedAt: timeAgo(run.created_at),
    };
  }

  const gitlabTarget = parseGitlabUrl(rawUrl);
  if (gitlabTarget) {
    if (gitlabTarget.kind === "repo") {
      const project = await gitlab.getProject(gitlabTarget.projectPath);
      return {
        source: "gitlab",
        type: "gitlab_repo",
        repo: project.path_with_namespace,
        title: project.description ?? project.name,
        url: project.web_url,
        status: project.visibility,
        statusTone: "neutral",
        branch: project.default_branch ?? undefined,
        updatedAt: timeAgo(project.last_activity_at),
        description: project.description ?? undefined,
        stats: [
          `Stars ${project.star_count}`,
          `Open issues ${project.open_issues_count}`,
        ],
      };
    }

    if (gitlabTarget.kind === "merge_requests") {
      const mr = await gitlab.getMergeRequestByIid(gitlabTarget.projectPath, gitlabTarget.number!);
      return {
        source: "gitlab",
        type: "gitlab_mr",
        repo: gitlabTarget.projectPath,
        title: mr.title,
        url: mr.web_url,
        status: mr.state,
        statusTone: mr.state === "merged" ? "success" : mr.state === "opened" ? "warn" : "neutral",
        number: mr.iid,
        actor: mr.author?.username,
        branch: `${mr.source_branch} → ${mr.target_branch}`,
        stats: [`+${mr.additions}`, `-${mr.deletions}`],
        updatedAt: timeAgo(mr.updated_at),
      };
    }

    if (gitlabTarget.kind === "issues") {
      const issue = await gitlab.getIssueByIid(gitlabTarget.projectPath, gitlabTarget.number!);
      return {
        source: "gitlab",
        type: "gitlab_issue",
        repo: gitlabTarget.projectPath,
        title: issue.title,
        url: issue.web_url,
        status: issue.state,
        statusTone: issue.state === "opened" ? "warn" : "neutral",
        number: issue.iid,
        actor: issue.author?.username,
        labels: issue.labels ?? [],
      };
    }

    const pipeline = await gitlab.getPipelineById(gitlabTarget.projectPath, gitlabTarget.number!);
    return {
      source: "gitlab",
      type: "gitlab_pipeline",
      repo: gitlabTarget.projectPath,
      title: `Pipeline #${pipeline.id}`,
      url: pipeline.web_url,
      status: pipeline.status,
      statusTone:
        pipeline.status === "failed"
          ? "danger"
          : pipeline.status === "success"
            ? "success"
            : pipeline.status === "running" || pipeline.status === "pending"
              ? "warn"
              : "neutral",
      actor: pipeline.user?.username,
      branch: pipeline.ref,
      updatedAt: timeAgo(pipeline.updated_at),
    };
  }

  throw new Error("暂不支持该链接，当前仅支持 GitHub 组织链接和原始 GitLab 链接");
}
