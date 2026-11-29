const { MessageFlags } = require("discord.js");
const { canPunish } = require("./permissions");
const { editDeferredReply } = require("./interactionResponse");

const PROCESSING_MESSAGE = "⏳ Aplicando cambios...";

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
  await editDeferredReply(interaction, PROCESSING_MESSAGE, tag);

  const reason = `${reasonPrefix} por ${interaction.user.tag}`;

  try {
    const remove = rolesToRemove.filter((id) => member.roles.cache.has(id));
    if (!member.roles.cache.has(roleId)) {
      await member.roles.add(roleId, reason);
    }

    for (const id of remove) {
      await member.roles.remove(id, reason);
    }
  } catch (err) {
    console.error(`${tag} ⚠️ ${err.message}`);
    await editDeferredReply(interaction, messages.roleError(), tag);
    return;
  }

  const payloads = announcements(member);
  const results = await Promise.allSettled(
    payloads.map(({ content }) =>
      Promise.resolve().then(() =>
        interaction.channel.send({
          content,
          allowedMentions: { users: [member.id] }
        })
      )
    )
  );

  const failed = results.filter((result) => result.status === "rejected");

  for (const result of failed) {
    console.error(
      `${tag} ⚠️ no pude anunciar: ${result.reason?.message ?? result.reason}`
    );
  }

  console.log(`${tag} ${interaction.user.tag} → ${member.user.tag}`);
  await editDeferredReply(
    interaction,
    failed.length ? messages.partial(member) : messages.success(member),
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
  await editDeferredReply(interaction, PROCESSING_MESSAGE, tag);

  const reason = `${reasonPrefix} por ${interaction.user.tag}`;

  try {
    await member.roles.remove(roleId, reason);
    if (!member.roles.cache.has(restoreRoleId)) {
      await member.roles.add(restoreRoleId, reason);
    }
  } catch (err) {
    console.error(`${tag} ⚠️ ${err.message}`);
    await editDeferredReply(interaction, messages.roleError(), tag);
    return;
  }

  const results = await Promise.allSettled(
    announcements(member).map(({ content }) =>
      Promise.resolve().then(() =>
        interaction.channel.send({
          content,
          allowedMentions: { users: [member.id] }
        })
      )
    )
  );

  const failed = results.filter((result) => result.status === "rejected");
  for (const result of failed) {
    console.error(
      `${tag} ⚠️ no pude anunciar: ${result.reason?.message ?? result.reason}`
    );
  }

  console.log(`${tag} ${interaction.user.tag} → ${member.user.tag}`);
  await editDeferredReply(
    interaction,
    failed.length ? messages.partial(member) : messages.success(member),
    tag
  );
}

module.exports = { runPunishment, runRelease };
