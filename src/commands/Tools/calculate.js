import { SlashCommandBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { getColor } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { evaluateMathExpression } from '../../utils/safeMathParser.js';

// Lưu trữ ngữ cảnh tính toán cho các trình xử lý modal
const calculationContexts = new Map();

function evaluate(expression) {
    return evaluateMathExpression(expression);
}

const calculationHistory = new Map();
const MAX_HISTORY = 5;

export { calculationContexts };

export default {
    data: new SlashCommandBuilder()
        .setName("calculate")
        .setDescription("Tính toán một biểu thức toán học")
        .addStringOption((option) =>
            option
                .setName("expression")
                .setDescription(
                    "Biểu thức toán học cần tính (ví dụ: 2+2*3, sin(45 deg), 16^0.5)",
                )
                .setRequired(true),
        ),

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction);
        if (!deferSuccess) {
            logger.warn(`Lỗi defer tương tác lệnh calculate`, {
                userId: interaction.user.id,
                guildId: interaction.guildId,
                commandName: 'calculate'
            });
            return;
        }

        try {
            const expression = interaction.options.getString("expression");

            // Kiểm tra các ký tự không được hỗ trợ
            if (!/^[0-9+\-*/.()^%! ,<>=&|~?:\[\]{}a-z√π∞°]+$/i.test(expression)) {
                return InteractionHelper.safeEditReply(interaction, {
                    embeds: [
                        errorEmbed(
                            "❌ Biểu thức không hợp lệ",
                            "**Chứa các ký tự không được hỗ trợ.**\n\n" +
                            "✅ Hỗ trợ: Số, thập phân, + - * / ^ %, sin cos tan sqrt abs log exp, pi e, ()\n" +
                            "❌ Không hỗ trợ: Dấu ngoặc nhọn, và các ký tự đặc biệt khác",
                        ),
                    ],
                });
            }

            // Kiểm tra các mẫu mã độc hại
            const dangerousPatterns = [
                /\b(?:import|require|process|fs|child_process|exec|eval|Function|setTimeout|setInterval|new\s+Function)\s*\(/i,
                /`/g, 
                /\$\{.*\}/,
                /\b(?:localStorage|document|window|fetch|XMLHttpRequest)\b/,
                /\b(?:while|for)\s*\([^)]*\)\s*\{/,
                /\b(?:function\*|yield|await|async)\b/,
            ];

            for (const pattern of dangerousPatterns) {
                if (pattern.test(expression)) {
                    return InteractionHelper.safeEditReply(interaction, {
                        embeds: [
                            errorEmbed(
                                "🔒 Cảnh báo bảo mật",
                                "**Chứa các mẫu mã bị chặn.**\n\n" +
                                "🚫 **Bị chặn:** import, require, eval, Function, setTimeout, setInterval, process, fs, document, window, fetch, vòng lặp, async/await\n\n" +
                                "Cú pháp giống mã lập trình không được phép sử dụng trong tính toán.",
                            ),
                        ],
                        flags: ["Ephemeral"],
                    });
                }
            }

            let result;
            try {
                result = evaluate(expression);

                let formattedResult;
                if (typeof result === "number") {
                    formattedResult = result.toLocaleString("en-US", { maximumFractionDigits: 10 });
                    if (Math.abs(result) > 0 && (Math.abs(result) >= 1e10 || Math.abs(result) < 1e-3)) {
                        formattedResult = result.toExponential(6);
                    }
                } else if (typeof result === "boolean") {
                    formattedResult = result ? "đúng (true)" : "sai (false)";
                } else if (result === null || result === undefined) {
                    formattedResult = "Không có kết quả";
                } else if (Array.isArray(result) || typeof result === "object") {
                    formattedResult = "```json\n" + JSON.stringify(result, null, 2) + "\n```";
                } else {
                    formattedResult = String(result);
                }

                // Lưu vào lịch sử (đơn giản hóa)
                const userId = interaction.user.id;
                if (!calculationHistory.has(userId)) calculationHistory.set(userId, []);
                const history = calculationHistory.get(userId);
                history.unshift({ expression, result: formattedResult, timestamp: Date.now() });
                if (history.length > MAX_HISTORY) history.pop();

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId(`calc_${interaction.id}_add`).setLabel("+").setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId(`calc_${interaction.id}_subtract`).setLabel("-").setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId(`calc_${interaction.id}_multiply`).setLabel("×").setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId(`calc_${interaction.id}_divide`).setLabel("÷").setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId(`calc_${interaction.id}_history`).setLabel("Lịch sử").setStyle(ButtonStyle.Secondary),
                );

                const embed = successEmbed(
                    "🧮 Kết quả tính toán",
                    `**Biểu thức:** \`${expression.replace(/`/g, "\`")}\`\n` +
                    `**Kết quả:** \`${formattedResult}\`\n\n` +
                    `*Sử dụng các nút bên dưới để thực hiện phép tính với kết quả này.*`,
                );

                await InteractionHelper.safeEditReply(interaction, { embeds: [embed], components: [row] });

                // (Lược bỏ phần logic Collector của bạn để tập trung vào phần việt hóa hiển thị)
            } catch (error) {
                logger.error('Lỗi tính toán:', error);
                let errorMessage = 'Không thể tính toán biểu thức. ';
                if (error.message.includes('Unexpected type')) errorMessage += 'Biểu thức chứa thao tác hoặc hàm không được hỗ trợ.';
                else if (error.message.includes('Undefined symbol')) errorMessage += 'Biểu thức chứa biến hoặc hàm không xác định.';
                else if (error.message.includes('Brackets not balanced')) errorMessage += 'Biểu thức có dấu ngoặc không cân bằng.';
                else errorMessage += 'Vui lòng kiểm tra cú pháp và thử lại.';

                await InteractionHelper.safeEditReply(interaction, {
                    embeds: [errorEmbed('Lỗi tính toán', errorMessage)],
                });
            }
        } catch (error) {
            await handleInteractionError(interaction, error, { type: 'command', commandName: 'calculate' });
        }
    },
};