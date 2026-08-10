import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { createControlButtons, formatTime, startCountdown } from '../../handlers/countdownButtons.js';

const activeCountdowns = new Map();

export { activeCountdowns };

export default {
    data: new SlashCommandBuilder()
        .setName("countdown")
        .setDescription("Bắt đầu một bộ đếm ngược")
        .addIntegerOption((option) =>
            option
                .setName("minutes")
                .setDescription("Số phút để đếm ngược (0-1440)")
                .setMinValue(0)
                .setMaxValue(1440)
                .setRequired(false),
        )
        .addIntegerOption((option) =>
            option
                .setName("seconds")
                .setDescription("Số giây để đếm ngược (0-59)")
                .setMinValue(0)
                .setMaxValue(59)
                .setRequired(false),
        )
        .addStringOption((option) =>
            option
                .setName("title")
                .setDescription("Tiêu đề tùy chọn cho bộ đếm ngược")
                .setRequired(false),
        ),

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction);
        if (!deferSuccess) {
            logger.warn(`Lỗi defer tương tác lệnh countdown`, {
                userId: interaction.user.id,
                guildId: interaction.guildId,
                commandName: 'countdown'
            });
            return;
        }

        try {
            const minutes = interaction.options.getInteger("minutes") || 0;
            const seconds = interaction.options.getInteger("seconds") || 0;
            const title = interaction.options.getString("title") || "Bộ đếm ngược";

            const totalSeconds = minutes * 60 + seconds;

            if (totalSeconds <= 0) {
                throw new Error("Vui lòng chỉ định thời gian ít nhất là 1 giây.");
            }

            if (totalSeconds > 86400) {
                throw new Error("Bộ đếm ngược không thể dài quá 24 giờ.");
            }

            const endTime = Date.now() + totalSeconds * 1000;
            const countdownId = `${interaction.channelId}-${Date.now()}`;

            const row = createControlButtons(countdownId);

            const initialEmbed = successEmbed(
                `⏱️ ${title}`,
                `Thời gian còn lại: **${formatTime(totalSeconds)}**`,
            );

            const message = await interaction.channel.send({
                embeds: [initialEmbed],
                components: [row],
            });

            const countdownData = {
                message,
                endTime,
                remainingTime: totalSeconds * 1000,
                isPaused: false,
                title,
                lastUpdate: Date.now(),
                interval: null,
            };

            activeCountdowns.set(countdownId, countdownData);
            startCountdown(countdownId, countdownData, activeCountdowns);

            await InteractionHelper.safeEditReply(interaction, {
                content: "✅ Đã bắt đầu bộ đếm ngược!",
                flags: MessageFlags.Ephemeral,
            });
        } catch (error) {
            await handleInteractionError(interaction, error, {
                type: 'command',
                commandName: 'countdown'
            });
        }
    },
};