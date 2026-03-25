import { nanoid } from "nanoid";
import type { GitEvent, EventType } from "../types.js";
import { config } from "../config.js";
import { gitlabApi } from "../gitlab/api.js";

const MENTION_REGEX = /@([\w][\w-]*)/g;
const gitlabAuthorCache = new Map<string, string | null>();

function logNormalized(source: "github" | "gitlab", reason: string, event: GitEvent | GitEvent[] | null) {
  if (!event) {
    console.log(`[标准化:${source}] ${reason} -> 未生成可路由事件`);
    return;
  }

  const events = Array.isArray(event) ? event : [event];
  const summary = events
    .map((e) => `${e.eventType} targets=[${e.targets.join(",") || "-"}] repo=${e.repo.name} id=${e.id}`)
    .join(" | ");
  console.log(`[标准化:${source}] ${reason} -> ${summary}`);
}

function extractMentions(text: string): string[] {
  const matches = text.matchAll(MENTION_REGEX);
  const usernames = new Set<string>();
  for (const match of matches) {
    usernames.add(match[1]);
  }
  return [...usernames];
}

function inferGitLabDeployStage(body: Record<string, any>): { environment?: string; url?: string } | null {
  const builds = Array.isArray(body.builds) ? body.builds : [];
  const deployBuild = builds.find((build: any) => {
    const stage = String(build.stage ?? "").toLowerCase();
    const name = String(build.name ?? "").toLowerCase();
    return stage.includes("deploy") || name.includes("deploy");
  });

  if (!deployBuild) return null;

  const environment =
    deployBuild.environment?.name ??
    deployBuild.environment ??
    body.environment ??
    body.object_attributes?.ref;
  const url =
    deployBuild.web_url ??
    builds.find((build: any) => build.status === "success" && build.web_url)?.web_url ??
    undefined;

  return { environment, url };
}

function findUsernameById(
  users: Array<Record<string, any> | undefined>,
  userId: number | undefined
): string | undefined {
  if (!userId) return undefined;

  for (const user of users) {
    if (!user) continue;
    if (user.id === userId && typeof user.username === "string") {
      return user.username;
    }
  }

  return undefined;
}

async function resolveGitLabIssueAuthorUsername(body: Record<string, any>): Promise<string | undefined> {
  const direct = body.issue?.author?.username as string | undefined;
  if (direct) return direct;

  const authorId = (body.issue?.author_id ?? body.object_attributes?.author_id) as number | undefined;
  const fromParticipants = findUsernameById(
    [body.user, ...(body.assignees ?? []), body.assignee],
    authorId
  );
  if (fromParticipants) return fromParticipants;

  const projectId = body.project?.id as number | undefined;
  const issueIid = (body.issue?.iid ?? body.object_attributes?.iid) as number | undefined;
  if (!config.gitlab.token || !projectId || !issueIid || !authorId) return undefined;

  const cacheKey = `issue:${projectId}:${issueIid}:${authorId}`;
  if (gitlabAuthorCache.has(cacheKey)) {
    return gitlabAuthorCache.get(cacheKey) ?? undefined;
  }

  try {
    const issue = await gitlabApi<{ author?: { username?: string } }>(
      `/projects/${encodeURIComponent(projectId)}/issues/${issueIid}`
    );
    const username = issue.author?.username ?? null;
    gitlabAuthorCache.set(cacheKey, username);
    return username ?? undefined;
  } catch (err) {
    console.error(`[标准化:gitlab] 通过 API 获取 Issue 作者失败：project=${projectId} iid=${issueIid}`, err);
    gitlabAuthorCache.set(cacheKey, null);
    return undefined;
  }
}

