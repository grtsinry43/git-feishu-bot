import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { ageFrom, getBindings, moreCount } from "./common.js";
import type { QueryResult, QuerySection } from "./types.js";

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export async function getMrQuery(
  openId: string,
  options?: { staleOnly?: boolean }
): Promise<QueryResult> {
  const bindings = getBindings(openId);
  const sections: QuerySection[] = [];
  const errors: string[] = [];
  const staleOnly = options?.staleOnly ?? false;

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        const filtered = staleOnly
          ? prs.filter((pr) => Date.now() - new Date(pr.created_at).getTime() > THREE_DAYS_MS)
          : prs;

        if (filtered.length > 0) {
          sections.push({
            title: staleOnly
              ? `GitHub 滞留 PR (>3天) (${filtered.length})`
              : `GitHub Open PRs (${filtered.length})`,
            items: filtered.slice(0, 10).map((pr) => {
              const isStale = Date.now() - new Date(pr.created_at).getTime() > THREE_DAYS_MS;
              return {
                refLabel: `#${pr.number}`,
                url: pr.html_url,
                title: pr.title,
                meta: ageFrom(pr.created_at),
                warning: isStale ? "⚠️" : undefined,
              };
            }),
            moreCount: moreCount(filtered.length, 10),
          });
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        const filtered = staleOnly
          ? mrs.filter((mr) => Date.now() - new Date(mr.created_at).getTime() > THREE_DAYS_MS)
          : mrs;

        if (filtered.length > 0) {
          sections.push({
            title: staleOnly
              ? `GitLab 滞留 MR (>3天) (${filtered.length})`
              : `GitLab Open MRs (${filtered.length})`,
            items: filtered.slice(0, 10).map((mr) => {
              const isStale = Date.now() - new Date(mr.created_at).getTime() > THREE_DAYS_MS;
              return {
                refLabel: `!${mr.iid}`,
                url: mr.web_url,
                title: mr.title,
                meta: ageFrom(mr.created_at),
                warning: isStale ? "⚠️" : undefined,
              };
            }),
            moreCount: moreCount(filtered.length, 10),
          });
        }
      }
    } catch (err) {
      console.error(`[query:mr] Error fetching for ${binding.gitUsername}:`, err);
      errors.push(`获取 ${binding.gitSource}:${binding.gitUsername} 数据失败`);
    }
  }

  return { sections, errors };
}
