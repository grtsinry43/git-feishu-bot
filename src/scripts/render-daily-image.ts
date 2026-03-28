import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { renderDailyDigestImage } from "../notify/renderers/daily-image.js";
import type { DailyDigestData } from "../digest/types.js";

const outPath = resolve(process.argv[2] ?? "./tmp/daily-digest-sample.png");

const sample: DailyDigestData = {
  date: "2026/03/27",
  mergedMRs: [
    {
      repo: "platform/git-feishu-bot",
      number: 128,
      title: "Compact digest card and image report",
      url: "https://example.com/mr/128",
      actor: "alice",
    },
  ],
  pendingReviews: [
    {
      repo: "platform/git-feishu-bot",
      number: 130,
      title: "Render daily digest image",
      url: "https://example.com/mr/130",
      waitDays: 2,
    },
    {
      repo: "platform/data-service",
      number: 87,
      title: "Fix pipeline retry bug",
      url: "https://example.com/mr/87",
      waitDays: 4,
    },
  ],
  failedPipelines: [
    {
      repo: "platform/data-service",
      title: "deploy-prod #448",
      url: "https://example.com/pipeline/448",
      actor: "bob",
    },
  ],
  stats: {
    pushes: 25,
    merges: 1,
    reviewRequests: 3,
    approvals: 1,
    comments: 4,
    issueOpened: 0,
    issueAssigned: 0,
    issueClosed: 0,
    mrOpened: 2,
    mrAssigned: 2,
    deploySuccess: 0,
    deployFailed: 0,
    pipelineFailed: 3,
  },
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, renderDailyDigestImage(sample));
console.log(`Wrote ${outPath}`);
