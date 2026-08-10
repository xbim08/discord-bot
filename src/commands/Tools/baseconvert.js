import { SlashCommandBuilder } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getColor } from '../../config/bot.js';

const BASE_ALPHABETS = {
    'BIN': { base: 2, prefix: '0b', name: 'Nhị phân', alphabet: '01' },
    'OCT': { base: 8, prefix: '0o', name: 'Bát phân', alphabet: '0-7' },
    'DEC': { base: 10, prefix: '', name: 'Thập phân', alphabet: '0-9' },
    'HEX': { base: 16, prefix: '0x', name: 'Thập lục phân', alphabet: '0-9A-F' },
    'B64': { base: 64, prefix: 'b64:', name: 'Base64', alphabet: 'A-Za-z0-9+/=' },
    'B36': { base: 36, prefix: '', name: 'Base36', alphabet: '0-9A-Z' },
    'B58': { base: 58, prefix: '', name: 'Base58', alphabet: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz' },
    'B62': { base: 62, prefix: '', name: 'Base62', alphabet: '0-9A-Za-z' },
};

const BASE_NAMES = Object.entries(BASE_ALPHABETS).map(([key, { name }]) => ({ name: `${key} (${name})`, value: key }));
const BASE_CHARSETS = {
    BIN: '01',
    OCT: '01234567',
    DEC: '0123456789',
    HEX: '0123456789ABCDEF',
    B36: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    B58: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
    B62: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
};

function parseBigIntFromBase(value, baseKey) {
    if (baseKey === 'B64') {
        const bytes = Buffer.from(value, 'base64');
        return bytes.reduce((acc, byte) => (acc * 256n) + BigInt(byte), 0n);
    }
    const charset = BASE_CHARSETS[baseKey];
    if (!charset) throw new Error(`Hệ cơ số không hỗ trợ: ${baseKey}`);

    const normalized = ['BIN', 'OCT', 'DEC', 'HEX', 'B36'].includes(baseKey) ? value.toUpperCase() : value;
    let result = 0n;
    const base = BigInt(charset.length);

    for (const char of normalized) {
        const digit = charset.indexOf(char);
        if (digit < 0) throw new Error(`Ký tự '${char}' không hợp lệ trong hệ cơ số ${baseKey}`);
        result = (result * base) + BigInt(digit);
    }
    return result;
}

function formatBigIntToBase(value, baseKey) {
    if (baseKey === 'B64') {
        if (value === 0n) return Buffer.from([0]).toString('base64');
        const bytes = [];
        let n = value;
        while (n > 0n) {
            bytes.unshift(Number(n & 0xffn));
            n >>= 8n;
        }
        return Buffer.from(bytes).toString('base64');
    }
    const charset = BASE_CHARSETS[baseKey];
    if (!charset) throw new Error(`Hệ cơ số không hỗ trợ: ${baseKey}`);
    if (value === 0n) return '0';

    const base = BigInt(charset.length);
    let n = value;
    let output = '';
    while (n > 0n) {
        const index = Number(n % base);
        output = charset[index] + output;
        n /= base;
    }
    return output;
}

export default {
    data: new SlashCommandBuilder()
        .setName('baseconvert')
        .setDescription('Chuyển đổi số giữa các hệ cơ số')
        .addStringOption(option =>
            option.setName('number')
                .setDescription('Số cần chuyển đổi')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('from')
                .setDescription('Hệ cơ số nguồn')
                .setRequired(true)
                .addChoices(...BASE_NAMES))
        .addStringOption(option =>
            option.setName('to')
                .setDescription('Hệ cơ số đích (mặc định: tất cả)')
                .setRequired(false)
                .addChoices(...BASE_NAMES)),

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction);
        if (!deferSuccess) return;

        try {
            const numberStr = interaction.options.getString('number').trim();
            const fromBase = interaction.options.getString('from');
            const toBase = interaction.options.getString('to');
            
            const { prefix: fromPrefix, name: fromName } = BASE_ALPHABETS[fromBase];
            const cleanNumber = fromPrefix && numberStr.startsWith(fromPrefix) ? numberStr.slice(fromPrefix.length) : numberStr;
            
            if (!cleanNumber) {
                const embed = errorEmbed('❌ Đầu vào trống', 'Bạn phải cung cấp một số để chuyển đổi.\n\n**Ví dụ:** `/baseconvert number:1010 from:BIN to:DEC`');
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
            }
            
            const alphabet = BASE_ALPHABETS[fromBase].alphabet;
            const regex = new RegExp(`^[${alphabet}]+$`, 'i');
            
            if (!regex.test(cleanNumber)) {
                const embed = errorEmbed(`❌ ${fromName} không hợp lệ`, `Bạn đã nhập: \`${cleanNumber}\`\n\nCác ký tự hợp lệ: \`${alphabet}\``);
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
            }
            
            let decimalValue;
            try {
                decimalValue = parseBigIntFromBase(cleanNumber, fromBase);
            } catch (error) {
                const embed = errorEmbed('⚠️ Chuyển đổi thất bại', 'Số quá lớn để xử lý. Vui lòng thử với số nhỏ hơn.');
                embed.setColor(getColor('error'));
                return InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
            }
            
            if (toBase) {
                const { prefix: toPrefix, name: toName } = BASE_ALPHABETS[toBase];
                try {
                    const result = formatBigIntToBase(decimalValue, toBase);
                    const embed = successEmbed(
                        '🔄 Kết quả chuyển đổi',
                        `**Từ ${fromName} (${fromBase}):** \`${fromPrefix}${cleanNumber}\`\n` +
                        `**Sang ${toName} (${toBase}):** \`${toPrefix}${result}\`\n` +
                        `**Thập phân:** \`${decimalValue.toLocaleString()}\``
                    );
                    embed.setColor(getColor('success'));
                    await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
                } catch (error) {
                    const embed = errorEmbed(`⚠️ Không thể chuyển sang ${toName}`, 'Kết quả có thể quá lớn hoặc không tương thích.');
                    embed.setColor(getColor('error'));
                    await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
                }
            } else {
                let description = `**Đầu vào (${fromName}):** \`${fromPrefix}${cleanNumber}\`\n`;
                description += `**Thập phân:** \`${decimalValue.toLocaleString()}\`\n\n`;
                
                for (const [baseKey, { prefix, name }] of Object.entries(BASE_ALPHABETS)) {
                    if (baseKey === fromBase) continue;
                    try {
                        const value = formatBigIntToBase(decimalValue, baseKey);
                        description += `**${name} (${baseKey}):** \`${prefix}${value}\`\n`;
                    } catch (error) {
                        description += `**${name} (${baseKey}):** *Quá lớn để chuyển đổi*\n`;
                    }
                }
                
                const embed = successEmbed('🔄 Kết quả chuyển đổi', description);
                embed.setColor(getColor('primary'));
                await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
            }
        } catch (error) {
            await handleInteractionError(interaction, error, { type: 'command', commandName: 'baseconvert' });
        }
    },
};