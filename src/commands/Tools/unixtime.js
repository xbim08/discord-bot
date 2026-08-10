import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { getColor } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('unixtime')
        .setDescription('Lấy dấu thời gian Unix hiện tại'),

    async execute(interaction) {
        await InteractionHelper.safeExecute(
            interaction,
            async () => {
                const now = new Date();
                const unixTimestamp = Math.floor(now.getTime() / 1000);

                const embed = successEmbed(
                    '⏱️ Dấu thời gian Unix hiện tại',
                    `**Số giây kể từ Unix Epoch:** \`${unixTimestamp}\`\n` +
                    `**Số milisecond kể từ Unix Epoch:** \`${now.getTime()}\`\n\n` +
                    `**Thời gian đọc được (UTC):** ${now.toUTCString()}\n` +
                    `**Chuỗi ISO:** ${now.toISOString()}`
                );
                embed.setColor(getColor('success'));

                await InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            },
            'Không thể lấy dấu thời gian Unix. Vui lòng thử lại.',
            {
                autoDefer: true,
                deferOptions: { flags: MessageFlags.Ephemeral }
            }
        );
    },
};