const pendingFetches = new Map();

function hasCompleteMemberCache(guild) {
  return (
    Number.isFinite(guild.memberCount) &&
    guild.members.cache.size >= guild.memberCount
  );
}

async function listAllGuildMembers(guild) {
  const members = new Map();
  let after;

  while (true) {
    const page = await guild.members.list({
      limit: 1000,
      ...(after ? { after } : {})
    });
    const pageMembers = [...page.values()];

    for (const member of pageMembers) members.set(member.id, member);
    if (pageMembers.length < 1000) break;

    const lastMemberId = pageMembers.at(-1)?.id;
    if (!lastMemberId || lastMemberId === after) {
      throw new Error("No pude avanzar al siguiente lote de miembros.");
    }
    after = lastMemberId;
  }

  if (Number.isFinite(guild.memberCount) && members.size < guild.memberCount) {
    throw new Error(
      `Discord devolvió ${members.size} de ${guild.memberCount} miembros; no puedo asegurar una lista completa.`
    );
  }

  return members;
}

function fetchAllGuildMembers(guild, options) {
  if (hasCompleteMemberCache(guild)) return Promise.resolve(guild.members.cache);

  const key = guild.id ?? guild;
  const pending = pendingFetches.get(key);
  if (pending) return pending;

  const fetchMembers =
    !options && typeof guild.members.list === "function"
      ? listAllGuildMembers(guild)
      : guild.members.fetch(options);
  const fetch = fetchMembers.finally(() => {
    if (pendingFetches.get(key) === fetch) pendingFetches.delete(key);
  });
  pendingFetches.set(key, fetch);
  return fetch;
}

module.exports = { fetchAllGuildMembers };