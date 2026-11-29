process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const event = require("../events/interactionCreate");

test("un error tras deferReply edita la respuesta pendiente en lugar de dejarla pensando", async () => {
  const calls = [];
  let deferred = false;
  const interaction = {
    commandName: "falla",
    client: {
      commands: new Map([
        [
          "falla",
          {
            async execute(current) {
              await current.deferReply();
              throw new Error("falló el comando");
            }
          }
        ]
      ])
    },
    isChatInputCommand: () => true,
    get deferred() {
      return deferred;
    },
    get replied() {
      return false;
    },
    async deferReply() {
      deferred = true;
    },
    async editReply(payload) {
      calls.push(["editReply", payload]);
      deferred = false;
    },
    async followUp(payload) {
      calls.push(["followUp", payload]);
    }
  };
  const originalError = console.error;
  console.error = () => {};

  try {
    await event.execute(interaction);
  } finally {
    console.error = originalError;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "editReply");
  assert.match(calls[0][1].content, /Ocurrió un error/);
});