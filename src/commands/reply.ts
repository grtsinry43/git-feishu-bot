import { sendText, sendGroupText, sendCard, sendGroupCard } from "../notify/client.js";

export interface Reply {
  text: (msg: string) => Promise<void>;
  card: (cardJson: Record<string, any>) => Promise<void>;
}

export function createReply(
  openId: string,
  chatId?: string,
  chatType?: string
): Reply {
  const isGroup = chatType === "group" && !!chatId;
  return {
    text: (msg) =>
      isGroup ? sendGroupText(chatId, msg) : sendText(openId, msg),
    card: (cardJson) =>
      isGroup ? sendGroupCard(chatId, cardJson) : sendCard(openId, cardJson),
  };
}
