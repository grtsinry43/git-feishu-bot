export type GitSource = "github" | "gitlab";

export type EventType =
  | "push"
  | "review_requested"
  | "issue_opened"
  | "issue_assigned"
  | "issue_closed"
  | "mention"
  | "mr_assigned"
  | "mr_opened"
  | "mr_merged"
  | "mr_closed"
  | "mr_approved"
  | "mr_commented"
  | "pipeline_failed"
  | "deploy_success"
  | "deploy_failed";

export interface GitEvent {
  id: string;
  source: GitSource;
  eventType: EventType;
  actor: {
    username: string;
    email?: string;
  };
  targets: string[];
  repo: {
    name: string;
    url: string;
  };
  payload: {
    title?: string;
    url: string;
    number?: number;
    sourceBranch?: string;
    targetBranch?: string;
    additions?: number;
    deletions?: number;
    changedFiles?: number;
    labels?: string[];
    commentBody?: string;
    pipelineId?: number;
    failedStage?: string;
    pipelineUrl?: string;
    environment?: string;
    approver?: string;
  };
  timestamp: string;
}

export interface RouteResult {
  feishuOpenId: string;
  event: GitEvent;
}
