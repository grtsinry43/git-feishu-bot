import { sendText } from "../notify/client.js";

const HELP_TEXT = `Git-Feishu Bot 使用指南

/bind github:<用户名>    绑定 GitHub 账号
/bind gitlab:<用户名>    绑定 GitLab 账号
/bind email:<邮箱>       绑定邮箱
/unbind github:<用户名>  解绑 GitHub 账号
/unbind gitlab:<用户名>  解绑 GitLab 账号
/unbind email:<邮箱>     解绑邮箱
/status                  查看当前绑定
/help                    显示此帮助信息

绑定后，当你在 Git 上被 @提及、被指派 Issue 或被请求审核时，将会收到飞书私聊通知。`;

export async function handleHelp(openId: string): Promise<void> {
  await sendText(openId, HELP_TEXT);
}
