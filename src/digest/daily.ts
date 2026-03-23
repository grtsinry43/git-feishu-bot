import { config } from "../config.js";
import { queryEvents } from "../store/events.js";
import { sendGroupCard } from "../notify/client.js";
import { buildDailyDigestCard } from "../notify/cards/daily-digest.js";
import { getSetting } from "../store/settings.js";
import * as github from "../fetcher/github.js";
import * as gitlab from "../fetcher/gitlab.js";

export async function sendDailyDigest(): Promise<void> {
  // DB setting takes priority over env var
  const chatId = getSetting("digest_chat_id") ?? config.feishuGroupChatId;
  if (!chatId) {
    console.log("[digest] No digest group configured. Use /admin setgroup in a group chat.");
    return;
  }

  console.log("[digest] Generating daily digest...");

  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayISO = yesterday.toISOString();

  // Format date for display
  const dateStr = now.toLocaleDateString("zh-CN", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  // Query events from the last 24 hours
  const recentEvents = queryEvents({ limit: 500 });
  const last24h = recentEvents.filter((e) => e.timestamp >= yesterdayISO);

  // Categorize events
  const mergedMRs = last24h
    .filter((e) => e.eventType === "mr_merged")
    .map((e) => {
      const payload = JSON.parse(e.payload);
      return {
        repo: e.repoName ?? "",
        number: payload.number,
        title: payload.title ?? "",
        url: payload.url ?? "",
        actor: e.actorUsername ?? "unknown",
      };
    });

  const failedPipelines = last24h
    .filter((e) => e.eventType === "pipeline_failed")
    .map((e) => {
      const payload = JSON.parse(e.payload);
      return {
        repo: e.repoName ?? "",
        title: payload.title ?? "",
        url: payload.pipelineUrl ?? payload.url ?? "",
        actor: e.actorUsername ?? "unknown",
      };
    });

  // Stats
  const stats = {
    pushes: 0,
    merges: last24h.filter((e) => e.eventType === "mr_merged").length,
    reviews: last24h.filter((e) => e.eventType === "review_requested").length,
    comments: last24h.filter(
      (e) => e.eventType === "mr_commented" || e.eventType === "mention"
    ).length,
  };

  // Fetch pending reviews from APIs
  const pendingReviews: {
    repo: string;
    number?: number;
    title: string;
    url: string;
    waitDays: number;
  }[] = [];

  try {
    if (config.github.token) {
      // Try to get org PRs — this requires knowing the org name.
      // For now, we rely on individual user queries via digest.
      // A future improvement could accept GITHUB_ORG env var.
    }
  } catch (err) {
    console.error("[digest] Error fetching GitHub PRs:", err);
  }

  try {
    if (config.gitlab.token) {
      const mrs = await gitlab.getOpenMRs();
      for (const mr of mrs) {
        const createdAt = new Date(mr.created_at).getTime();
        const waitDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));
        pendingReviews.push({
          repo: "",
          number: mr.iid,
          title: mr.title,
          url: mr.web_url,
          waitDays,
        });
      }
    }
  } catch (err) {
    console.error("[digest] Error fetching GitLab MRs:", err);
  }

  // Sort pending reviews by wait days (descending)
  pendingReviews.sort((a, b) => b.waitDays - a.waitDays);

  const card = buildDailyDigestCard({
    date: dateStr,
    mergedMRs,
    pendingReviews,
    failedPipelines,
    stats,
  });

  try {
    await sendGroupCard(chatId, card);
    console.log("[digest] Daily digest sent to group");
  } catch (err) {
    console.error("[digest] Failed to send daily digest:", err);
  }
}
