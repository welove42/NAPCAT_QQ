# NapCat + Node.js + OpenClaw QQ 群机器人实现方案

## 当前仓库已落地的最小实现

当前代码已经包含一个可运行的 MVP：

- 通过 OneBot WebSocket 连接 NapCat
- 监听 QQ 群成员消息
- 识别 `@机器人` 和 `/ai`、`#ai` 前缀触发
- 自动回复群消息
- 支持按群白名单过滤
- 支持去重，避免同一消息重复处理
- 预留 OpenClaw HTTP 接口接入点；未配置时走本地模板回复

### 快速启动

1. 安装依赖

```bash
npm install
```

2. 复制环境变量并填写

```bash
copy .env.example .env
```

关键配置说明：

- `NAPCAT_WS_URL`：NapCat 的 OneBot WebSocket 地址
- `NAPCAT_ACCESS_TOKEN`：NapCat 访问令牌，没有可留空
- `BOT_QQ`：机器人自己的 QQ 号，用于识别 `@机器人`
- `ALLOWED_GROUP_IDS`：群白名单，多个群号用英文逗号分隔；留空表示不限制
- `AUTO_REPLY_TEMPLATE`：未接 OpenClaw 时的兜底回复模板，`{message}` 会替换为用户消息
- `OPENCLAW_API_URL`：如果配置，将优先调用 OpenClaw 生成回复

3. 启动开发模式

```bash
npm run dev
```

4. 生产构建与运行

```bash
npm run build
npm start
```

### 当前默认触发规则

- `@机器人 你好`
- `/ai 你好`
- `#ai 你好`
- `@机器人 help` 或 `/ai 帮助` 会返回帮助文本

### 代码入口

- 主入口：`src/index.ts`
- NapCat 接入：`src/onebot-client.ts`
- 消息解析：`src/message.ts`
- 自动回复与 OpenClaw 适配：`src/reply-service.ts`

## 1. 目标与范围

本方案用于设计一套基于 **NapCat + Node.js + OpenClaw** 的 QQ 群机器人系统，满足以下目标：

- 接入 QQ 群消息
- 监听并解析群成员消息
- 按规则触发 AI 回复
- 将消息转发给 OpenClaw
- 将 OpenClaw 的响应回发到 QQ 群
- 支持基础的会话管理、限流、权限控制和日志监控
- 具备后续扩展能力，如图片、知识库、管理员命令、多群多人格等

### 适用场景

- 技术答疑群
- 内部协作群
- 社群陪聊/问答机器人
- 接入 AI 助手的业务群

---

## 2. 方案概览

整体采用三层架构：

```text
QQ / QQ群
   ↓
NapCat（OneBot 协议端）
   ↓  WebSocket / HTTP
Node.js Bot 服务（业务中台）
   ↓  HTTP / SSE / WebSocket
OpenClaw（AI能力层）
   ↓
Node.js Bot 服务
   ↓
NapCat
   ↓
QQ群消息回复
```

### 核心原则

- **QQ 接入与业务逻辑解耦**
- **业务逻辑与 AI 能力解耦**
- **可灰度、可扩展、可替换**
- **优先做最小可行版本，再逐步增强**

---

## 3. 技术选型

### 3.1 QQ 接入层
- **NapCat**
- 协议：**OneBot**
- 建议通讯方式：**WebSocket**

