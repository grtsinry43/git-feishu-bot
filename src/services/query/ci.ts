import * as github from "../../fetcher/github.js";
import * as gitlab from "../../fetcher/gitlab.js";
import { ageFrom, getBindings } from "./common.js";
import type { QueryResult, QuerySection } from "./types.js";
import { queryEvents } from "../../store/events.js";

function extractGithubRepo(url: string): string | null {
  const match = url.match(/github\.com\/([^/]+\/[^/]+)/);
  return match?.[1] ?? null;
}

function extractGitlabProject(url: string): string | null {
  const match = url.match(/https?:\/\/[^/]+\/(.+?)\/-(?:\/merge_requests\/\d+|\/issues\/\d+|\/pipelines\/\d+)/);
  return match?.[1] ?? null;
}

function collectRelevantRepos(username: string, source: "github" | "gitlab"): string[] {
  const events = queryEvents({ source, limit: 500 });
  const repos = new Set<string>();

  for (const event of events) {
    const targets = JSON.parse(event.targets) as string[];
    if (event.actorUsername !== username && !targets.includes(username)) continue;
    if (!event.repoName) continue;
    repos.add(event.repoName);
  }

  return [...repos];
}

export async function getCiQuery(openId: string): Promise<QueryResult> {
  const bindings = getBindings(openId);
  const sections: QuerySection[] = [];
  const errors: string[] = [];

  for (const binding of bindings) {
    try {
      if (binding.gitSource === "github" || binding.gitSource === "both") {
        const prs = await github.getMyPRs(binding.gitUsername);
        const repoSet = new Set<string>(collectRelevantRepos(binding.gitUsername, "github"));
        for (const pr of prs) {
          const repo = extractGithubRepo(pr.html_url);
          if (repo) repoSet.add(repo);
        }

        const items = [];
        for (const repo of [...repoSet].slice(0, 5)) {
          const runs = await github.getRecentWorkflowRuns(repo);
          for (const run of runs) {
            if (run.status !== "in_progress" && run.status !== "queued" && run.conclusion !== "failure") {
              continue;
            }
            items.push({
              refLabel: repo,
              url: run.html_url,
              title: `${run.name} #${run.run_number}`,
              meta: `${run.conclusion ?? run.status} · ${ageFrom(run.created_at)}`,
              warning: run.conclusion === "failure" ? "⚠️" : undefined,
            });
            if (items.length >= 10) break;
          }
          if (items.length >= 10) break;
        }

        if (items.length > 0) {
          sections.push({
            title: `GitHub CI (${items.length})`,
            items,
          });
        }
      }

      if (binding.gitSource === "gitlab" || binding.gitSource === "both") {
        const mrs = await gitlab.getMyMRs(binding.gitUsername);
        const repoSet = new Set<string>(collectRelevantRepos(binding.gitUsername, "gitlab"));
        for (const mr of mrs) {
          const repo = extractGitlabProject(mr.web_url);
          if (repo) repoSet.add(repo);
        }

        const items = [];
        for (const project of [...repoSet].slice(0, 5)) {
          const pipelines = await gitlab.getRecentProjectPipelines(project);
          for (const pipeline of pipelines) {
            if (pipeline.status !== "running" && pipeline.status !== "pending" && pipeline.status !== "failed") {
              continue;
            }
            items.push({
              refLabel: project,
              url: pipeline.web_url,
              title: `Pipeline #${pipeline.id}`,
              meta: `${pipeline.status} · ${pipeline.ref} · ${ageFrom(pipeline.updated_at)}`,
              warning: pipeline.status === "failed" ? "⚠️" : undefined,
            });
            if (items.length >= 10) break;
          }
          if (items.length >= 10) break;
        }

        if (items.length > 0) {
          sections.push({
            title: `GitLab CI (${items.length})`,
            items,
          });
        }
      }
    } catch (err) {
      console.error(`[query:ci] Error fetching for ${binding.gitUsername}:`, err);
      errors.push(`获取 ${binding.gitSource}:${binding.gitUsername} CI 数据失败`);
    }
  }

  return { sections, errors };
}
