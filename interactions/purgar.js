const { MessageFlags, PermissionFlagsBits } = require("discord.js");
const { randomUUID } = require("node:crypto");
const { adminRoleIds, hasAnyRole } = require("../utils/permissions");

const PENDING_TTL_MS = 5 * 60_000;
const pendingPurges = new Map();

function removeExpiredPurges() {
  const now = Date.now();
  for (const [token, purge] of pendingPurges) {
    if (purge.expiresAt <= now) pendingPurges.delete(token);
  }
}

function createPendingPurge({ guildId, requesterId, memberIds }) {
  removeExpiredPurges();
  const token = randomUUID();
  pendingPurges.set(token, {
    guildId,
    requesterId,
    memberIds: [...memberIds],
    expiresAt: Date.now() + PENDING_TTL_MS,
    running: false
  });
  return token;
}

async function button(interaction) {
  const [, action, token] = interaction.customId.split(":");
  const purge = pendingPurges.get(token);

  if (action !== "confirm" || !purge || purge.expiresAt <= Date.now()) {
    pendingPurges.delete(token);
    await interaction.reply({
      content: "⌛ Esta confirmación venció. Ejecutá /purgar de nuevo para revisar la lista.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (
    interaction.user.id !== purge.requesterId ||
    interaction.guildId !== purge.guildId
  ) {
    await interaction.reply({
      content: "🚫 Solo quien inició esta purga puede confirmarla.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!hasAnyRole(interaction, adminRoleIds())) {
    await interaction.reply({
      content: "🚫 Ya no tenés el rol 200kg o 500kg requerido para confirmar.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (purge.running) {
    await interaction.reply({
      content: "⏳ Esta purga ya se está procesando.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  purge.running = true;
  await interaction.deferUpdate();
  pendingPurges.delete(token);

  const guild = interaction.guild;
  const botMember = guild.members.me ?? (await guild.members.fetchMe());
  if (!botMember.permissions.has(PermissionFlagsBits.BanMembers)) {
    await interaction.editReply({
      content: "❌ Ya no tengo permiso para banear miembros. No se baneó a nadie.",
      components: []
    });
    return;
  }

  let banned = 0;
  let failed = 0;
  const botPosition = botMember.roles.highest.position;

  for (const id of purge.memberIds) {
    try {
      const member = await guild.members.fetch(id);
      if (
        member.user.bot ||
        member.id === guild.ownerId ||
        !Number.isInteger(botPosition) ||
        botPosition <= member.roles.highest.position
      ) {
        failed++;
        continue;
      }

      await member.ban({
        reason: `Purga confirmada por ${interaction.user.tag}`
      });
      banned++;
    } catch {
      failed++;
    }
  }

  const failureText = failed ? ` No se pudieron banear **${failed}**.` : "";
  await interaction.editReply({
    content: `🧹 Purga completada: **${banned}** baneados de **${purge.memberIds.length}**.${failureText}`,
    components: []
  });
}

module.exports = { button, createPendingPurge };