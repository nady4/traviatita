const { EmbedBuilder } = require("discord.js");
const config = require("../config");
const store = require("../lib/store");

const TAG = "🔢 [conteo]";
const CORRECT_REACTION = "✅";
const INCORRECT_REACTION = "❌";
const ERROR_COLOR = 0xff8ad8;
const RECORD_COLOR = 0xf1c40f;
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

function parseRecord(state, fallback = 0n) {
  if (typeof state?.record !== "string" || !/^\d+$/.test(state.record)) {
    return fallback;
  }
  return BigInt(state.record);
}

function serializeCounterState(nextNumber, record) {
  const state = { nextNumber: nextNumber.toString() };
  if (record > 0n && record !== nextNumber - 1n) {
    state.record = record.toString();
  }
  return state;
}

function createCounter(initialState, save = () => {}) {
  let nextNumber = parseNextNumber(initialState);
  let record = parseRecord(initialState);

  return {
    check(content) {
      const expected = nextNumber.toString();
      const correct = content.trim() === expected;
      const counted = correct ? nextNumber : null;
      let isRecord = false;

      if (correct) {
        if (counted > record) {
          isRecord = counted > 1n;
          record = counted;
        }
        nextNumber = counted + 1n;
      } else {
        nextNumber = 1n;
      }

      save(serializeCounterState(nextNumber, record));

      const result = { correct, expected };
      Object.defineProperty(result, "record", {
        value: isRecord,
        enumerable: false
      });
      Object.defineProperty(result, "count", {
        value: counted === null ? null : counted.toString(),
        enumerable: false
      });
      return result;
    },
    get nextNumber() {
      return nextNumber.toString();
    },
    get record() {
      return record.toString();
    }
  };
}

const initialState = STATE.load({ nextNumber: "1" });
const initialNext = parseNextNumber(initialState);
const counter = createCounter(
  {
    nextNumber: initialNext.toString(),
    record: parseRecord(
      initialState,
      initialNext > 1n ? initialNext - 1n : 0n
    ).toString()
  },
  (state) => STATE.save(state)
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
      return;
    }

    if (result.record) {
      const embed = new EmbedBuilder()
        .setColor(RECORD_COLOR)
        .setTitle("🏆 ¡Nuevo récord de conteo!")
        .setDescription(
          `<@${message.author.id}> llegó a **${result.count}** y rompió el récord 🎉`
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
