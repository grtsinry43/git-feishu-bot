import type { GitEvent } from "../../types.js";
import { buildReviewRequestCard } from "./review-request.js";
import { buildIssueOpenedCard, buildIssueAssignCard, buildIssueClosedCard, buildMrAssignCard } from "./issue-assign.js";
import { buildMentionCard } from "./mention.js";
import { buildMrOpenedCard, buildMrMergedCard, buildMrClosedCard, buildMrApprovedCard, buildMrCommentedCard } from "./mr-update.js";
import { buildPipelineFailCard } from "./pipeline-fail.js";
import { buildDeploySuccessCard, buildDeployFailedCard } from "./deploy.js";

export function buildCard(event: GitEvent): Record<string, any> {
  switch (event.eventType) {
    case "review_requested":
      return buildReviewRequestCard(event);
    case "issue_opened":
      return buildIssueOpenedCard(event);
    case "issue_assigned":
      return buildIssueAssignCard(event);
    case "issue_closed":
      return buildIssueClosedCard(event);
    case "mention":
      return buildMentionCard(event);
    case "mr_assigned":
      return buildMrAssignCard(event);
    case "mr_opened":
      return buildMrOpenedCard(event);
    case "mr_merged":
      return buildMrMergedCard(event);
    case "mr_closed":
      return buildMrClosedCard(event);
    case "mr_approved":
      return buildMrApprovedCard(event);
    case "mr_commented":
      return buildMrCommentedCard(event);
    case "pipeline_failed":
      return buildPipelineFailCard(event);
    case "deploy_success":
      return buildDeploySuccessCard(event);
    case "deploy_failed":
      return buildDeployFailedCard(event);
    default:
      throw new Error(`Unknown event type: ${event.eventType}`);
  }
}
