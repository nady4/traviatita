const { MessageFlags } = require("discord.js");

async function editDeferredReply(interaction, content, tag) {
  const editPayload = typeof content === "string" ? content : { ...content };
  if (typeof editPayload === "object") delete editPayload.flags;

  try {
    await interaction.editReply(editPayload);
  } catch (err) {
    console.error(`${tag} ⚠️ no pude editar la respuesta: ${err.message}`);
    const followUpPayload =
      typeof content === "string" ? { content } : { ...content };
    followUpPayload.flags = MessageFlags.Ephemeral;
    try {
      await interaction.followUp(followUpPayload);
    } catch (followUpErr) {
      console.error(
        `${tag} ⚠️ no pude enviar la respuesta alternativa: ${followUpErr.message}`
      );
    }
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