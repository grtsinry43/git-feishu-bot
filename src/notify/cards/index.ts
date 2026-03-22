import type { GitEvent } from "../../types.js";
import { buildReviewRequestCard } from "./review-request.js";
import { buildIssueAssignCard } from "./issue-assign.js";
import { buildMentionCard } from "./mention.js";

export function buildCard(event: GitEvent): Record<string, any> {
  switch (event.eventType) {
    case "review_requested":
      return buildReviewRequestCard(event);
    case "issue_assigned":
      return buildIssueAssignCard(event);
    case "mention":
      return buildMentionCard(event);
    default:
      throw new Error(`Unknown event type: ${event.eventType}`);
  }
}
