process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { loadCommands } = require("../handlers/loadCommands");

function makeInteraction(targetRoles) {
  const changes = [];
  const replies = [];
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      cache: new Set(targetRoles),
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
    member,
    replies,
    interaction: {
      guild: { ownerId: "owner" },
      user: { id: "actor", tag: "actor#0001" },
      member: { roles: { cache: new Set([config.roles.admin200kg]) } },
      inGuild: () => true,
      options: { getMember: () => member },
      async reply(payload) {
        replies.push(payload);
      },
      async deferReply() {},
      async editReply(content) {
        replies.push(content);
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
  assert.deepEqual(changes, [["add", config.roles.verificado100kg]]);
  assert.match(replies.at(-1), /a 100kg/);
});

test("ascender replaces 100kg with 150kg", async () => {
  const { changes, interaction, member } = makeInteraction([
    config.roles.verificado100kg
  ]);
  await loadCommands().get("ascender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.verificado100kg), false);
  assert.equal(member.roles.cache.has(config.roles.admin150kg), true);
  assert.deepEqual(changes, [
    ["add", config.roles.admin150kg],
    ["remove", config.roles.verificado100kg]
  ]);
});

test("descender replaces 150kg with 100kg", async () => {
  const { changes, interaction, member } = makeInteraction([
    config.roles.admin150kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.admin150kg), false);
  assert.equal(member.roles.cache.has(config.roles.verificado100kg), true);
  assert.deepEqual(changes, [
    ["add", config.roles.verificado100kg],
    ["remove", config.roles.admin150kg]
  ]);
});

test("descender removes 100kg", async () => {
  const { changes, interaction, member, replies } = makeInteraction([
    config.roles.verificado100kg
  ]);
  await loadCommands().get("descender").execute(interaction);

  assert.equal(member.roles.cache.has(config.roles.verificado100kg), false);
  assert.deepEqual(changes, [["remove", config.roles.verificado100kg]]);
  assert.match(replies.at(-1), /sin rol/);
});