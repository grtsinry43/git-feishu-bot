export type GitSource = "github" | "gitlab";

export type EventType =
  | "review_requested"
  | "issue_assigned"
  | "mention"
  | "mr_merged"
  | "mr_closed"
  | "mr_commented"
  | "pipeline_failed";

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
  };
  timestamp: string;
}

export interface RouteResult {
  feishuOpenId: string;
  event: GitEvent;
}
