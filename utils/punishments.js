const { MessageFlags } = require("discord.js");
const { canPunish } = require("./permissions");
const { editDeferredReply } = require("./interactionResponse");
const { sendAnnouncements } = require("./announcements");

async function runPunishment({
  interaction,
  tag,
  reasonPrefix,
  roleId,
  rolesToRemove = [],
  announcements = () => [],
  messages
}) {
  const member = interaction.options.getMember("usuario");

  if (!member) {
    await interaction.reply({
      content: messages.notFound(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (member.user.bot) {
    await interaction.reply({
      content: messages.bot(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!canPunish(interaction, member)) {
    await interaction.reply({
      content: messages.hierarchy(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const keepsAccess = rolesToRemove.some((id) => member.roles.cache.has(id));

  if (member.roles.cache.has(roleId) && !keepsAccess) {
    await interaction.reply({
      content: messages.already(member),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const reason = `${reasonPrefix} por ${interaction.user.tag}`;

  try {
    const nextRoles = new Set(member.roles.cache.keys());
    for (const id of rolesToRemove) nextRoles.delete(id);
    nextRoles.add(roleId);
    await member.roles.set([...nextRoles], reason);
  } catch (err) {
    console.error(`${tag} ⚠️ ${err.message}`);
    await editDeferredReply(interaction, messages.roleError(), tag);
    return;
  }

  sendAnnouncements(
    interaction.channel,
    announcements(member).map(({ content, channelId }) => ({
      channelId,
      content,
      allowedMentions: { users: [member.id] }
    })),
    tag,
    interaction.client
  );

  console.log(`${tag} ${interaction.user.tag} → ${member.user.tag}`);
  await editDeferredReply(
    interaction,
    messages.success(member),
    tag
  );
}

async function runRelease({
  interaction,
  tag,
  roleId,
  restoreRoleId,
  reasonPrefix,
  announcements = () => [],
  messages
}) {
  const member = interaction.options.getMember("usuario");

  if (!member) {
    await interaction.reply({
      content: messages.notFound(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (member.user.bot) {
    await interaction.reply({
      content: messages.bot(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!canPunish(interaction, member)) {
    await interaction.reply({
      content: messages.hierarchy(),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  if (!member.roles.cache.has(roleId)) {
    await interaction.reply({
      content: messages.notPunished(member),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const reason = `${reasonPrefix} por ${interaction.user.tag}`;

  try {
    const nextRoles = new Set(member.roles.cache.keys());
    nextRoles.delete(roleId);
    nextRoles.add(restoreRoleId);
    await member.roles.set([...nextRoles], reason);
  } catch (err) {
    console.error(`${tag} ⚠️ ${err.message}`);
    await editDeferredReply(interaction, messages.roleError(), tag);
    return;
  }

  sendAnnouncements(
    interaction.channel,
    announcements(member).map(({ content, channelId }) => ({
      channelId,
      content,
      allowedMentions: { users: [member.id] }
    })),
    tag,
    interaction.client
  );

  console.log(`${tag} ${interaction.user.tag} → ${member.user.tag}`);
  await editDeferredReply(
    interaction,
    messages.success(member),
    tag
  );
}

module.exports = { runPunishment, runRelease };
