import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { handleInteractionError } from '../../utils/errorHandler.js';

import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
  data: new SlashCommandBuilder()
    .setName("avatar")
    .setDescription("Hiển thị ảnh đại diện (avatar) của người dùng")
    .addUserOption((option) =>
      option
        .setName("target")
        .setDescription(
          "Người dùng bạn muốn xem ảnh đại diện (mặc định là chính bạn)",
        ),
    ),

  async execute(interaction) {
    try {
      const user = interaction.options.getUser("target") || interaction.user;
      const avatarUrl = user.displayAvatarURL({ size: 2048, dynamic: true });

      const embed = createEmbed({ 
        title: `Ảnh đại diện của ${user.username}`, 
        description: `[Liên kết tải về](${avatarUrl})` 
      })
        .setImage(avatarUrl);

      await InteractionHelper.safeReply(interaction, { embeds: [embed] });
      logger.info(`Avatar command executed`, {
        userId: interaction.user.id,
        targetUserId: user.id,
        guildId: interaction.guildId
      });
    } catch (error) {
      logger.error(`Avatar command execution failed`, {
        error: error.message,
        stack: error.stack,
        userId: interaction.user.id,
        guildId: interaction.guildId,
        commandName: 'avatar'
      });
      await handleInteractionError(interaction, error, {
        commandName: 'avatar',
        source: 'avatar_command'
      });
    }
  }
};