NapCat 官方仓库说明其是“基于 NTQQ 的现代 Bot 协议端实现”，并且在较新版本中推荐 `message_id / user_id / group_id` 使用字符串类型。 ([github.com](https://github.com/NapNeko/NapCatQQ?utm_source=openai))

### 3.2 业务层
- **Node.js**
- 建议语言：**TypeScript**
- Web 框架：**Fastify** 或 **Express**
- WebSocket：`ws`
- HTTP Client：`axios` / `undici`
- 配置管理：`dotenv`
- 日志：`pino`
- 任务重试：`p-retry` 或自定义重试

### 3.3 状态与缓存
- **Redis**
- 用途：
  - 会话映射
  - 限流
  - 群配置
  - 用户上下文
  - 幂等与事件去重

### 3.4 AI 能力层
- **OpenClaw**
- 作为统一 AI 网关 / Agent 能力层
- 通过 API 接收聊天请求并返回结果

> 注：OpenClaw 的具体部署、接口字段和认证方式建议以你实际使用的 OpenClaw 实例文档为准；在实现上本方案将其抽象为统一的 Chat Gateway。

---

## 4. 系统架构设计

## 4.1 模块划分

### A. NapCat 接入模块
职责：
- 登录 QQ
- 接收群消息事件
- 调用发消息接口
- 提供 OneBot 事件流

### B. 消息接入层
职责：
- 接收 NapCat 推送的群消息事件
- 校验签名/Token
- 做基础去重与格式化

### C. 业务编排层
职责：
- 判断是否触发机器人
- 选择会话模式
- 调用权限、限流、审计模块
- 调用 OpenClaw
- 处理响应并回发消息

### D. OpenClaw 适配层
职责：
- 统一封装 OpenClaw API
- 适配请求与响应格式
- 超时控制
- 失败重试
- 流式返回拼接

### E. 配置与状态层
职责：
- 存储群配置
- 存储用户会话
- 存储限流计数
- 存储黑白名单
- 存储机器人运行状态

### F. 运维与监控层
职责：
- 日志收集
- 错误告警
- 请求耗时监控
- 消息成功率统计

---

## 5. 典型消息流

## 5.1 正常群聊问答流程

```text
1. 群成员发送消息
2. NapCat 接收到消息事件
3. NapCat 通过 OneBot WebSocket 推送事件给 Node.js 服务
4. Node.js 服务解析消息
5. 判断是否命中触发条件
6. 提取文本、群号、用户号、昵称、消息ID
7. 生成 sessionId
8. 调用 OpenClaw Chat 接口
9. 获取 AI 响应
10. 对响应做长度控制、格式清洗、分段发送
11. 调用 NapCat 发送群消息
12. 输出日志并记录状态
```

## 5.2 异常流程

### OpenClaw 超时
- 返回“请求处理中，请稍后重试”
- 或短提示“AI 服务暂时繁忙”

### NapCat 发送失败
- 记录失败原因
- 可做 1~2 次有限重试
- 避免无限重复发送

### 消息解析失败
- 记录原始事件
- 忽略当前消息，不阻塞主流程

---

## 6. 触发策略设计

为了避免机器人刷屏，不建议监听每条消息都回复。

### 推荐触发方式

#### 方式 1：@机器人触发
示例：
- `@机器人 解释一下 Redis 是什么`

#### 方式 2：命令前缀触发
示例：
- `/ai 解释一下 Redis 是什么`
- `#ai 帮我总结今天的讨论`

#### 方式 3：管理员开启自由对话模式
仅限特定群启用：
- 群内任何消息都可以触发
- 必须有严格限流

### 推荐默认规则
- 仅在 **@机器人** 或 **`/ai` 前缀** 时触发
- 仅对白名单群生效
- 忽略机器人自身消息

---

## 7. 会话设计

群聊里最关键的是避免“串上下文”。

### 推荐方案：按“群 + 用户”维度会话

```text
sessionId = qq:group:{groupId}:user:{userId}
```

### 这样设计的优点
- 同一个用户在同一个群里的上下文连续
- 不同用户互不干扰
- 多群之间上下文隔离

### 不推荐的方案
#### 全群共享会话
```text
sessionId = qq:group:{groupId}
```
问题：
- 用户之间上下文会串
- 群里多人同时提问时效果差

### 支持会话命令
- `/new`：重置当前用户在当前群的会话
- `/history off`：关闭上下文
- `/history on`：打开上下文
- `/persona xxx`：切换群人格或模式（管理员）

---

## 8. 群消息数据模型

建议把 NapCat/OneBot 原始事件转换为内部统一结构：

```json
{
  "platform": "qq",
  "chatType": "group",
  "groupId": "123456",
  "userId": "789012",
  "messageId": "abc123",
  "rawMessage": "[CQ:at,qq=xxxx] hello",
  "plainText": "hello",
  "nickname": "张三",
  "isAtBot": true,
  "timestamp": 1710000000
}
```

### 字段说明
- `platform`：固定为 qq
- `chatType`：group / private
- `groupId`：群号，建议字符串化
- `userId`：QQ号，建议字符串化
- `messageId`：消息唯一标识
- `rawMessage`：原始消息
- `plainText`：提取后的纯文本
- `nickname`：用户昵称/群名片
- `isAtBot`：是否 @ 机器人
- `timestamp`：事件时间

NapCat 仓库明确建议在较新版本中优先将 `message_id / user_id / group_id` 作为字符串处理，以避免大整数兼容问题。 ([github.com](https://github.com/NapNeko/NapCatQQ?utm_source=openai))

---

## 9. OpenClaw 对接设计

## 9.1 统一请求模型

Node.js 服务发给 OpenClaw 的请求建议统一为：

```json
{
  "session_id": "qq:group:123456:user:789012",
  "text": "帮我解释一下 Redis",
  "metadata": {
    "platform": "qq",
    "chat_type": "group",
    "group_id": "123456",
    "user_id": "789012",
    "nickname": "张三",
    "trigger_type": "at"
  }
}
```

## 9.2 统一响应模型

期望 OpenClaw 返回：

```json
{
  "reply": "Redis 是一个高性能的内存数据库，常用于缓存、计数器和消息队列。",
  "finish_reason": "stop",
  "usage": {
    "prompt_tokens": 100,
    "completion_tokens": 60
  }
}
```

## 9.3 适配要求

OpenClaw 适配层需支持：
- 请求超时控制
- 重试机制
- 非 200 响应处理
- 流式响应拼接
- 错误码统一映射

### 错误映射建议
- `timeout` → “AI 响应超时，请稍后再试”
- `auth_failed` → “AI 服务认证失败”
- `bad_request` → “请求格式错误”
- `server_error` → “AI 服务暂时不可用”

---

## 10. Redis 设计

### 10.1 Key 设计建议

```text
bot:qq:group:{groupId}:enabled
bot:qq:group:{groupId}:mode
bot:qq:group:{groupId}:persona
bot:qq:session:{groupId}:{userId}
bot:qq:ratelimit:user:{userId}
bot:qq:ratelimit:group:{groupId}
bot:qq:blacklist:user:{userId}
bot:qq:blacklist:group:{groupId}
bot:qq:dedup:message:{messageId}
```

### 10.2 用途说明

- `enabled`：该群是否启用机器人
- `mode`：触发模式，如 `at` / `prefix` / `free`
- `persona`：群人格配置
- `session`：群用户会话映射
- `ratelimit`：限流计数器
- `blacklist`：用户/群黑名单
- `dedup`：消息去重，防止重复处理

---

## 11. 限流与防刷设计

群聊机器人必须做限流，否则容易被刷爆。

### 推荐限流规则

#### 用户级限流
- 单用户 10 秒最多 3 次

#### 群级限流
- 单群 5 秒最多 10 次

#### OpenClaw 并发限制
- 单实例最大并发请求数限制
- 超出时直接拒绝或排队

### 防刷策略
- 忽略空消息
- 忽略纯表情/纯图片消息（MVP 阶段）
- 忽略重复消息
- 忽略机器人自身消息
- 超长文本先裁剪再发送到 OpenClaw

---

## 12. 权限控制设计

### 群级控制
- 群白名单
- 群黑名单
- 群管理员可开关机器人

### 用户级控制
- 用户黑名单
- 用户冷却时间
- 高权限命令仅管理员可执行

### 管理员命令建议
- `/bot on`
- `/bot off`
- `/mode at`
- `/mode prefix`
- `/new`
- `/persona tech`
- `/status`

---

## 13. 回复策略设计

## 13.1 基础回复
- 直接发送文本结果

## 13.2 长文本处理
如果 OpenClaw 返回内容过长：
- 分段发送
- 或进行摘要后发送
- 或发送“回复 继续 查看剩余内容”

## 13.3 回复格式建议
群聊中建议保持简洁：
- 避免超长段落
- 优先 3~8 行
- 列表优先于大段文字

## 13.4 失败兜底
- “我刚刚开小差了，请稍后再试”
- “当前请求较多，请稍后重试”

---

## 14. 消息解析设计

QQ群消息可能包含：
- 文本
- @
- 表情
- 图片
- 回复
- 引用
- JSON/XML 卡片

### MVP 阶段建议只支持
- 文本
- @
- 命令前缀

### 后续增强支持
- 图片识别
- 引用上下文
- 文件/卡片解析
- 语音转文字

### 解析输出建议
```json
{
  "text": "帮我总结一下",
  "isAtBot": true,
  "mentions": ["bot_qq"],
  "images": [],
  "quoteMessageId": null
}
```

---

## 15. 服务目录结构建议

```text
qq-openclaw-bot/
├─ src/
│  ├─ app.ts
│  ├─ config/
│  │  ├─ env.ts
│  │  └─ constants.ts
│  ├─ adapters/
│  │  ├─ napcat/
│  │  │  ├─ onebot-client.ts
│  │  │  ├─ onebot-server.ts
│  │  │  └─ message-parser.ts
│  │  └─ openclaw/
│  │     ├─ client.ts
│  │     ├─ dto.ts
│  │     └─ mapper.ts
│  ├─ handlers/
│  │  ├─ group-message.ts
│  │  ├─ private-message.ts
│  │  └─ command-handler.ts
│  ├─ services/
│  │  ├─ chat-service.ts
│  │  ├─ session-service.ts
│  │  ├─ rate-limit-service.ts
│  │  ├─ permission-service.ts
│  │  └─ reply-service.ts
│  ├─ storage/
│  │  ├─ redis.ts
│  │  └─ repositories/
│  ├─ utils/
│  │  ├─ logger.ts
│  │  ├─ text.ts
│  │  └─ chunk.ts
│  └─ types/
│     ├─ onebot.ts
│     └─ chat.ts
├─ .env
├─ package.json
├─ tsconfig.json
└─ README.md
```

---

## 16. 核心模块职责

## 16.1 `onebot-server.ts`
职责：
- 接收 NapCat 的 OneBot 事件
- 做鉴权
- 转换成内部事件模型

## 16.2 `message-parser.ts`
职责：
- 解析原始消息段
- 提取纯文本
- 判断是否 @ 机器人
- 清洗前缀和命令

## 16.3 `group-message.ts`
职责：
- 群消息业务入口
- 调用权限、限流、会话和聊天服务

## 16.4 `openclaw/client.ts`
职责：
- 调 OpenClaw API
- 处理超时、重试、错误映射

## 16.5 `reply-service.ts`
职责：
- 对 AI 返回内容进行裁剪、分段、格式化
- 调用 NapCat 发送回群

---

## 17. 核心处理流程伪代码

### 17.1 群消息入口

```typescript name=src/handlers/group-message.ts
export async function handleGroupMessage(event) {
  if (!event.groupId || !event.userId) return;

  if (await permissionService.isBlockedGroup(event.groupId)) return;
  if (await permissionService.isBlockedUser(event.userId)) return;
  if (event.isSelfMessage) return;

  const parsed = await messageParser.parse(event);
  if (!parsed.shouldTrigger) return;

  const allowed = await rateLimitService.consume(event.groupId, event.userId);
  if (!allowed) {
    await replyService.sendGroupText(event.groupId, "请求太频繁了，请稍后再试。");
    return;
  }

  const sessionId = await sessionService.getOrCreateGroupUserSession(
    event.groupId,
    event.userId
  );

  const reply = await chatService.chat({
    sessionId,
    text: parsed.text,
    metadata: {
      platform: "qq",
      chatType: "group",
      groupId: event.groupId,
      userId: event.userId,
      nickname: event.nickname,
      triggerType: parsed.triggerType
    }
  });

  await replyService.sendAIReply(event.groupId, reply);
}
```

### 17.2 OpenClaw 客户端

```typescript name=src/adapters/openclaw/client.ts
export async function chatWithOpenClaw(payload) {
  const res = await httpClient.post("/chat", {
    session_id: payload.sessionId,
    text: payload.text,
    metadata: payload.metadata
  }, {
    timeout: 30000
  });

  return {
    reply: res.data.reply || "我暂时不知道怎么回答这个问题。",
    usage: res.data.usage || null
  };
}
```

### 17.3 触发判断

```typescript name=src/adapters/napcat/message-parser.ts
export function shouldTriggerMessage(input) {
  if (input.isAtBot) {
    return { shouldTrigger: true, triggerType: "at" };
  }

  if (input.text.startsWith("/ai ")) {
    return { shouldTrigger: true, triggerType: "prefix" };
  }

  if (input.text === "/ai") {
    return { shouldTrigger: true, triggerType: "prefix" };
  }

  return { shouldTrigger: false, triggerType: null };
}
```

---

## 18. 部署建议

## 18.1 部署组成
建议至少部署以下服务：

- NapCat
- Node.js Bot 服务
- Redis
- OpenClaw

## 18.2 部署方式
可以采用：
- Docker Compose
- 单机 systemd
- 容器编排平台

### 推荐开发阶段
- 本机或云主机
- NapCat 与 Node.js 在同一台机器
- Redis 单独容器
- OpenClaw 使用远端服务或本地服务

## 18.3 配置项建议

```env
NODE_ENV=production
PORT=3000

NAPCAT_WS_URL=ws://127.0.0.1:3001
NAPCAT_ACCESS_TOKEN=your_token
BOT_QQ_ID=123456789

REDIS_URL=redis://127.0.0.1:6379

OPENCLAW_BASE_URL=http://127.0.0.1:8080
OPENCLAW_API_KEY=your_api_key
OPENCLAW_TIMEOUT_MS=30000

DEFAULT_TRIGGER_MODE=at_or_prefix
DEFAULT_REPLY_MAX_LENGTH=1200
```

---

## 19. 稳定性与风险说明

NapCat 官方仓库将其描述为基于 NTQQ 的现代协议端实现，并持续维护；同时其社区问题中也能看到在部分环境/版本组合下存在发送超时、长时间运行后异常等情况，这意味着生产部署时需要加入重连、重试、健康检查和监控。 ([github.com](https://github.com/NapNeko/NapCatQQ?utm_source=openai))

### 风险点
- QQ 侧登录与风控不确定性
- NapCat 与 NTQQ 版本兼容性
- 发送接口偶发超时
- AI 服务超时或费用波动
- 群内滥用导致刷屏

### 对策
- 业务层与协议端隔离
- 关键请求增加超时和重试
- 加入消息限流与熔断
- 做服务健康检查
- 重要日志保留原始事件

---

## 20. MVP 最小可行版本建议

### 第一阶段
目标：
- 接收群消息
- 按 `/ai` 或 `@机器人` 触发
- 调 OpenClaw 并回复文本

### 第一阶段只做这些功能
- 仅支持群聊
- 仅支持文字
- 会话按 `groupId:userId`
- Redis 存会话与限流
- 白名单群配置
- 错误日志

### 暂不做
- 图片识别
- 富媒体消息
- 知识库
- 管理后台
- 多机器人协同

---

## 21. 第二阶段增强方向

- 支持私聊
- 支持图片消息转 OpenClaw 多模态
- 支持引用消息作为上下文
- 支持管理员命令
- 支持多群不同人格
- 支持知识库 / RAG
- 支持内容审核
- 支持消息流式输出
- 支持更细粒度的权限系统

---

## 22. 实施顺序建议

### 第 1 步：打通 NapCat 收发
- 接收群消息
- 发送测试消息
- 验证登录、权限和白名单群

### 第 2 步：实现 Node.js 中台
- OneBot 消息接收
- 消息解析
- 触发判断
- 基础日志

### 第 3 步：接入 OpenClaw
- 构建 chat client
- 映射请求/响应
- 实现超时与错误处理

### 第 4 步：引入 Redis
- 会话映射
- 限流
- 去重
- 群配置

### 第 5 步：增强稳定性
- 重连
- 重试
- 健康检查
- 监控告警

---

## 23. 结论

这套方案的核心是：

- 用 **NapCat** 负责 QQ 接入
- 用 **Node.js** 做业务中台
- 用 **OpenClaw** 作为 AI 核心能力
- 用 **Redis** 管理状态、会话和限流

推荐你从最小版本开始，优先完成以下闭环：

1. QQ 群收到消息  
2. Node.js 正确解析  
3. 按规则触发  
4. OpenClaw 返回回答  
5. 回发到群里  

只要这个闭环跑通，后面再逐步增强图片、知识库、管理员控制、多群人格等能力会非常顺畅。

---

## 24. 参考信息

- NapCat 官方仓库说明其为基于 NTQQ 的现代协议端实现，并建议在新版本中对 `message_id / user_id / group_id` 使用字符串类型。 ([github.com](https://github.com/NapNeko/NapCatQQ?utm_source=openai))
- NapCat 社区问题显示，部分版本/环境下可能出现消息发送超时或长时间运行后的稳定性问题，因此需要在方案中显式考虑重试、重连与监控。 ([github.com](https://github.com/NapNeko/NapCatQQ/issues/869?utm_source=openai))