const pendingFetches = new Map();

function hasCompleteMemberCache(guild) {
  return (
    Number.isFinite(guild.memberCount) &&
    guild.members.cache.size >= guild.memberCount
  );
}

function fetchAllGuildMembers(guild, options) {
  if (hasCompleteMemberCache(guild)) return Promise.resolve(guild.members.cache);

  const key = guild.id ?? guild;
  const pending = pendingFetches.get(key);
  if (pending) return pending;

  const fetch = guild.members.fetch(options).finally(() => {
    if (pendingFetches.get(key) === fetch) pendingFetches.delete(key);
  });
  pendingFetches.set(key, fetch);
  return fetch;
}

module.exports = { fetchAllGuildMembers };