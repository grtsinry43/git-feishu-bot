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

  // Mentions in issue comments
  if (eventName === "issue_comment" && body.action === "created" && body.comment) {
    const comment = body.comment;
    const mentions = extractMentions(comment.body ?? "");
    // Filter out the actor themselves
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

  // Mentions in PR review comments
  if (
    eventName === "pull_request_review_comment" &&
    body.action === "created" &&
    body.comment
  ) {
    const comment = body.comment;
    const mentions = extractMentions(comment.body ?? "");
    const targets = mentions.filter((u) => u !== actor.username);
    if (targets.length === 0) return null;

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

  // MR reviewer added
  if (objectKind === "merge_request") {
    const attrs = body.object_attributes;
    const action = attrs?.action as string | undefined;

    if (action === "update" && body.reviewers) {
      // Check if reviewers were actually changed by comparing old and new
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

  // Note (comment) with mentions
  if (objectKind === "note") {
    const attrs = body.object_attributes;
    const noteBody = attrs?.note as string | undefined;
    if (!noteBody) return null;

    const mentions = extractMentions(noteBody);
    const targets = mentions.filter((u) => u !== actor.username);
    if (targets.length === 0) return null;

    // Determine the parent object (MR, issue, snippet, commit)
    const noteable = attrs.noteable_type as string;
    let title = "";
    let number: number | undefined;
    if (noteable === "MergeRequest" && body.merge_request) {
      title = body.merge_request.title;
      number = body.merge_request.iid;
    } else if (noteable === "Issue" && body.issue) {
      title = body.issue.title;
      number = body.issue.iid;
    }

    return {
      id: nanoid(),
      source: "gitlab",
      eventType: "mention",
      actor,
      targets,
      repo,
      payload: {
        title,
        url: attrs.url,
        number,
        commentBody: noteBody,
      },
      timestamp: attrs.created_at ?? new Date().toISOString(),
    };
  }

  return null;
}
