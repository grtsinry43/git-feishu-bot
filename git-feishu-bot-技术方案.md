# Git × 飞书 通知助手 — 技术方案

> **版本**: v1.0  
> **日期**: 2026-03-23  
> **适用规模**: ~40 人 / ~10 活跃仓库 / GitHub Organization + 私有 GitLab 实例  
> **办公平台**: 飞书

---

## 一、背景与问题

我们目前在 GitHub 和私有部署的 GitLab 上管理代码，使用飞书办公。当前存在以下痛点：

1. **通知缺失**：MR 审核请求、Issue 指派、@提及等关键事件没有及时触达相关人员，依赖人工在群里喊或私聊催促。
2. **信息过载**：曾尝试将 Webhook 推送到全员群，结果每天上百条 push/MR/CI 消息刷屏，所有人迅速设为免打扰，等于没有通知。
3. **上下文割裂**：开发者需要在 GitHub/GitLab 网页、邮箱通知、飞书群之间反复切换，效率低下。

**核心矛盾**：需要通知的场景很多，但推送过多等于没有推送。

---

## 二、设计原则

### 推送克制，拉取优先

| 原则 | 说明 |
|------|------|
| **推送只用于需要行动的事** | 被 assign、被 request review、@你、你的 CI 挂了 — 这些需要你做点什么，值得打断你 |
| **其他一切信息改为拉取式** | push 记录、MR 列表、CI 状态 — 想看的时候自己查，不想看就完全不被打扰 |
| **群是人说话的地方** | 群里只放每天一条日报 + 每周一条周报，其余全部走私聊或拉取 |
| **主动权归个人** | 每个人可以自定义静默规则，屏蔽不关心的仓库/事件类型/时间段 |

---

## 三、信息分层架构

整体分为四层，打扰程度递减：

### Layer 1 — 私聊推送（每人每天约 3-8 条）

只推跟你直接相关、且需要你行动的事件：

| 事件 | 触发条件 | 推送时机 | 卡片内容 |
|------|----------|----------|----------|
| MR/PR 审核请求 | 有人 request 你 review | 立即 | 标题、分支、变更文件数、跳转按钮 |
| Issue 指派 | Issue 被 assign 给你 | 立即 | 标题、优先级、截止日期、跳转按钮 |
| @提及 | 在评论/描述中被 @你 | 立即 | 上下文摘要、跳转按钮 |
| 你的 CI/CD 失败 | 你的 push 触发的 pipeline 失败 | 立即 | 失败阶段、日志链接、重试按钮 |
| 你的 MR 被合并/关闭 | 你创建的 MR 状态变更 | 5 分钟内 | 最终状态、合并人 |
| 你的 MR 有新评论 | 有人评论了你的 MR | 5 分钟内 | 评论摘要、跳转按钮 |
| 你的 Review 被回应 | 你的 review comment 被回复 | 5 分钟内 | 回复摘要、跳转按钮 |

### Layer 2 — 拉取式看板（按需查询，0 打扰）

用户通过飞书机器人指令主动查询，或打开 Web 看板页面浏览：

**机器人指令：**

| 指令 | 返回内容 |
|------|----------|
| `/dashboard` | 全局概览：待审 MR 数、活跃 Issue 数、今日 push 统计、pipeline 状态 |
| `/my` | 我相关的：我的待审 MR、分配给我的 Issue、我的 pipeline 状态 |
| `/mr` | 所有 open 状态 MR 列表，按等待时长排序 |
| `/mr stale` | 超过 3 天无人 review 的 MR |
| `/issue` | 分配给我的 open Issue 列表 |
| `/repo <name>` | 指定仓库的最近活动摘要 |
| `/ci` | 当前运行中和最近失败的 pipeline 列表 |

**Web 看板页面（可嵌入飞书 Tab）：**

- 实时活跃 MR 列表（按等待时长排序，标记超时）
- 今日 push 时间线
- Pipeline 状态一览
- Issue 看板（Open / In Progress / Done）
- 成员活跃度概览

