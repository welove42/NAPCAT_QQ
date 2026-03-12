import { config } from "./config.js";
import type {
  NormalizedGroupMessage,
  OpenClawRequest,
  OpenClawResponse,
} from "./types.js";

const HELP_TEXT = [
  "可用触发方式：",
  "1. @机器人 你的问题",
  `2. ${config.autoReplyPrefixes[0] || "/ai"} 你的问题`,
  "3. 发送 帮助 或 help 查看说明",
].join("\n");

function createSessionId(message: NormalizedGroupMessage): string {
  return `qq:group:${message.groupId}:user:${message.userId}`;
}

function buildFallbackReply(text: string): string {
  if (!text) {
    return HELP_TEXT;
  }

  return config.autoReplyTemplate.replace("{message}", text);
}

async function requestOpenClaw(
  payload: OpenClawRequest,
): Promise<string | null> {
  if (!config.openClawApiUrl) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    config.openClawTimeoutMs,
  );

  try {
    const response = await fetch(config.openClawApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.openClawApiKey
          ? { Authorization: `Bearer ${config.openClawApiKey}` }
          : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `OpenClaw 请求失败: ${response.status} ${response.statusText}`,
      );
    }

    const data = (await response.json()) as OpenClawResponse;
    return data.reply?.trim() || null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function buildReply(
  message: NormalizedGroupMessage,
  cleanedText: string,
  triggerType: "at" | "prefix",
): Promise<string> {
  const normalizedText = cleanedText.trim();

  if (!normalizedText || /^(help|帮助)$/i.test(normalizedText)) {
    return HELP_TEXT;
  }

  const payload: OpenClawRequest = {
    session_id: createSessionId(message),
    text: normalizedText,
    metadata: {
      platform: "qq",
      chat_type: "group",
      group_id: message.groupId,
      user_id: message.userId,
      nickname: message.nickname,
      trigger_type: triggerType,
    },
  };

  const openClawReply = await requestOpenClaw(payload);
  return openClawReply || buildFallbackReply(normalizedText);
}
