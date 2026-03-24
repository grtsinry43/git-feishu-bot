import { config } from "../config.js";
import { queryEvents } from "../store/events.js";
import { sendGroupCard } from "../notify/client.js";
import { buildDailyDigestCard } from "../notify/cards/daily-digest.js";
import { getSetting } from "../store/settings.js";

type DigestSource = "github" | "gitlab" | "both";

function getDigestSource(): DigestSource {
  const val = getSetting("digest_source");
  if (val === "github" || val === "gitlab") return val;
  return "both";
}

export async function sendDailyDigest(): Promise<void> {
  const chatId = getSetting("digest_chat_id");
  if (!chatId) {
    console.log("[digest] No digest group configured. Use /admin setgroup in a group chat.");
    return;
  }

  console.log("[digest] Generating daily digest...");

  const source = getDigestSource();
  const useGithub = source === "github" || source === "both";
  const useGitlab = source === "gitlab" || source === "both";

  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayMs = yesterday.getTime();

  // Format date for display
  const dateStr = now.toLocaleDateString("zh-CN", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  // Query events from the last 24 hours
  const recentEvents = queryEvents({ limit: 500 });
  const last24h = recentEvents.filter((e) => {
    if (new Date(e.timestamp).getTime() < yesterdayMs) return false;
    if (!useGithub && e.source === "github") return false;
    if (!useGitlab && e.source === "gitlab") return false;
    return true;
  });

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

  // Derive pending reviews from DB events:
  // review_requested events that have no subsequent mr_merged/mr_closed for the same MR
  const allEvents = queryEvents({ limit: 2000 });
  const closedMRs = new Set(
    allEvents
      .filter((e) => e.eventType === "mr_merged" || e.eventType === "mr_closed")
      .map((e) => {
        const p = JSON.parse(e.payload);
        return `${e.repoName}#${p.number}`;
      })
  );

  const pendingMap = new Map<string, { repo: string; number?: number; title: string; url: string; waitDays: number }>();
  for (const e of allEvents) {
    if (e.eventType !== "review_requested") continue;
    if (!useGithub && e.source === "github") continue;
    if (!useGitlab && e.source === "gitlab") continue;
    const p = JSON.parse(e.payload);
    const key = `${e.repoName}#${p.number}`;
    if (closedMRs.has(key)) continue;
    if (pendingMap.has(key)) continue; // keep earliest
    const createdAt = new Date(e.timestamp).getTime();
    const waitDays = Math.floor((Date.now() - createdAt) / (24 * 60 * 60 * 1000));
    pendingMap.set(key, {
      repo: e.repoName ?? "",
      number: p.number,
      title: p.title ?? "",
      url: p.url ?? "",
      waitDays,
    });
  }
  const pendingReviews = [...pendingMap.values()].sort((a, b) => b.waitDays - a.waitDays);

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
