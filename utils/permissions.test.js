process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { adminRoleIds, hasAdminRole } = require("./permissions");
const desenjaular = require("../commands/desenjaular");
const travestir = require("../services/travestir");
const verificar = require("../services/verificar");

test("200kg and 500kg share the privileged command role check", () => {
  assert.deepEqual(adminRoleIds(), [
    config.roles.admin500kg,
    config.roles.admin200kg
  ]);

  for (const roleId of adminRoleIds()) {
    assert.equal(
      hasAdminRole({
        inGuild: () => true,
        member: { roles: { cache: new Set([roleId]) } }
      }),
      true
    );
  }

  assert.equal(
    hasAdminRole({
      inGuild: () => true,
      member: { roles: { cache: new Set(["unprivileged-role"]) } }
    }),
    false
  );
  const member500kg = {
    inGuild: () => true,
    member: { roles: { cache: new Set([config.roles.admin500kg]) } }
  };
  assert.equal(travestir.canUse(member500kg), true);
  assert.equal(verificar.canUse(member500kg), true);
});

test("500kg can pass the actual desenjaular command role gate", async () => {
  const replies = [];
  await desenjaular.execute({
    inGuild: () => true,
    member: {
      roles: { cache: new Set([config.roles.admin500kg]) }
    },
    guild: { ownerId: "guild-owner" },
    user: { id: "actor", tag: "actor" },
    options: { getMember: () => null },
    reply: async (payload) => replies.push(payload)
  });

  assert.equal(replies.length, 1);
  assert.match(replies[0].content, /no está en el servidor/);
  assert.doesNotMatch(replies[0].content, /Solo quienes tienen el rol/);
});