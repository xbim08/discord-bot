import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { getColor } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('time')
        .setDescription('Lấy thời gian hiện tại theo các múi giờ khác nhau')
        .addStringOption(option =>
            option.setName('timezone')
                .setDescription('Múi giờ cần hiển thị (ví dụ: UTC, Asia/Ho_Chi_Minh, America/New_York)')
                .setRequired(false)),

    async execute(interaction) {
        await InteractionHelper.safeExecute(
            interaction,
            async () => {
                const timezone = interaction.options.getString('timezone') || 'UTC';

                let timeString;
                try {
                    timeString = new Date().toLocaleString('vi-VN', {
                        timeZone: timezone,
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        timeZoneName: 'short'
                    });
                } catch (error) {
                    logger.warn(`Invalid timezone requested: ${timezone}`);
                    const embed = errorEmbed('Múi giờ không hợp lệ', 'Múi giờ không hợp lệ. Vui lòng sử dụng định dạng múi giờ hợp lệ (ví dụ: UTC, Asia/Ho_Chi_Minh, America/New_York, Europe/London)');
                    embed.setColor(getColor('error'));
                    await InteractionHelper.safeEditReply(interaction, {
                        embeds: [embed],
                    });
                    return;
                }

                const now = new Date();
                const unixTimestamp = Math.floor(now.getTime() / 1000);

                const embed = successEmbed(
                    '🕒 Thời gian hiện tại',
                    `**${timezone}:** ${timeString}\n` +
                    `**Dấu thời gian Unix (Unix Timestamp):** \`${unixTimestamp}\`\n` +
                    `**Chuỗi ISO (ISO String):** \`${now.toISOString()}\``
                );

                await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
            },
            'Không thể lấy thời gian hiện tại. Vui lòng thử lại.',
            {
                autoDefer: true,
                deferOptions: { flags: MessageFlags.Ephemeral }
            }
        );
    },
};