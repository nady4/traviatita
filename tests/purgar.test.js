process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits
} = require("discord.js");
const config = require("../config");
const { findSilentMembers } = require("../services/purgar");
const purgar = require("../commands/purgar");
const purgarInteraction = require("../interactions/purgar");

function createChannel(id, type, messages = []) {
  return {
    id,
    name: id,
    type,
    permissionsFor() {
      return { has: () => true };
    },
    messages: {
      async fetch() {
        return new Map(
          messages.map((message, index) => [`${id}-${index}`, message])
        );
      }
    },
    threads: {
      async fetchActive() {
        return { threads: new Map() };
      },
      async fetchArchived() {
        return { threads: new Map(), hasMore: false };
      }
    }
  };
}

function makeGuild(channels, members) {
  return {
    ownerId: "owner",
    memberCount: members.length,
    members: {
      me: { id: "bot" },
      cache: new Map(members.map((member) => [member.id, member])),
      async fetch() {
        return new Map(members.map((member) => [member.id, member]));
      }
    },
    channels: {
      async fetch() {
        return new Map(channels.map((channel) => [channel.id, channel]));
      }
    }
  };
}

test("findSilentMembers scans message channels and active threads, excluding bots and the owner", async () => {
  const channel = createChannel("general", ChannelType.GuildText, [
    { id: "message-1", author: { id: "talker" } }
  ]);
  const thread = createChannel("thread", ChannelType.PublicThread, [
    { id: "message-2", author: { id: "thread-talker" } }
  ]);
  channel.threads.fetchActive = async () => ({
    threads: new Map([[thread.id, thread]])
  });
  const guild = makeGuild([channel], [
    { id: "talker", user: { bot: false } },
    { id: "thread-talker", user: { bot: false } },
    { id: "silent", user: { bot: false } },
    { id: "owner", user: { bot: false } },
    { id: "a-bot", user: { bot: true } }
  ]);

  assert.deepEqual(await findSilentMembers(guild), ["silent"]);
});

test("findSilentMembers reuses a complete member cache instead of requesting opcode 8", async () => {
  const guild = makeGuild([], [
    { id: "silent", user: { bot: false } }
  ]);
  let fetchCalls = 0;
  guild.members.fetch = async () => {
    fetchCalls++;
    throw new Error("unexpected full member request");
  };

  assert.deepEqual(await findSilentMembers(guild), ["silent"]);
  assert.equal(fetchCalls, 0);
});

test("findSilentMembers paginates archived threads", async () => {
  const channel = createChannel("foro", ChannelType.GuildForum);
  const first = createChannel("archivado-1", ChannelType.PublicThread, [
    { id: "message-1", author: { id: "first-talker" } }
  ]);
  const second = createChannel("archivado-2", ChannelType.PublicThread, [
    { id: "message-2", author: { id: "second-talker" } }
  ]);
  let publicPage = 0;
  channel.threads.fetchActive = async () => ({ threads: new Map() });
  channel.threads.fetchArchived = async ({ type }) => {
    if (type !== "public") return { threads: new Map(), hasMore: false };
    publicPage++;
    return publicPage === 1
      ? { threads: new Map([[first.id, first]]), hasMore: true }
      : { threads: new Map([[second.id, second]]), hasMore: false };
  };
  const guild = makeGuild([channel], [
    { id: "first-talker", user: { bot: false } },
    { id: "second-talker", user: { bot: false } },
    { id: "silent", user: { bot: false } }
  ]);

  assert.deepEqual(await findSilentMembers(guild), ["silent"]);
  assert.equal(publicPage, 2);
});

