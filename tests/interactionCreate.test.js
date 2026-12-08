process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const { MessageFlags } = require("discord.js");
const event = require("../events/interactionCreate");
const { editDeferredReply } = require("../utils/interactionResponse");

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

test("editDeferredReply usa un respaldo si editReply queda pendiente", async () => {
  const calls = [];
  const interaction = {
    editReply: () => new Promise(() => {}),
    async followUp(payload) {
      calls.push(["followUp", payload]);
    },
    async deleteReply() {
      calls.push(["deleteReply"]);
    }
  };
  const originalError = console.error;
  console.error = () => {};

  try {
    await editDeferredReply(interaction, "respuesta", "[test]", 10);
  } finally {
    console.error = originalError;
  }

  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], "followUp");
  assert.equal(calls[0][1].content, "respuesta");
  assert.equal(calls[0][1].flags, MessageFlags.Ephemeral);
  assert.equal(calls[1][0], "deleteReply");
});