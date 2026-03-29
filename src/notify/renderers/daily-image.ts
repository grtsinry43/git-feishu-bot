import { Resvg } from "@resvg/resvg-js";
import type { DailyDigestData } from "../../digest/types.js";

const WIDTH = 1200;
const PADDING = 56;
const CONTENT_WIDTH = WIDTH - PADDING * 2;
const SECTION_GAP = 36;
const CARD_GAP = 24;
const LIST_LINE_HEIGHT = 40;
const LIST_FONT_SIZE = 22;
const RADIUS = 14;

type Tone = "neutral" | "good" | "warn" | "danger";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function shortRepoName(repo: string): string {
  const parts = repo.split("/");
  return parts.length >= 2 ? parts.slice(-2).join("/") : repo;
}

function estimateTokenWidth(token: string): number {
  let width = 0;
  for (const char of Array.from(token)) {
    if (/\s/.test(char)) width += 8;
    else if (/[\u4e00-\u9fff]/.test(char)) width += 24;
    else if (/[A-Z]/.test(char)) width += 15;
    else if (/[a-z0-9]/.test(char)) width += 14;
    else width += 12;
  }
  return width;
}

function tokenizeLine(text: string): string[] {
  const raw = text.match(/[\u4e00-\u9fff]|[A-Za-z0-9/_#.-]+| · |[^\s]|\s+/g) ?? [];
  return raw.filter(Boolean);
}

function fitText(text: string, maxWidth: number): string {
  const ellipsis = "…";
  if (estimateTokenWidth(text) <= maxWidth) return text;

  const tokens = tokenizeLine(text);
  let current = "";
  for (const token of tokens) {
    const candidate = current + token;
    if (estimateTokenWidth(candidate + ellipsis) > maxWidth) {
      return current.trimEnd() + ellipsis;
    }
    current = candidate;
  }
  return current.trimEnd();
}

function wrapLine(text: string, maxWidth: number, maxLines: number): string[] {
  if (!text) return [""];

  const tokens = tokenizeLine(text);
  const lines: string[] = [];
  let current = "";

  for (const token of tokens) {
    const candidate = current + token;
    if (estimateTokenWidth(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current.trim()) {
      lines.push(current.trim());
      current = /^\s+$/.test(token) ? "" : token.trimStart();
    } else {
      lines.push(fitText(token.trim(), maxWidth));
      current = "";
    }

    if (lines.length === maxLines) {
      return lines.map((line, index) =>
        index === lines.length - 1 ? fitText(line, maxWidth) : line
      );
    }
  }

  if (current.trim()) {
    lines.push(current.trim());
  }

  if (lines.length <= maxLines) return lines;
  return lines.slice(0, maxLines).map((line, index, arr) =>
    index === arr.length - 1 ? fitText(line, maxWidth) : line
  );
}

function tonePalette(tone: Tone) {
  return {
    neutral: { fill: "#ffffff", stroke: "#d5dde8", title: "#133153", accent: "#4b6b92" },
    good: { fill: "#f2fbf6", stroke: "#9fd7ae", title: "#0f6b35", accent: "#31a96c" },
    warn: { fill: "#fff9ed", stroke: "#efc774", title: "#8a5a00", accent: "#cf8d12" },
    danger: { fill: "#fff3f0", stroke: "#f0a99d", title: "#a63a2b", accent: "#e56750" },
  }[tone];
}

function buildMetricCards(data: DailyDigestData, y: number): { svg: string; height: number } {
  const cards = [
    { label: "Push", value: data.stats.pushes, tone: "neutral" as Tone },
    { label: "MR 合并", value: data.stats.merges, tone: "good" as Tone },
    { label: "待审核", value: data.pendingReviews.length, tone: "warn" as Tone },
    { label: "失败流水线", value: data.stats.pipelineFailed, tone: "danger" as Tone },
  ];

  const gap = 20;
  const cardWidth = (CONTENT_WIDTH - gap * 3) / 4;
  const height = 164;
  const svg = cards
    .map((card, index) => {
      const palette = tonePalette(card.tone);
      const x = PADDING + index * (cardWidth + gap);
      return [
        `<g transform="translate(${x}, ${y})">`,
        `<rect x="0" y="0" rx="${RADIUS}" ry="${RADIUS}" width="${cardWidth}" height="${height}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2"/>`,
        `<text x="28" y="48" font-size="24" font-weight="700" fill="${palette.title}">${escapeXml(card.label)}</text>`,
        `<text x="28" y="118" font-size="54" font-weight="800" fill="#0f2747">${card.value}</text>`,
        `</g>`,
      ].join("");
    })
    .join("");

  return { svg, height };
}

function buildStatGrid(data: DailyDigestData, y: number): { svg: string; height: number } {
  const stats = [
    `审核请求 ${data.stats.reviewRequests}`,
    `审核通过 ${data.stats.approvals}`,
    `评论/@ ${data.stats.comments}`,
    `MR 打开 ${data.stats.mrOpened}`,
    `MR 指派 ${data.stats.mrAssigned}`,
    `Issue 打开 ${data.stats.issueOpened}`,
    `Issue 指派 ${data.stats.issueAssigned}`,
    `Issue 关闭 ${data.stats.issueClosed}`,
  ];

  const gapX = 18;
  const gapY = 16;
  const cols = 4;
  const innerPad = 32;
  const cellWidth = (CONTENT_WIDTH - innerPad * 2 - gapX * (cols - 1)) / cols;
  const cellHeight = 64;
  const rows = Math.ceil(stats.length / cols);
  const titleHeight = 56;
  const height = titleHeight + 16 + rows * cellHeight + (rows - 1) * gapY + innerPad;

  const cells = stats
    .map((stat, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = innerPad + col * (cellWidth + gapX);
      const cellY = titleHeight + 16 + row * (cellHeight + gapY);
      return [
        `<rect x="${x}" y="${cellY}" rx="10" ry="10" width="${cellWidth}" height="${cellHeight}" fill="#f5f8fc" stroke="#d9e4ef" stroke-width="1.5" />`,
        `<text x="${x + 20}" y="${cellY + 40}" font-size="24" fill="#314862">${escapeXml(stat)}</text>`,
      ].join("");
    })
    .join("");

  return {
    height,
    svg: [
      `<g transform="translate(${PADDING}, ${y})">`,
      `<rect x="0" y="0" rx="${RADIUS}" ry="${RADIUS}" width="${CONTENT_WIDTH}" height="${height}" fill="#ffffff" stroke="#d5dde8" stroke-width="2" />`,
      `<text x="${innerPad}" y="42" font-size="30" font-weight="700" fill="#133153">关键指标</text>`,
      cells,
      `</g>`,
    ].join(""),
  };
}

function buildOutcomeCharts(data: DailyDigestData, y: number): { svg: string; height: number } {
  const reviewTotal = Math.max(data.stats.reviewRequests, 0);
  const reviewApproved = Math.min(data.stats.approvals, reviewTotal);
  const reviewPending = Math.max(reviewTotal - reviewApproved, 0);

  const deliverySuccess = data.stats.deploySuccess;
  const deliveryFail = data.stats.deployFailed + data.stats.pipelineFailed;
  const deliveryTotal = deliverySuccess + deliveryFail;

  const chartGap = 24;
  const chartWidth = (CONTENT_WIDTH - chartGap) / 2;
  const innerPad = 28;
  const barHeight = 14;
  const barWidth = chartWidth - innerPad * 2;

  // Vertical rhythm (compact)
  const titleY = 38;
  const numberY = 84;
  const subtitleY = 110;
  const barY = 132;
  const legend1Y = 174;
  const legend2Y = 206;
  const height = 236;

  const buildChart = (
    x: number,
    title: string,
    total: number,
    successLabel: string,
    successValue: number,
    failLabel: string,
    failValue: number,
    successColor: string,
    failColor: string
  ) => {
    const successWidth = total > 0 ? (successValue / total) * barWidth : 0;
    const failWidth = total > 0 ? (failValue / total) * barWidth : 0;

    return [
      `<g transform="translate(${x}, 0)">`,
      `<rect x="0" y="0" rx="${RADIUS}" ry="${RADIUS}" width="${chartWidth}" height="${height}" fill="#f9fbfe" stroke="#dde7f1" stroke-width="1.5" />`,
      `<text x="${innerPad}" y="${titleY}" font-size="26" font-weight="700" fill="#133153">${escapeXml(title)}</text>`,
      `<text x="${innerPad}" y="${numberY}" font-size="42" font-weight="800" fill="#0f2747">${total}</text>`,
      `<text x="${innerPad}" y="${subtitleY}" font-size="16" fill="#6a8099">总量</text>`,
      `<rect x="${innerPad}" y="${barY}" rx="7" ry="7" width="${barWidth}" height="${barHeight}" fill="#e7edf5" />`,
      successWidth > 0
        ? `<rect x="${innerPad}" y="${barY}" rx="7" ry="7" width="${successWidth}" height="${barHeight}" fill="${successColor}" />`
        : "",
      failWidth > 0
        ? `<rect x="${innerPad + successWidth}" y="${barY}" rx="7" ry="7" width="${failWidth}" height="${barHeight}" fill="${failColor}" />`
        : "",
      `<circle cx="${innerPad + 4}" cy="${legend1Y}" r="5" fill="${successColor}" />`,
      `<text x="${innerPad + 18}" y="${legend1Y + 6}" font-size="20" fill="#314862">${escapeXml(successLabel)}</text>`,
      `<text x="${chartWidth - innerPad}" y="${legend1Y + 6}" text-anchor="end" font-size="20" font-weight="600" fill="#0f2747">${successValue}</text>`,
      `<circle cx="${innerPad + 4}" cy="${legend2Y}" r="5" fill="${failColor}" />`,
      `<text x="${innerPad + 18}" y="${legend2Y + 6}" font-size="20" fill="#314862">${escapeXml(failLabel)}</text>`,
      `<text x="${chartWidth - innerPad}" y="${legend2Y + 6}" text-anchor="end" font-size="20" font-weight="600" fill="#0f2747">${failValue}</text>`,
      `</g>`,
    ].join("");
  };

  return {
    height,
    svg: [
      `<g transform="translate(${PADDING}, ${y})">`,
      buildChart(0, "审核", reviewTotal, "通过", reviewApproved, "未通过/待处理", reviewPending, "#31a96c", "#f0b24d"),
      buildChart(chartWidth + chartGap, "交付", deliveryTotal, "成功", deliverySuccess, "失败", deliveryFail, "#00a67d", "#e56750"),
      `</g>`,
    ].join(""),
  };
}

function buildListBlock(
  title: string,
  items: string[],
  y: number,
  tone: Tone
): { svg: string; height: number } {
  const palette = tonePalette(tone);
  const innerPad = 32;
  const contentWidth = CONTENT_WIDTH - innerPad * 2;
  const wrappedItems = items.map((item) => wrapLine(item, contentWidth, 2));
  const lineCount = wrappedItems.reduce((sum, lines) => sum + lines.length, 0);
  const titleGap = 22;
  const titleHeight = 56;
  const bottomPad = 28;
  const itemGap = 12;
  const height = titleHeight + titleGap + lineCount * LIST_LINE_HEIGHT + Math.max(items.length - 1, 0) * itemGap + bottomPad;

  let currentY = titleHeight + titleGap + 6;
  const textSvg = wrappedItems
    .map((lines) => {
      const block = lines
        .map((line, index) => {
          const yPos = currentY + index * LIST_LINE_HEIGHT;
          return `<text x="${innerPad}" y="${yPos}" font-size="${LIST_FONT_SIZE}" fill="#243447">${escapeXml(index === 0 ? `• ${line}` : `  ${line}`)}</text>`;
        })
        .join("");
      currentY += lines.length * LIST_LINE_HEIGHT + itemGap;
      return block;
    })
    .join("");

  return {
    height,
    svg: [
      `<g transform="translate(${PADDING}, ${y})">`,
      `<rect x="0" y="0" rx="${RADIUS}" ry="${RADIUS}" width="${CONTENT_WIDTH}" height="${height}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2" />`,
      `<text x="${innerPad}" y="42" font-size="30" font-weight="700" fill="${palette.title}">${escapeXml(title)}</text>`,
      textSvg,
      `</g>`,
    ].join(""),
  };
}

export function renderDailyDigestImage(data: DailyDigestData): Buffer {
  const generatedAt = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

  const mergedItems =
    data.mergedMRs.length > 0
      ? data.mergedMRs.slice(0, 5).map((mr) =>
          `${shortRepoName(mr.repo)}#${mr.number ?? ""} · ${mr.title} · ${mr.actor}`
        )
      : ["昨日没有新的合并记录"];

  const pendingItems =
    data.pendingReviews.length > 0
      ? data.pendingReviews.slice(0, 5).map((pr) =>
          `${shortRepoName(pr.repo)}#${pr.number ?? ""} · ${pr.title} · 等待 ${pr.waitDays} 天`
        )
      : ["当前没有待审核 MR"];

  const pipelineItems =
    data.failedPipelines.length > 0
      ? data.failedPipelines.slice(0, 4).map((pipeline) =>
          `${shortRepoName(pipeline.repo)} · ${pipeline.title} · ${pipeline.actor}`
        )
      : ["昨日没有失败流水线"];

  const pieces: string[] = [];
  let currentY = 180;

  const metricCards = buildMetricCards(data, currentY);
  pieces.push(metricCards.svg);
  currentY += metricCards.height + SECTION_GAP;

  const statGrid = buildStatGrid(data, currentY);
  pieces.push(statGrid.svg);
  currentY += statGrid.height + SECTION_GAP;

  const outcomeCharts = buildOutcomeCharts(data, currentY);
  pieces.push(outcomeCharts.svg);
  currentY += outcomeCharts.height + SECTION_GAP;

  const mergedBlock = buildListBlock(
    "已合并 MR",
    mergedItems,
    currentY,
    data.mergedMRs.length > 0 ? "good" : "neutral"
  );
  pieces.push(mergedBlock.svg);
  currentY += mergedBlock.height + CARD_GAP;

  const pendingBlock = buildListBlock(
    "待审核 MR",
    pendingItems,
    currentY,
    data.pendingReviews.length > 0 ? "warn" : "neutral"
  );
  pieces.push(pendingBlock.svg);
  currentY += pendingBlock.height + CARD_GAP;

  const pipelineBlock = buildListBlock(
    "失败 Pipeline",
    pipelineItems,
    currentY,
    data.failedPipelines.length > 0 ? "danger" : "neutral"
  );
  pieces.push(pipelineBlock.svg);
  currentY += pipelineBlock.height;

  const footerY = currentY + 40;
  const height = footerY + 32 + PADDING;
  const svg = [
    `<svg width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" xmlns="http://www.w3.org/2000/svg">`,
    `<style>`,
    `  text { font-family: "Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif; }`,
    `</style>`,
    `<defs>`,
    `<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">`,
    `<stop offset="0%" stop-color="#f6fbff" />`,
    `<stop offset="100%" stop-color="#eef3f8" />`,
    `</linearGradient>`,
    `</defs>`,
    `<rect x="0" y="0" width="${WIDTH}" height="${height}" fill="url(#bg)" />`,
    `<circle cx="1080" cy="112" r="160" fill="#dff0ff" opacity="0.55" />`,
    `<circle cx="130" cy="90" r="88" fill="#d8f6ea" opacity="0.7" />`,
    `<text x="${PADDING}" y="72" font-size="48" font-weight="800" fill="#0f2747">研发日报</text>`,
    `<text x="${PADDING}" y="124" font-size="28" fill="#45617f">${escapeXml(data.date)}</text>`,
    `<text x="${PADDING}" y="160" font-size="22" fill="#69819b">代码、审查与交付概览</text>`,
    `<text x="${WIDTH - PADDING}" y="72" text-anchor="end" font-size="22" fill="#4f7593">${escapeXml("链接 Gitlab Github 与飞书，高效开发！")}</text>`,
    pieces.join(""),
    `<text x="${PADDING}" y="${footerY}" font-size="18" fill="#6c8198">${escapeXml(`Generated at: ${generatedAt} by git-feishu-bot`)}</text>`,
    `</svg>`,
  ].join("");

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: WIDTH },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Noto Sans SC",
    },
  });

  return resvg.render().asPng();
}
