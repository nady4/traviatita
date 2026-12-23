const { Events, MessageFlags } = require("discord.js");
const config = require("../config");
const { editDeferredReply } = require("../utils/interactionResponse");

const interactions = {
  dias: require("../interactions/dias"),
  hormonas: require("../interactions/hormonas"),
  quilombo: require("../interactions/quilombo"),
  notify: require("../interactions/notify"),
  purgar: require("../interactions/purgar")
};

if (config.verificationEnabled) {
  interactions.verificacion = require("../interactions/verificacion");
}

async function dispatch(interaction) {
  if (interaction.isChatInputCommand()) {
    const command = interaction.client.commands.get(interaction.commandName);
    if (!command) return;
    await command.execute(interaction);
    return;
  }

  if (!interaction.isButton() && !interaction.isModalSubmit()) return;

  const [prefix] = interaction.customId.split(":");
  const handler = interactions[prefix];
  if (!handler) return;

  if (interaction.isButton() && handler.button) {
    await handler.button(interaction);
  } else if (interaction.isModalSubmit() && handler.modal) {
    await handler.modal(interaction);
  }
}

module.exports = {
  name: Events.InteractionCreate,

  async execute(interaction) {
    try {
      await dispatch(interaction);
    } catch (err) {
      const id = interaction.isChatInputCommand()
        ? interaction.commandName
        : interaction.customId;
      console.error(`⚠️ [interacción] ${id}:`, err.message);

      const payload = {
        content: "Ocurrió un error procesando la interacción.",
        flags: MessageFlags.Ephemeral
      };

      if (interaction.deferred) {
        await editDeferredReply(interaction, payload, `⚠️ [interacción] ${id}`);
      } else if (interaction.replied) {
        await interaction.followUp(payload).catch(() => {});
      } else {
        await interaction.reply(payload).catch(() => {});
      }
    }
  }
};
