import { config } from "../config.js";

const FEISHU_BASE = "https://open.feishu.cn/open-apis";

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getTenantAccessToken(): Promise<string> {
  // Return cached token if still valid (with 5-min buffer)
  if (cachedToken && Date.now() < cachedToken.expiresAt - 5 * 60 * 1000) {
    return cachedToken.token;
  }

  const res = await fetch(
    `${FEISHU_BASE}/auth/v3/tenant_access_token/internal`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: config.feishu.appId,
        app_secret: config.feishu.appSecret,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to get tenant_access_token: ${res.status}`);
  }

  const data = (await res.json()) as {
    code: number;
    msg: string;
    tenant_access_token: string;
    expire: number;
  };

  if (data.code !== 0) {
    throw new Error(`Feishu token error: ${data.msg}`);
  }

  cachedToken = {
    token: data.tenant_access_token,
    expiresAt: Date.now() + data.expire * 1000,
  };

  console.log("[feishu] Refreshed tenant_access_token");
  return cachedToken.token;
}

let cachedBotOpenId: string | null = null;

export async function getBotOpenId(): Promise<string> {
  if (cachedBotOpenId) return cachedBotOpenId;

  const token = await getTenantAccessToken();
  const res = await fetch(`${FEISHU_BASE}/bot/v3/info/`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    throw new Error(`Failed to get bot info: ${res.status}`);
  }

  const data = (await res.json()) as {
    code: number;
    msg: string;
    bot: { open_id: string };
  };

  if (data.code !== 0) {
    throw new Error(`Feishu bot info error: ${data.msg}`);
  }

  cachedBotOpenId = data.bot.open_id;
  console.log(`[feishu] Bot open_id: ${cachedBotOpenId}`);
  return cachedBotOpenId;
}

export async function sendCard(
  openId: string,
  cardJson: Record<string, any>
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=open_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: openId,
        msg_type: "interactive",
        content: JSON.stringify(cardJson),
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to send message: ${res.status} ${text}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu send error: ${data.msg}`);
  }
}

export async function sendGroupCard(
  chatId: string,
  cardJson: Record<string, any>
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=chat_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: chatId,
        msg_type: "interactive",
        content: JSON.stringify(cardJson),
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to send group card: ${res.status} ${text}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu group send error: ${data.msg}`);
  }
}

export async function sendGroupText(
  chatId: string,
  text: string
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=chat_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: chatId,
        msg_type: "text",
        content: JSON.stringify({ text }),
      }),
    }
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to send group text: ${res.status} ${body}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu group text error: ${data.msg}`);
  }
}

export async function uploadImage(
  image: Buffer,
  fileName = "daily-digest.png"
): Promise<string> {
  const token = await getTenantAccessToken();
  const form = new FormData();
  form.set("image_type", "message");
  const bytes = Uint8Array.from(image);
  form.set("image", new Blob([bytes], { type: "image/png" }), fileName);

  const res = await fetch(`${FEISHU_BASE}/im/v1/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to upload image: ${res.status} ${body}`);
  }

  const data = (await res.json()) as {
    code: number;
    msg: string;
    data?: { image_key?: string };
  };
  if (data.code !== 0 || !data.data?.image_key) {
    throw new Error(`Feishu image upload error: ${data.msg}`);
  }

  return data.data.image_key;
}

export async function sendGroupImage(
  chatId: string,
  imageKey: string
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=chat_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: chatId,
        msg_type: "image",
        content: JSON.stringify({ image_key: imageKey }),
      }),
    }
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to send group image: ${res.status} ${body}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu group image error: ${data.msg}`);
  }
}

export async function sendImage(
  openId: string,
  imageKey: string
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=open_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: openId,
        msg_type: "image",
        content: JSON.stringify({ image_key: imageKey }),
      }),
    }
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to send image: ${res.status} ${body}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu send image error: ${data.msg}`);
  }
}

export async function sendText(
  openId: string,
  text: string
): Promise<void> {
  const token = await getTenantAccessToken();

  const res = await fetch(
    `${FEISHU_BASE}/im/v1/messages?receive_id_type=open_id`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: openId,
        msg_type: "text",
        content: JSON.stringify({ text }),
      }),
    }
  );

  if (!res.ok) {
    const responseText = await res.text();
    throw new Error(`Failed to send text: ${res.status} ${responseText}`);
  }

  const data = (await res.json()) as { code: number; msg: string };
  if (data.code !== 0) {
    throw new Error(`Feishu send error: ${data.msg}`);
  }
}
