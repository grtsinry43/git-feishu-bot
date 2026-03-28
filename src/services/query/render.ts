import type { QueryResult } from "./types.js";

export function renderQueryResult(result: QueryResult): string {
  const lines: string[] = [];

  for (const section of result.sections) {
    if (lines.length > 0) lines.push("");
    lines.push(`**${section.title}**`);
    for (const item of section.items) {
      const meta = item.meta ? ` — ${item.meta}` : "";
      const warning = item.warning ? ` ${item.warning}` : "";
      lines.push(`• [${item.refLabel}](${item.url}) ${item.title}${meta}${warning}`);
    }
    if (section.moreCount) {
      lines.push(`_...还有 ${section.moreCount} 个_`);
    }
  }

  for (const error of result.errors) {
    if (lines.length > 0) lines.push("");
    lines.push(`_${error}_`);
  }

  return lines.join("\n");
}