async function resolveGitLabMrAuthorUsername(body: Record<string, any>): Promise<string | undefined> {
  const direct =
    (body.merge_request?.author?.username as string | undefined) ??
    (body.object_attributes?.author?.username as string | undefined);
  if (direct) return direct;

  const authorId = (body.merge_request?.author_id ?? body.object_attributes?.author_id) as number | undefined;
  const fromParticipants = findUsernameById(
    [body.user, ...(body.assignees ?? []), ...(body.reviewers ?? []), body.assignee],
    authorId
  );
  if (fromParticipants) return fromParticipants;

  const projectId = body.project?.id as number | undefined;
  const mrIid = (body.merge_request?.iid ?? body.object_attributes?.iid) as number | undefined;
  if (!config.gitlab.token || !projectId || !mrIid || !authorId) return undefined;

  const cacheKey = `mr:${projectId}:${mrIid}:${authorId}`;
  if (gitlabAuthorCache.has(cacheKey)) {
    return gitlabAuthorCache.get(cacheKey) ?? undefined;
  }

  try {
    const mr = await gitlabApi<{ author?: { username?: string } }>(
      `/projects/${encodeURIComponent(projectId)}/merge_requests/${mrIid}`
    );
    const username = mr.author?.username ?? null;
    gitlabAuthorCache.set(cacheKey, username);
    return username ?? undefined;
  } catch (err) {
    console.error(`[标准化:gitlab] 通过 API 获取 MR 作者失败：project=${projectId} iid=${mrIid}`, err);
    gitlabAuthorCache.set(cacheKey, null);
    return undefined;
  }
}

// ─── GitHub ──────────────────────────────────────────────────────────

