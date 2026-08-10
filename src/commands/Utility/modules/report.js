import { getColor } from '../../../config/bot.js';
import { createEmbed, errorEmbed } from '../../../utils/embeds.js';
import { getGuildConfig } from '../../../services/guildConfig.js';
import { InteractionHelper } from '../../../utils/interactionHelper.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';
import { logger } from '../../../utils/logger.js';

export default {
    async execute(interaction, config, client) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction, { ephemeral: true });
        if (!deferSuccess) {
            logger.warn('Report interaction defer failed', { userId: interaction.user.id, guildId: interaction.guildId });
            return;
        }

        const targetUser = interaction.options.getUser('user');
        const reason = interaction.options.getString('reason');
        const guildId = interaction.guildId;

        const guildConfig = await getGuildConfig(client, guildId);
        const reportChannelId = guildConfig.reportChannelId;

        if (!reportChannelId) {
            return InteractionHelper.safeEditReply(interaction, {
                embeds: [errorEmbed('Yêu cầu thiết lập', 'Kênh báo cáo chưa được thiết lập. Vui lòng yêu cầu quản trị viên sử dụng lệnh `/report setchannel` trước.')],
            });
        }

        const reportChannel = interaction.guild.channels.cache.get(reportChannelId);
        if (!reportChannel) {
            return InteractionHelper.safeEditReply(interaction, {
                embeds: [errorEmbed('Kênh không tồn tại', 'Kênh báo cáo đã được cấu hình hiện không tồn tại hoặc không thể truy cập. Vui lòng yêu cầu quản trị viên thiết lập lại.')],
            });
        }

        try {
            const reportEmbed = createEmbed({
                title: `🚨 BÁO CÁO NGƯỜI DÙNG MỚI: ${targetUser.tag}`,
                description: `**Người báo cáo:** ${interaction.user.tag} (\`${interaction.user.id}\`)\n**Người bị báo cáo:** ${targetUser.tag} (\`${targetUser.id}\`)`,
            })
                .setColor(getColor('error'))
                .setThumbnail(targetUser.displayAvatarURL())
                .addFields(
                    { name: 'Lý do', value: reason },
                    { name: 'Báo cáo tại kênh', value: interaction.channel.toString(), inline: true },
                    { name: 'Thời gian', value: new Date().toUTCString(), inline: true },
                );

            await reportChannel.send({
                content: `<@&${interaction.guild.ownerId}> Có báo cáo mới!`,
                embeds: [reportEmbed],
            });

            await InteractionHelper.safeEditReply(interaction, {
                embeds: [createEmbed({ title: '✅ Đã gửi báo cáo', description: `Báo cáo của bạn đối với **${targetUser.tag}** đã được ghi nhận và gửi tới đội ngũ quản trị. Cảm ơn bạn!` })],
            });

            logger.info('Report submitted', {
                userId: interaction.user.id,
                reportedUserId: targetUser.id,
                guildId,
                reasonLength: reason.length,
            });
        } catch (error) {
            logger.error('report error:', error);
            await handleInteractionError(interaction, error, { commandName: 'report', source: 'report' });
        }
    },
};