import { Hono } from "hono";
import { getLinkPreviewData } from "./service.js";
import { buildLinkPreviewCard } from "./card.js";

const preview = new Hono();

preview.get("/", async (c) => {
  const url = c.req.query("url");
  if (!url) {
    return c.json({ error: "Missing url" }, 400);
  }

  try {
    const data = await getLinkPreviewData(url);
    return c.json({ ok: true, data });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

preview.get("/card", async (c) => {
  const url = c.req.query("url");
  if (!url) {
    return c.json({ error: "Missing url" }, 400);
  }

  try {
    const data = await getLinkPreviewData(url);
    return c.json({ ok: true, data: buildLinkPreviewCard(data) });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

export { preview };
