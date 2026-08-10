import { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { createEmbed, errorEmbed, successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';
import { getColor } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('randomuser')
        .setDescription('Chọn một thành viên ngẫu nhiên trong máy chủ')
        .addRoleOption(option =>
            option.setName('role')
                .setDescription('Giới hạn chọn trong số các thành viên có vai trò này')
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('bots')
                .setDescription('Bao gồm cả Bot trong danh sách chọn (Mặc định: false)')
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('online')
                .setDescription('Chỉ chọn từ những thành viên đang trực tuyến (Mặc định: false)')
                .setRequired(false))
        .addBooleanOption(option =>
            option.setName('mention')
                .setDescription('Nhắc tới (Tag) thành viên được chọn (Mặc định: false)')
                .setRequired(false)),

    async execute(interaction) {
        const deferSuccess = await InteractionHelper.safeDefer(interaction);
        if (!deferSuccess) {
            logger.warn(`RandomUser interaction defer failed`, {
                userId: interaction.user.id,
                guildId: interaction.guildId,
                commandName: 'randomuser'
            });
            return;
        }

        try {
            if (!interaction.guild) {
                return interaction.editReply({
                    embeds: [errorEmbed('❌ Chỉ dành cho Máy chủ', 'Lệnh này chỉ có thể được sử dụng trong một máy chủ.')],
                });
            }
            
            const role = interaction.options.getRole('role');
            const includeBots = interaction.options.getBoolean('bots') || false;
            const onlineOnly = interaction.options.getBoolean('online') || false;
            const shouldMention = interaction.options.getBoolean('mention') || false;
            
            let members = interaction.guild.members.cache.filter(member => {
                if (member.user.bot && !includeBots) return false;
                
                if (onlineOnly && member.presence?.status === 'offline') return false;
                
                if (role && !member.roles.cache.has(role.id)) return false;
                
                return true;
            });
            
            let memberArray = Array.from(members.values());
            
            if (!includeBots) {
                memberArray = memberArray.filter(member => !member.user.bot);
            }
            
            if (memberArray.length === 0) {
                let errorMessage = 'Không tìm thấy thành viên nào phù hợp với bộ lọc của bạn:';
                if (role) errorMessage = `Không có thành viên nào có vai trò **${role.name}**.`;
                if (onlineOnly) errorMessage = 'Hiện tại không có thành viên nào đang trực tuyến.'; 
                if (role && onlineOnly) errorMessage = `Không có thành viên nào có vai trò **${role.name}** đang trực tuyến.`;
                
                return interaction.editReply({
                    embeds: [errorEmbed('❌ Không tìm thấy thành viên', errorMessage + '\n\nHãy thử điều chỉnh lại các bộ lọc.')],
                    flags: ["Ephemeral"]
                });
            }
            
            const randomIndex = Math.floor(Math.random() * memberArray.length);
            const selectedMember = memberArray[randomIndex];
            
            const user = selectedMember.user;
            const joinDate = selectedMember.joinedAt;
            const roles = selectedMember.roles.cache
                .filter(role => role.id !== interaction.guild.id)
                .sort((a, b) => b.position - a.position)
                .map(role => role.toString())
                .slice(0, 10);
            
            const embed = successEmbed(
                '🎲 Đã chọn thành viên ngẫu nhiên',
                shouldMention ? `${selectedMember}` : `**${user.username}**`
            )
            .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 256 }))
            .addFields(
                { name: '👤 Tên người dùng', value: user.username, inline: true },
                { name: '🤖 Bot', value: user.bot ? 'Có' : 'Không', inline: true },
                { name: `🎭 Vai trò (${roles.length})`, value: roles.length > 0 ? roles.slice(0, 5).join(' ') + (roles.length > 5 ? ` +${roles.length - 5} vai trò khác` : '') : 'Không có vai trò', inline: false }
            )
            .setColor('primary');
            
            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setCustomId(`randomuser_${interaction.user.id}_again`)
                        .setLabel('🎲 Chọn thành viên khác')
                        .setStyle(ButtonStyle.Primary)
                );
            
            const response = await interaction.editReply({
                content: shouldMention ? `${selectedMember}, bạn đã được chọn!` : null,
                embeds: [embed],
                components: [row],
                allowedMentions: { users: shouldMention ? [user.id] : [] }
            });
            
            const filter = (i) => i.customId === `randomuser_${interaction.user.id}_again` && i.user.id === interaction.user.id;
            const collector = response.createMessageComponentCollector({ filter, time: 300000 });
            
            collector.on('collect', async (i) => {
                try {
                    let newMembers = interaction.guild.members.cache.filter(member => {
                        if (member.user.bot && !includeBots) return false;
                        
                        if (onlineOnly && member.presence?.status === 'offline') return false;
                        
                        if (role && !member.roles.cache.has(role.id)) return false;
                        
                        return true;
                    });
                    
                    let newMemberArray = Array.from(newMembers.values());
                    
                    if (!includeBots) {
                        newMemberArray = newMemberArray.filter(member => !member.user.bot);
                    }
                    
                    if (newMemberArray.length === 0) {
                        await i.update({
                            embeds: [errorEmbed('Không tìm thấy thành viên', 'Không tìm thấy thành viên nào phù hợp với tiêu chí.')],
                            components: [row]
                        });
                        return;
                    }
                    
                    const newRandomIndex = Math.floor(Math.random() * newMemberArray.length);
                    const newSelectedMember = newMemberArray[newRandomIndex];
                    const newUser = newSelectedMember.user;
                    
                    const newRoles = newSelectedMember.roles.cache
                        .filter(r => r.id !== interaction.guild.id)
                        .sort((a, b) => b.position - a.position)
                        .map(r => r.toString())
                        .slice(0, 10);
                    
                    const newEmbed = successEmbed(
                        '🎲 Đã chọn thành viên ngẫu nhiên',
                        shouldMention ? `${newSelectedMember}` : `**${newUser.username}**`
                    )
                    .setThumbnail(newUser.displayAvatarURL({ dynamic: true, size: 256 }))
                    .addFields(
                        { name: '👤 Tên người dùng', value: newUser.username, inline: true },
                        { name: '🤖 Bot', value: newUser.bot ? 'Có' : 'Không', inline: true },
                        { name: `🎭 Vai trò (${newRoles.length})`, value: newRoles.length > 0 ? newRoles.slice(0, 5).join(' ') + (newRoles.length > 5 ? ` +${newRoles.length - 5} vai trò khác` : '') : 'Không có vai trò', inline: false }
                    )
                    .setColor(newSelectedMember.displayHexColor || '#3498db');
                    
                    await i.update({
                        content: shouldMention ? `${newSelectedMember}, bạn đã được chọn!` : null,
                        embeds: [newEmbed],
                        components: [row],
                        allowedMentions: { users: shouldMention ? [newUser.id] : [] }
                    });
                    
                } catch (error) {
                    logger.error('Button interaction error:', error);
                    await i.reply({
                        content: 'Đã xảy ra lỗi khi chọn thành viên khác.',
                        flags: ['Ephemeral']
                    });
                }
            });
            
            collector.on('end', () => {
                const disabledRow = ActionRowBuilder.from(row).setComponents(
                    ButtonBuilder.from(row.components[0]).setDisabled(true)
                );
                
                interaction.editReply({ components: [disabledRow] }).catch(console.error);
            });
            
        } catch (error) {
            await handleInteractionError(interaction, error, {
                type: 'command',
                commandName: 'randomuser'
            });
        }
    },
};