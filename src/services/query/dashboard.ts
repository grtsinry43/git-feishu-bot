import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { ageFrom, getBindings, moreCount } from "./common.js";
import type { QueryResult, QuerySection } from "./types.js";

export async function getDashboardQuery(openId: string): Promise<QueryResult> {
  const bindings = getBindings(openId);
  const sections: QuerySection[] = [];
  const errors: string[] = [];

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        if (prs.length > 0) {
          sections.push({
            title: `GitHub Open PRs (${prs.length})`,
            items: prs.slice(0, 5).map((pr) => ({
              refLabel: `#${pr.number}`,
              url: pr.html_url,
              title: pr.title,
              meta: ageFrom(pr.created_at),
            })),
            moreCount: moreCount(prs.length, 5),
          });
        }

        const issues = await github.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `GitHub Open Issues (${issues.length})`,
            items: issues.slice(0, 5).map((issue) => ({
              refLabel: `#${issue.number}`,
              url: issue.html_url,
              title: issue.title,
            })),
            moreCount: moreCount(issues.length, 5),
          });
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        if (mrs.length > 0) {
          sections.push({
            title: `GitLab Open MRs (${mrs.length})`,
            items: mrs.slice(0, 5).map((mr) => ({
              refLabel: `!${mr.iid}`,
              url: mr.web_url,
              title: mr.title,
              meta: ageFrom(mr.created_at),
            })),
            moreCount: moreCount(mrs.length, 5),
          });
        }

        const issues = await gitlab.getMyIssues(binding.gitUsername);
        if (issues.length > 0) {
          sections.push({
            title: `GitLab Open Issues (${issues.length})`,
            items: issues.slice(0, 5).map((issue) => ({
              refLabel: `#${issue.iid}`,
              url: issue.web_url,
              title: issue.title,
            })),
            moreCount: moreCount(issues.length, 5),
          });
        }
      }
    } catch (err) {
      console.error(`[query:dashboard] Error fetching for ${binding.gitUsername}:`, err);
      errors.push(`获取 ${binding.gitSource}:${binding.gitUsername} 数据失败`);
    }
  }

  return { sections, errors };
}