### Layer 3 — 每日摘要（群内每天 1 条）

每天早上 9:30 自动发到群里，一张消息卡片，包含：

- **昨日合并**：合并了哪些 MR，谁合的
- **待审核 MR**：按等待天数排序，标红超过 3 天的（温和的 peer pressure，不用 @人）
- **需要关注**：Pipeline 失败、过期 Issue
- **活跃度统计**：昨日 commit / push / review 数量

### Layer 4 — 每周报告（群内每周 1 条）

每周一早上 10:00 自动发到群里：

- 本周数据汇总（MR 合并数、Issue 开关数、commit 数、代码增删行数）
- 按成员的贡献概览
- 健康度告警（长期未审 MR、过期 Issue、平均审核时长趋势）
- 与上周对比的变化

### 群的定位

| 出现在群里 | 不出现在群里 |
|-----------|-------------|
| 每日摘要（1 条/天） | 每次 push 的提交记录 |
| 每周报告（1 条/周） | 每个 MR 的创建/更新/合并 |
| 发版通知（偶尔） | CI/CD 每次运行结果 |
| 紧急告警（极少，如 main 分支 CI 连续失败） | Issue 状态变更 |
| 人工讨论 | Dependabot/Renovate PR |

---

## 四、整体架构

```
┌──────────────┐     ┌──────────────┐
│    GitHub    │     │    GitLab    │
│   Webhooks   │     │   Webhooks   │
└──────┬───────┘     └──────┬───────┘
       │                    │
       └────────┬───────────┘
                ▼
  ┌──────────────────────┐
  │   Webhook Gateway    │  ← HTTP Server (Hono/Fastify)
  │  验签 → 解析 → 标准化  │     GitHub: 验证 X-Hub-Signature-256
  └──────────┬───────────┘     GitLab: 验证 X-Gitlab-Token
             ▼
  ┌──────────────────────┐
  │   统一事件模型        │  ← GitEvent { source, event_type, actor,
  │   (Normalize)        │     targets[], repo, payload, timestamp }
  └──────────┬───────────┘
             ▼
  ┌──────────────────────┐
  │   规则引擎 (Router)   │  ← 判断：私聊推送 / 写入聚合队列 / 忽略
  │  ┌────────────────┐  │
  │  │  用户映射表     │  │  ← Git username/email ↔ 飞书 open_id
  │  ├────────────────┤  │
  │  │  静默规则表     │  │  ← 个人免打扰设置
  │  └────────────────┘  │
  └───────┬──────┬───────┘
          │      │
    ┌─────┘      └─────┐
    ▼                  ▼
┌─────────┐    ┌──────────────┐
│ 即时推送 │    │  事件存储     │  ← SQLite/PostgreSQL
│ (飞书)  │    │  (聚合队列)   │     用于生成日报/周报/看板查询
└─────────┘    └──────────────┘
                      │
              ┌───────┴───────┐
              ▼               ▼
        ┌──────────┐   ┌──────────┐
        │ 定时任务  │   │ 指令响应  │
        │ 日报/周报 │   │ /dashboard│
        └──────────┘   └──────────┘
```

---

## 五、核心模块设计

### 5.1 Webhook 接收与验签

接收 GitHub 和 GitLab 的 Webhook 请求，验证签名后解析事件。

```
POST /webhook/github   → 验证 X-Hub-Signature-256 (HMAC-SHA256)
POST /webhook/gitlab   → 验证 X-Gitlab-Token (固定 Secret)
```

**需要订阅的 GitHub Webhook 事件**：

- `pull_request` — PR 创建、关闭、合并、review requested
- `pull_request_review` — review 提交
- `pull_request_review_comment` — review 评论
- `issues` — Issue 创建、关闭、assign
- `issue_comment` — Issue/PR 评论、@提及
- `push` — 代码推送
- `check_run` / `workflow_run` — CI/CD 状态
- `release` — 发版
- `create` / `delete` — 分支/Tag 创建删除

