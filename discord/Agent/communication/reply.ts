// Communication helpers — reply to Discord messages.

import type { Message, MessageReplyOptions } from 'discord.js';
import {
  renderMessageTemplate,
  type TemplateVariables,
} from './message-template';

export type ReplyContent = string | MessageReplyOptions;

export async function replyToMessage(
  message: Message,
  content: ReplyContent,
  variables?: TemplateVariables,
): Promise<Message> {
  if (typeof content === 'string') {
    return message.reply({
      content: renderMessageTemplate(content, variables),
      allowedMentions: { repliedUser: false },
    });
  }

  const payload =
    typeof content.content === 'string'
      ? { ...content, content: renderMessageTemplate(content.content, variables) }
      : content;
  return message.reply(payload);
}
