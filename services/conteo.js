const { EmbedBuilder } = require("discord.js");
const config = require("../config");
const store = require("../lib/store");

const TAG = "🔢 [conteo]";
const CORRECT_REACTION = "✅";
const INCORRECT_REACTION = "❌";
const ERROR_COLOR = 0xff8ad8;
const STATE = store.create("conteo.json", TAG);

function parseNextNumber(state) {
  if (
    typeof state?.nextNumber !== "string" ||
    !/^\d+$/.test(state.nextNumber)
  ) {
    return 1n;
  }

  const nextNumber = BigInt(state.nextNumber);
  return nextNumber > 0n ? nextNumber : 1n;
}

function createCounter(initialState, save = () => {}) {
  let nextNumber = parseNextNumber(initialState);

  return {
    check(content) {
      const expected = nextNumber.toString();
      const correct = content.trim() === expected;

      nextNumber = correct ? nextNumber + 1n : 1n;
      save({ nextNumber: nextNumber.toString() });

      return { correct, expected };
    },
    get nextNumber() {
      return nextNumber.toString();
    }
  };
}

const counter = createCounter(STATE.load({ nextNumber: "1" }), (state) =>
  STATE.save(state)
);

function createHandler(counter, channelId = config.channels.conteo) {
  return async function handle(message) {
    if (
      message.channelId !== channelId ||
      message.author.bot ||
      message.webhookId
    )
      return;

    const result = counter.check(message.content);
    await message.react(result.correct ? CORRECT_REACTION : INCORRECT_REACTION);

    if (!result.correct) {
      const embed = new EmbedBuilder()
        .setColor(ERROR_COLOR)
        .setDescription(
          `<@${message.author.id}> se equivocó. El número esperado era **${result.expected}**\n La cuenta vuelve a empezar desde **1**...`
        );

      await message.channel.send({
        embeds: [embed],
        allowedMentions: { parse: [] }
      });
    }
  };
}

const handle = createHandler(counter);

module.exports = { createCounter, createHandler, handle };
