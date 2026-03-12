import { config } from "./config.js";
import { logger } from "./logger.js";
import type { OpenClawRequest, OpenClawResponse } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmedValue = value.trim();
  return trimmedValue ? trimmedValue : null;
}

function readContentParts(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const text = value
    .map((item) => {
      if (typeof item === "string") {
        return item;
      }

      if (!isRecord(item)) {
        return "";
      }

      return readString(item.text) || readString(item.content) || "";
    })
    .join("")
    .trim();

  return text || null;
}

function extractChoiceText(choice: unknown): string | null {
  if (!isRecord(choice)) {
    return null;
  }

  const directText = readString(choice.text);
  if (directText) {
    return directText;
  }

  const message = isRecord(choice.message) ? choice.message : null;
  if (message) {
    const messageText =
      readString(message.content) || readContentParts(message.content);
    if (messageText) {
      return messageText;
    }
  }

  const delta = isRecord(choice.delta) ? choice.delta : null;
  if (delta) {
    return readString(delta.content) || readContentParts(delta.content);
  }

  return null;
}

function extractReply(payload: unknown): string | null {
  if (typeof payload === "string") {
    return readString(payload);
  }

  if (!isRecord(payload)) {
    return null;
  }

  const directReply =
    readString(payload.reply) ||
    readString(payload.answer) ||
    readString(payload.content) ||
    readString(payload.message) ||
    readString(payload.output_text);
  if (directReply) {
    return directReply;
  }

  const nestedData = isRecord(payload.data) ? payload.data : null;
  if (nestedData) {
    const nestedReply =
      readString(nestedData.reply) ||
      readString(nestedData.answer) ||
      readString(nestedData.content) ||
      readString(nestedData.message) ||
      readString(nestedData.output_text);
    if (nestedReply) {
      return nestedReply;
    }
  }

  if (Array.isArray(payload.choices)) {
    for (const choice of payload.choices) {
      const choiceText = extractChoiceText(choice);
      if (choiceText) {
        return choiceText;
      }
    }
  }

  return null;
}

function summarizePayload(payload: unknown): string | undefined {
  if (typeof payload === "string") {
    return payload.slice(0, 200);
  }

  if (!isRecord(payload)) {
    return undefined;
  }

  try {
    return JSON.stringify(payload).slice(0, 400);
  } catch {
    return undefined;
  }
}

export async function requestOpenClaw(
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

    const contentType = response.headers.get("content-type") || "";
    const responseBody = contentType.includes("application/json")
      ? ((await response.json()) as OpenClawResponse)
      : await response.text();

    if (!response.ok) {
      logger.warn(
        {
          status: response.status,
          statusText: response.statusText,
          url: config.openClawApiUrl,
          responseBody: summarizePayload(responseBody),
        },
        "OpenClaw 请求失败，回退到本地模板",
      );
      return null;
    }

    const reply = extractReply(responseBody);
    if (!reply) {
      logger.warn(
        {
          url: config.openClawApiUrl,
          responseBody: summarizePayload(responseBody),
        },
        "OpenClaw 响应中未解析到 reply，回退到本地模板",
      );
      return null;
    }

    return reply;
  } catch (error) {
    logger.warn(
      {
        err: error,
        url: config.openClawApiUrl,
        timeoutMs: config.openClawTimeoutMs,
      },
      "OpenClaw 调用失败，回退到本地模板",
    );
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
