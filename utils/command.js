const { MessageFlags } = require("discord.js");
const { hasRole } = require("./permissions");

const GUILD_ONLY_MESSAGE = "Este comando solo sirve dentro de un servidor.";
const ROLE_MESSAGE = "🚫 No tenés permiso para usar este comando.";

function defineCommand({
  data,
  guildOnly = false,
  roles = [],
  deferReply = false,
  guildMessage,
  roleMessage,
  run
}) {
  return {
    data,

    async execute(interaction) {
      if (deferReply && !interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      }

      const respond = async (payload) => {
        if (interaction.deferred) {
          const editPayload =
            typeof payload === "string" ? payload : { ...payload };
          if (typeof editPayload === "object") delete editPayload.flags;
          await interaction.editReply(editPayload);
        } else if (interaction.replied) {
          await interaction.followUp(payload);
        } else {
          await interaction.reply(payload);
        }
      };

      if (guildOnly && !interaction.inGuild()) {
        await respond({
          content: guildMessage ?? GUILD_ONLY_MESSAGE,
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (
        roles.length > 0 &&
        !roles.some((roleId) => hasRole(interaction, roleId))
      ) {
        await respond({
          content: roleMessage ?? ROLE_MESSAGE,
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      await run(interaction);
    }
  };
}

module.exports = { defineCommand };
