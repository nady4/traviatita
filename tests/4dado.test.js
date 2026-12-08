const assert = require("node:assert/strict");
const test = require("node:test");
const command = require("../commands/4dado");
const { createService, MAX_DELAY_MINUTES } = require("../services/4dado");

const CHANNEL_ID = "100000000000000001";
const ORIGINAL_ID = "100000000000000002";
const USER_ID = "100000000000000003";
const BOT_ID = "100000000000000004";
const PAST_MESSAGE_ID = "100000000000000005";
const NOW = Date.parse("2026-11-30T12:00:00.000Z");

function memoryStorage(initial = null) {
  return {
    value: initial ? structuredClone(initial) : null,
    load(fallback) {
      return this.value ? structuredClone(this.value) : fallback;
    },
    save(value) {
      this.value = structuredClone(value);
    }
  };
}

function createDiscordMock({ failFirstReply = false, originalMessageId = ORIGINAL_ID } = {}) {
  let nextMessageId = BigInt(originalMessageId) + 1n;
  let replyAttempts = 0;
  const history = [];
  const original = {
    id: originalMessageId,
    reply: async (payload) => {
      replyAttempts += 1;
      const message = {
        id: String(nextMessageId++),
        author: { id: BOT_ID },
        reference: { messageId: originalMessageId },
        embeds: payload.embeds.map((embed) => embed.toJSON())
      };
      history.push(message);
      if (failFirstReply && replyAttempts === 1) throw new Error("conexión interrumpida");
      return message;
    }
  };
  const channel = {
    isTextBased: () => true,
    messages: {
      fetch: async (request) => {
        if (typeof request === "string") {
          if (request === originalMessageId) return original;
          throw Object.assign(new Error("mensaje desconocido"), { code: 10008 });
        }

        const before = request.before ? BigInt(request.before) : null;
        const messages = [original, ...history]
          .filter((message) => before === null || BigInt(message.id) < before)
          .sort((a, b) => (BigInt(a.id) > BigInt(b.id) ? -1 : 1))
          .slice(0, request.limit);
        return new Map(messages.map((message) => [message.id, message]));
      }
    }
  };

  return {
    client: {
      user: { id: BOT_ID },
      channels: { fetch: async () => channel }
    },
    get replyAttempts() {
      return replyAttempts;
    },
    history
  };
}

test("4dado reutiliza la opción caras de /dado", () => {
  const [option] = command.data.toJSON().options;
  assert.equal(command.data.name, "4dado");
  assert.equal(option.name, "caras");
  assert.equal(option.required, false);
  assert.equal(option.min_value, 2);
  assert.equal(option.max_value, 1_000_000);
});

test("la tirada pasada elimina el acuse inicial y publica solo la revelación histórica", async () => {
  const service = require("../services/4dado");
  const originalCreateLaunch = service.createLaunch;
  const originalCheck = service.check;
  const originalPendingView = service.buildPendingView;
  const events = [];

  service.createLaunch = () => ({
    mode: "past",
    revealAt: new Date(NOW).toISOString(),
    result: { sides: 12, value: 9 }
  });
  service.check = async () => events.push("reveal");
  service.buildPendingView = () => assert.fail("no debe mostrar el mensaje pendiente");

  try {
    await command.execute({
      options: { getInteger: () => 12 },
      channelId: CHANNEL_ID,
      user: { id: USER_ID },
      client: {},
      deferReply: async () => events.push("defer"),
      fetchReply: async () => ({ id: ORIGINAL_ID }),
      deleteReply: async () => events.push("delete")
    });
  } finally {
    service.createLaunch = originalCreateLaunch;
    service.check = originalCheck;
    service.buildPendingView = originalPendingView;
  }

  assert.deepEqual(events, ["defer", "delete", "reveal"]);
});

