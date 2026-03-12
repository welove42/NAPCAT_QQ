import "dotenv/config";

function parseCsv(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }

  return value.toLowerCase() === "true";
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
}

const napCatWsUrl = process.env.NAPCAT_WS_URL?.trim();

if (!napCatWsUrl) {
  throw new Error("缺少环境变量 NAPCAT_WS_URL");
}

export const config = {
  napCatWsUrl,
  napCatAccessToken: process.env.NAPCAT_ACCESS_TOKEN?.trim() || "",
  botQq: process.env.BOT_QQ?.trim() || "",
  allowedGroupIds: new Set(parseCsv(process.env.ALLOWED_GROUP_IDS)),
  autoReplyPrefixes: parseCsv(process.env.AUTO_REPLY_PREFIX || "/ai,#ai"),
  autoReplyTemplate:
    process.env.AUTO_REPLY_TEMPLATE?.trim() || "收到你的消息：{message}",
  replyMentionUser: parseBoolean(process.env.REPLY_MENTION_USER, true),
  openClawApiUrl: process.env.OPENCLAW_API_URL?.trim() || "",
  openClawApiKey: process.env.OPENCLAW_API_KEY?.trim() || "",
  openClawTimeoutMs: parseNumber(process.env.OPENCLAW_TIMEOUT_MS, 20_000),
};
