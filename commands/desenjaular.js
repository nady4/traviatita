const { SlashCommandBuilder } = require("discord.js");
const { roles, channels } = require("../config");
const { runRelease } = require("../utils/punishments");
const { defineCommand } = require("../utils/command");
const { adminRoleIds } = require("../utils/permissions");

const TAG = "🔓 [desenjaular]";
const ADMIN_ROLES = adminRoleIds();
const ROLE_PRESO = roles.preso;
const ROLE_TRAVIATENSE = roles.traviatense;
const CHANNEL_GENERAL = channels.general;
const CHANNEL_JAULA = channels.jaula;

module.exports = defineCommand({
  data: new SlashCommandBuilder()
    .setName("desenjaular")
    .setDescription(
      "🔓 Saca a un miembro de la cárcel y le devuelve el acceso al servidor"
    )
    .addUserOption((option) =>
      option
        .setName("usuario")
        .setDescription("Miembro al que querés desenjaular")
        .setRequired(true)
    ),

  guildOnly: true,
  roles: ADMIN_ROLES,
  roleMessage: "🚫 Solo quienes tienen el rol 200kg o 500kg pueden usar este comando.",

  run(interaction) {
    return runRelease({
      interaction,
      tag: TAG,
      roleId: ROLE_PRESO,
      restoreRoleId: ROLE_TRAVIATENSE,
      reasonPrefix: "Desenjaulado",
      announcements: (member) => [
        {
          channelId: CHANNEL_GENERAL,
          content: `🔓 <@${member.id}> ha sido desenjaulade y recuperó el acceso al servidor. `
        },
        {
          channelId: CHANNEL_JAULA,
          content: `🔓 <@${member.id}> salió de la cárcel. ¡Portate bien!`
        }
      ],
      messages: {
        notFound: () => "❌ Esa persona no está en el servidor.",
        bot: () => "❌ No puedo desenjaular bots.",
        hierarchy: () =>
          "🚫 No podés apuntar a alguien con tu mismo rol o superior.",
        notPunished: (member) => `ℹ️ <@${member.id}> no está enjaulade.`,
        roleError: () =>
          '❌ No pude desenjaular a esa persona (revisa mis permisos de "gestionar roles" y la jerarquía del rol).',
        success: (member) =>
          `🔓 Desenjaulaste a <@${member.id}>. Los anuncios se están enviando a general y a la jaula.`
      }
    });
  }
});
