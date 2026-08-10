import { getColor } from '../../config/bot.js';
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('generatepassword')
        .setDescription('Tạo một mật khẩu ngẫu nhiên, mạnh mẽ và an toàn')
        .addIntegerOption(option =>
            option.setName('length')
                .setDescription('Độ dài mật khẩu (Mặc định: 16, Tối đa: 50)')
                .setMinValue(8)
                .setMaxValue(50)
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('uppercase')
                .setDescription('Bao gồm chữ cái in hoa (A-Z)')
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('numbers')
                .setDescription('Bao gồm chữ số (0-9)')
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('symbols')
                .setDescription('Bao gồm ký tự đặc biệt (!@#$%^&*)')
                .setRequired(false)),

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction, {
            flags: MessageFlags.Ephemeral
        });

        if (!deferSuccess) {
            logger.warn('GeneratePassword interaction defer failed', {
                userId: interaction.user?.id,
                guildId: interaction.guildId,
                commandName: 'generatepassword'
            });
            return;
        }

        try {
            const length = interaction.options.getInteger('length') || 16;
            const includeUppercase = interaction.options.getBoolean('uppercase') ?? true;
            const includeNumbers = interaction.options.getBoolean('numbers') ?? true;
            const includeSymbols = interaction.options.getBoolean('symbols') ?? true;
            
            if (length < 8 || length > 50) {
                await InteractionHelper.safeEditReply(interaction, {
                    embeds: [errorEmbed('❌ Độ dài không hợp lệ', 'Độ dài mật khẩu phải từ 8 đến 50 ký tự. Bạn đã nhập: ' + length)],
                });
                return;
            }
        
            const lowercase = 'abcdefghijklmnopqrstuvwxyz';
            const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
            const numbers = '0123456789';
            const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';
            
            let chars = lowercase;
            if (includeUppercase) chars += uppercase;
            if (includeNumbers) chars += numbers;
            if (includeSymbols) chars += symbols;
            
            let password = '';
            const randomValues = new Uint32Array(length);
            crypto.getRandomValues(randomValues);
            
            for (let i = 0; i < length; i++) {
                const randomIndex = randomValues[i] % chars.length;
                password += chars[randomIndex];
            }
            
            if (includeUppercase && !/[A-Z]/.test(password)) {
                const randomIndex = Math.floor(Math.random() * length);
                const randomUpper = uppercase[Math.floor(Math.random() * uppercase.length)];
                password = password.substring(0, randomIndex) + randomUpper + password.substring(randomIndex + 1);
            }
            
            if (includeNumbers && !/[0-9]/.test(password)) {
                const randomIndex = Math.floor(Math.random() * length);
                const randomNumber = numbers[Math.floor(Math.random() * numbers.length)];
                password = password.substring(0, randomIndex) + randomNumber + password.substring(randomIndex + 1);
            }
            
            if (includeSymbols && !/[!@#$%^&*()_+\-=\[\]{}|;:,.<>?]/.test(password)) {
                const randomIndex = Math.floor(Math.random() * length);
                const randomSymbol = symbols[Math.floor(Math.random() * symbols.length)];
                password = password.substring(0, randomIndex) + randomSymbol + password.substring(randomIndex + 1);
            }
            
            let strength = 'Yếu';
            let strengthEmoji = '🔴';
            let strengthColor = getColor('error');
            
            const hasLower = /[a-z]/.test(password);
            const hasUpper = /[A-Z]/.test(password);
            const hasNumber = /[0-9]/.test(password);
            const hasSymbol = /[^a-zA-Z0-9]/.test(password);
            
            const uniqueChars = new Set(password).size;
            const uniqueRatio = uniqueChars / password.length;
            
            let score = 0;
            score += password.length * 4;
            score += (password.length - (password.match(/[a-z]/g) || []).length) * 2;
            score += (password.length - (password.match(/[A-Z]/g) || []).length) * 2;
            score += (password.match(/[0-9]/g) || []).length * 4;
            score += (password.match(/[^a-zA-Z0-9]/g) || []).length * 6;
            
            if (uniqueRatio < 0.5) score *= 0.7;
            if (hasLower && hasUpper) score *= 1.2;
            if (hasNumber) score *= 1.2;
            if (hasSymbol) score *= 1.3;
            
            if (score > 80) {
                strength = 'Rất mạnh';
                strengthEmoji = '🟢';
                strengthColor = getColor('success');
            } else if (score > 60) {
                strength = 'Mạnh';
                strengthEmoji = '🟢';
                strengthColor = getColor('success');
            } else if (score > 40) {
                strength = 'Khá';
                strengthEmoji = '🟡';
                strengthColor = getColor('warning');
            } else if (score > 20) {
                strength = 'Yếu';
                strengthEmoji = '🟠';
                strengthColor = getColor('warning');
            }
            
            // Xử lý danh sách các loại ký tự có trong mật khẩu
            const containsList = [];
            if (hasLower) containsList.push('Chữ thường');
            if (hasUpper) containsList.push('Chữ hoa');
            if (hasNumber) containsList.push('Chữ số');
            if (hasSymbol) containsList.push('Ký tự đặc biệt');

            const embed = successEmbed(
                '🔑 Tạo mật khẩu thành công',
                `**Mật khẩu:** ||\`${password}\`||\n` +
                `**Độ dài:** ${password.length} ký tự\n` +
                `**Độ bảo mật:** ${strengthEmoji} ${strength}\n` +
                `**Bao gồm:** ${containsList.join(', ')}`
            ).setColor(strengthColor);
            
            await InteractionHelper.safeEditReply(interaction, { 
                embeds: [embed],
            });
        } catch (error) {
            await handleInteractionError(interaction, error, {
                type: 'command',
                commandName: 'generatepassword'
            });
        }
    },
};