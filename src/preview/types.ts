export type PreviewTargetType =
  | "github_repo"
  | "github_pr"
  | "github_issue"
  | "github_run"
  | "gitlab_repo"
  | "gitlab_mr"
  | "gitlab_issue"
  | "gitlab_pipeline";

export interface LinkPreviewData {
  source: "github" | "gitlab";
  type: PreviewTargetType;
  repo: string;
  title: string;
  url: string;
  status: string;
  number?: number;
  actor?: string;
  updatedAt?: string;
  branch?: string;
  labels?: string[];
  stats?: string[];
}
