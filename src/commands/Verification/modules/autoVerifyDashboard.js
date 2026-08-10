import { botConfig, getColor } from '../../../config/bot.js';
import {
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    RoleSelectMenuBuilder,
    ButtonBuilder,
    ButtonStyle,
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
import { validateAutoVerifyCriteria } from '../../../services/verificationService.js';
import { botHasPermission } from '../../../utils/permissionGuard.js';

const autoVerifyDefaults = botConfig.verification?.autoVerify || {};
const minAccountAgeDays = autoVerifyDefaults.minAccountAge ?? 1;
const maxAccountAgeDays = autoVerifyDefaults.maxAccountAge ?? 365;
const defaultAccountAgeDays = autoVerifyDefaults.defaultAccountAgeDays ?? 7;

// ─── Embed & Menu Builders ────────────────────────────────────────────────────

function buildDashboardEmbed(cfg, guild, conflictSummary = '') {
    const autoVerify = cfg.verification?.autoVerify;
    const autoVerifyRole = autoVerify?.roleId ? guild.roles.cache.get(autoVerify.roleId) : null;
    
    let criteriaDescription = "`Chưa cấu hình`";
    if (autoVerify?.criteria) {
        switch (autoVerify.criteria) {
            case "account_age":
                criteriaDescription = `\`Tuổi tài khoản\` - \`${autoVerify.accountAgeDays} ngày\``;
                break;
            case "none":
                criteriaDescription = `\`Không có tiêu chuẩn\``;
                break;
        }
    }

    const embed = new EmbedBuilder()
        .setTitle('🤖 Bảng điều khiển Xác minh tự động')
        .setDescription(`Quản lý cài đặt xác minh tự động cho **${guild.name}**.\nChọn một tùy chọn bên dưới để thay đổi cài đặt.`)
        .setColor(getColor('info'))
        .addFields(
            { name: '⚙️ Trạng thái hệ thống', value: autoVerify?.enabled ? '✅ Đã bật' : '❌ Đã tắt', inline: true },
            { name: '🏷️ Vai trò mục tiêu', value: autoVerifyRole ? autoVerifyRole.toString() : '`Chưa đặt`', inline: true },
            { name: '🎯 Tiêu chuẩn', value: criteriaDescription, inline: true },
            { name: '📅 Tuổi tài khoản', value: autoVerify?.accountAgeDays ? `\`${autoVerify.accountAgeDays}\` ngày` : '`K/A`', inline: true },
            { name: '\u200B', value: '\u200B', inline: true },
            { name: '\u200B', value: '\u200B', inline: true },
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
        .setCustomId(`autoverify_cfg_${guildId}`)
        .setPlaceholder('Chọn cài đặt cần cấu hình...')
        .addOptions(
            new StringSelectMenuOptionBuilder()
                .setLabel('Thay đổi vai trò')
                .setDescription('Chọn vai trò để cấp tự động')
                .setValue('role')
                .setEmoji('🏷️'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Chỉnh sửa số ngày tuổi tài khoản')
                .setDescription('Đặt tuổi tài khoản tối thiểu tính theo ngày')
                .setValue('account_age')
                .setEmoji('📅'),
        );
}

function buildButtonRow(cfg, guildId, disabled = false) {
    const autoVerifyOn = cfg.verification?.autoVerify?.enabled === true;
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`autoverify_cfg_criteria_${guildId}`)
            .setLabel('Đổi tiêu chuẩn')
            .setStyle(ButtonStyle.Primary)
            .setEmoji('🎯')
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(`autoverify_cfg_toggle_${guildId}`)
            .setLabel('Xác minh tự động')
            .setStyle(autoVerifyOn ? ButtonStyle.Success : ButtonStyle.Danger)
            .setEmoji('🤖')
            .setDisabled(disabled),
    );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function refreshDashboard(rootInteraction, cfg, guildId, client) {
    try {
        const selectMenu = buildSelectMenu(guildId);
        
        // Lấy tóm tắt các xung đột
        let conflictSummary = '';
        try {
            const welcomeConfig = await getWelcomeConfig(client, guildId);
            const verificationEnabled = Boolean(cfg.verification?.enabled);
            const autoRoleConfigured = Boolean(cfg.autoRole) || (Array.isArray(welcomeConfig.roleIds) && welcomeConfig.roleIds.length > 0);
            
            const conflicts = [
                verificationEnabled ? 'Hệ thống xác minh thủ công đang được bật' : null,
                autoRoleConfigured ? 'Tính năng AutoRole đang được cấu hình' : null
            ].filter(Boolean);
            
            if (conflicts.length > 0) {
                conflictSummary = conflicts.join('\n');
            }
        } catch (error) {
            logger.warn('Could not fetch autoverify dashboard conflicts:', error.message);
        }
        
        await InteractionHelper.safeEditReply(rootInteraction, {
            embeds: [buildDashboardEmbed(cfg, rootInteraction.guild, conflictSummary)],
            components: [
                buildButtonRow(cfg, guildId),
                new ActionRowBuilder().addComponents(selectMenu),
            ],
            flags: MessageFlags.Ephemeral,
        });
    } catch (error) {
        logger.debug('Could not refresh autoverify dashboard (interaction may have expired):', error.message);
    }
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export default {
    async execute(interaction, config, client) {
        try {
            const guildId = interaction.guild.id;
            const guildConfig = await getGuildConfig(client, guildId);

            // Kiểm tra xem xác minh tự động đã được cấu hình chưa
            if (!guildConfig.verification?.autoVerify?.enabled) {
                // Kiểm tra các hệ thống gây xung đột
                const welcomeConfig = await getWelcomeConfig(client, guildId);
                const verificationEnabled = Boolean(guildConfig.verification?.enabled);
                const autoRoleConfigured = Boolean(guildConfig.autoRole) || (Array.isArray(welcomeConfig.roleIds) && welcomeConfig.roleIds.length > 0);
                
                const blockingMessage = [];
                if (verificationEnabled) blockingMessage.push('Hệ thống xác minh thủ công đang bật');
                if (autoRoleConfigured) blockingMessage.push('Tính năng AutoRole đang được cấu hình');

                const blockingText = blockingMessage.length > 0 
                    ? `\n\n⚠️ **Để bật AutoVerify, trước tiên bạn phải tắt:**\n${blockingMessage.map(msg => `• ${msg}`).join('\n')}`
                    : '';

                return await InteractionHelper.safeReply(interaction, {
                    embeds: [
                        new EmbedBuilder()
                            .setTitle('🤖 Bảng điều khiển Xác minh tự động')
                            .setDescription(`Xác minh tự động chưa được cấu hình.${blockingText}\n\nSử dụng lệnh \`/autoverify setup\` để bắt đầu thiết lập.`)
                            .setColor(getColor('warning'))
                            .setFooter({ text: 'Bảng điều khiển tự động đóng sau 10 phút không hoạt động' })
                            .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral
                });
            }

            await InteractionHelper.safeDefer(interaction, { ephemeral: true });

            const selectMenu = buildSelectMenu(guildId);
            
            // Lấy tóm tắt xung đột
            let conflictSummary = '';
            try {
                const welcomeConfig = await getWelcomeConfig(client, guildId);
                const verificationEnabled = Boolean(guildConfig.verification?.enabled);
                const autoRoleConfigured = Boolean(cfg.autoRole) || (Array.isArray(welcomeConfig.roleIds) && welcomeConfig.roleIds.length > 0);
                
                const conflicts = [
                    verificationEnabled ? 'Hệ thống xác minh thủ công đang được bật' : null,
                    autoRoleConfigured ? 'Tính năng AutoRole đang được cấu hình' : null
                ].filter(Boolean);
                
                if (conflicts.length > 0) {
                    conflictSummary = conflicts.join('\n');
                }
            } catch (error) {
                logger.warn('Could not fetch autoverify dashboard conflicts:', error.message);
            }

            await InteractionHelper.safeEditReply(interaction, {
                embeds: [buildDashboardEmbed(guildConfig, interaction.guild, conflictSummary)],
                components: [
                    buildButtonRow(guildConfig, guildId),
                    new ActionRowBuilder().addComponents(selectMenu),
                ],
                flags: MessageFlags.Ephemeral,
            });

            // ── Select collector ──────────────────────────────────────────────
            const collector = interaction.channel.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                filter: i =>
                    i.user.id === interaction.user.id && i.customId === `autoverify_cfg_${guildId}`,
                time: 600_000,
            });

            collector.on('collect', async selectInteraction => {
                const selectedOption = selectInteraction.values[0];
                try {
                    switch (selectedOption) {
                        case 'role':
                            await handleRole(selectInteraction, interaction, guildConfig, guildId, client);
                            break;
                        case 'account_age':
                            await handleAccountAge(selectInteraction, interaction, guildConfig, guildId, client);
                            break;
                    }
                } catch (error) {
                    if (error instanceof LughxBotError) {
                        logger.debug(`Autoverify config validation error: ${error.message}`);
                    } else {
                        logger.error('Unexpected autoverify dashboard error:', error);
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

            // ── Button collector for buttons ─────────────────────────────────────
            const btnCollector = interaction.channel.createMessageComponentCollector({
                componentType: ComponentType.Button,
                filter: i =>
                    i.user.id === interaction.user.id && 
                    (i.customId === `autoverify_cfg_toggle_${guildId}` || i.customId === `autoverify_cfg_criteria_${guildId}`),
                time: 600_000,
            });

            btnCollector.on('collect', async btnInteraction => {
                try {
                    if (btnInteraction.customId === `autoverify_cfg_criteria_${guildId}`) {
                        await handleCriteria(btnInteraction, interaction, guildConfig, guildId, client);
                    } else if (btnInteraction.customId === `autoverify_cfg_toggle_${guildId}`) {
                        await btnInteraction.deferUpdate().catch(() => null);
                        guildConfig.verification.autoVerify.enabled = !guildConfig.verification.autoVerify.enabled;
                        await setGuildConfig(client, guildId, guildConfig);
                        
                        await btnInteraction.followUp({
                            embeds: [
                                successEmbed(
                                    '✅ Đã cập nhật trạng thái',
                                    `Xác minh tự động hiện đã **${guildConfig.verification.autoVerify.enabled ? 'được bật' : 'bị tắt'}**.`,
                                ),
                            ],
                            flags: MessageFlags.Ephemeral,
                        });

                        await refreshDashboard(interaction, guildConfig, guildId, client);
                    }
                } catch (err) {
                    logger.debug('Button interaction error:', err.message);
                }
            });

            collector.on('end', async (collected, reason) => {
                if (reason === 'time') {
                    btnCollector.stop();
                    try {
                        const timeoutEmbed = new EmbedBuilder()
                            .setTitle('⏰ Bảng điều khiển đã hết thời gian')
                            .setDescription('Bảng điều khiển này đã đóng do không có hoạt động. Vui lòng chạy lại lệnh để tiếp tục.')
                            .setColor(getColor('error'));
                        await InteractionHelper.safeEditReply(interaction, {
                            embeds: [timeoutEmbed],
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
            logger.error('Unexpected error in autoverify_dashboard:', error);
            throw new LughxBotError(
                `Auto-verification dashboard failed: ${error.message}`,
                ErrorTypes.UNKNOWN,
                'Không thể mở bảng điều khiển xác minh tự động.',
            );
        }
    },
};

// ─── Handle Criteria ──────────────────────────────────────────────────────────

async function handleCriteria(selectInteraction, rootInteraction, guildConfig, guildId, client) {
    if (!selectInteraction.deferred) {
        await selectInteraction.deferUpdate().catch(() => null);
    }
    
    const criteriaEmbed = new EmbedBuilder()
        .setTitle('🎯 Chọn tiêu chuẩn xác minh')
        .setDescription('Chọn tiêu chuẩn để tự động xác minh người dùng')
        .setColor(getColor('info'));

    const criteriaMenu = new StringSelectMenuBuilder()
        .setCustomId('autoverify_criteria_select')
        .setPlaceholder('Chọn tiêu chuẩn...')
        .addOptions(
            new StringSelectMenuOptionBuilder()
                .setLabel(`Tuổi tài khoản (lớn hơn ${defaultAccountAgeDays} ngày)`)
                .setDescription('Người dùng có tài khoản cũ hơn số ngày này sẽ được xác minh tự động')
                .setValue('account_age'),
            new StringSelectMenuOptionBuilder()
                .setLabel('Không tiêu chuẩn (Xác minh tất cả)')
                .setDescription('Tất cả người dùng sẽ nhận được vai trò ngay lập tức')
                .setValue('none'),
        );

    await selectInteraction.followUp({
        embeds: [criteriaEmbed],
        components: [new ActionRowBuilder().addComponents(criteriaMenu)],
        flags: MessageFlags.Ephemeral,
    });

    const criteriaCollector = rootInteraction.channel.createMessageComponentCollector({
        componentType: ComponentType.StringSelect,
        filter: i =>
            i.user.id === selectInteraction.user.id && i.customId === 'autoverify_criteria_select',
        time: 60_000,
        max: 1,
    });

    criteriaCollector.on('collect', async criteriaInteraction => {
        await criteriaInteraction.deferUpdate();
        const newCriteria = criteriaInteraction.values[0];

        guildConfig.verification.autoVerify.criteria = newCriteria;
        
        if (newCriteria !== 'account_age') {
            guildConfig.verification.autoVerify.accountAgeDays = null;
        } else if (!guildConfig.verification.autoVerify.accountAgeDays) {
            guildConfig.verification.autoVerify.accountAgeDays = defaultAccountAgeDays;
        }

        await setGuildConfig(client, guildId, guildConfig);

        let criteriaDisplay = '';
        switch (newCriteria) {
            case 'account_age':
                criteriaDisplay = `Tuổi tài khoản (${guildConfig.verification.autoVerify.accountAgeDays} ngày)`;
                break;
            case 'none':
                criteriaDisplay = 'Không tiêu chuẩn';
                break;
        }

        await criteriaInteraction.followUp({
            embeds: [successEmbed('✅ Đã cập nhật tiêu chuẩn', `Tiêu chuẩn xác minh tự động đã thay đổi thành **${criteriaDisplay}**.`)],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, guildConfig, guildId, client);
    });

    criteriaCollector.on('end', (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
            selectInteraction
                .followUp({
                    embeds: [errorEmbed('Hết thời gian', 'Không có tiêu chuẩn nào được chọn. Cài đặt không thay đổi.')],
                    flags: MessageFlags.Ephemeral,
                })
                .catch(() => {});
        }
    });
}

// ─── Handle Role ──────────────────────────────────────────────────────────────

async function handleRole(selectInteraction, rootInteraction, guildConfig, guildId, client) {
    await selectInteraction.deferUpdate();

    const roleSelect = new RoleSelectMenuBuilder()
        .setCustomId('autoverify_role_select')
        .setPlaceholder('Chọn một vai trò...')
        .setMaxValues(1);

    await selectInteraction.followUp({
        embeds: [
            new EmbedBuilder()
                .setTitle('🏷️ Vai trò xác minh tự động')
                .setDescription('Chọn vai trò sẽ cấp cho người dùng được xác minh tự động.')
                .setColor(getColor('info')),
        ],
        components: [new ActionRowBuilder().addComponents(roleSelect)],
        flags: MessageFlags.Ephemeral,
    });

    const roleCollector = rootInteraction.channel.createMessageComponentCollector({
        componentType: ComponentType.RoleSelect,
        filter: i =>
            i.user.id === selectInteraction.user.id && i.customId === 'autoverify_role_select',
        time: 60_000,
        max: 1,
    });

    roleCollector.on('collect', async roleInteraction => {
        await roleInteraction.deferUpdate();
        const role = roleInteraction.roles.first();

        if (role.id === rootInteraction.guild.id || role.managed) {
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

        const botMember = rootInteraction.guild.members.me;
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

        guildConfig.verification.autoVerify.roleId = role.id;
        await setGuildConfig(client, guildId, guildConfig);

        await roleInteraction.followUp({
            embeds: [successEmbed('✅ Đã cập nhật vai trò', `Vai trò xác minh tự động đã được đặt thành ${role}.`)],
            flags: MessageFlags.Ephemeral,
        });

        await refreshDashboard(rootInteraction, guildConfig, guildId, client);
    });

    roleCollector.on('end', (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
            selectInteraction
                .followUp({
                    embeds: [errorEmbed('Hết thời gian', 'Chưa có vai trò nào được chọn. Cài đặt không thay đổi.')],
                    flags: MessageFlags.Ephemeral,
                })
                .catch(() => {});
        }
    });
}

// ─── Handle Account Age ────────────────────────────────────────────────────────

async function handleAccountAge(selectInteraction, rootInteraction, guildConfig, guildId, client) {
    const modal = new ModalBuilder()
        .setCustomId('autoverify_account_age_modal')
        .setTitle('Đặt yêu cầu tuổi tài khoản')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('age_input')
                    .setLabel('Tuổi tài khoản tối thiểu (ngày)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder(`Từ ${minAccountAgeDays} đến ${maxAccountAgeDays}`)
                    .setValue((guildConfig.verification.autoVerify.accountAgeDays || defaultAccountAgeDays).toString())
                    .setRequired(true),
            ),
        );

    await selectInteraction.showModal(modal);

    const submitted = await selectInteraction
        .awaitModalSubmit({
            filter: i =>
                i.customId === 'autoverify_account_age_modal' && i.user.id === selectInteraction.user.id,
            time: 120_000,
        })
        .catch(() => null);

    if (!submitted) return;

    const inputValue = submitted.fields.getTextInputValue('age_input').trim();
    const days = parseInt(inputValue, 10);

    if (isNaN(days) || days < minAccountAgeDays || days > maxAccountAgeDays) {
        await submitted.reply({
            embeds: [errorEmbed('Dữ liệu nhập không hợp lệ', `Vui lòng nhập một số trong khoảng từ ${minAccountAgeDays} đến ${maxAccountAgeDays}.`)],
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    guildConfig.verification.autoVerify.accountAgeDays = days;
    await setGuildConfig(client, guildId, guildConfig);

    await submitted.reply({
        embeds: [successEmbed('✅ Đã cập nhật tuổi tài khoản', `Yêu cầu tuổi tài khoản tối thiểu đã được đặt thành **${days} ngày**.`)],
        flags: MessageFlags.Ephemeral,
    });

    await refreshDashboard(rootInteraction, guildConfig, guildId, client);
}