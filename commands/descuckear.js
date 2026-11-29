const { SlashCommandBuilder } = require("discord.js");
const { roles } = require("../config");
const { runRelease } = require("../utils/punishments");
const { defineCommand } = require("../utils/command");
const { adminRoleIds } = require("../utils/permissions");

const TAG = "🐂 [descuckear]";
const ADMIN_ROLES = adminRoleIds();
const ROLE_CUCK = roles.cuck;
const ROLE_TRAVIATENSE = roles.traviatense;

module.exports = defineCommand({
  data: new SlashCommandBuilder()
    .setName("descuckear")
    .setDescription("🐂 Quita el rol cuck y devuelve el acceso al servidor")
    .addUserOption((option) =>
      option
        .setName("usuario")
        .setDescription("Miembro al que querés descuckear")
        .setRequired(true)
    ),

  guildOnly: true,
  roles: ADMIN_ROLES,
  roleMessage: "🚫 Solo quienes tienen el rol 200kg o 500kg pueden usar este comando.",

  run(interaction) {
    return runRelease({
      interaction,
      tag: TAG,
      roleId: ROLE_CUCK,
      restoreRoleId: ROLE_TRAVIATENSE,
      reasonPrefix: "Descuckeado",
      announcements: (member) => [
        {
          content: `🐂 <@${member.id}> ha sido descuckeade y recuperó el acceso al servidor.`
        }
      ],
      messages: {
        notFound: () => "❌ Esa persona no está en el servidor.",
        bot: () => "❌ No puedo descuckear bots.",
        hierarchy: () =>
          "🚫 No podés apuntar a alguien con tu mismo rol o superior.",
        notPunished: (member) => `ℹ️ <@${member.id}> no está cuckeade.`,
        roleError: () =>
          '❌ No pude descuckear a esa persona (revisa mis permisos de "gestionar roles" y la jerarquía del rol).',
        success: (member) =>
          `🐂 Descuckeaste a <@${member.id}>. El anuncio se publicó en el canal del comando.`,
        partial: (member) =>
          `🐂 Descuckeaste a <@${member.id}>, pero no pude publicar el anuncio en el canal del comando.`
      }
    });
  }
});