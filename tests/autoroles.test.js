process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const {
  addRoleReactions,
  adoptExistingMessages,
  ensureConfiguredRoles,
  markRoleMessagesCurrent,
  rebuildMessageIfRequested,
  shouldRebuildRoleMessages
} = require("../services/autoroles");

test("identity role message keeps chaser and femboy below cis", () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const names = identity.roles.map((role) => role.name);
  const cisIndex = names.indexOf("cis");

  assert.deepEqual(names.slice(cisIndex + 1, cisIndex + 3), ["chaser", "femboy"]);
  assert.deepEqual(
    identity.roles.slice(cisIndex + 1, cisIndex + 3).map((role) => role.emoji),
    [":orange_heart:", ":white_heart:"]
  );
});

test("configured identity roles reuse existing IDs without creating roles", async () => {
  const roles = new Map();
  roles.find = (callback) => [...roles.values()].find(callback);
  const created = [];
  const guild = {
    roles: {
      async fetch() {
        return roles;
      },
      async create(options) {
        const role = { id: `role-${roles.size + 1}`, name: options.name };
        created.push(role);
        roles.set(role.id, role);
        return role;
      }
    }
  };

  await ensureConfiguredRoles(guild);
  await ensureConfiguredRoles(guild);

  assert.deepEqual(created, []);
  assert.deepEqual(
    config.roleGroups.find((group) => group.id === "identidad").roles
      .filter((role) => ["chaser", "femboy"].includes(role.name))
      .map(({ name, id, createIfMissing }) => ({ name, id, createIfMissing })),
    [
      { name: "chaser", id: "1576453784685641779", createIfMissing: undefined },
      { name: "femboy", id: "1576453786245922856", createIfMissing: undefined }
    ]
  );
});

test("role menus without a persisted layout version are not recreated", () => {
  const state = {};

  assert.equal(shouldRebuildRoleMessages(state), false);
  state._roleMessageLayoutVersion = 0;
  assert.equal(shouldRebuildRoleMessages(state), true);
  markRoleMessagesCurrent(state);
  assert.equal(shouldRebuildRoleMessages(state), false);
});

test("existing role messages replace IDs lost during redeploy", () => {
  const state = { "paises-1": "11111111111111111" };
  const groups = [{ id: "paises-1" }];
  const existing = new Map([
    ["paises-1", { id: "22222222222222222" }]
  ]);

  assert.equal(adoptExistingMessages(groups, existing, state), 1);
  assert.equal(state["paises-1"], "22222222222222222");
});

test("existing role messages keep their saved ID when it still matches", () => {
  const state = { "paises-1": "22222222222222222" };
  const groups = [{ id: "paises-1" }];
  const existing = new Map([
    ["paises-1", { id: "22222222222222222" }]
  ]);

  assert.equal(adoptExistingMessages(groups, existing, state), 0);
  assert.equal(state["paises-1"], "22222222222222222");
});

test("rebuilding a role menu deletes its old message before replacing its ID", async () => {
  let deleted = 0;
  let forgotten = 0;
  const message = {
    async delete() {
      deleted += 1;
    }
  };

  const result = await rebuildMessageIfRequested(message, true, () => {
    forgotten += 1;
  });

  assert.equal(result, null);
  assert.equal(deleted, 1);
  assert.equal(forgotten, 1);
});

test("role menu reactions are added sequentially in configured order", async () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const roles = identity.roles.map((role, index) => ({
    ...role,
    emoji: `emoji-${index}`
  }));
  const added = [];

  const allAdded = await addRoleReactions(
    { async react(emoji) { added.push(emoji); } },
    { ...identity, roles }
  );

  assert.equal(allAdded, true);
  assert.deepEqual(added, roles.map((role) => role.emoji));
});