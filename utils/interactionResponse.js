const { MessageFlags } = require("discord.js");

async function editDeferredReply(interaction, content, tag) {
  try {
    await interaction.editReply(content);
  } catch (err) {
    console.error(`${tag} ⚠️ no pude editar la respuesta: ${err.message}`);
    await interaction.followUp({
      content,
      flags: MessageFlags.Ephemeral
    });
    try {
      await interaction.deleteReply();
    } catch (deleteErr) {
      console.error(
        `${tag} ⚠️ no pude cerrar la respuesta pendiente: ${deleteErr.message}`
      );
    }
  }
}

module.exports = { editDeferredReply };