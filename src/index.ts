import { config } from "./config.js";
import { logger } from "./logger.js";
import { OneBotClient } from "./onebot-client.js";

function main(): void {
  const client = new OneBotClient();

  logger.info(
    {
      napcatWsUrl: config.napCatWsUrl,
      allowedGroupIds: Array.from(config.allowedGroupIds),
      prefixes: config.autoReplyPrefixes,
      openClawEnabled: Boolean(config.openClawApiUrl),
    },
    "机器人启动中",
  );

  client.start();
}

main();
