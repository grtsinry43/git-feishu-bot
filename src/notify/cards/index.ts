import type { GitEvent } from "../../types.js";
import { buildReviewRequestCard } from "./review-request.js";
import { buildIssueAssignCard } from "./issue-assign.js";
import { buildMentionCard } from "./mention.js";
import { buildMrMergedCard, buildMrClosedCard, buildMrCommentedCard } from "./mr-update.js";
import { buildPipelineFailCard } from "./pipeline-fail.js";

export function buildCard(event: GitEvent): Record<string, any> {
  switch (event.eventType) {
    case "review_requested":
      return buildReviewRequestCard(event);
    case "issue_assigned":
      return buildIssueAssignCard(event);
    case "mention":
      return buildMentionCard(event);
    case "mr_merged":
      return buildMrMergedCard(event);
    case "mr_closed":
      return buildMrClosedCard(event);
    case "mr_commented":
      return buildMrCommentedCard(event);
    case "pipeline_failed":
      return buildPipelineFailCard(event);
    default:
      throw new Error(`Unknown event type: ${event.eventType}`);
  }
}
