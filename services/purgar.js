const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { fetchAllGuildMembers } = require("./guildMembers");

const MESSAGE_CHANNEL_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildVoice,
  ChannelType.GuildStageVoice
]);
const HISTORY_PERMISSIONS = [
  [PermissionFlagsBits.ViewChannel, "Ver canal"],
  [PermissionFlagsBits.ReadMessageHistory, "Leer historial de mensajes"]
];

function requirePermissions(channel, botMember, requiredPermissions) {
  const permissions = channel.permissionsFor?.(botMember);
  const missing = requiredPermissions
    .filter(([permission]) => !permissions?.has(permission))
    .map(([, label]) => label);

  if (missing.length > 0) {
    const channelName = channel.name ? `#${channel.name}` : channel.id;
    throw new Error(
      `Faltan permisos del bot en ${channelName}: ${missing.join(", ")}.`
    );
  }
}

function collectionValues(collection) {
  if (!collection) return [];
  if (collection.threads) return collectionValues(collection.threads);
  if (typeof collection.values === "function") {
    return [...collection.values()];
  }
  return Array.isArray(collection) ? collection : [];
}

async function scanMessages(channel, silentIds) {
  if (!channel.messages?.fetch) return;

  let before;
  while (silentIds.size > 0) {
    const batch = await channel.messages.fetch({
      limit: 100,
      ...(before ? { before } : {})
    });
    const messages = collectionValues(batch);
    if (messages.length === 0) return;

    for (const message of messages) {
      if (message.author?.id) silentIds.delete(message.author.id);
    }

    if (messages.length < 100) return;
    const oldestId = messages.at(-1)?.id;
    if (!oldestId || oldestId === before) return;
    before = oldestId;
  }
}

async function scanArchivedThreads(channel, type, scan, silentIds) {
  let before;
  while (silentIds.size > 0) {
    const archived = await channel.threads.fetchArchived({
      type,
      fetchAll: type === "private",
      limit: 100,
      ...(before ? { before } : {})
    });
    const threads = collectionValues(archived);
    for (const thread of threads) await scan(thread);

    if (!archived.hasMore || threads.length === 0) return;
    const oldestThread = threads.at(-1);
    if (!oldestThread || oldestThread.id === before) return;
    before = oldestThread;
  }
}

async function findSilentMembers(guild) {
  const members = await fetchAllGuildMembers(guild);
  const silentIds = new Set(
    collectionValues(members)
      .filter((member) => !member.user.bot && member.id !== guild.ownerId)
      .map((member) => member.id)
  );
  if (silentIds.size === 0) return [];

  const botMember = guild.members.me ?? (await guild.members.fetchMe());
  const channels = await guild.channels.fetch();
  const scanned = new Set();

  async function scan(channel) {
    if (!channel?.id || scanned.has(channel.id) || silentIds.size === 0) return;
    scanned.add(channel.id);
    try {
      requirePermissions(channel, botMember, HISTORY_PERMISSIONS);
      await scanMessages(channel, silentIds);
    } catch (err) {
      throw new Error(
        `No pude leer el historial de ${channel.name ? `#${channel.name}` : channel.id}. El bot necesita Ver canal y Leer historial de mensajes: ${err.message}`
      );
    }
  }

  for (const channel of collectionValues(channels)) {
    if (MESSAGE_CHANNEL_TYPES.has(channel.type)) await scan(channel);
    if (!channel.threads || silentIds.size === 0) continue;

    try {
      requirePermissions(channel, botMember, [
        ...HISTORY_PERMISSIONS,
        [PermissionFlagsBits.ManageThreads, "Gestionar hilos"]
      ]);
      const active = await channel.threads.fetchActive();
      for (const thread of collectionValues(active)) await scan(thread);

      for (const type of ["public", "private"]) {
        await scanArchivedThreads(channel, type, scan, silentIds);
      }
    } catch (err) {
      throw new Error(
        `No pude revisar todos los threads de ${channel.name ? `#${channel.name}` : channel.id}. El bot necesita Ver canal y Leer historial de mensajes; para hilos privados archivados también necesita Gestionar hilos: ${err.message}`
      );
    }
  }

  return [...silentIds];
}

module.exports = { findSilentMembers };