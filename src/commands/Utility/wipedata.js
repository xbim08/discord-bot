import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, warningEmbed } from '../../utils/embeds.js';
import { getConfirmationButtons } from '../../utils/components.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';

import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('wipedata')
        .setDescription('Xóa toàn bộ dữ liệu cá nhân của bạn khỏi bot (không thể khôi phục)'),

    async execute(interaction, guildConfig, client) {
        try {
            const warningMessage = 
                `⚠️ **HÀNH ĐỘNG NÀY KHÔNG THỂ HOÀN TÁC!** ⚠️\n\n` +
                `Thao tác này sẽ xóa vĩnh viễn **TOÀN BỘ** dữ liệu của bạn trên máy chủ này bao gồm:\n` +
                `• 💰 Số dư kinh tế (ví & ngân hàng)\n` +
                `• 📊 Cấp độ và điểm XP\n` +
                `• 🎒 Vật phẩm trong túi đồ\n` +
                `• 🛍️ Lịch sử mua sắm trong cửa hàng\n` +
                `• 🎂 Thông tin ngày sinh nhật\n` +
                `• 🔢 Dữ liệu bộ đếm\n` +
                `• 📋 Tất cả dữ liệu cá nhân khác\n\n` +
                `**Hành động này không thể khôi phục. Bạn có hoàn toàn chắc chắn không?**`;

            const embed = warningEmbed(warningMessage, '🗑️ Xóa Toàn Bộ Dữ Liệu');

            const confirmButtons = getConfirmationButtons('wipedata');

            await InteractionHelper.safeReply(interaction, {
                embeds: [embed],
                components: [confirmButtons],
                flags: MessageFlags.Ephemeral
            });

            logger.info(`Wipedata command executed - confirmation prompt shown`, {
                userId: interaction.user.id,
                guildId: interaction.guildId
            });
        } catch (error) {
            logger.error(`Wipedata command execution failed`, {
                error: error.message,
                stack: error.stack,
                userId: interaction.user.id,
                guildId: interaction.guildId,
                commandName: 'wipedata'
            });
            await handleInteractionError(interaction, error, {
                commandName: 'wipedata',
                source: 'wipedata_command'
            });
        }
    }
};