**需要订阅的 GitLab Webhook 事件**：

- `merge_request` — MR 生命周期
- `note` — 评论（MR/Issue/Commit/Snippet 统一走 note 事件）
- `issue` — Issue 生命周期
- `push` — 代码推送
- `pipeline` — CI/CD 状态
- `tag_push` — Tag 推送
- `release` — 发版

### 5.2 事件标准化

将 GitHub 和 GitLab 的不同事件格式统一为内部模型：

```typescript
interface GitEvent {
  id: string;                          // 唯一事件 ID
  source: "github" | "gitlab";
  event_type: EventType;               // 枚举：见下
  actor: {
    git_username: string;
    git_email: string;
  };
  targets: string[];                   // 需要通知的 Git 用户名列表
  repo: {
    name: string;                      // 仓库名
    url: string;                       // 仓库链接
    source: "github" | "gitlab";
  };
  ref?: string;                        // 分支/Tag 名
  mr?: {
    id: number;
    title: string;
    url: string;
    author: string;
    state: string;
    additions?: number;
    deletions?: number;
    changed_files?: number;
  };
  issue?: {
    id: number;
    title: string;
    url: string;
    labels: string[];
    priority?: string;
    due_date?: string;
  };
  pipeline?: {
    id: number;
    status: string;
    url: string;
    failed_stage?: string;
  };
  comment?: {
    body: string;                      // 截取前 200 字符
    url: string;
    mentions: string[];                // 被 @ 的用户列表
  };
  timestamp: string;                   // ISO 8601
}

type EventType =
  | "mr_opened" | "mr_merged" | "mr_closed" | "mr_updated"
  | "review_requested" | "review_submitted"
  | "comment_created"
  | "issue_opened" | "issue_assigned" | "issue_closed"
  | "push"
  | "pipeline_success" | "pipeline_failed"
  | "release_created"
  | "mention";
```

### 5.3 用户映射

维护 Git 账号与飞书用户的对应关系。

**数据模型**：

```sql
CREATE TABLE user_mapping (
  id            SERIAL PRIMARY KEY,
  git_username  VARCHAR(100) NOT NULL,  -- GitHub/GitLab 用户名
  git_email     VARCHAR(200),           -- commit 邮箱（可能有多个）
  git_source    VARCHAR(10),            -- "github" / "gitlab" / "both"
  feishu_openid VARCHAR(100) NOT NULL,  -- 飞书 open_id
  feishu_name   VARCHAR(100),           -- 飞书显示名（冗余，方便日志）
  created_at    TIMESTAMP DEFAULT NOW(),
  updated_at    TIMESTAMP DEFAULT NOW()
);

-- 一个人可能有多个 git 账号，支持多行
CREATE UNIQUE INDEX idx_git_user ON user_mapping(git_username, git_source);
```

**绑定流程**：

1. 用户在飞书中向机器人发送 `/bind github:zhangsan`
2. 机器人记录映射：飞书 open_id ↔ GitHub username `zhangsan`
3. 如果同时用 GitLab，再发 `/bind gitlab:zhangsan`
4. 也可以绑定邮箱：`/bind email:zhangsan@example.com`（用于匹配 commit author）

**反查逻辑**：收到 Webhook 事件后，从 `targets` 列表中的 Git 用户名查找对应的飞书 open_id。查不到的用户忽略（未绑定）。

### 5.4 规则引擎与路由

收到标准化事件后，决定如何处理：

```typescript
function routeEvent(event: GitEvent): Action {
  // 1. 检查是否需要私聊推送
  if (isActionRequired(event)) {
    // review_requested / issue_assigned / mention / pipeline_failed(自己触发的)
    return { type: "push_private", targets: event.targets, priority: "immediate" };
  }

  if (isRelatedUpdate(event)) {
    // 自己的 MR 被评论/合并/关闭，自己的 review 被回应
    return { type: "push_private", targets: event.targets, priority: "batched_5min" };
  }

  // 2. 其他事件写入存储，用于日报/周报/看板查询
  return { type: "store_only" };
}
```

