// Snapshot of channels in the UmaKraft Discord guild.
// IDs are stored as strings because Discord snowflakes exceed JS safe integers.

export interface ChannelListEntry {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
}

export const CHANNEL_GUILD = {
  id: '1489093959044173935',
  name: 'UmaKraft',
} as const;

export const CHANNEL_LIST: readonly ChannelListEntry[] = [
  // NOTICE
  { id: '1489093959874515069', name: 'announcement', type: 0, parentId: '1504331647598985376' },
  { id: '1576865372332753068', name: 'landing-site', type: 0, parentId: '1504331647598985376' },
  { id: '1504331647598985376', name: 'NOTICE', type: 4, parentId: null },

  // Bot-commands
  { id: '1578031100704591953', name: 'bot-commands', type: 0, parentId: '1578030746386563182' },
  { id: '1578031253456953404', name: 'bot-notify', type: 0, parentId: '1578030746386563182' },
  { id: '1586387774129315900', name: 'fan-gain-tracker', type: 0, parentId: '1578030746386563182' },
  { id: '1578030746386563182', name: 'Bot-commands', type: 4, parentId: null },

  // Pvp
  { id: '1576868522238414899', name: 'champion-meeting', type: 0, parentId: '1503712326258528347' },
  { id: '1503772777247932637', name: 'race-result', type: 0, parentId: '1503712326258528347' },
  { id: '1503712446387322920', name: 'room-match', type: 0, parentId: '1503712326258528347' },
  { id: '1503712326258528347', name: 'Pvp', type: 4, parentId: null },

  // SOCIAL-HUB
  { id: '1503926454516191232', name: 'chat', type: 0, parentId: '1489093959874515067' },
  { id: '1553741027792257114', name: 'pakatube-tv-dash', type: 0, parentId: '1489093959874515067' },
  { id: '1576864134480269392', name: 'transfer', type: 15, parentId: '1489093959874515067' },
  { id: '1489093959874515067', name: 'SOCIAL-HUB', type: 4, parentId: null },

  // Off-Topic-SocialHub
  { id: '1524589489018765453', name: 'chat-off-topic', type: 0, parentId: '1524588078570672290' },
  { id: '1524588078570672290', name: 'Off-Topic-SocialHub', type: 4, parentId: null },

  // Media
  { id: '1503715352507453492', name: 'comic-strip', type: 0, parentId: '1503714643300847657' },
  { id: '1503714966233026620', name: 'images', type: 0, parentId: '1503714643300847657' },
  { id: '1503715139692531722', name: 'music-video-playlist', type: 0, parentId: '1503714643300847657' },
  { id: '1503714894871138344', name: 'video-clip', type: 0, parentId: '1503714643300847657' },
  { id: '1503714643300847657', name: 'Media', type: 4, parentId: null },

  // Gacha
  { id: '1491462951012405449', name: 'gacha-result', type: 0, parentId: '1503926915700883546' },
  { id: '1503926915700883546', name: 'Gacha', type: 4, parentId: null },

  // Gooners
  { id: '1534875750317162626', name: 'gooners-for-everyone', type: 0, parentId: '1534875659388850176' },
  { id: '1534875659388850176', name: 'Gooners', type: 4, parentId: null },

  // Livestreaming-for-everyone
  { id: '1489093959874515070', name: 'career-livestream', type: 2, parentId: '1504487533004980254' },
  { id: '1504487654161649674', name: 'champion-meeting-livestream', type: 2, parentId: '1504487533004980254' },
  { id: '1504487533004980254', name: 'Livestreaming-for-everyone', type: 4, parentId: null },

  // Root
  { id: '1569585912780693583', name: 'server-hub', type: 20, parentId: null },
];

export function findChannelById(channelId: string): ChannelListEntry | null {
  return CHANNEL_LIST.find((channel) => channel.id === channelId) ?? null;
}

export function findChannelByName(name: string): ChannelListEntry | null {
  const normalized = name.trim().toLowerCase();
  return CHANNEL_LIST.find((channel) => channel.name.toLowerCase() === normalized) ?? null;
}

export function listChannelsByType(type: number): ChannelListEntry[] {
  return CHANNEL_LIST.filter((channel) => channel.type === type);
}
