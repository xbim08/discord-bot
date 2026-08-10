import { SlashCommandBuilder, ChannelType } from 'discord.js';
import { errorEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

import report from './modules/report.js';
import reportSetchannel from './modules/report_setchannel.js';

export default {
    data: new SlashCommandBuilder()
        .setName('report')
        .setDescription('Báo cáo người dùng cho quản trị viên, hoặc cấu hình kênh nhận báo cáo.')
        .setDMPermission(false)
        .addSubcommand(subcommand =>
            subcommand
                .setName('file')
                .setDescription('Gửi báo cáo người dùng tới đội ngũ quản trị máy chủ.')
                .addUserOption(option =>
                    option
                        .setName('user')
                        .setDescription('Người dùng bạn muốn báo cáo.')
                        .setRequired(true),
                )
                .addStringOption(option =>
                    option
                        .setName('reason')
                        .setDescription('Lý do báo cáo (vui lòng cung cấp chi tiết).')
                        .setRequired(true)
                        .setMaxLength(500),
                ),
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('setchannel')
                .setDescription('Thiết lập kênh nhận báo cáo người dùng. (Yêu cầu quyền Quản lý máy chủ)')
                .addChannelOption(option =>
                    option
                        .setName('channel')
                        .setDescription('Kênh văn bản sẽ nhận tin nhắn báo cáo.')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(true),
                ),
        ),
    category: 'Tiện ích',

    async execute(interaction, config, client) {
        try {
            const subcommand = interaction.options.getSubcommand();

            if (subcommand === 'file') {
                return await report.execute(interaction, config, client);
            }

            if (subcommand === 'setchannel') {
                return await reportSetchannel.execute(interaction, config, client);
            }

            return InteractionHelper.safeReply(interaction, {
                embeds: [errorEmbed('Lỗi', 'Lệnh con không xác định.')],
                ephemeral: true,
            });
        } catch (error) {
            logger.error('report command error:', error);
            await handleInteractionError(interaction, error, { commandName: 'report', source: 'report_command' });
        }
    },
};