process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const stats = require("../commands/stats");

test("stats limita la espera por miembros y responde si la carga falla", async () => {
  let fetchOptions;
  const replies = [];
  const interaction = {
    inGuild: () => true,
    deferReply: async () => {},
    guild: {
      id: "guild-id",
      members: {
        fetch: async (options) => {
          fetchOptions = options;
          throw new Error("timeout");
        }
      }
    },
    editReply: async (payload) => replies.push(payload)
  };

  const originalError = console.error;
  console.error = () => {};
  try {
    await stats.execute(interaction);
  } finally {
    console.error = originalError;
  }

  assert.equal(fetchOptions.time, 10_000);
  assert.equal(replies.length, 1);
  assert.match(replies[0], /No pude calcular las estadísticas/);
});

test("stats cierra la respuesta diferida si falla editReply", async () => {
  const followUps = [];
  const deletions = [];
  const interaction = {
    inGuild: () => true,
    deferReply: async () => {},
    guild: {
      id: "guild-id-edit-fail",
      members: {
        fetch: async () => {
          throw new Error("timeout");
        }
      }
    },
    editReply: async () => {
      throw new Error("edit failed");
    },
    followUp: async (payload) => followUps.push(payload),
    deleteReply: async () => deletions.push(true)
  };

  const originalError = console.error;
  console.error = () => {};
  try {
    await stats.execute(interaction);
  } finally {
    console.error = originalError;
  }

  assert.equal(followUps.length, 1);
  assert.match(followUps[0].content, /No pude calcular las estadísticas/);
  assert.equal(deletions.length, 1);
});