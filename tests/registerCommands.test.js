const assert = require("node:assert/strict");
const test = require("node:test");
const { Routes } = require("discord.js");
const { registerCommands } = require("../utils/registerCommands");

const applicationId = "12345678901234567";
const guildId = "23456789012345678";
const commands = [{ name: "ascender" }, { name: "descender" }];
const logger = { log() {} };

test("registers guild commands and removes stale global commands", async () => {
  const calls = [];
  const rest = {
    async put(route, body) {
      calls.push({ method: "put", route, body });
    },
    async get(route) {
      calls.push({ method: "get", route });
      return [{ name: "verificar" }];
    }
  };

  await registerCommands({
    rest,
    applicationId,
    guildId,
    commands,
    logger
  });

  assert.deepEqual(calls, [
    {
      method: "put",
      route: Routes.applicationGuildCommands(applicationId, guildId),
      body: { body: commands }
    },
    { method: "get", route: Routes.applicationCommands(applicationId) },
    {
      method: "put",
      route: Routes.applicationCommands(applicationId),
      body: { body: [] }
    }
  ]);
});

test("registers global commands when no guild is configured", async () => {
  const calls = [];
  const rest = {
    async put(route, body) {
      calls.push({ method: "put", route, body });
    },
    async get() {
      assert.fail("global command cleanup should not run without a guild ID");
    }
  };

  await registerCommands({ rest, applicationId, commands, logger });

  assert.deepEqual(calls, [
    {
      method: "put",
      route: Routes.applicationCommands(applicationId),
      body: { body: commands }
    }
  ]);
});

test("does not rewrite an empty global command list", async () => {
  const calls = [];
  const rest = {
    async put(route, body) {
      calls.push({ method: "put", route, body });
    },
    async get(route) {
      calls.push({ method: "get", route });
      return [];
    }
  };

  await registerCommands({
    rest,
    applicationId,
    guildId,
    commands,
    logger
  });

  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].route,
    Routes.applicationGuildCommands(applicationId, guildId)
  );
  assert.equal(calls[1].route, Routes.applicationCommands(applicationId));
});