// Communication helpers — Discord mention formatting.

export function mentionUser(userId: string): string {
  return `<@${userId}>`;
}

export function mentionRole(roleId: string): string {
  return `<@&${roleId}>`;
}

export function mentionChannel(channelId: string): string {
  return `<#${channelId}>`;
}

export function mentionCommand(name: string, commandId: string): string {
  return `</${name}:${commandId}>`;
}

export type MentionKind = 'user' | 'role' | 'channel';

export function mention(kind: MentionKind, id: string): string {
  switch (kind) {
    case 'user':
      return mentionUser(id);
    case 'role':
      return mentionRole(id);
    case 'channel':
      return mentionChannel(id);
  }
}
