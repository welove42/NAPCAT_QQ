import { config } from "./config.js";
import type {
  NormalizedGroupMessage,
  OneBotGroupMessageEvent,
  OneBotMessageSegment,
} from "./types.js";

function getSegments(event: OneBotGroupMessageEvent): OneBotMessageSegment[] {
  if (Array.isArray(event.message)) {
    return event.message;
  }

  return [];
}

function stripCqCode(value: string): string {
  return value
    .replace(/\[CQ:[^\]]+\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPlainText(event: OneBotGroupMessageEvent): string {
  if (typeof event.message === "string") {
    return stripCqCode(event.message);
  }

  if (Array.isArray(event.message)) {
    return event.message
      .filter((segment) => segment.type === "text")
      .map((segment) => segment.data?.text || "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }

  return stripCqCode(event.raw_message || "");
}

function detectAtBot(event: OneBotGroupMessageEvent): boolean {
  if (!config.botQq) {
    return false;
  }

  const segments = getSegments(event);
  if (
    segments.some(
      (segment) =>
        segment.type === "at" &&
        String(segment.data?.qq || "") === config.botQq,
    )
  ) {
    return true;
  }

  return (event.raw_message || "").includes(`[CQ:at,qq=${config.botQq}]`);
}

export function normalizeGroupMessage(
  event: OneBotGroupMessageEvent,
): NormalizedGroupMessage | null {
  if (event.post_type !== "message" || event.message_type !== "group") {
    return null;
  }

  const groupId = String(event.group_id || "").trim();
  const userId = String(event.user_id || "").trim();

  if (!groupId || !userId) {
    return null;
  }

  return {
    groupId,
    userId,
    messageId: String(
      event.message_id || `${groupId}:${userId}:${event.time || Date.now()}`,
    ),
    rawMessage: event.raw_message || "",
    plainText: extractPlainText(event),
    nickname: event.sender?.card || event.sender?.nickname || userId,
    isAtBot: detectAtBot(event),
    timestamp: event.time || Math.floor(Date.now() / 1000),
  };
}

export function getTriggeredText(message: NormalizedGroupMessage): {
  triggered: boolean;
  cleanedText: string;
  triggerType: "at" | "prefix" | null;
} {
  const prefixes = config.autoReplyPrefixes;
  const plainText = message.plainText.trim();

  if (message.isAtBot) {
    return {
      triggered: true,
      cleanedText: plainText,
      triggerType: "at",
    };
  }

  const matchedPrefix = prefixes.find((prefix) => plainText.startsWith(prefix));

  if (!matchedPrefix) {
    return {
      triggered: false,
      cleanedText: plainText,
      triggerType: null,
    };
  }

  return {
    triggered: true,
    cleanedText: plainText.slice(matchedPrefix.length).trim(),
    triggerType: "prefix",
  };
}
