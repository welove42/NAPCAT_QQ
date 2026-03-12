import WebSocket from "ws";

import { config } from "./config.js";
import { logger } from "./logger.js";
import { buildReply } from "./reply-service.js";
import { getTriggeredText, normalizeGroupMessage } from "./message.js";
import type { OneBotGroupMessageEvent, OneBotMessageSegment } from "./types.js";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: NodeJS.Timeout;
}

interface ActionResponse {
  status?: string;
  retcode?: number;
  data?: unknown;
  echo?: string;
}

export class OneBotClient {
  private socket: WebSocket | null = null;

  private reconnectTimer: NodeJS.Timeout | null = null;

  private readonly pendingRequests = new Map<string, PendingRequest>();

  private readonly processedMessageIds = new Map<string, number>();

  start(): void {
    this.connect();
    setInterval(() => this.cleanupProcessedMessageIds(), 60_000).unref();
  }

  private connect(): void {
    const headers = config.napCatAccessToken
      ? { Authorization: `Bearer ${config.napCatAccessToken}` }
      : undefined;

    logger.info({ url: config.napCatWsUrl }, "正在连接 NapCat WebSocket");

    this.socket = new WebSocket(config.napCatWsUrl, { headers });
    this.socket.on("open", () => {
      logger.info("NapCat WebSocket 已连接");
    });

    this.socket.on("message", (data) => {
      this.handleMessage(data.toString());
    });

    this.socket.on("close", (code, reason) => {
      logger.warn(
        { code, reason: reason.toString() },
        "NapCat WebSocket 已断开，准备重连",
      );
      this.scheduleReconnect();
    });

    this.socket.on("error", (error) => {
      logger.error({ err: error }, "NapCat WebSocket 出错");
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return;
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 5_000);
  }

  private handleMessage(raw: string): void {
    let payload: Record<string, unknown>;

    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch (error) {
      logger.warn({ raw, err: error }, "收到无法解析的消息");
      return;
    }

    if (typeof payload.echo === "string") {
      this.resolvePendingRequest(payload as ActionResponse);
      return;
    }

    if (payload.post_type === "message" && payload.message_type === "group") {
      void this.handleGroupMessage(
        payload as unknown as OneBotGroupMessageEvent,
      );
    }
  }

  private resolvePendingRequest(response: ActionResponse): void {
    const pending = response.echo
      ? this.pendingRequests.get(response.echo)
      : undefined;
    if (!pending || !response.echo) {
      return;
    }

    clearTimeout(pending.timer);
    this.pendingRequests.delete(response.echo);

    if (response.status === "ok" || response.retcode === 0) {
      pending.resolve(response.data);
      return;
    }

    pending.reject(
      new Error(`OneBot 动作调用失败: ${response.retcode ?? "unknown"}`),
    );
  }

  private async handleGroupMessage(
    event: OneBotGroupMessageEvent,
  ): Promise<void> {
    const normalizedMessage = normalizeGroupMessage(event);

    if (!normalizedMessage) {
      return;
    }

    if (this.isDuplicateMessage(normalizedMessage.messageId)) {
      return;
    }

    if (
      config.allowedGroupIds.size > 0 &&
      !config.allowedGroupIds.has(normalizedMessage.groupId)
    ) {
      return;
    }

    if (
      normalizedMessage.userId === config.botQq ||
      normalizedMessage.userId === String(event.self_id || "")
    ) {
      return;
    }

    const triggerResult = getTriggeredText(normalizedMessage);
    if (!triggerResult.triggered || !triggerResult.triggerType) {
      return;
    }

    try {
      const reply = await buildReply(
        normalizedMessage,
        triggerResult.cleanedText,
        triggerResult.triggerType,
      );

      await this.sendGroupReply(
        normalizedMessage.groupId,
        normalizedMessage.userId,
        reply,
      );
      logger.info(
        {
          groupId: normalizedMessage.groupId,
          userId: normalizedMessage.userId,
          messageId: normalizedMessage.messageId,
        },
        "群消息已自动回复",
      );
    } catch (error) {
      logger.error(
        { err: error, messageId: normalizedMessage.messageId },
        "处理群消息失败",
      );
    }
  }

  private isDuplicateMessage(messageId: string): boolean {
    if (this.processedMessageIds.has(messageId)) {
      return true;
    }

    this.processedMessageIds.set(messageId, Date.now());
    return false;
  }

  private cleanupProcessedMessageIds(): void {
    const expireAt = Date.now() - 5 * 60_000;

    for (const [messageId, timestamp] of this.processedMessageIds.entries()) {
      if (timestamp < expireAt) {
        this.processedMessageIds.delete(messageId);
      }
    }
  }

  private async sendGroupReply(
    groupId: string,
    userId: string,
    text: string,
  ): Promise<void> {
    const message: string | OneBotMessageSegment[] = config.replyMentionUser
      ? [
          { type: "at", data: { qq: userId } },
          { type: "text", data: { text: ` ${text}` } },
        ]
      : text;

    await this.sendAction("send_group_msg", {
      group_id: groupId,
      message,
    });
  }

  private sendAction(
    action: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("NapCat WebSocket 尚未连接"));
    }

    const echo = `echo_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const payload = JSON.stringify({ action, params, echo });

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(echo);
        reject(new Error(`OneBot 动作超时: ${action}`));
      }, 10_000);

      this.pendingRequests.set(echo, { resolve, reject, timer });
      socket.send(payload, (error) => {
        if (error) {
          clearTimeout(timer);
          this.pendingRequests.delete(echo);
          reject(error);
        }
      });
    });
  }
}
