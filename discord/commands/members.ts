import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { UmamoeClient } from '../../integration/umamoe/umamoe-client';
import {
  getActiveMembers,
  type ActiveMember,
} from '../../integration/umamoe/members/active-member';
import {
  getInactiveMembers,
  type InactiveMember,
} from '../../integration/umamoe/members/inactive-member';

const log = Logger('discord');

type MemberListMode = 'active' | 'inactive';

export const membersCommand = new SlashCommandBuilder()
  .setName('members')
  .setDescription('List active or inactive members of the configured uma.moe circle.')
  .addStringOption((o) =>
    o
      .setName('status')
      .setDescription('Which members to list.')
      .setRequired(true)
      .addChoices(
        { name: 'Active', value: 'active' },
        { name: 'Inactive', value: 'inactive' },
      ),
  );

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|>~]/g, '\\$&');
}

function formatMemberLine(
  member: ActiveMember | InactiveMember,
  index: number,
): string {
  const name = escapeMarkdown(member.trainerName?.trim() || 'Unknown trainer');
  const stale =
    'daysSinceLastUpdate' in member && member.daysSinceLastUpdate !== null
      ? ` — ${member.daysSinceLastUpdate}d stale`
      : '';
  return `${index + 1}. **${name}** — \`${member.viewerId}\`${stale}`;
}

export async function executeMembersCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  const mode = interaction.options.getString('status', true) as MemberListMode;

  await interaction.deferReply();

  try {
    const client = new UmamoeClient(cfg);
    const { circle, members } = await client.fetchCircle(cfg.umaMoe.circleId);
    const active = getActiveMembers(members);
    const inactive = getInactiveMembers(members);
    const selected = mode === 'inactive' ? inactive : active;

    const lines = selected.map(formatMemberLine);
    const description = lines.length
      ? lines.join('\n')
      : `No ${mode} members found.`;

    const embed = new EmbedBuilder()
      .setTitle(
        `${escapeMarkdown(circle.name)} — ${mode === 'inactive' ? 'Inactive' : 'Active'} members`,
      )
      .setDescription(description)
      .setColor(mode === 'inactive' ? 0x99aab5 : 0x57f287)
      .setFooter({
        text: `Circle ${circle.circle_id} • ${active.length} active • ${inactive.length} inactive`,
      });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('members command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not load members (｡•́︿•̀｡): ${message}`);
  }
}
