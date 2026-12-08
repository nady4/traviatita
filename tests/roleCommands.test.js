process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const { MessageFlags } = require("discord.js");
const config = require("../config");
const { loadCommands } = require("../handlers/loadCommands");

function makeInteraction(
  targetRoles,
  { failEditReply = false, announcementPromise } = {}
) {
  const changes = [];
  const deletions = [];
  const announcements = [];
  const replies = [];
  const followUps = [];
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      cache: new Set(targetRoles),
      async set(roleIds) {
        changes.push(["set", roleIds]);
        this.cache = new Set(roleIds);
      },
      async add(roleId) {
        changes.push(["add", roleId]);
        this.cache.add(roleId);
      },
      async remove(roleId) {
        changes.push(["remove", roleId]);
        this.cache.delete(roleId);
      }
    }
  };

  return {
    changes,
    deletions,
    announcements,
    followUps,
    member,
    replies,
    interaction: {
      guild: { ownerId: "owner" },
      user: { id: "actor", tag: "actor#0001" },
      member: { roles: { cache: new Set([config.roles.admin200kg]) } },
      inGuild: () => true,
      channel: {
        async send(payload) {
          announcements.push(payload);
          if (announcementPromise) await announcementPromise;
        }
      },
      options: { getMember: () => member },
      async reply(payload) {
        replies.push(payload);
      },
      async deferReply() {},
      async editReply(content) {
        if (failEditReply) throw new Error("edit failed");
        replies.push(content);
      },
      async followUp(payload) {
        followUps.push(payload);
      },
      async deleteReply() {
        deletions.push(true);
      }
    }
  };
}

test("ascender and descender are loaded as slash commands without verificar", () => {
  const commands = loadCommands();

  assert.equal(commands.has("ascender"), true);
  assert.equal(commands.has("descender"), true);
  assert.equal(commands.has("verificar"), false);
});

test("ascender gives 100kg to a member without a kg role", async () => {
  const { changes, interaction, member, replies } = makeInteraction([]);
  await loadCommands().get("ascender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.verificado100kg), true);
  assert.deepEqual(changes, [["set", [config.roles.verificado100kg]]]);
  assert.match(replies.at(-1), /a 100kg/);
});

test("ascender anuncia en el canal el rol asignado", async () => {
  const { announcements, interaction } = makeInteraction([]);
  await loadCommands().get("ascender").execute(interaction);

  assert.equal(
    announcements[0].content,
    `⬆️ <@target> ha sido ascendide a <@&${config.roles.verificado100kg}>.`
  );
  assert.deepEqual(announcements[0].allowedMentions, {
    users: ["target"],
    roles: [config.roles.verificado100kg]
  });
});

test("ascender replaces 100kg with 150kg", async () => {
  const { changes, interaction, member } = makeInteraction([
    config.roles.verificado100kg
  ]);
  await loadCommands().get("ascender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.verificado100kg), false);
  assert.equal(member.roles.cache.has(config.roles.admin150kg), true);
  assert.deepEqual(changes, [["set", [config.roles.admin150kg]]]);
});

test("descender replaces 150kg with 100kg", async () => {
  const { changes, interaction, member } = makeInteraction([
    config.roles.admin150kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.admin150kg), false);
  assert.equal(member.roles.cache.has(config.roles.verificado100kg), true);
  assert.deepEqual(changes, [["set", [config.roles.verificado100kg]]]);
});

test("descender anuncia en el canal el rol asignado", async () => {
  const { announcements, interaction } = makeInteraction([
    config.roles.admin150kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(
    announcements[0].content,
    `⬇️ <@target> ha sido descendide a <@&${config.roles.verificado100kg}>.`
  );
  assert.deepEqual(announcements[0].allowedMentions, {
    users: ["target"],
    roles: [config.roles.verificado100kg]
  });
});

test("descender removes 100kg", async () => {
  const { changes, interaction, member, replies } = makeInteraction([
    config.roles.verificado100kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.verificado100kg), false);
  assert.deepEqual(changes, [["set", []]]);
  assert.match(replies.at(-1), /sin rol/);
});

test("descender anuncia en el canal cuando quita el último rol de kg", async () => {
  const { announcements, interaction } = makeInteraction([
    config.roles.verificado100kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(
    announcements[0].content,
    "⬇️ <@target> ha sido descendide a sin rol."
  );
  assert.deepEqual(announcements[0].allowedMentions, {
    users: ["target"],
    roles: []
  });
});

for (const commandName of ["ascender", "descender"]) {
  test(`${commandName} envía una respuesta alternativa si falla editReply`, async () => {
    const targetRoles =
      commandName === "ascender" ? [] : [config.roles.verificado100kg];
    const { deletions, followUps, interaction } = makeInteraction(targetRoles, {
      failEditReply: true
    });
    const originalError = console.error;
    console.error = () => {};

    try {
      await loadCommands().get(commandName).execute(interaction);
    } finally {
      console.error = originalError;
    }

    assert.equal(followUps.length, 1);
    assert.equal(followUps[0].flags, MessageFlags.Ephemeral);
    assert.equal(deletions.length, 1);
    assert.match(
      followUps[0].content,
      new RegExp(commandName === "ascender" ? "Ascendiste" : "Descendiste")
    );
  });
}

for (const commandName of ["ascender", "descender"]) {
  test(`${commandName} responde sin esperar el anuncio público`, async () => {
    let releaseAnnouncement;
    const announcementPromise = new Promise((resolve) => {
      releaseAnnouncement = resolve;
    });
    const targetRoles =
      commandName === "ascender" ? [] : [config.roles.verificado100kg];
    const { interaction } = makeInteraction(targetRoles, {
      announcementPromise
    });
    const commandRun = loadCommands().get(commandName).execute(interaction);
    const respondedBeforeAnnouncement = await Promise.race([
      commandRun.then(() => true),
      new Promise((resolve) => setImmediate(() => resolve(false)))
    ]);

    releaseAnnouncement();
    await commandRun;

    assert.equal(respondedBeforeAnnouncement, true);
  });
}