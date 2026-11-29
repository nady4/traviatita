const config = require("../config");

function adminRoleIds() {
  return [config.roles.admin500kg, config.roles.admin200kg].filter(Boolean);
}

const STAFF_ROLES = [...adminRoleIds(), config.roles.admin150kg].filter(Boolean);

function roleCache(interaction) {
  if (!interaction.inGuild()) return null;
  return interaction.member?.roles?.cache ?? null;
}

function hasRole(interaction, roleId) {
  const cache = roleCache(interaction);
  return !!cache && cache.has(roleId);
}

function hasAnyRole(interaction, roleIds) {
  const cache = roleCache(interaction);
  return !!cache && roleIds.some((id) => cache.has(id));
}

function hasAdminRole(interaction) {
  return hasAnyRole(interaction, adminRoleIds());
}

function isStaff(interaction) {
  if (!interaction.inGuild()) return false;

  return (
    interaction.guild.ownerId === interaction.user.id ||
    hasAnyRole(interaction, STAFF_ROLES)
  );
}

function canPunish(interaction, member) {
  if (!interaction.inGuild()) return false;
  if (member.id === interaction.guild.ownerId) return false;
  if (interaction.user.id === interaction.guild.ownerId) return true;

  const actorPosition = interaction.member?.roles?.highest?.position;
  const targetPosition = member.roles?.highest?.position;

  return (
    Number.isInteger(actorPosition) &&
    Number.isInteger(targetPosition) &&
    actorPosition > targetPosition
  );
}

module.exports = {
  adminRoleIds,
  hasRole,
  hasAnyRole,
  hasAdminRole,
  isStaff,
  canPunish
};