export function normalizeGitHubEvent(
  eventName: string,
  body: Record<string, any>
): GitEvent | null {
  const repo = body.repository
    ? {
        name: body.repository.full_name as string,
        url: body.repository.html_url as string,
      }
    : { name: "", url: "" };

  const actor = body.sender
    ? {
        username: body.sender.login as string,
        email: (body.sender.email as string) ?? undefined,
      }
    : { username: "unknown" };

  const finish = (reason: string, event: GitEvent | null): GitEvent | null => {
    logNormalized("github", `${eventName}:${reason}`, event);
    return event;
  };

  if (eventName === "push") {
    const pusher = body.pusher;
    const commits = Array.isArray(body.commits) ? body.commits : [];
    return finish("push", {
      id: nanoid(),
      source: "github",
      eventType: "push",
      actor: { username: pusher?.name ?? actor.username, email: pusher?.email ?? actor.email },
      targets: [],
      repo,
      payload: {
        title: `${commits.length} commit(s) pushed`,
        url: body.compare as string ?? repo.url,
      },
      timestamp: body.head_commit?.timestamp ?? new Date().toISOString(),
    });
  }

  // PR opened — notify assignees and requested reviewers
  if (
    eventName === "pull_request" &&
    body.action === "opened"
  ) {
    const pr = body.pull_request;
    const targets: string[] = [];
    for (const a of pr.assignees ?? []) {
      if (a.login !== actor.username) targets.push(a.login);
    }
    for (const r of pr.requested_reviewers ?? []) {
      if (r.login !== actor.username && !targets.includes(r.login)) {
        targets.push(r.login);
      }
    }
    if (targets.length > 0) {
      return finish("pull_request.opened", {
        id: nanoid(),
        source: "github",
        eventType: "mr_opened",
        actor,
        targets,
        repo,
        payload: {
          title: pr.title,
          url: pr.html_url,
          number: pr.number,
          sourceBranch: pr.head?.ref,
          targetBranch: pr.base?.ref,
        },
        timestamp: pr.created_at ?? new Date().toISOString(),
      });
    }
  }

  // PR assigned
  if (
    eventName === "pull_request" &&
    body.action === "assigned" &&
    body.assignee
  ) {
    const pr = body.pull_request;
    const assignee = body.assignee.login as string | undefined;
    if (assignee && assignee !== actor.username) {
      return finish("pull_request.assigned", {
        id: nanoid(),
        source: "github",
        eventType: "mr_assigned",
        actor,
        targets: [assignee],
        repo,
        payload: {
          title: pr.title,
          url: pr.html_url,
          number: pr.number,
          sourceBranch: pr.head?.ref,
          targetBranch: pr.base?.ref,
        },
        timestamp: pr.updated_at ?? new Date().toISOString(),
      });
    }
  }

  // PR review requested
  if (
    eventName === "pull_request" &&
    body.action === "review_requested" &&
    body.requested_reviewer
  ) {
    const pr = body.pull_request;
    return finish("pull_request.review_requested", {
      id: nanoid(),
      source: "github",
      eventType: "review_requested",
      actor,
      targets: [body.requested_reviewer.login as string],
      repo,
      payload: {
        title: pr.title,
        url: pr.html_url,
        number: pr.number,
        sourceBranch: pr.head?.ref,
        targetBranch: pr.base?.ref,
        additions: pr.additions,
        deletions: pr.deletions,
        changedFiles: pr.changed_files,
      },
      timestamp: pr.updated_at ?? new Date().toISOString(),
    });
  }

  // Issue assigned
  if (
    eventName === "issues" &&
    body.action === "assigned" &&
    body.assignee
  ) {
    const issue = body.issue;
    return finish("issues.assigned", {
      id: nanoid(),
      source: "github",
      eventType: "issue_assigned",
      actor,
      targets: [body.assignee.login as string],
      repo,
      payload: {
        title: issue.title,
        url: issue.html_url,
        number: issue.number,
        labels: issue.labels?.map((l: any) => l.name) ?? [],
      },
      timestamp: issue.updated_at ?? new Date().toISOString(),
    });
  }

  // Issue opened / reopened — notify assignees
  if (
    eventName === "issues" &&
    (body.action === "opened" || body.action === "reopened")
  ) {
    const issue = body.issue;
    const targets: string[] = (issue.assignees ?? [])
      .map((a: any) => a.login as string)
      .filter((login: string) => login && login !== actor.username);

    if (targets.length > 0) {
      return finish(`issues.${body.action}`, {
        id: nanoid(),
        source: "github",
        eventType: "issue_opened",
        actor,
        targets: Array.from(new Set(targets)),
        repo,
        payload: {
          title: issue.title,
          url: issue.html_url,
          number: issue.number,
          labels: issue.labels?.map((l: any) => l.name) ?? [],
        },
        timestamp:
          issue.updated_at ??
          issue.created_at ??
          new Date().toISOString(),
      });
    }
  }

  // PR review submitted → approved
  if (
    eventName === "pull_request_review" &&
    body.action === "submitted" &&
    body.review?.state === "approved"
  ) {
    const pr = body.pull_request;
    const prAuthor = pr.user?.login as string | undefined;
    if (prAuthor && prAuthor !== actor.username) {
      return finish("pull_request_review.approved", {
        id: nanoid(),
        source: "github",
        eventType: "mr_approved",
        actor,
        targets: [prAuthor],
        repo,
        payload: {
          title: pr.title,
          url: pr.html_url,
          number: pr.number,
          sourceBranch: pr.head?.ref,
          targetBranch: pr.base?.ref,
          approver: actor.username,
        },
        timestamp: body.review.submitted_at ?? new Date().toISOString(),
      });
    }
  }

  // Issue closed — notify assignees
  if (
    eventName === "issues" &&
    body.action === "closed"
  ) {
    const issue = body.issue;
    const targets: string[] = [];
    for (const a of issue.assignees ?? []) {
      if (a.login !== actor.username) targets.push(a.login);
    }
    // Also notify issue author
    const issueAuthor = issue.user?.login as string | undefined;
    if (issueAuthor && issueAuthor !== actor.username && !targets.includes(issueAuthor)) {
      targets.push(issueAuthor);
    }
    if (targets.length > 0) {
      return finish("issues.closed", {
        id: nanoid(),
        source: "github",
        eventType: "issue_closed",
        actor,
        targets,
        repo,
        payload: {
          title: issue.title,
          url: issue.html_url,
          number: issue.number,
          labels: issue.labels?.map((l: any) => l.name) ?? [],
        },
        timestamp: issue.closed_at ?? new Date().toISOString(),
      });
    }
  }

  // Issue comments (non-PR) — mention + notify author
  if (eventName === "issue_comment" && body.action === "created" && body.comment) {
    const isPr = !!body.issue?.pull_request;
    if (!isPr) {
      const comment = body.comment;
      const issue = body.issue;
      const mentions = extractMentions(comment.body ?? "");
      const mentionTargets = mentions.filter((u) => u !== actor.username);

      if (mentionTargets.length > 0) {
        return finish("issue_comment.mention", {
          id: nanoid(),
          source: "github",
          eventType: "mention",
          actor,
          targets: mentionTargets,
          repo,
          payload: {
            title: issue.title,
            url: comment.html_url,
            number: issue.number,
            commentBody: comment.body,
          },
          timestamp: comment.created_at ?? new Date().toISOString(),
        });
      }

      // No mentions — notify issue author
      const issueAuthor = issue.user?.login as string | undefined;
      if (issueAuthor && issueAuthor !== actor.username) {
        return finish("issue_comment.author_notify", {
          id: nanoid(),
          source: "github",
          eventType: "mr_commented",
          actor,
          targets: [issueAuthor],
          repo,
          payload: {
            title: issue.title,
            url: comment.html_url,
            number: issue.number,
            commentBody: comment.body,
          },
          timestamp: comment.created_at ?? new Date().toISOString(),
        });
      }

      return finish("issue_comment.no_targets", null);
    }
    // PR comments fall through to the mr_commented / mention handler below
  }

  // Mentions in PR review comments (non-created actions are ignored)
  if (
    eventName === "pull_request_review_comment" &&
    body.action === "created" &&
    body.comment
  ) {
    const comment = body.comment;
    const mentions = extractMentions(comment.body ?? "");
    const targets = mentions.filter((u) => u !== actor.username);
    if (targets.length > 0) {
      const pr = body.pull_request;
      return finish("pull_request_review_comment.mention", {
        id: nanoid(),
        source: "github",
        eventType: "mention",
        actor,
        targets,
        repo,
        payload: {
          title: pr.title,
          url: comment.html_url,
          number: pr.number,
          commentBody: comment.body,
        },
        timestamp: comment.created_at ?? new Date().toISOString(),
      });
    }
    // No mentions → fall through to mr_commented below
  }

  // PR merged
  if (
    eventName === "pull_request" &&
    body.action === "closed" &&
    body.pull_request?.merged === true
  ) {
    const pr = body.pull_request;
    const creatorUsername = pr.user?.login as string | undefined;
    if (!creatorUsername || creatorUsername === actor.username) return null;

    return finish("pull_request.closed_merged", {
      id: nanoid(),
      source: "github",
      eventType: "mr_merged",
      actor,
      targets: [creatorUsername],
      repo,
      payload: {
        title: pr.title,
        url: pr.html_url,
        number: pr.number,
        sourceBranch: pr.head?.ref,
        targetBranch: pr.base?.ref,
      },
      timestamp: pr.merged_at ?? new Date().toISOString(),
    });
  }

  // PR closed (not merged)
  if (
    eventName === "pull_request" &&
    body.action === "closed" &&
    !body.pull_request?.merged
  ) {
    const pr = body.pull_request;
    const creatorUsername = pr.user?.login as string | undefined;
    if (!creatorUsername || creatorUsername === actor.username) return null;

    return finish("pull_request.closed_unmerged", {
      id: nanoid(),
      source: "github",
      eventType: "mr_closed",
      actor,
      targets: [creatorUsername],
      repo,
      payload: {
        title: pr.title,
        url: pr.html_url,
        number: pr.number,
        sourceBranch: pr.head?.ref,
        targetBranch: pr.base?.ref,
      },
      timestamp: pr.closed_at ?? new Date().toISOString(),
    });
  }

  // PR / issue comment → mr_commented (notify MR author)
  if (
    (eventName === "issue_comment" || eventName === "pull_request_review_comment") &&
    body.action === "created" &&
    body.comment
  ) {
    // Only for PRs: issue_comment on a PR has pull_request key
    const pr = body.pull_request ?? body.issue?.pull_request;
    if (!pr) return finish("comment.non_pr", null);

    const prAuthor =
      (body.pull_request?.user?.login as string | undefined) ??
      (body.issue?.user?.login as string | undefined);
    if (!prAuthor || prAuthor === actor.username) {
      return finish("comment.no_author_target", null);
    }

    const comment = body.comment;
    return finish("comment.pr_author_notify", {
      id: nanoid(),
      source: "github",
      eventType: "mr_commented",
      actor,
      targets: [prAuthor],
      repo,
      payload: {
        title: body.pull_request?.title ?? body.issue?.title,
        url: comment.html_url,
        number: body.pull_request?.number ?? body.issue?.number,
        commentBody: comment.body,
      },
      timestamp: comment.created_at ?? new Date().toISOString(),
    });
  }

  // Deployment status
  if (eventName === "deployment_status") {
    const state = body.deployment_status?.state as string | undefined;
    const deployUser = body.deployment?.creator?.login as string | undefined;
    if (deployUser && (state === "success" || state === "failure")) {
      const env = body.deployment?.environment as string | undefined;
      return finish("deployment_status", {
        id: nanoid(),
        source: "github",
        eventType: state === "success" ? "deploy_success" : "deploy_failed",
        actor: { username: deployUser },
        targets: [deployUser],
        repo,
        payload: {
          title: `${env ?? "unknown"} deployment`,
          url: body.deployment_status?.target_url ?? body.deployment?.url ?? repo.url,
          environment: env,
        },
        timestamp: body.deployment_status?.created_at ?? new Date().toISOString(),
      });
    }
  }

  // Workflow run failed → pipeline_failed
  if (
    eventName === "workflow_run" &&
    body.action === "completed" &&
    body.workflow_run?.conclusion === "failure"
  ) {
    const run = body.workflow_run;
    const triggerActor = run.triggering_actor?.login ?? run.head_commit?.author?.username;
    if (!triggerActor) return finish("workflow_run.no_trigger_actor", null);

    return finish("workflow_run.failed", {
      id: nanoid(),
      source: "github",
      eventType: "pipeline_failed",
      actor: { username: triggerActor },
      targets: [triggerActor],
      repo,
      payload: {
        title: `${run.name} #${run.run_number}`,
        url: run.html_url,
        pipelineId: run.id,
        pipelineUrl: run.html_url,
      },
      timestamp: run.updated_at ?? new Date().toISOString(),
    });
  }

  return finish("unhandled", null);
}