**优先级说明**：

- `immediate`：立即推送，不等待
- `batched_5min`：进入 5 分钟聚合窗口。如果窗口内同一用户收到多条同类通知，合并为一条（如 "你的 MR #142 收到 3 条新评论"）

### 5.5 个人静默规则

```sql
CREATE TABLE silence_rules (
  id            SERIAL PRIMARY KEY,
  feishu_openid VARCHAR(100) NOT NULL,
  rule_type     VARCHAR(20) NOT NULL,   -- "mute_repo" / "dnd_time" / "mute_event"
  rule_value    JSONB NOT NULL,
  expires_at    TIMESTAMP,              -- NULL = 永久
  created_at    TIMESTAMP DEFAULT NOW()
);

-- 示例数据：
-- 屏蔽 docs 仓库 8 小时
-- { "repo": "docs", "duration": "8h" }

-- 每天 22:00-08:00 勿扰
-- { "start": "22:00", "end": "08:00", "timezone": "Asia/Shanghai" }

-- 屏蔽所有 push 类通知
-- { "event_type": "push" }
```

**指令**：

| 指令 | 效果 |
|------|------|
| `/mute repo:docs 8h` | 屏蔽 docs 仓库通知 8 小时 |
| `/mute repo:docs` | 永久屏蔽 docs 仓库通知 |
| `/unmute repo:docs` | 取消屏蔽 |
| `/dnd 22:00-08:00` | 设置每日勿扰时段 |
| `/dnd off` | 关闭勿扰 |
| `/settings` | 查看当前所有规则 |

勿扰期间的通知不丢弃，存入队列，上线时间到后补发（或合并为摘要）。

### 5.6 飞书消息推送

**飞书应用配置要求**：

- 创建飞书企业自建应用
- 开启机器人能力
- 申请权限：`im:message:send_as_bot`（发消息）、`contact:user.email:readonly`（按邮箱查用户）
- 订阅事件：`im.message.receive_v1`（接收用户发给机器人的消息，用于指令）
- 配置消息卡片回调 URL（用于卡片按钮交互）

**消息卡片示例（审核请求）**：

```json
{
  "msg_type": "interactive",
  "card": {
    "config": { "wide_screen_mode": true },
    "header": {
      "title": { "tag": "plain_text", "content": "🔍 新的审核请求" },
      "template": "orange"
    },
    "elements": [
      {
        "tag": "div",
        "text": {
          "tag": "lark_md",
          "content": "**frontend#142** 重构登录页面\n`feature/login-redesign` → `main`\n+128 -32 · 5 files changed"
        }
      },
      {
        "tag": "div",
        "text": {
          "tag": "lark_md",
          "content": "请求人：张三 · 10 分钟前"
        }
      },
      {
        "tag": "action",
        "actions": [
          {
            "tag": "button",
            "text": { "tag": "plain_text", "content": "查看 MR" },
            "type": "primary",
            "url": "https://github.com/org/frontend/pull/142"
          },
          {
            "tag": "button",
            "text": { "tag": "plain_text", "content": "稍后提醒" },
            "type": "default",
            "value": { "action": "snooze", "mr_id": "frontend#142", "duration": "1h" }
          }
        ]
      }
    ]
  }
}
```

### 5.7 日报生成

每天 9:30 由定时任务触发，从事件存储中查询昨日数据，生成消息卡片发到群里。

**数据查询逻辑**：

