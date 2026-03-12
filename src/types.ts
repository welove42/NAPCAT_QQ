export interface OneBotMessageSegment {
  type: string;
  data?: Record<string, string>;
}

export interface OneBotSender {
  user_id?: number | string;
  nickname?: string;
  card?: string;
}

export interface OneBotGroupMessageEvent {
  time?: number;
  self_id?: number | string;
  post_type: "message";
  message_type: "group";
  sub_type?: string;
  message_id?: number | string;
  user_id?: number | string;
  group_id?: number | string;
  raw_message?: string;
  message?: string | OneBotMessageSegment[];
  sender?: OneBotSender;
}

export interface NormalizedGroupMessage {
  groupId: string;
  userId: string;
  messageId: string;
  rawMessage: string;
  plainText: string;
  nickname: string;
  isAtBot: boolean;
  timestamp: number;
}

export interface OpenClawRequest {
  session_id: string;
  text: string;
  metadata: {
    platform: "qq";
    chat_type: "group";
    group_id: string;
    user_id: string;
    nickname: string;
    trigger_type: "at" | "prefix";
  };
}

export interface OpenClawResponse {
  reply?: string;
  answer?: string;
  content?: string;
  message?: string;
  output_text?: string;
  data?: Record<string, unknown>;
  choices?: Array<Record<string, unknown>>;
}