test("guarda una espera uniforme inclusive hasta 1440 minutos y oculta el resultado", () => {
  const storage = memoryStorage();
  const service = createService({
    storage,
    now: () => NOW,
    chooseDelay: (min, max) => {
      assert.equal(min, 0);
      assert.equal(max, MAX_DELAY_MINUTES + 1);
      return MAX_DELAY_MINUTES;
    }
  });
  const result = { name: "d20", sides: 20, value: 17 };
  const launch = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result
  });

  assert.equal(launch.delayMinutes, 1440);
  assert.equal(Date.parse(launch.revealAt), NOW + 24 * 60 * 60_000);
  assert.equal(storage.value.launches[launch.id].result.value, 17);
  assert.equal(storage.value.launches[launch.id].channelId, CHANNEL_ID);
  assert.equal(storage.value.launches[launch.id].originalMessageId, ORIGINAL_ID);

  const view = service.buildPendingView(USER_ID, result.sides, launch.revealAt);
  const embed = view.embeds[0].toJSON();
  const revealTimestamp = Math.floor(Date.parse(launch.revealAt) / 1000);
  assert.equal(embed.color, 0xff8ad8);
  assert.match(embed.description, /<@100000000000000003> tiró un 🎲 dado de 4 dimensiones y 20 caras, y obtuvo \*\*\?\*\*\./);
  assert.match(embed.description, new RegExp(`<t:${revealTimestamp}:R>`));
  assert.match(embed.description, new RegExp(`<t:${revealTimestamp}:F>`));
  assert.doesNotMatch(embed.description, /obtuvo \*\*17\*\*/);
  assert.doesNotMatch(embed.description, /\*\*4Dado\*\*|# \?/);
});

test("elige aleatoriamente una tirada previa del usuario y no la reutiliza", () => {
  const storage = memoryStorage();
  const service = createService({
    storage,
    now: () => NOW,
    chooseDelay: () => {
      assert.fail("una manifestación pasada no debe elegir una espera aleatoria");
    },
    choosePast: (min, max) => {
      assert.equal(min, 0);
      assert.equal(max, 2);
      return 1;
    },
    choosePastIndex: (min, max) => max - 1
  });
  const firstPastTime = new Date(NOW - 2 * 60 * 60_000).toISOString();
  const secondPastTime = new Date(NOW - 5 * 60 * 60_000).toISOString();
  service.recordDadoRoll({
    channelId: CHANNEL_ID,
    messageId: PAST_MESSAGE_ID,
    userId: USER_ID,
    result: { name: "d12", sides: 12, value: 9 },
    createdAt: firstPastTime
  });
  service.recordDadoRoll({
    channelId: CHANNEL_ID,
    messageId: "100000000000000006",
    userId: USER_ID,
    result: { name: "d20", sides: 20, value: 4 },
    createdAt: secondPastTime
  });
  service.recordDadoRoll({
    channelId: CHANNEL_ID,
    messageId: "100000000000000007",
    userId: "100000000000000008",
    result: { name: "d100", sides: 100, value: 77 },
    createdAt: firstPastTime
  });

  const afterRestart = createService({
    storage,
    now: () => NOW,
    chooseDelay: () => {
      assert.fail("una manifestación pasada no debe elegir una espera aleatoria");
    },
    choosePast: (min, max) => {
      assert.equal(min, 0);
      assert.equal(max, 2);
      return 1;
    },
    choosePastIndex: (min, max) => max - 1
  });
  const first = afterRestart.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result: { name: "d6", sides: 6, value: 2 }
  });
  assert.equal(first.mode, "past");
  assert.equal(first.originalMessageId, "100000000000000006");
  assert.equal(first.result.value, 4);
  assert.equal(first.rollCreatedAt, secondPastTime);
  assert.equal(first.revealAt, new Date(NOW).toISOString());

  const description = service.buildRevealView(first).embeds[0].toJSON().description;
  const secondPastTimestamp = Math.floor(Date.parse(secondPastTime) / 1000);
  assert.match(description, /hace \*\*5 horas y 0 minutos\*\*/);
  assert.match(description, new RegExp(`<t:${secondPastTimestamp}:F>`));
  assert.match(description, /y fue \*\*4\*\*/);
  assert.doesNotMatch(description, /el resultado es/);

  const afterSecondRestart = createService({
    storage,
    now: () => NOW,
    chooseDelay: () => {
      assert.fail("una manifestación pasada no debe elegir una espera aleatoria");
    },
    choosePast: () => 1,
    choosePastIndex: (min, max) => max - 1
  });
  const second = afterSecondRestart.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: "100000000000000009",
    userId: USER_ID,
    result: { name: "d6", sides: 6, value: 1 }
  });
  assert.equal(second.mode, "past");
  assert.equal(second.originalMessageId, PAST_MESSAGE_ID);
  assert.equal(second.result.value, 9);
  assert.equal(
    storage.value.dadoRolls[second.dadoRollId].consumedBy,
    second.id
  );
  assert.equal(
    storage.value.dadoRolls[first.dadoRollId].consumedBy,
    first.id
  );
});