test("findSilentMembers fails closed when channel history cannot be read", async () => {
  const channel = createChannel("privado", ChannelType.GuildText);
  channel.messages.fetch = async () => {
    throw new Error("Missing Access");
  };
  const guild = makeGuild([channel], [
    { id: "silent", user: { bot: false } }
  ]);

  await assert.rejects(findSilentMembers(guild), /historial de #privado/);
});

test("findSilentMembers explains when the bot cannot inspect archived private threads", async () => {
  const channel = createChannel("foro", ChannelType.GuildForum);
  channel.permissionsFor = () => ({
    has: (permission) => permission !== PermissionFlagsBits.ManageThreads
  });
  const guild = makeGuild([channel], [
    { id: "silent", user: { bot: false } }
  ]);

  await assert.rejects(findSilentMembers(guild), /Gestionar hilos/);
});

test("purgar reports missing channel permissions instead of a generic scan error", async () => {
  const channel = createChannel("privado", ChannelType.GuildText);
  channel.permissionsFor = () => ({
    has: (permission) => permission !== PermissionFlagsBits.ReadMessageHistory
  });
  const guild = makeGuild([channel], [
    { id: "silent", user: { bot: false } }
  ]);
  guild.members.me.permissions = { has: () => true };
  const replies = [];

  await purgar.execute({
    guild,
    guildId: "guild",
    user: { id: "requester" },
    member: { roles: { cache: new Set([config.roles.admin500kg]) } },
    inGuild: () => true,
    async deferReply() {},
    async editReply(payload) {
      replies.push(payload);
    }
  });

  assert.match(replies[0], /Leer historial de mensajes/);
  assert.match(replies[0], /No se baneó a nadie/);
});

test("purgar defers before fetching the bot member for the ban permission check", async () => {
  const events = [];
  const guild = makeGuild([], [
    { id: "silent", user: { bot: false } }
  ]);
  guild.members.me = null;
  guild.members.fetchMe = async () => {
    events.push("fetchMe");
    return { permissions: { has: () => false } };
  };

  await purgar.execute({
    guild,
    guildId: "guild",
    user: { id: "requester" },
    member: { roles: { cache: new Set([config.roles.admin500kg]) } },
    inGuild: () => true,
    async deferReply() {
      events.push("deferReply");
    },
    async reply() {
      events.push("reply");
    },
    async editReply(payload) {
      events.push("editReply");
      assert.match(payload, /permiso de banear miembros/);
    }
  });

  assert.deepEqual(events, ["deferReply", "fetchMe", "editReply"]);
});

test("purgar acknowledges before checking whether the caller has an allowed role", async () => {
  assert.equal(purgar.data.name, "purgar");

  const events = [];
  let deferred = false;
  await purgar.execute({
    inGuild() {
      return true;
    },
    member: {
      roles: {
        cache: {
          has() {
            events.push("hasRole");
            return false;
          }
        }
      }
    },
    async deferReply() {
      events.push("deferReply");
      deferred = true;
    },
    get deferred() {
      return deferred;
    },
    async editReply(payload) {
      events.push("editReply");
      assert.equal(payload.flags, undefined);
      assert.match(payload.content, /200kg o 500kg/);
    },
    async reply() {
      events.push("reply");
    }
  });

  assert.deepEqual(events, [
    "deferReply",
    "hasRole",
    "hasRole",
    "editReply"
  ]);
});

test("purgar remains available to both 200kg and 500kg roles", async () => {
  for (const roleId of [config.roles.admin200kg, config.roles.admin500kg]) {
    const guild = makeGuild([], []);
    guild.members.me.permissions = { has: () => true };
    const replies = [];

    await purgar.execute({
      guild,
      guildId: "guild",
      user: { id: "requester" },
      member: { roles: { cache: new Set([roleId]) } },
      inGuild: () => true,
      async deferReply() {},
      async editReply(payload) {
        replies.push(payload);
      }
    });

    assert.match(replies[0], /No encontré miembros humanos/);
  }
});

test("PURGAR only accepts the original requester with a privileged role", async () => {
  const token = purgarInteraction.createPendingPurge({
    guildId: "guild",
    requesterId: "requester",
    memberIds: ["target"]
  });
  const replies = [];
  let deferred = false;
  const interaction = {
    customId: `purgar:confirm:${token}`,
    user: { id: "other" },
    guildId: "guild",
    member: { roles: { cache: new Set([config.roles.admin500kg]) } },
    get deferred() {
      return deferred;
    },
    async reply(payload) {
      replies.push(payload);
    },
    async deferUpdate() {
      deferred = true;
    },
    async editReply() {
      assert.fail("unauthorized user must not start a purge");
    }
  };

  await purgarInteraction.button(interaction);

  assert.equal(replies.length, 1);
  assert.match(replies[0].content, /Solo quien inició/);
  assert.equal(replies[0].flags, MessageFlags.Ephemeral);
});

test("PURGAR confirmation bans the listed member after requester confirmation", async () => {
  const bans = [];
  const target = {
    id: "silent",
    user: { bot: false },
    roles: { highest: { position: 5 } },
    async ban(options) {
      bans.push(options);
    }
  };
  const botMember = {
    permissions: { has: () => true },
    roles: { highest: { position: 10 } }
  };
  const guild = {
    id: "guild",
    ownerId: "owner",
    members: {
      me: botMember,
      async fetch(id) {
        return id ? target : new Map([[target.id, target]]);
      }
    },
    channels: {
      async fetch() {
        return new Map([
          ["general", createChannel("general", ChannelType.GuildText)]
        ]);
      }
    }
  };
  const originalRole = new Set([config.roles.admin500kg]);
  const commandReplies = [];
  const commandInteraction = {
    guild,
    guildId: guild.id,
    user: { id: "requester", tag: "requester" },
    member: { roles: { cache: originalRole } },
    inGuild: () => true,
    async deferReply() {},
    async editReply(payload) {
      commandReplies.push(payload);
    },
    async followUp() {
      assert.fail("single target should fit in the command response");
    }
  };

  await purgar.execute(commandInteraction);
  const customId = commandReplies[0].components[0].components[0].data.custom_id;
  const buttonInteraction = {
    customId,
    guild,
    guildId: guild.id,
    user: commandInteraction.user,
    member: commandInteraction.member,
    inGuild: () => true,
    async deferUpdate() {},
    async editReply(payload) {
      commandReplies.push(payload);
    }
  };

  await purgarInteraction.button(buttonInteraction);

  assert.equal(bans.length, 1);
  assert.match(
    commandReplies.at(-1).content,
    /\*\*1\*\* baneados de \*\*1\*\*/
  );
});