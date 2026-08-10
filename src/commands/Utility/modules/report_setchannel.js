import { PermissionsBitField, ChannelType } from 'discord.js';
import { errorEmbed, successEmbed } from '../../../utils/embeds.js';
import { getGuildConfig, setGuildConfig } from '../../../services/guildConfig.js';
import { InteractionHelper } from '../../../utils/interactionHelper.js';
import { logger } from '../../../utils/logger.js';

export default {
    async execute(interaction, config, client) {
        if (!interaction.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
            return InteractionHelper.safeReply(interaction, {
                embeds: [errorEmbed('Bị từ chối truy cập', 'Bạn cần có quyền **Quản lý máy chủ (Manage Server)** để thiết lập kênh báo cáo.')],
                ephemeral: true,
            });
        }

        const channel = interaction.options.getChannel('channel');
        const guildId = interaction.guildId;

        try {
            const guildConfig = await getGuildConfig(client, guildId);
            guildConfig.reportChannelId = channel.id;
            await setGuildConfig(client, guildId, guildConfig);

            return InteractionHelper.safeReply(interaction, {
                embeds: [successEmbed('✅ Đã thiết lập kênh báo cáo', `Tất cả các báo cáo mới từ giờ sẽ được gửi tới ${channel}.`)],
                ephemeral: true,
            });
        } catch (error) {
            logger.error('report_setchannel error:', error);
            return InteractionHelper.safeReply(interaction, {
                embeds: [errorEmbed('Lỗi cơ sở dữ liệu', 'Không thể lưu cấu hình kênh báo cáo.')],
                ephemeral: true,
            });
        }
    },
};