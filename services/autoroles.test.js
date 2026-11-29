process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { ensureConfiguredRoles } = require("./autoroles");

test("identity role message keeps chaser and femboy below cis", () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const names = identity.roles.map((role) => role.name);
  const cisIndex = names.indexOf("cis");

  assert.deepEqual(names.slice(cisIndex + 1, cisIndex + 3), ["chaser", "femboy"]);
  assert.deepEqual(
    identity.roles.slice(cisIndex + 1, cisIndex + 3).map((role) => role.emoji),
    [":orange_heart:", ":brown_heart:"]
  );
});

test("configured identity roles are created only when absent", async () => {
  const roles = new Map();
  roles.find = (callback) => [...roles.values()].find(callback);
  const guild = {
    roles: {
      async fetch() {
        return roles;
      },
      async create(options) {
        const role = { id: `role-${roles.size + 1}`, name: options.name };
        roles.set(role.id, role);
        return role;
      }
    }
  };

  await ensureConfiguredRoles(guild);
  await ensureConfiguredRoles(guild);

  assert.deepEqual(
    [...roles.values()].map((role) => role.name),
    ["chaser", "femboy"]
  );
  assert.deepEqual(
    config.roleGroups
      .find((group) => group.id === "identidad")
      .roles.filter((role) => role.createIfMissing)
      .map((role) => role.id),
    ["role-1", "role-2"]
  );
});