import { nanoid } from "nanoid";
import type { GitEvent, EventType } from "../types.js";

const MENTION_REGEX = /@([\w][\w-]*)/g;

function extractMentions(text: string): string[] {
  const matches = text.matchAll(MENTION_REGEX);
  const usernames = new Set<string>();
  for (const match of matches) {
    usernames.add(match[1]);
  }
  return [...usernames];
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

  // PR review requested
  if (
    eventName === "pull_request" &&
    body.action === "review_requested" &&
    body.requested_reviewer
  ) {
    const pr = body.pull_request;
    return {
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
    };
  }

  // Issue assigned
  if (
    eventName === "issues" &&
    body.action === "assigned" &&
    body.assignee
  ) {
    const issue = body.issue;
    return {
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
    };
  }

  // Mentions in issue comments (non-PR issues only — PR comments handled below)
  if (eventName === "issue_comment" && body.action === "created" && body.comment) {
    const isPr = !!body.issue?.pull_request;
    if (!isPr) {
      const comment = body.comment;
      const mentions = extractMentions(comment.body ?? "");
      const targets = mentions.filter((u) => u !== actor.username);
      if (targets.length === 0) return null;

      const issue = body.issue;
      return {
        id: nanoid(),
        source: "github",
        eventType: "mention",
        actor,
        targets,
        repo,
        payload: {
          title: issue.title,
          url: comment.html_url,
          number: issue.number,
          commentBody: comment.body,
        },
        timestamp: comment.created_at ?? new Date().toISOString(),
      };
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
      return {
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
      };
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

    return {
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
    };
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

    return {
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
    };
  }

  // PR / issue comment → mr_commented (notify MR author)
  if (
    (eventName === "issue_comment" || eventName === "pull_request_review_comment") &&
    body.action === "created" &&
    body.comment
  ) {
    // Only for PRs: issue_comment on a PR has pull_request key
    const pr = body.pull_request ?? body.issue?.pull_request;
    if (!pr) return null;

    const prAuthor =
      (body.pull_request?.user?.login as string | undefined) ??
      (body.issue?.user?.login as string | undefined);
    if (!prAuthor || prAuthor === actor.username) return null;

    const comment = body.comment;
    return {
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
    };
  }

  // Workflow run failed → pipeline_failed
  if (
    eventName === "workflow_run" &&
    body.action === "completed" &&
    body.workflow_run?.conclusion === "failure"
  ) {
    const run = body.workflow_run;
    const triggerActor = run.triggering_actor?.login ?? run.head_commit?.author?.username;
    if (!triggerActor) return null;

    return {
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
    };
  }

  return null;
}

// ─── GitLab ──────────────────────────────────────────────────────────

export function normalizeGitLabEvent(
  objectKind: string,
  body: Record<string, any>
): GitEvent | null {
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

  // MR events
  if (objectKind === "merge_request") {
    const attrs = body.object_attributes;
    const action = attrs?.action as string | undefined;

    // MR reviewer added
    if (action === "update" && body.reviewers) {
      const changes = body.changes;
      if (changes?.reviewers) {
        const previousIds = new Set(
          (changes.reviewers.previous ?? []).map((r: any) => r.username)
        );
        const newReviewers = (changes.reviewers.current ?? [])
          .filter((r: any) => !previousIds.has(r.username))
          .map((r: any) => r.username as string);

        if (newReviewers.length > 0) {
          return {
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
          };
        }
      }
    }

    // MR merged
    if (action === "merge") {
      // Notify assignees who aren't the merger
      const targets: string[] = [];
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username) targets.push(a.username);
      }
      if (targets.length > 0) {
        return {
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
        };
      }
    }

    // MR closed (not merged)
    if (action === "close") {
      const targets: string[] = [];
      for (const a of body.assignees ?? []) {
        if (a.username !== actor.username) targets.push(a.username);
      }
      if (targets.length > 0) {
        return {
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
        };
      }
    }
  }

  // Issue assigned
  if (objectKind === "issue") {
    const attrs = body.object_attributes;
    const action = attrs?.action as string | undefined;

    if (action === "update" && body.changes?.assignees) {
      const previousIds = new Set(
        (body.changes.assignees.previous ?? []).map((a: any) => a.username)
      );
      const newAssignees = (body.changes.assignees.current ?? [])
        .filter((a: any) => !previousIds.has(a.username))
        .map((a: any) => a.username as string);

      if (newAssignees.length > 0) {
        return {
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
        };
      }
    }
  }

  // Note (comment)
  if (objectKind === "note") {
    const attrs = body.object_attributes;
    const noteBody = attrs?.note as string | undefined;
    if (!noteBody) return null;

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
      const mrAuthorUsername = body.merge_request.author?.username as string | undefined;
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

    // Return the first event (mention takes priority); extra events handled by caller
    return events[0] ?? null;
  }

  // Pipeline failed
  if (objectKind === "pipeline") {
    const attrs = body.object_attributes;
    if (attrs?.status === "failed") {
      const triggerUser = body.user?.username as string | undefined;
      if (!triggerUser) return null;

      // Find the failed stage name
      const failedBuild = (body.builds ?? []).find(
        (b: any) => b.status === "failed"
      );

      return {
        id: nanoid(),
        source: "gitlab",
        eventType: "pipeline_failed",
        actor: { username: triggerUser },
        targets: [triggerUser],
        repo,
        payload: {
          title: `Pipeline #${attrs.id}`,
          url: `${repo.url}/-/pipelines/${attrs.id}`,
          pipelineId: attrs.id,
          failedStage: failedBuild?.stage,
          pipelineUrl: `${repo.url}/-/pipelines/${attrs.id}`,
        },
        timestamp: attrs.created_at ?? new Date().toISOString(),
      };
    }
  }

  return null;
}