```sql
-- 昨日合并的 MR
SELECT * FROM events
WHERE event_type = 'mr_merged'
  AND timestamp >= NOW() - INTERVAL '24 hours'
ORDER BY timestamp DESC;

-- 当前待审核 MR（从 GitHub/GitLab API 实时查询）
-- 标记等待天数，超过 3 天标红

-- 失败的 Pipeline
SELECT * FROM events
WHERE event_type = 'pipeline_failed'
  AND timestamp >= NOW() - INTERVAL '24 hours';

-- 昨日统计
SELECT
  COUNT(*) FILTER (WHERE event_type = 'push') as push_count,
  COUNT(*) FILTER (WHERE event_type LIKE 'mr_%') as mr_count,
  COUNT(*) FILTER (WHERE event_type = 'review_submitted') as review_count
FROM events
WHERE timestamp >= NOW() - INTERVAL '24 hours';
```

### 5.8 飞书机器人指令处理

用户发给机器人的消息通过飞书事件订阅接收，解析指令后调用 GitHub/GitLab API 实时查询并返回结果。

```typescript
async function handleCommand(command: string, userId: string): Promise<CardMessage> {
  const [cmd, ...args] = command.trim().split(/\s+/);

  switch (cmd) {
    case "/dashboard":
      return buildDashboard();          // 聚合 GitHub + GitLab 全局数据
    case "/my":
      return buildMyView(userId);       // 查当前用户相关的 MR/Issue
    case "/mr":
      if (args[0] === "stale")
        return buildStaleMRs();         // 超过 3 天未审的 MR
      return buildOpenMRs();            // 所有 open MR
    case "/issue":
      return buildMyIssues(userId);     // 分配给我的 Issue
    case "/repo":
      return buildRepoSummary(args[0]); // 指定仓库摘要
    case "/ci":
      return buildCIStatus();           // Pipeline 状态
    case "/bind":
      return handleBind(userId, args);  // 绑定 Git 账号
    case "/mute":
      return handleMute(userId, args);  // 设置静默规则
    case "/dnd":
      return handleDND(userId, args);   // 设置勿扰
    case "/settings":
      return buildSettings(userId);     // 查看个人设置
    default:
      return buildHelpMessage();        // 帮助信息
  }
}
```

---

## 六、需要调用的外部 API

### GitHub

| 用途 | API |
|------|-----|
| 接收事件 | Webhooks（Organization 级别配置一次，覆盖所有仓库） |
| 查询 PR 列表 | `GET /repos/{owner}/{repo}/pulls` |
| 查询 PR 详情 | `GET /repos/{owner}/{repo}/pulls/{number}` |
| 查询 Issue 列表 | `GET /repos/{owner}/{repo}/issues` |
| 查询 CI 状态 | `GET /repos/{owner}/{repo}/actions/runs` |
| 批量查询 | GraphQL API（推荐，减少请求数） |

认证方式：GitHub App（推荐）或 Personal Access Token。GitHub App 可以以组织身份安装，权限更细粒度。

### GitLab

| 用途 | API |
|------|-----|
| 接收事件 | Webhooks（Project 级别或 System Hook） |
| 查询 MR 列表 | `GET /api/v4/projects/{id}/merge_requests` |
| 查询 MR 详情 | `GET /api/v4/projects/{id}/merge_requests/{iid}` |
| 查询 Issue 列表 | `GET /api/v4/projects/{id}/issues` |
| 查询 Pipeline | `GET /api/v4/projects/{id}/pipelines` |

认证方式：Project Access Token 或 Personal Access Token。如果是管理员，可以用 System Hook 覆盖所有项目。

### 飞书

| 用途 | API |
|------|-----|
| 发送私聊消息 | `POST /open-apis/im/v1/messages` (receive_id_type=open_id) |
| 发送群消息 | `POST /open-apis/im/v1/messages` (receive_id_type=chat_id) |
| 接收用户消息 | 事件订阅 `im.message.receive_v1` |
| 卡片按钮回调 | 配置卡片请求 URL，接收 action 回调 |
| 按邮箱查用户 | `GET /open-apis/contact/v3/users/batch_get_id` |
| 获取群列表 | `GET /open-apis/im/v1/chats` |

认证方式：企业自建应用，使用 tenant_access_token。

---

## 七、技术栈