// ─── GitLab ──────────────────────────────────────────────────────────

export async function normalizeGitLabEvent(
  objectKind: string,
  body: Record<string, any>
): Promise<GitEvent | GitEvent[] | null> {
  const project = body.project;
  const repo = project
    ? {
        name: project.path_with_namespace as string,
        url: project.web_url as string,
      }
    : { name: "", url: "" };

  const user = body.user;
  const actor = user
    ? {
        username: user.username as string,
        email: (user.email as string) ?? undefined,
      }
    : { username: "unknown" };

  const finish = (
    reason: string,
    event: GitEvent | GitEvent[] | null
  ): GitEvent | GitEvent[] | null => {
    logNormalized("gitlab", `${objectKind}:${reason}`, event);
    return event;
  };

  // MR events
  if (objectKind === "merge_request") {
    const attrs = body.object_attributes;
    const action = attrs?.action as string | undefined;

    // MR reviewer added
    if (action === "update" && body.changes?.reviewers) {
      const previousIds = new Set(
        (body.changes.reviewers.previous ?? []).map((r: any) => r.username)
      );
      const newReviewers = (body.changes.reviewers.current ?? [])
        .filter((r: any) => !previousIds.has(r.username))
        .map((r: any) => r.username as string);

      if (newReviewers.length > 0) {
        return finish("merge_request.reviewers_added", {
          id: nanoid(),
          source: "gitlab",
          eventType: "review_requested",
          actor,
          targets: newReviewers,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // MR assignee added
    if (action === "update" && body.changes?.assignees) {
      const previousIds = new Set(
        (body.changes.assignees.previous ?? []).map((a: any) => a.username)
      );
      const newAssignees = (body.changes.assignees.current ?? [])
        .filter((a: any) => !previousIds.has(a.username) && a.username !== actor.username)
        .map((a: any) => a.username as string);

      if (newAssignees.length > 0) {
        return finish("merge_request.assignees_added", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_assigned",
          actor,
          targets: newAssignees,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // MR opened — notify assignees and reviewers
    if (action === "open") {
      const targets: string[] = [];
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username) targets.push(a.username);
      }
      for (const r of body.reviewers ?? []) {
        if (r.username !== actor.username && !targets.includes(r.username)) {
          targets.push(r.username);
        }
      }
      if (targets.length > 0) {
        return finish("merge_request.open", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_opened",
          actor,
          targets,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.created_at ?? new Date().toISOString(),
        });
      }
    }

    // MR approved — notify MR author
    if (action === "approved" || action === "approval") {
      const mrAuthor = await resolveGitLabMrAuthorUsername(body);
      // For approval events, the actor IS the approver
      if (mrAuthor && mrAuthor !== actor.username) {
        return finish("merge_request.approved", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_approved",
          actor,
          targets: [mrAuthor],
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
            approver: actor.username,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // MR reopened — notify assignees
    if (action === "reopen") {
      const targets: string[] = [];
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username) targets.push(a.username);
      }
      if (targets.length > 0) {
        return finish("merge_request.reopen", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_opened",
          actor,
          targets,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // MR merged — notify author + assignees
    if (action === "merge") {
      const targets: string[] = [];
      // Notify MR author
      const mrAuthor = await resolveGitLabMrAuthorUsername(body);
      if (mrAuthor && mrAuthor !== actor.username) {
        targets.push(mrAuthor);
      }
      // Notify assignees who aren't the merger or author
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username && !targets.includes(a.username)) {
          targets.push(a.username);
        }
      }
      if (targets.length > 0) {
        return finish("merge_request.merge", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_merged",
          actor,
          targets,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // MR closed (not merged) — notify author + assignees
    if (action === "close") {
      const targets: string[] = [];
      const mrAuthor = await resolveGitLabMrAuthorUsername(body);
      if (mrAuthor && mrAuthor !== actor.username) {
        targets.push(mrAuthor);
      }
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username && !targets.includes(a.username)) {
          targets.push(a.username);
        }
      }
      if (targets.length > 0) {
        return finish("merge_request.close", {
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_closed",
          actor,
          targets,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            sourceBranch: attrs.source_branch,
            targetBranch: attrs.target_branch,
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }
  }

  // Issue events
  if (objectKind === "issue") {
    const attrs = body.object_attributes;
    const action = attrs?.action as string | undefined;

    if (action === "open" || action === "reopen") {
      const targets: string[] = (body.assignees ?? [])
        .map((a: any) => a.username as string)
        .filter((username: string) => username && username !== actor.username);

      if (targets.length > 0) {
        return finish(`issue.${action}`, {
          id: nanoid(),
          source: "gitlab",
          eventType: "issue_opened",
          actor,
          targets: Array.from(new Set(targets)),
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            labels: body.labels?.map((l: any) => l.title) ?? [],
          },
          timestamp:
            attrs.updated_at ??
            attrs.created_at ??
            new Date().toISOString(),
        });
      }
    }

    // Issue assigned
    if (action === "update" && body.changes?.assignees) {
      const previousIds = new Set(
        (body.changes.assignees.previous ?? []).map((a: any) => a.username)
      );
      const newAssignees = (body.changes.assignees.current ?? [])
        .filter((a: any) => !previousIds.has(a.username))
        .map((a: any) => a.username as string);

      if (newAssignees.length > 0) {
        return finish("issue.assignees_added", {
          id: nanoid(),
          source: "gitlab",
          eventType: "issue_assigned",
          actor,
          targets: newAssignees,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            labels: body.labels?.map((l: any) => l.title) ?? [],
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

    // Issue closed — notify assignees
    if (action === "close") {
      const targets: string[] = [];
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username) targets.push(a.username);
      }
      // Also notify author
      const issueAuthor = await resolveGitLabIssueAuthorUsername(body);
      if (issueAuthor && issueAuthor !== actor.username && !targets.includes(issueAuthor)) {
        targets.push(issueAuthor);
      }
      if (targets.length > 0) {
        return finish("issue.close", {
          id: nanoid(),
          source: "gitlab",
          eventType: "issue_closed",
          actor,
          targets,
          repo,
          payload: {
            title: attrs.title,
            url: attrs.url,
            number: attrs.iid,
            labels: body.labels?.map((l: any) => l.title) ?? [],
          },
          timestamp: attrs.updated_at ?? new Date().toISOString(),
        });
      }
    }

  }

  if (objectKind === "push") {
    const commits = Array.isArray(body.commits) ? body.commits : [];
    return finish("push", {
      id: nanoid(),
      source: "gitlab",
      eventType: "push",
      actor,
      targets: [],
      repo,
      payload: {
        title: `${commits.length} commit(s) pushed`,
        url: body.compare as string ?? repo.url,
      },
      timestamp: body.event_created_at ?? new Date().toISOString(),
    });
  }

  // Note (comment) — only handle new comments, not edits
  if (objectKind === "note") {
    const attrs = body.object_attributes;
    const noteAction = attrs?.action as string | undefined;
    if (noteAction && noteAction !== "create") {
      return finish(`note.skip_action_${noteAction}`, null);
    }

    const noteBody = attrs?.note as string | undefined;
    if (!noteBody) return finish("note.empty", null);

    const noteable = attrs.noteable_type as string;
    const events: GitEvent[] = [];

    // Determine parent object
    let title = "";
    let number: number | undefined;
    if (noteable === "MergeRequest" && body.merge_request) {
      title = body.merge_request.title;
      number = body.merge_request.iid;
    } else if (noteable === "Issue" && body.issue) {
      title = body.issue.title;
      number = body.issue.iid;
    } else if (noteable === "Commit" && body.commit) {
      title = body.commit.message?.split("\n")[0] ?? "Commit";
    }

    // 1) mention event (existing logic)
    const mentions = extractMentions(noteBody);
    const mentionTargets = mentions.filter((u) => u !== actor.username);
    if (mentionTargets.length > 0) {
      events.push({
        id: nanoid(),
        source: "gitlab",
        eventType: "mention",
        actor,
        targets: mentionTargets,
        repo,
        payload: {
          title,
          url: attrs.url,
          number,
          commentBody: noteBody,
        },
        timestamp: attrs.created_at ?? new Date().toISOString(),
      });
    }

    // 2) mr_commented — notify MR author (if comment is on a MR)
    if (noteable === "MergeRequest" && body.merge_request) {
      const mrAuthorUsername = await resolveGitLabMrAuthorUsername(body);
      if (
        mrAuthorUsername &&
        mrAuthorUsername !== actor.username &&
        !mentionTargets.includes(mrAuthorUsername) // avoid duplicate with mention
      ) {
        events.push({
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_commented",
          actor,
          targets: [mrAuthorUsername],
          repo,
          payload: {
            title,
            url: attrs.url,
            number,
            commentBody: noteBody,
          },
          timestamp: attrs.created_at ?? new Date().toISOString(),
        });
      }
    }

    // 3) issue_commented — notify Issue author (if comment is on an Issue)
    if (noteable === "Issue" && body.issue) {
      const issueAuthorUsername = await resolveGitLabIssueAuthorUsername(body);
      if (
        issueAuthorUsername &&
        issueAuthorUsername !== actor.username &&
        !mentionTargets.includes(issueAuthorUsername)
      ) {
        events.push({
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_commented",
          actor,
          targets: [issueAuthorUsername],
          repo,
          payload: {
            title,
            url: attrs.url,
            number,
            commentBody: noteBody,
          },
          timestamp: attrs.created_at ?? new Date().toISOString(),
        });
      }
    }

    // 4) Commit comment — notify commit author
    if (noteable === "Commit" && body.commit) {
      const commitAuthor = body.commit.author?.username as string | undefined;
      if (
        commitAuthor &&
        commitAuthor !== actor.username &&
        !mentionTargets.includes(commitAuthor)
      ) {
        events.push({
          id: nanoid(),
          source: "gitlab",
          eventType: "mr_commented",
          actor,
          targets: [commitAuthor],
          repo,
          payload: {
            title,
            url: attrs.url,
            number,
            commentBody: noteBody,
          },
          timestamp: attrs.created_at ?? new Date().toISOString(),
        });
      }
    }

    // Return all events (mention + comment notifications)
    if (events.length === 0) return finish(`note.${noteable}.no_targets`, null);
    if (events.length === 1) return finish(`note.${noteable}.single`, events[0]);
    return finish(`note.${noteable}.multiple`, events);
  }

  // Deployment events
  if (objectKind === "deployment") {
    const status = body.status as string | undefined;
    const deployUser = body.user?.username as string | undefined;
    if (deployUser && (status === "success" || status === "failed")) {
      return finish("deployment", {
        id: nanoid(),
        source: "gitlab",
        eventType: status === "success" ? "deploy_success" : "deploy_failed",
        actor: { username: deployUser },
        targets: [deployUser],
        repo,
        payload: {
          title: `${body.environment ?? "unknown"} deployment`,
          url: body.deployable_url ?? `${repo.url}/-/deployments`,
          environment: body.environment,
        },
        timestamp: body.status_changed_at ?? new Date().toISOString(),
      });
    }
  }

  // Pipeline failed
  if (objectKind === "pipeline") {
    const attrs = body.object_attributes;
    const status = attrs?.status as string | undefined;
    const triggerUser = body.user?.username as string | undefined;
    if (!triggerUser) return finish("pipeline.no_trigger_user", null);

    const pipelineUrl = `${repo.url}/-/pipelines/${attrs.id}`;
    const deployInfo = inferGitLabDeployStage(body);

    if (status === "success" && deployInfo) {
      return finish("pipeline.deploy_success", {
        id: nanoid(),
        source: "gitlab",
        eventType: "deploy_success",
        actor: { username: triggerUser },
        targets: [triggerUser],
        repo,
        payload: {
          title: `${deployInfo.environment ?? attrs.ref ?? "unknown"} deployment`,
          url: deployInfo.url ?? pipelineUrl,
          environment: deployInfo.environment,
          pipelineId: attrs.id,
          pipelineUrl,
        },
        timestamp: attrs.finished_at ?? attrs.updated_at ?? attrs.created_at ?? new Date().toISOString(),
      });
    }

    if (status === "failed") {
      const failedBuild = (body.builds ?? []).find(
        (b: any) => b.status === "failed"
      );

      if (deployInfo && failedBuild) {
        return finish("pipeline.deploy_failed", {
          id: nanoid(),
          source: "gitlab",
          eventType: "deploy_failed",
          actor: { username: triggerUser },
          targets: [triggerUser],
          repo,
          payload: {
            title: `${deployInfo.environment ?? attrs.ref ?? "unknown"} deployment`,
            url: failedBuild.web_url ?? pipelineUrl,
            environment: deployInfo.environment,
            pipelineId: attrs.id,
            failedStage: failedBuild.stage,
            pipelineUrl,
          },
          timestamp: attrs.finished_at ?? attrs.updated_at ?? attrs.created_at ?? new Date().toISOString(),
        });
      }

      return finish("pipeline.failed", {
        id: nanoid(),
        source: "gitlab",
        eventType: "pipeline_failed",
        actor: { username: triggerUser },
        targets: [triggerUser],
        repo,
        payload: {
          title: `Pipeline #${attrs.id}`,
          url: pipelineUrl,
          pipelineId: attrs.id,
          failedStage: failedBuild?.stage,
          pipelineUrl,
        },
        timestamp: attrs.finished_at ?? attrs.updated_at ?? attrs.created_at ?? new Date().toISOString(),
      });
    }
  }

  return finish("unhandled", null);
}
