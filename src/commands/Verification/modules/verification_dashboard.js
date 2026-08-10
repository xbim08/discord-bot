import { botConfig, getColor } from '../../../config/bot.js';
import {
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelSelectMenuBuilder,
    RoleSelectMenuBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    MessageFlags,
    ComponentType,
    EmbedBuilder,
} from 'discord.js';
import { InteractionHelper } from '../../../utils/interactionHelper.js';
import { successEmbed, errorEmbed } from '../../../utils/embeds.js';
import { logger } from '../../../utils/logger.js';
import { LughxBotError, ErrorTypes } from '../../../utils/errorHandler.js';
import { getGuildConfig, setGuildConfig } from '../../../services/guildConfig.js';
import { getWelcomeConfig } from '../../../utils/database.js';
import { botHasPermission } from '../../../utils/permissionGuard.js';

// ─── Live Panel Sync ──────────────────────────────────────────────────────────

async function updateLivePanel(guild, cfg) {
    if (!cfg.channelId || !cfg.messageId) return;
    try {
        const channel = guild.channels.cache.get(cfg.channelId);
        if (!channel) return;
        const msg = await channel.messages.fetch(cfg.messageId).catch(() => null);
        if (!msg) return;

        const verifyEmbed = new EmbedBuilder()
            .setTitle('✅ Xác minh máy chủ')
            .setDescription(cfg.message || botConfig.verification.defaultMessage)
            .setColor(getColor('success'));

        const verifyButton = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('verify_user')
                .setLabel(cfg.buttonText || botConfig.verification.defaultButtonText)
                .setStyle(ButtonStyle.Success)
                .setEmoji('✅'),
        );

        await msg.edit({ embeds: [verifyEmbed], components: [verifyButton] });
    } catch (error) {
        logger.warn('Could not update live verification panel:', error.message);
    }
}

// ─── Embed & Menu Builders ────────────────────────────────────────────────────

function buildDashboardEmbed(cfg, guild, verifiedUserCount = 0, conflictSummary = '') {
    const channel = cfg.channelId ? `<#${cfg.channelId}>` : '`Chưa đặt`';
    const role = cfg.roleId ? `<@&${cfg.roleId}>` : '`Chưa đặt`';
    const rawMsg = cfg.message || botConfig.verification.defaultMessage;
    const msgPreview = `\`${rawMsg.length > 60 ? rawMsg.substring(0, 60) + '…' : rawMsg}\``;
    const buttonText = cfg.buttonText || botConfig.verification.defaultButtonText;

    const embed = new EmbedBuilder()
        .setTitle('🔒 Bảng điều khiển Hệ thống Xác minh')
        .setDescription(`Quản lý cài đặt xác minh cho **${guild.name}**.\nChọn một tùy chọn bên dưới để chỉnh sửa cài đặt.`)
        .setColor(getColor('info'))
        .addFields(
            { name: '📢 Kênh xác minh', value: channel, inline: true },
            { name: '🏷️ Vai trò đã xác minh', value: role, inline: true },
            { name: '⚙️ Trạng thái hệ thống', value: cfg.enabled !== false ? '✅ Đã bật' : '❌ Đã tắt', inline: true },
            { name: '🔘 Văn bản nút bấm', value: `\`${buttonText}\``, inline: true },
            { name: '👥 Thành viên đã xác minh', value: `${verifiedUserCount} người dùng`, inline: true },
            { name: '\u200B', value: '\u200B', inline: true },
            { name: '💬 Tin nhắn xác minh', value: msgPreview, inline: false },
        );

    if (conflictSummary) {
        embed.addFields({ name: '⚠️ Xung đột cài đặt', value: conflictSummary, inline: false });
    }

    return embed
        .setFooter({ text: 'Bảng điều khiển tự động đóng sau 10 phút không hoạt động' })
        .setTimestamp();
}