test("la moneda se tira solo si hay tiradas anteriores disponibles y conserva 50/50", () => {
  const storage = memoryStorage();
  let branchCalls = 0;
  const service = createService({
    storage,
    now: () => NOW,
    chooseDelay: () => 10,
    choosePast: () => {
      branchCalls += 1;
      return 0;
    }
  });

  const withoutHistory = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result: { name: "d6", sides: 6, value: 3 }
  });
  assert.equal(withoutHistory.mode, "future");
  assert.equal(branchCalls, 0);

  service.recordDadoRoll({
    channelId: CHANNEL_ID,
    messageId: PAST_MESSAGE_ID,
    userId: USER_ID,
    result: { name: "d12", sides: 12, value: 9 },
    createdAt: new Date(NOW - 1).toISOString()
  });
  const withHistory = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: "100000000000000009",
    userId: USER_ID,
    result: { name: "d6", sides: 6, value: 1 }
  });
  assert.equal(withHistory.mode, "future");
  assert.equal(withHistory.result.value, 1);
  assert.equal(branchCalls, 1);
});

test("la manifestación pasada responde al mensaje histórico de /dado", async () => {
  const storage = memoryStorage();
  const service = createService({
    storage,
    now: () => NOW,
    choosePast: () => 1,
    choosePastIndex: () => 0
  });
  service.recordDadoRoll({
    channelId: CHANNEL_ID,
    messageId: PAST_MESSAGE_ID,
    userId: USER_ID,
    result: { name: "d12", sides: 12, value: 9 },
    createdAt: new Date(NOW - 60_000).toISOString()
  });
  const launch = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result: { name: "d6", sides: 6, value: 2 }
  });
  const discord = createDiscordMock({ originalMessageId: PAST_MESSAGE_ID });

  await service.check(discord.client);

  assert.equal(discord.replyAttempts, 1);
  assert.equal(discord.history[0].reference.messageId, PAST_MESSAGE_ID);
  assert.equal(storage.value.launches[launch.id].status, "completed");
});

test("una tirada vencida se revela una sola vez incluso con revisiones concurrentes", async () => {
  const storage = memoryStorage();
  let currentTime = NOW;
  const service = createService({
    storage,
    now: () => currentTime,
    chooseDelay: () => 7 * 60 + 23
  });
  const launch = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result: { name: "d20", sides: 20, value: 11 }
  });
  currentTime = NOW + (7 * 60 + 23) * 60_000;
  const discord = createDiscordMock();

  await Promise.all([service.check(discord.client), service.check(discord.client)]);

  assert.equal(discord.replyAttempts, 1);
  assert.equal(storage.value.launches[launch.id].status, "completed");
  const createdTimestamp = Math.floor(Date.parse(launch.createdAt) / 1000);
  assert.equal(
    discord.history[0].embeds[0].description,
    `<@${USER_ID}> tiró un 🎲 dado de 4 dimensiones de 20 caras hace **7 horas y 23 minutos** el <t:${createdTimestamp}:F> y el resultado es **11**.`
  );

  const restarted = createService({ storage, now: () => currentTime });
  await restarted.check(discord.client);
  assert.equal(discord.replyAttempts, 1);
});

test("recupera un envío incierto sin publicar una segunda respuesta", async () => {
  const storage = memoryStorage();
  const service = createService({
    storage,
    now: () => NOW,
    chooseDelay: () => 0
  });
  const launch = service.createLaunch({
    channelId: CHANNEL_ID,
    originalMessageId: ORIGINAL_ID,
    userId: USER_ID,
    result: { name: "d20", sides: 20, value: 8 }
  });
  const discord = createDiscordMock({ failFirstReply: true });

  await service.check(discord.client);
  assert.equal(storage.value.launches[launch.id].status, "delivering");
  assert.equal(discord.replyAttempts, 1);

  const restarted = createService({ storage, now: () => NOW + 30 * 60_000 });
  await restarted.check(discord.client);
  assert.equal(storage.value.launches[launch.id].status, "completed");
  assert.equal(discord.replyAttempts, 1);
});