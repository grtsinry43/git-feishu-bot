export interface DailyDigestData {
  date: string;
  mergedMRs: { repo: string; number?: number; title: string; url: string; actor: string }[];
  pendingReviews: { repo: string; number?: number; title: string; url: string; waitDays: number }[];
  failedPipelines: { repo: string; title: string; url: string; actor: string }[];
  stats: {
    pushes: number;
    merges: number;
    reviewRequests: number;
    approvals: number;
    comments: number;
    issueOpened: number;
    issueAssigned: number;
    issueClosed: number;
    mrOpened: number;
    mrAssigned: number;
    deploySuccess: number;
    deployFailed: number;
    pipelineFailed: number;
  };
}

export interface WeeklyDigestData {
  dateRange: string;
  mergedMRs: { repo: string; number?: number; title: string; url: string; actor: string }[];
  stalePendingReviews: { repo: string; number: number; title: string; url: string; waitDays: number }[];
  topContributors: { actor: string; count: number }[];
  activeRepos: { repo: string; count: number }[];
  stats: {
    pushes: number;
    merges: number;
    reviewRequests: number;
    approvals: number;
    comments: number;
    issues: number;
    pipelineFailures: number;
  };
}
