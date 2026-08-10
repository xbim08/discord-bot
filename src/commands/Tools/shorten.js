import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { getColor } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName("shorten")
        .setDescription("Rút gọn liên kết URL bằng dịch vụ is.gd")
        .addStringOption(option =>
            option
                .setName("url")
                .setDescription("Liên kết URL cần rút gọn")
                .setRequired(true)
        )
        .addStringOption(option =>
            option
                .setName("custom")
                .setDescription("Phần đuôi URL tùy chỉnh (không bắt buộc)")
                .setRequired(false)
        )
        .setDMPermission(false),
    category: "Công cụ",

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction, {
            flags: MessageFlags.Ephemeral
        });
        if (!deferSuccess) {
            logger.warn(`Shorten interaction defer failed`, {
                userId: interaction.user.id,
                guildId: interaction.guildId,
                commandName: 'shorten'
            });
            return;
        }

        try {
            const url = interaction.options.getString("url");
            const custom = interaction.options.getString("custom");

            try {
                new URL(url);
            } catch (e) {
                const embed = errorEmbed("URL không hợp lệ", "Định dạng URL không hợp lệ. Vui lòng bao gồm http:// hoặc https://");
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            }

            if (custom && !/^[a-zA-Z0-9_-]+$/.test(custom)) {
                const embed = errorEmbed("URL tùy chỉnh không hợp lệ", "URL tùy chỉnh chỉ được chứa chữ cái, chữ số, dấu gạch dưới và dấu gạch ngang.");
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            }

            let apiUrl = `https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`;
            if (custom) {
                apiUrl += `&shorturl=${encodeURIComponent(custom)}`;
            }

            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);

            let response;
            try {
                response = await fetch(apiUrl, {
                    signal: controller.signal,
                    headers: {
                        'User-Agent': 'LughxBot URL Shortener/1.0'
                    }
                });
            } catch (networkError) {
                const message = networkError?.name === 'AbortError'
                    ? 'Dịch vụ rút gọn URL đã hết thời gian phản hồi. Vui lòng thử lại sau giây lát.'
                    : 'Hiện tại không thể kết nối tới dịch vụ rút gọn URL. Vui lòng thử lại sau.';
                const embed = errorEmbed('Lỗi kết nối mạng', message);
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            } finally {
                clearTimeout(timeout);
            }

            if (!response.ok) {
                const embed = errorEmbed('Rút gọn URL thất bại', `Dịch vụ rút gọn trả về mã lỗi HTTP ${response.status}. Vui lòng thử lại sau.`);
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            }

            const shortUrl = await response.text();

            try {
                new URL(shortUrl);
            } catch (e) {
                if (shortUrl.includes("already exists")) {
                    const embed = errorEmbed("URL đã tồn tại", "Đuôi URL tùy chỉnh đó đã được sử dụng. Vui lòng thử một tên khác.");
                    embed.setColor(getColor('error'));
                    return InteractionHelper.safeEditReply(interaction, {
                        embeds: [embed],
                    });
                } else if (shortUrl.includes("invalid")) {
                    const embed = errorEmbed("URL không hợp lệ", "URL không hợp lệ. Vui lòng bao gồm http:// hoặc https://");
                    embed.setColor(getColor('error'));
                    return InteractionHelper.safeEditReply(interaction, {
                        embeds: [embed],
                    });
                }
                const embed = errorEmbed("Rút gọn URL thất bại", `Tạo liên kết rút gọn thất bại: ${shortUrl}`);
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [embed],
                });
            }

            const embed = successEmbed("Rút gọn URL thành công", `Đây là liên kết đã rút gọn của bạn: ${shortUrl}`);
            embed.setColor(getColor('success'));
            await InteractionHelper.safeEditReply(interaction, {
                embeds: [embed],
            });
        } catch (error) {
            await handleInteractionError(interaction, error, {
                type: 'command',
                commandName: 'shorten'
            });
        }
    },
};