function buildSelectMenu(guildId) {
    return new StringSelectMenuBuilder()
        .setCustomId(`verif_cfg_${guildId}`)
        .setPlaceholder('Chọn cài đặt cần cấu hình...')
        .addOptions(
            new StringSelectMenuOptionBuilder()
                .setLabel('Thay đổi kênh xác minh')
                .setDescription('Đặt kênh nơi bảng xác minh sẽ được gửi')
                .setValue('channel')
                .setEmoji('📢'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Thay đổi vai trò đã xác minh')
                .setDescription('Đặt vai trò sẽ cấp khi người dùng hoàn tất xác minh')
                .setValue('role')
                .setEmoji('🏷️'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Sửa tin nhắn xác minh')
                .setDescription('Tùy chỉnh nội dung tin nhắn hiển thị trên bảng xác minh')
                .setValue('message')
                .setEmoji('💬'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Sửa văn bản nút bấm')
                .setDescription('Thay đổi nhãn hiển thị trên nút xác minh')
                .setValue('button_text')
                .setEmoji('🔘'),
        );
}

function buildButtonRow(cfg, guildId, disabled = false) {
    const systemOn = cfg.enabled !== false;
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`verif_cfg_toggle_${guildId}`)
            .setLabel('Hệ thống xác minh')
            .setStyle(systemOn ? ButtonStyle.Success : ButtonStyle.Danger)
            .setEmoji('🔒')
            .setDisabled(disabled),
    );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function refreshDashboard(rootInteraction, cfg, guildId, client) {
    try {
        const selectMenu = buildSelectMenu(guildId);
        
        let verifiedUserCount = 0;
        let conflictSummary = '';
        
        try {
            const verifiedRole = rootInteraction.guild.roles.cache.get(cfg.roleId);
            if (verifiedRole) {
                verifiedUserCount = verifiedRole.members.size;
            }
            
            const guildConfig = await getGuildConfig(client, guildId);
            const welcomeConfig = await getWelcomeConfig(client, guildId);
            const autoVerifyEnabled = Boolean(guildConfig.verification?.autoVerify?.enabled);
            const autoRoleConfigured = Boolean(guildConfig.autoRole) || (Array.isArray(welcomeConfig.roleIds) && welcomeConfig.roleIds.length > 0);
            
            const conflicts = [
                autoVerifyEnabled ? 'Xác minh tự động (AutoVerify) đang bật' : null,
                autoRoleConfigured ? 'Tính năng AutoRole đang được cấu hình' : null
            ].filter(Boolean);
            
            if (conflicts.length > 0) {
                conflictSummary = conflicts.join('\n');
            }
        } catch (error) {
            logger.warn('Could not fetch verification dashboard details:', error.message);
        }
        
        await InteractionHelper.safeEditReply(rootInteraction, {
            embeds: [buildDashboardEmbed(cfg, rootInteraction.guild, verifiedUserCount, conflictSummary)],
            components: [
                buildButtonRow(cfg, guildId),
                new ActionRowBuilder().addComponents(selectMenu),
            ],
            flags: MessageFlags.Ephemeral,
        });
    } catch (error) {
        logger.debug('Could not refresh verification dashboard (interaction may have expired):', error.message);
    }
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export default {
    async execute(interaction, config, client) {
        try {
            const guildId = interaction.guild.id;
            const guildConfig = await getGuildConfig(client, guildId);
            const cfg = guildConfig.verification;

            if (!cfg?.channelId) {
                throw new LughxBotError(
                    'Verification not configured',
                    ErrorTypes.CONFIGURATION,
                    'Hệ thống xác minh chưa được thiết lập. Vui lòng chạy lệnh `/verification setup` trước.',
                );
            }

            await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

            const selectMenu = buildSelectMenu(guildId);

            let verifiedUserCount = 0;
            let conflictSummary = '';
            
            try {
                const verifiedRole = interaction.guild.roles.cache.get(cfg.roleId);
                if (verifiedRole) {
                    verifiedUserCount = verifiedRole.members.size;
                }
                
                const welcomeConfig = await getWelcomeConfig(client, guildId);
                const autoVerifyEnabled = Boolean(guildConfig.verification?.autoVerify?.enabled);
                const autoRoleConfigured = Boolean(guildConfig.autoRole) || (Array.isArray(welcomeConfig.roleIds) && welcomeConfig.roleIds.length > 0);
                
                const conflicts = [
                    autoVerifyEnabled ? 'Xác minh tự động (AutoVerify) đang bật' : null,
                    autoRoleConfigured ? 'Tính năng AutoRole đang được cấu hình' : null
                ].filter(Boolean);
                
                if (conflicts.length > 0) {
                    conflictSummary = conflicts.join('\n');
                }
            } catch (error) {
                logger.warn('Could not fetch verification dashboard details:', error.message);
            }

            await InteractionHelper.safeEditReply(interaction, {
                embeds: [buildDashboardEmbed(cfg, interaction.guild, verifiedUserCount, conflictSummary)],
                components: [
                    buildButtonRow(cfg, guildId),
                    new ActionRowBuilder().addComponents(selectMenu),
                ],
                flags: MessageFlags.Ephemeral,
            });

            const collector = interaction.channel.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                filter: i =>
                    i.user.id === interaction.user.id && i.customId === `verif_cfg_${guildId}`,
                time: 600_000,
            });

            collector.on('collect', async selectInteraction => {
                const selectedOption = selectInteraction.values[0];
                try {
                    switch (selectedOption) {
                        case 'channel':
                            await handleChannel(selectInteraction, interaction, cfg, guildId, client);
                            break;
                        case 'role':
                            await handleRole(selectInteraction, interaction, cfg, guildId, client);
                            break;
                        case 'message':
                            await handleMessage(selectInteraction, interaction, cfg, guildId, client);
                            break;
                        case 'button_text':
                            await handleButtonText(selectInteraction, interaction, cfg, guildId, client);
                            break;
                    }
                } catch (error) {
                    if (error instanceof LughxBotError) {
                        logger.debug(`Verification config validation error: ${error.message}`);
                    } else {
                        logger.error('Unexpected verification dashboard error:', error);
                    }

                    const errorMessage =
                        error instanceof LughxBotError
                            ? error.userMessage || 'Đã xảy ra lỗi trong quá trình xử lý lựa chọn của bạn.'
                            : 'Đã xảy ra lỗi không mong muốn khi cập nhật cấu hình.';

                    if (!selectInteraction.replied && !selectInteraction.deferred) {
                        await selectInteraction.deferUpdate().catch(() => {});
                    }

                    await selectInteraction
                        .followUp({
                            embeds: [errorEmbed('Lỗi cấu hình', errorMessage)],
                            flags: MessageFlags.Ephemeral,
                        })
                        .catch(() => {});
                }
            });

            // ── Button collector for toggle ──────────────────────────────────
            const btnCollector = interaction.channel.createMessageComponentCollector({
                componentType: ComponentType.Button,
                filter: i =>
                    i.user.id === interaction.user.id &&
                    i.customId === `verif_cfg_toggle_${guildId}`,
                time: 600_000,
            });

            btnCollector.on('collect', async btnInteraction => {
                try {
                    await btnInteraction.deferUpdate().catch(() => null);
                } catch (err) {
                    logger.debug('Button interaction already expired:', err.message);
                    return;
                }
                
                const wasEnabled = cfg.enabled !== false;
                const autoVerifyEnabled = Boolean(guildConfig.verification?.autoVerify?.enabled);

                // Prevent enabling Verification if AutoVerify is enabled
                if (!wasEnabled && autoVerifyEnabled) {
                    await btnInteraction.followUp({
                        embeds: [errorEmbed(
                            '❌ Không thể bật xác minh',
                            'Xác minh tự động (AutoVerify) hiện đang bật. Vui lòng tắt AutoVerify trước khi bật hệ thống xác minh thủ công.\n\nChạy lệnh `/autoverify` để truy cập bảng điều khiển AutoVerify.'
                        )],
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }

                cfg.enabled = !wasEnabled;

                // Disabling — remove the live panel message from the channel
                if (!cfg.enabled && cfg.channelId && cfg.messageId) {
                    const channel = interaction.guild.channels.cache.get(cfg.channelId);
                    if (channel) {
                        try {
                            const msg = await channel.messages.fetch(cfg.messageId).catch(() => null);
                            if (msg) await msg.delete();
                        } catch {
                            // already gone
                        }
                    }
                }

                // Re-enabling — re-post the verification panel in the configured channel
                if (cfg.enabled && cfg.channelId) {
                    const channel = interaction.guild.channels.cache.get(cfg.channelId);
                    if (channel) {
                        try {
                            const verifyEmbed = new EmbedBuilder()
                                .setTitle('✅ Xác minh máy chủ')
                                .setDescription(cfg.message || botConfig.verification.defaultMessage)
                                .setColor(getColor('success'));

                            const verifyButton = new ActionRowBuilder().addComponents(
                                new ButtonBuilder()
                                    .setCustomId('verify_user')
                                    .setLabel(cfg.buttonText || botConfig.verification.defaultButtonText)
                                    .setStyle(ButtonStyle.Success)
                                    .setEmoji('✅'),
                            );

                            const newMsg = await channel.send({ embeds: [verifyEmbed], components: [verifyButton] });
                            cfg.messageId = newMsg.id;
                        } catch (error) {
                            logger.warn('Could not re-post verification panel on re-enable:', error.message);
                        }
                    }
                }

                const latestConfig = await getGuildConfig(client, guildId);
                latestConfig.verification = cfg;
                await setGuildConfig(client, guildId, latestConfig);

                await btnInteraction.followUp({
                    embeds: [
                        successEmbed(
                            '✅ Đã cập nhật hệ thống',
                            `Hệ thống xác minh hiện đã **${cfg.enabled ? 'được bật' : 'bị tắt'}**.`,
                        ),
                    ],
                    flags: MessageFlags.Ephemeral,
                });

                await refreshDashboard(interaction, cfg, guildId, client);
            });

            collector.on('end', async (collected, reason) => {
                if (reason === 'time') {
                    btnCollector.stop();
                    try {
                        await InteractionHelper.safeEditReply(interaction, {
                            embeds: [
                                new EmbedBuilder()
                                    .setTitle('⏰ Bảng điều khiển đã hết thời gian')
                                    .setDescription('Bảng điều khiển này đã đóng do không có hoạt động. Vui lòng chạy lại lệnh để tiếp tục.')
                                    .setColor(getColor('error'))
                            ],
                            components: [],
                            flags: MessageFlags.Ephemeral,
                        });
                    } catch (error) {
                        logger.debug('Could not update dashboard on timeout:', error.message);
                    }
                }
            });
        } catch (error) {
            if (error instanceof LughxBotError) throw error;
            logger.error('Unexpected error in verification_dashboard:', error);
            throw new LughxBotError(
                `Verification dashboard failed: ${error.message}`,
                ErrorTypes.UNKNOWN,
                'Không thể mở bảng điều khiển xác minh.',
            );
        }
    },
};

// ─── Change Verification Channel ─────────────────────────────────────────────

async function handleChannel(selectInteraction, rootInteraction, cfg, guildId, client) {
    await selectInteraction.deferUpdate();

    const channelSelect = new ChannelSelectMenuBuilder()
        .setCustomId('verif_cfg_channel')
        .setPlaceholder('Chọn một kênh văn bản...')
        .addChannelTypes(ChannelType.GuildText)
        .setMaxValues(1);

    await selectInteraction.followUp({
        embeds: [
            new EmbedBuilder()
                .setTitle('📢 Thay đổi kênh xác minh')
                .setDescription(
                    `**Hiện tại:** ${cfg.channelId ? `<#${cfg.channelId}>` : '`Chưa đặt`'}\n\nChọn kênh nơi bảng xác minh sẽ được gửi.\n\n> ⚠️ Bảng xác minh hiện tại sẽ bị xóa và được gửi lại ở kênh mới.`,
                )
                .setColor(getColor('info')),
        ],
        components: [new ActionRowBuilder().addComponents(channelSelect)],
        flags: MessageFlags.Ephemeral,
    });

    const chanCollector = rootInteraction.channel.createMessageComponentCollector({
        componentType: ComponentType.ChannelSelect,
        filter: i =>
            i.user.id === selectInteraction.user.id && i.customId === 'verif_cfg_channel',
        time: 60_000,
        max: 1,
    });

    chanCollector.on('collect', async chanInteraction => {
        await chanInteraction.deferUpdate();
        const newChannel = chanInteraction.channels.first();

        if (!botHasPermission(newChannel, ['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
            await chanInteraction.followUp({
                embeds: [
                    errorEmbed(
                        'Thiếu quyền hạn',
                        `Tôi cần các quyền **Xem kênh (View Channel)**, **Gửi tin nhắn (Send Messages)** và **Chèn liên kết (Embed Links)** trong kênh ${newChannel}.`,
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        // Delete old panel if it exists
        if (cfg.channelId && cfg.messageId) {
            const oldChannel = rootInteraction.guild.channels.cache.get(cfg.channelId);
            if (oldChannel) {
                try {
                    const oldMsg = await oldChannel.messages.fetch(cfg.messageId).catch(() => null);
                    if (oldMsg) await oldMsg.delete();
                } catch {
                    // already gone
                }
            }
        }

        // Post new panel in the new channel (only if system is enabled)
        if (cfg.enabled !== false) {
            try {
                const verifyEmbed = new EmbedBuilder()
                    .setTitle('✅ Xác minh máy chủ')
                    .setDescription(cfg.message || botConfig.verification.defaultMessage)
                    .setColor(getColor('success'));

                const verifyButton = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('verify_user')
                        .setLabel(cfg.buttonText || botConfig.verification.defaultButtonText)
                        .setStyle(ButtonStyle.Success)
                        .setEmoji('✅'),
                );

                const newMsg = await newChannel.send({ embeds: [verifyEmbed], components: [verifyButton] });
                cfg.messageId = newMsg.id;
            } catch (error) {
                logger.warn('Could not post verification panel in new channel:', error.message);
            }
        }

        cfg.channelId = newChannel.id;
        const latestConfig = await getGuildConfig(client, guildId);
        latestConfig.verification = cfg;
        await setGuildConfig(client, guildId, latestConfig);

        await chanInteraction.followUp({
            embeds: [successEmbed('✅ Đã cập nhật kênh', `Bảng xác minh đã được chuyển sang ${newChannel}.`)],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, cfg, guildId, client);
    });

    chanCollector.on('end', (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
            selectInteraction
                .followUp({
                    embeds: [errorEmbed('Hết thời gian', 'Chưa chọn kênh nào. Cài đặt không thay đổi.')],
                    flags: MessageFlags.Ephemeral,
                })
                .catch(() => {});
        }
    });
}

// ─── Change Verified Role ─────────────────────────────────────────────────────

async function handleRole(selectInteraction, rootInteraction, cfg, guildId, client) {
    await selectInteraction.deferUpdate();

    const roleSelect = new RoleSelectMenuBuilder()
        .setCustomId('verif_cfg_role')
        .setPlaceholder('Chọn một vai trò...')
        .setMaxValues(1);

    await selectInteraction.followUp({
        embeds: [
            new EmbedBuilder()
                .setTitle('🏷️ Thay đổi vai trò đã xác minh')
                .setDescription(
                    `**Hiện tại:** ${cfg.roleId ? `<@&${cfg.roleId}>` : '`Chưa đặt`'}\n\nChọn vai trò sẽ cấp khi người dùng hoàn tất xác minh.`,
                )
                .setColor(getColor('info')),
        ],
        components: [new ActionRowBuilder().addComponents(roleSelect)],
        flags: MessageFlags.Ephemeral,
    });

    const roleCollector = rootInteraction.channel.createMessageComponentCollector({
        componentType: ComponentType.RoleSelect,
        filter: i =>
            i.user.id === selectInteraction.user.id && i.customId === 'verif_cfg_role',
        time: 60_000,
        max: 1,
    });

    roleCollector.on('collect', async roleInteraction => {
        await roleInteraction.deferUpdate();
        const role = roleInteraction.roles.first();
        const guild = rootInteraction.guild;
        const botMember = guild.members.me;

        if (role.id === guild.id || role.managed) {
            await roleInteraction.followUp({
                embeds: [
                    errorEmbed(
                        'Vai trò không hợp lệ',
                        'Vui lòng chọn một vai trò bình thường có thể gán được (không phải @everyone hoặc vai trò do bot quản lý).',
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        if (role.position >= botMember.roles.highest.position) {
            await roleInteraction.followUp({
                embeds: [
                    errorEmbed(
                        'Vai trò quá cao',
                        'Vai trò được chọn phải nằm dưới vai trò cao nhất của bot trong thứ tự vai trò của máy chủ.',
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        cfg.roleId = role.id;
        const latestConfig = await getGuildConfig(client, guildId);
        latestConfig.verification = cfg;
        await setGuildConfig(client, guildId, latestConfig);

        await roleInteraction.followUp({
            embeds: [successEmbed('✅ Đã cập nhật vai trò', `Vai trò xác minh đã được đặt thành ${role}.`)],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, cfg, guildId, client);
    });

    roleCollector.on('end', (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
            selectInteraction
                .followUp({
                    embeds: [errorEmbed('Hết thời gian', 'Chưa chọn vai trò nào. Cài đặt không thay đổi.')],
                    flags: MessageFlags.Ephemeral,
                })
                .catch(() => {});
        }
    });
}

// ─── Edit Verification Message ────────────────────────────────────────────────

async function handleMessage(selectInteraction, rootInteraction, cfg, guildId, client) {
    try {
        const modal = new ModalBuilder()
            .setCustomId('verif_cfg_message')
            .setTitle('Sửa tin nhắn xác minh')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                        .setCustomId('message_input')
                        .setLabel('Tin nhắn hiển thị trên bảng xác minh')
                        .setStyle(TextInputStyle.Paragraph)
                        .setValue(cfg.message || botConfig.verification.defaultMessage)
                        .setMaxLength(2000)
                        .setMinLength(1)
                        .setRequired(true),
                ),
            );

        await selectInteraction.showModal(modal);

        const submitted = await selectInteraction
            .awaitModalSubmit({
                filter: i =>
                    i.customId === 'verif_cfg_message' && i.user.id === selectInteraction.user.id,
                time: 120_000,
            })
            .catch(() => null);

        if (!submitted) return;

        cfg.message = submitted.fields.getTextInputValue('message_input').trim();

        const latestConfig = await getGuildConfig(client, guildId);
        latestConfig.verification = cfg;
        await setGuildConfig(client, guildId, latestConfig);

        await updateLivePanel(rootInteraction.guild, cfg);

        await submitted.reply({
            embeds: [successEmbed('✅ Đã cập nhật tin nhắn', 'Bảng xác minh đã được cập nhật với nội dung tin nhắn mới.')],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, cfg, guildId, client);
    } catch (error) {
        logger.error('Error in handleMessage:', error);
    }
}

// ─── Edit Button Text ─────────────────────────────────────────────────────────

async function handleButtonText(selectInteraction, rootInteraction, cfg, guildId, client) {
    try {
        const modal = new ModalBuilder()
            .setCustomId('verif_cfg_button_text')
            .setTitle('Sửa văn bản nút bấm')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                        .setCustomId('button_text_input')
                        .setLabel('Nhãn của nút bấm (tối đa 80 ký tự)')
                        .setStyle(TextInputStyle.Short)
                        .setValue(cfg.buttonText || botConfig.verification.defaultButtonText)
                        .setMaxLength(80)
                        .setMinLength(1)
                        .setRequired(true),
                ),
            );

        await selectInteraction.showModal(modal);

        const submitted = await selectInteraction
            .awaitModalSubmit({
                filter: i =>
                    i.customId === 'verif_cfg_button_text' && i.user.id === selectInteraction.user.id,
                time: 120_000,
            })
            .catch(() => null);

        if (!submitted) return;

        cfg.buttonText = submitted.fields.getTextInputValue('button_text_input').trim();

        const latestConfig = await getGuildConfig(client, guildId);
        latestConfig.verification = cfg;
        await setGuildConfig(client, guildId, latestConfig);

        await updateLivePanel(rootInteraction.guild, cfg);

        await submitted.reply({
            embeds: [successEmbed('✅ Đã cập nhật văn bản nút bấm', `Nút xác minh hiện hiển thị là **${cfg.buttonText}**.`)],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, cfg, guildId, client);
    } catch (error) {
        logger.error('Error in handleButtonText:', error);
    }
}