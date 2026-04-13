import { isAdmin } from "../store/admins.js";
import type { Reply } from "./reply.js";

const BASE_HELP = `Git-Feishu Bot 使用指南

📌 账号绑定
/bind github:<用户名>    绑定 GitHub 账号
/bind gitlab:<用户名>    绑定 GitLab 账号
/bind email:<邮箱>       绑定邮箱
/unbind github:<用户名>  解绑 GitHub 账号
/unbind gitlab:<用户名>  解绑 GitLab 账号
/unbind email:<邮箱>     解绑邮箱
/status                  查看当前绑定

📊 查询指令
/dashboard               全局概览（PR、Issue、MR）
/my                      我的待办（需审核、分配给我的）
/mr                      我相关的 MR 列表
/mr stale                滞留超过 3 天的 MR
/issue                   分配给我的 Open Issue
/ci                      我相关仓库的流水线状态
/repo <name>             指定仓库最近活动摘要

🔕 静默规则
/mute repo:<仓库名>      屏蔽指定仓库通知
/mute event:<事件类型>   屏蔽指定事件通知
/unmute repo:<仓库名>    取消屏蔽仓库
/unmute event:<事件类型> 取消屏蔽事件
/unmute all              清除所有屏蔽规则
/dnd 22:00-08:00         设置勿扰时段
/dnd off                 关闭勿扰模式
/settings                查看当前静默规则

/whoami                  查看我的 Open ID
/help                    显示此帮助信息`;

const ADMIN_HELP = `

🔧 管理员指令
/admin digest            手动触发日报
/admin weekly            手动触发周报
/admin digest-ignore-mr ls        列出当前日报待审核 MR
/admin digest-ignore-mr pick <n>  按序号忽略某个 MR
/admin digest-ignore-mr list      查看日报忽略 MR
/admin digest-ignore-mr <ref>     忽略某个 MR 的日报提醒
/admin digest-unignore-mr <ref>   恢复某个 MR 的日报提醒
/admin digest-pause <3d|12h|1w>   暂停自动日报
/admin digest-pause off           恢复自动日报
/admin setgroup          设置日报群（在群里发）
/admin digest-source     日报来源(github/gitlab/both)
/admin digest-format     日报格式(card/image/both)
/admin config            查看配置状态
/admin stats             系统统计
/admin add <open_id>     授权管理员（超管）
/admin remove <open_id>  取消授权（超管）
/admin list              查看管理员列表`;

const FOOTER = `

绑定后，当你在 Git 上被 @提及、被指派 Issue、被请求审核、MR 被合并/关闭、收到评论或 CI 失败时，将会收到飞书私聊通知。`;

export async function handleHelp(openId: string, reply: Reply): Promise<void> {
  let text = BASE_HELP;
  if (isAdmin(openId)) {
    text += ADMIN_HELP;
  }
  text += FOOTER;
  await reply.text(text);
}
