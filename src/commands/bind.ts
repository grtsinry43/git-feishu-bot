import { bindUser, unbindUser, findByFeishuOpenId } from "../store/users.js";
import type { GitSource } from "../types.js";
import type { Reply } from "./reply.js";

const BIND_PATTERN = /^\/bind\s+(github|gitlab|email):(.+)$/i;
const UNBIND_PATTERN = /^\/unbind\s+(github|gitlab|email):(.+)$/i;

export async function handleBind(
  openId: string,
  text: string,
  reply: Reply
): Promise<boolean> {
  const bindMatch = text.match(BIND_PATTERN);
  if (bindMatch) {
    const type = bindMatch[1].toLowerCase();
    const value = bindMatch[2].trim();

    if (type === "email") {
      bindUser({
        gitUsername: value,
        gitSource: "both",
        feishuOpenId: openId,
        gitEmail: value,
      });
      await reply.text(`已绑定邮箱：${value}`);
    } else {
      const source = type as GitSource;
      bindUser({
        gitUsername: value,
        gitSource: source,
        feishuOpenId: openId,
      });
      await reply.text(`已绑定 ${source} 用户名：${value}`);
    }
    return true;
  }

  const unbindMatch = text.match(UNBIND_PATTERN);
  if (unbindMatch) {
    const type = unbindMatch[1].toLowerCase();
    const value = unbindMatch[2].trim();

    if (type === "email") {
      unbindUser(value, "both");
      await reply.text(`已解绑邮箱：${value}`);
    } else {
      const source = type as GitSource;
      unbindUser(value, source);
      await reply.text(`已解绑 ${source} 用户名：${value}`);
    }
    return true;
  }

  // /status - show current bindings
  if (text.trim() === "/status") {
    const bindings = findByFeishuOpenId(openId);
    if (bindings.length === 0) {
      await reply.text("你还没有绑定任何 Git 账号。\n使用 /bind github:username 来绑定。");
    } else {
      const lines = bindings.map(
        (b) => `• ${b.gitSource}:${b.gitUsername}`
      );
      await reply.text(`当前绑定：\n${lines.join("\n")}`);
    }
    return true;
  }

  return false;
}