| 组件 | 选型 | 理由 |
|------|------|------|
| 语言 | TypeScript | 类型安全，飞书/GitHub SDK 支持好 |
| HTTP 框架 | Hono 或 Fastify | 轻量高性能，Webhook 场景足够 |
| 数据库 | SQLite（起步）→ PostgreSQL（扩展） | SQLite 零运维适合起步，数据量大了迁移 PG |
| 消息队列 | BullMQ + Redis | 处理 5 分钟聚合窗口、勿扰期间消息暂存 |
| 定时任务 | node-cron | 日报/周报定时触发 |
| 部署 | Docker Compose | 跑在现有服务器上，含 app + Redis + (可选 PG) |
| Web 看板 | React / Vue（可选，Phase 3） | 嵌入飞书 Tab 或独立页面 |

---

## 八、项目结构

```
git-feishu-bot/
├── src/
│   ├── index.ts                 # 应用入口
│   ├── config.ts                # 环境变量 & 配置
│   │
│   ├── webhooks/                # Webhook 接收层
│   │   ├── github.ts            #   GitHub 事件接收 & 验签
│   │   ├── gitlab.ts            #   GitLab 事件接收 & 验签
│   │   └── normalize.ts         #   统一事件标准化
│   │
│   ├── rules/                   # 规则引擎
│   │   ├── router.ts            #   事件路由（推送/存储/忽略）
│   │   └── silence.ts           #   静默规则匹配
│   │
│   ├── notify/                  # 飞书推送层
│   │   ├── client.ts            #   飞书 API 封装（token 管理、发消息）
│   │   ├── cards/               #   消息卡片模板
│   │   │   ├── review-request.ts
│   │   │   ├── issue-assign.ts
│   │   │   ├── pipeline-fail.ts
│   │   │   ├── mr-update.ts
│   │   │   ├── daily-digest.ts
│   │   │   └── weekly-report.ts
│   │   ├── private.ts           #   私聊推送逻辑
│   │   └── group.ts             #   群消息推送逻辑
│   │
│   ├── commands/                # 飞书机器人指令
│   │   ├── handler.ts           #   指令解析 & 路由
│   │   ├── dashboard.ts         #   /dashboard
│   │   ├── my.ts                #   /my
│   │   ├── mr.ts                #   /mr [stale]
│   │   ├── bind.ts              #   /bind
│   │   ├── mute.ts              #   /mute /unmute /dnd
│   │   └── help.ts              #   /help
│   │
│   ├── digest/                  # 摘要生成
│   │   ├── daily.ts             #   日报数据聚合 & 生成
│   │   └── weekly.ts            #   周报数据聚合 & 生成
│   │
│   ├── store/                   # 数据层
│   │   ├── db.ts                #   数据库连接（SQLite/PG）
│   │   ├── users.ts             #   用户映射 CRUD
│   │   ├── events.ts            #   事件存储 & 查询
│   │   └── rules.ts             #   静默规则 CRUD
│   │
│   ├── fetcher/                 # GitHub/GitLab API 查询
│   │   ├── github.ts            #   GitHub REST/GraphQL 封装
│   │   └── gitlab.ts            #   GitLab REST API 封装
│   │
│   └── queue/                   # 消息队列
│       ├── aggregator.ts        #   5 分钟聚合窗口
│       └── deferred.ts          #   勿扰期间消息暂存
│
├── dashboard/                   # Web 看板（Phase 3）
│   └── ...
│
├── migrations/                  # 数据库迁移文件
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## 九、部署架构

```yaml
# docker-compose.yml
version: "3.8"
services:
  bot:
    build: .
    ports:
      - "3000:3000"          # Webhook 接收端口
    environment:
      - GITHUB_WEBHOOK_SECRET=xxx
      - GITLAB_WEBHOOK_SECRET=xxx
      - GITHUB_TOKEN=xxx     # 或 GitHub App 私钥
      - GITLAB_TOKEN=xxx
      - FEISHU_APP_ID=xxx
      - FEISHU_APP_SECRET=xxx
      - FEISHU_GROUP_CHAT_ID=xxx
      - REDIS_URL=redis://redis:6379
      - DATABASE_URL=sqlite:///data/bot.db
    volumes:
      - bot-data:/data
    depends_on:
      - redis

  redis:
    image: redis:7-alpine
    volumes:
      - redis-data:/data

