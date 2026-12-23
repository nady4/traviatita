const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder
} = require("discord.js");
const { randomUUID } = require("node:crypto");
const { adminRoleIds } = require("../utils/permissions");
const { defineCommand } = require("../utils/command");
const { editDeferredReply } = require("../utils/interactionResponse");
const { findSilentMembers } = require("../services/purgar");
const purgarInteraction = require("../interactions/purgar");

const TAG = "🧹 [purgar]";
const MAX_CHUNK_LENGTH = 1800;

function chunkList(header, lines) {
  const chunks = [];
  let current = header;

  for (const line of lines) {
    if (current.length + line.length + 1 > MAX_CHUNK_LENGTH) {
      chunks.push(current);
      current = line;
    } else {
      current += `\n${line}`;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

async function botCanBan(guild) {
  const botMember = guild.members.me ?? (await guild.members.fetchMe());
  return botMember.permissions.has(PermissionFlagsBits.BanMembers);
}

module.exports = defineCommand({
  data: new SlashCommandBuilder()
    .setName("purgar")
    .setDescription("🧹 Lista miembros sin mensajes visibles en el historial"),

  guildOnly: true,
  roles: adminRoleIds(),
  roleMessage: "🚫 Solo quienes tienen el rol 200kg o 500kg pueden usar este comando.",

  async run(interaction) {
    if (!(await botCanBan(interaction.guild))) {
      await interaction.reply({
        content: "❌ Necesito el permiso de banear miembros para ejecutar una purga.",
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let silentIds;
    try {
      silentIds = await findSilentMembers(interaction.guild);
    } catch (err) {
      console.error(`${TAG} ⚠️ ${err.message}`);
      await editDeferredReply(
        interaction,
        `❌ No pude revisar todo el historial disponible. ${err.message} No se baneó a nadie; corregí esos permisos y probá de nuevo.`,
        TAG
      );
      return;
    }

    if (silentIds.length === 0) {
      await editDeferredReply(
        interaction,
        "✅ No encontré miembros humanos sin mensajes en el historial disponible.",
        TAG
      );
      return;
    }

    const token = purgarInteraction.createPendingPurge({
      guildId: interaction.guildId,
      requesterId: interaction.user.id,
      memberIds: silentIds
    });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`purgar:confirm:${token}`)
        .setLabel("PURGAR")
        .setStyle(ButtonStyle.Danger)
    );
    const header =
      `Encontré **${silentIds.length}** miembros humanos sin mensajes en el historial conservado y accesible.\n` +
      "⚠️ No se pueden detectar mensajes borrados ni historial al que el bot no tenga acceso.\n" +
      "Confirmá en los próximos 5 minutos para banear esta lista:\n";
    const lines = silentIds.map((id, index) => `${index + 1}. <@${id}>`);
    const chunks = chunkList(header, lines);

    await editDeferredReply(
      interaction,
      {
        content: chunks[0],
        components: [row],
        allowedMentions: { parse: [] }
      },
      TAG
    );

    for (const content of chunks.slice(1)) {
      await interaction.followUp({
        content,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] }
      });
    }
  }
});