volumes:
  bot-data:
  redis-data:
```

**网络要求**：

- 服务器需要能被 GitHub Webhook 访问（公网 IP 或内网穿透）
- GitLab 如果是内网部署，服务器需要与 GitLab 同网络
- 服务器需要能访问飞书 API（`open.feishu.cn`）

如果没有公网 IP，可以用 Cloudflare Tunnel 或 frp 将 Webhook 端口暴露出去。

---

## 十、分阶段落地计划

### Phase 1 — 能用（Week 1-2）

目标：5 人小范围试用，验证核心链路。

- Webhook 接收服务搭建（GitHub + GitLab 验签）
- 事件标准化（先覆盖 `review_requested`、`issue_assigned`、`mention`）
- 用户映射 + `/bind` 指令
- 私聊推送（审核请求、Issue 指派、@提及）
- 基础消息卡片（含标题、描述、跳转链接）
- Docker Compose 部署

**里程碑**：5 名试用成员能在飞书私聊中收到 MR 审核请求通知，点击跳转到对应 PR 页面。

### Phase 2 — 好用（Week 3-4）

目标：完善通知类型，增加拉取式查询，小范围扩大到 15 人。

- 补充事件类型：CI 失败、MR 评论/合并/关闭
- 5 分钟聚合窗口（BullMQ）
- 日报自动生成 + 定时发群
- `/dashboard` `/my` `/mr` 指令
- 个人静默规则（`/mute` `/dnd`）
- 消息卡片优化（更丰富的信息展示）

**里程碑**：日报每天 9:30 自动发到群里，成员可以通过指令查看自己的待办。

### Phase 3 — 完善（Week 5-6）

目标：全员上线，增加高级功能。

- 全量推广到 40 人
- 周报统计 + 健康度告警
- Web 看板页面（嵌入飞书 Tab）
- 卡片按钮交互（Approve / Reject / 稍后提醒）
- 发版通知 + 自动 Changelog
- `/repo` `/ci` 等更多指令

**里程碑**：全员使用，群里只有日报/周报 + 人工讨论，私聊通知精准有效。

---

## 十一、风险与应对

| 风险 | 影响 | 应对 |
|------|------|------|
| 用户不绑定账号 | 收不到通知 | 首次使用强引导；日报中列出"未绑定成员"提醒 |
| Webhook 丢失 | 通知遗漏 | 定时轮询 GitHub/GitLab API 作为兜底（每 5 分钟查一次 open MR 状态） |
| 飞书 API 限流 | 推送延迟 | 批量发送 + 队列限流；40 人规模远低于飞书限流阈值 |
| GitHub Webhook 延迟 | 通知不及时 | GitHub Webhook 偶尔延迟 1-2 分钟，可接受；严重延迟时轮询补偿 |
| 服务器宕机 | 全部中断 | Docker 自动重启；事件存储后可重放；考虑简单的健康检查脚本 |

---

## 十二、后续演进方向

以下功能不在首期范围内，但架构设计时预留扩展点：

- **飞书内快速合并 MR**：卡片按钮触发 GitHub/GitLab API 合并（需要严格的权限校验）
- **飞书内创建 Issue**：对话式创建，机器人引导填写标题、描述、指派人
- **代码 review 摘要**：接入 LLM，自动总结 MR 变更内容，辅助 reviewer 理解上下文
- **Commit 规范检查**：push 时检查 commit message 格式，不合规则私聊提醒
- **多团队支持**：不同小组有不同的群和通知规则
- **飞书审批流集成**：发版需要审批时，自动创建飞书审批单
- **Grafana 监控面板**：监控 Webhook 处理延迟、推送成功率、API 调用量
