const { randomInt, randomUUID } = require("node:crypto");
const { EmbedBuilder } = require("discord.js");
const { create } = require("../lib/store");
const { singleFlight } = require("../utils/async");

const TAG = "🎲 [4dado]";
const COLOR = 0xff8ad8;
const MAX_DELAY_MINUTES = 1440;
const CHECK_INTERVAL_MS = 30_000;
const DROP_CODES = new Set([10003, 10008, 50001, 50013]);
const VALID_STATUSES = new Set([
  "pending",
  "delivering",
  "completed",
  "failed"
]);
const VALID_MODES = new Set(["future", "past"]);

function createService({
  storage,
  now = Date.now,
  chooseDelay = randomInt,
  choosePast = randomInt,
  choosePastIndex = randomInt
} = {}) {
  const persistence = storage ?? create("4dado.json", TAG);
  let state = loadState();
  let started = false;

  function loadState() {
    const raw = persistence.load({ launches: {}, dadoRolls: {} });
    const launches = {};
    const dadoRolls = {};

    for (const [id, launch] of Object.entries(raw.launches ?? {})) {
      const mode = launch?.mode ?? "future";
      if (
        launch?.id !== id ||
        !VALID_STATUSES.has(launch.status) ||
        !VALID_MODES.has(mode) ||
        !/^\d{17,20}$/.test(launch.channelId ?? "") ||
        !/^\d{17,20}$/.test(launch.originalMessageId ?? "") ||
        !/^\d{17,20}$/.test(launch.userId ?? "") ||
        !Number.isFinite(Date.parse(launch.createdAt)) ||
        !Number.isFinite(Date.parse(launch.revealAt)) ||
        !Number.isInteger(launch.result?.sides) ||
        !Number.isInteger(launch.result?.value) ||
        (mode === "past" &&
          (!/^[0-9a-f-]{36}$/i.test(launch.dadoRollId ?? "") ||
            !Number.isFinite(Date.parse(launch.rollCreatedAt))))
      ) {
        continue;
      }
      launches[id] = { ...launch, mode };
    }

    for (const [id, roll] of Object.entries(raw.dadoRolls ?? {})) {
      if (
        roll?.id !== id ||
        !/^\d{17,20}$/.test(roll.channelId ?? "") ||
        !/^\d{17,20}$/.test(roll.messageId ?? "") ||
        !/^\d{17,20}$/.test(roll.userId ?? "") ||
        !Number.isFinite(Date.parse(roll.createdAt)) ||
        !Number.isInteger(roll.result?.sides) ||
        !Number.isInteger(roll.result?.value) ||
        (roll.consumedBy !== null && typeof roll.consumedBy !== "string")
      ) {
        continue;
      }
      dadoRolls[id] = roll;
    }

    return { launches, dadoRolls };
  }

  function saveState() {
    persistence.save(state);
  }

  function recordDadoRoll({ channelId, messageId, userId, result, createdAt = now() }) {
    const createdAtMs =
      typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
    if (
      !/^\d{17,20}$/.test(channelId ?? "") ||
      !/^\d{17,20}$/.test(messageId ?? "") ||
      !/^\d{17,20}$/.test(userId ?? "") ||
      !Number.isFinite(createdAtMs) ||
      !Number.isInteger(result?.sides) ||
      !Number.isInteger(result?.value) ||
      result.value < 1 ||
      result.value > result.sides
    ) {
      throw new Error("la tirada de /dado no es válida para persistir");
    }

    const existing = Object.values(state.dadoRolls).find(
      (roll) => roll.channelId === channelId && roll.messageId === messageId
    );
    if (existing) return { ...existing, result: { ...existing.result } };

    const roll = {
      id: randomUUID(),
      channelId,
      messageId,
      userId,
      result: { name: result.name, sides: result.sides, value: result.value },
      createdAt: new Date(createdAtMs).toISOString(),
      consumedBy: null
    };
    state.dadoRolls[roll.id] = roll;
    saveState();
    return { ...roll, result: { ...roll.result } };
  }

  function createLaunch({ channelId, originalMessageId, userId, result }) {
    const createdAt = now();
    const id = randomUUID();
    const createdAtIso = new Date(createdAt).toISOString();
    const candidates = Object.values(state.dadoRolls).filter(
      (roll) =>
        roll.userId === userId &&
        !roll.consumedBy &&
        Date.parse(roll.createdAt) < createdAt
    );
    let pastRoll = null;

    if (candidates.length > 0) {
      const branch = choosePast(0, 2);
      if (!Number.isInteger(branch) || branch < 0 || branch > 1) {
        throw new Error("la elección temporal aleatoria no es válida");
      }
      if (branch === 1) {
        const index = choosePastIndex(0, candidates.length);
        if (!Number.isInteger(index) || index < 0 || index >= candidates.length) {
          throw new Error("la tirada histórica aleatoria no es válida");
        }
        pastRoll = candidates[index];
      }
    }

    const delayMinutes = pastRoll ? null : chooseDelay(0, MAX_DELAY_MINUTES + 1);
    if (
      !pastRoll &&
      (!Number.isInteger(delayMinutes) ||
        delayMinutes < 0 ||
        delayMinutes > MAX_DELAY_MINUTES)
    ) {
      throw new Error("el tiempo aleatorio de revelación no es válido");
    }

    if (pastRoll) pastRoll.consumedBy = id;
    const launch = {
      id,
      channelId: pastRoll?.channelId ?? channelId,
      originalMessageId: pastRoll?.messageId ?? originalMessageId,
      commandChannelId: channelId,
      commandMessageId: originalMessageId,
      userId,
      result: pastRoll
        ? { ...pastRoll.result }
        : { name: result.name, sides: result.sides, value: result.value },
      mode: pastRoll ? "past" : "future",
      ...(pastRoll
        ? { dadoRollId: pastRoll.id, rollCreatedAt: pastRoll.createdAt }
        : {}),
      delayMinutes,
      createdAt: createdAtIso,
      revealAt: new Date(createdAt + (delayMinutes ?? 0) * 60_000).toISOString(),
      status: "pending"
    };

    state.launches[id] = launch;
    saveState();
    return { ...launch, result: { ...launch.result } };
  }

  function buildPendingView(userId, sides, revealAt) {
    const revealTimestamp = Math.floor(Date.parse(revealAt) / 1000);

    return {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setDescription(
            `<@${userId}> tiró un 🎲 dado de 4 dimensiones y ${sides} caras, y obtuvo **?**.\n\n⏳ El resultado se revelará en <t:${revealTimestamp}:R>.\n\n🕒 Hora de revelación: <t:${revealTimestamp}:F>.`
          )
      ]
    };
  }

  function buildRevealView(launch) {
    const rolledAt = launch.mode === "past" ? launch.rollCreatedAt : launch.createdAt;
    const elapsedMinutes = Math.max(
      0,
      Math.floor(
        (Date.parse(launch.deliveryStartedAt ?? launch.revealAt) -
          Date.parse(rolledAt)) /
          60_000
      )
    );
    const hours = Math.floor(elapsedMinutes / 60);
    const minutes = elapsedMinutes % 60;
    const duration = `${hours} ${hours === 1 ? "hora" : "horas"} y ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
    const createdTimestamp = Math.floor(Date.parse(rolledAt) / 1000);

    return {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setDescription(
            `<@${launch.userId}> tiró un 🎲 dado de 4 dimensiones de ${launch.result.sides} caras hace **${duration}** el <t:${createdTimestamp}:F> y ${launch.mode === "past" ? "fue" : "el resultado es"} **${launch.result.value}**.`
          )
      ]
    };
  }

  function isRevealMessage(message, launch, botId) {
    const description = buildRevealView(launch).embeds[0].data.description;
    return (
      message.author?.id === botId &&
      message.reference?.messageId === launch.originalMessageId &&
      message.embeds?.some((embed) => embed.description === description)
    );
  }

  async function findExistingReveal(channel, launch, botId) {
    const originalId = BigInt(launch.originalMessageId);
    let before;

    while (true) {
      const messages = await channel.messages.fetch({
        limit: 100,
        ...(before ? { before } : {})
      });
      if (messages.size === 0) return null;

      let oldestId = null;
      let reachedOriginal = false;
      for (const message of messages.values()) {
        const messageId = BigInt(message.id);
        if (messageId <= originalId) {
          reachedOriginal = true;
          continue;
        }
        if (isRevealMessage(message, launch, botId)) return message;
        if (oldestId === null || messageId < oldestId) oldestId = messageId;
      }

      if (reachedOriginal) return null;
      if (oldestId === null || (before && oldestId >= BigInt(before)))
        return null;
      before = oldestId.toString();
    }
  }

  async function deliver(client, launch, recovering) {
    const channel = await client.channels.fetch(launch.channelId);
    if (!channel?.isTextBased?.() || !channel.messages) {
      throw Object.assign(new Error("el canal no permite responder mensajes"), {
        code: 10003
      });
    }

    if (recovering) {
      const existing = await findExistingReveal(
        channel,
        launch,
        client.user?.id
      );
      if (existing) {
        launch.status = "completed";
        launch.revealMessageId = existing.id;
        launch.completedAt = new Date(now()).toISOString();
        saveState();
        return;
      }
    }

    const original = await channel.messages.fetch(launch.originalMessageId);
    const revealed = await original.reply(buildRevealView(launch));
    launch.status = "completed";
    launch.revealMessageId = revealed.id;
    launch.completedAt = new Date(now()).toISOString();
    saveState();
  }

  async function runCheck(client) {
    const due = Object.values(state.launches).filter(
      (launch) =>
        launch.status === "delivering" ||
        (launch.status === "pending" && Date.parse(launch.revealAt) <= now())
    );

    for (const launch of due) {
      const recovering = launch.status === "delivering";
      try {
        if (!recovering || !launch.deliveryStartedAt) {
          if (!recovering) launch.status = "delivering";
          launch.deliveryStartedAt ??= new Date(now()).toISOString();
          saveState();
        }
        await deliver(client, launch, recovering);
      } catch (err) {
        if (DROP_CODES.has(Number(err.code))) {
          launch.status = "failed";
          launch.error = err.message;
          try {
            saveState();
          } catch (saveError) {
            console.error(
              `${TAG} ⚠️ no pude guardar el lanzamiento fallido:`,
              saveError.message
            );
          }
        }
        console.error(`${TAG} ⚠️ lanzamiento ${launch.id}:`, err.message);
      }
    }
  }

  const check = singleFlight(runCheck);

  function start(client) {
    if (started) return;
    started = true;
    const run = () =>
      check(client).catch((err) => console.error(`${TAG} ⚠️`, err.message));
    run();
    setInterval(run, CHECK_INTERVAL_MS);
    console.log(
      `${TAG} ✅ revelaciones pendientes revisadas cada ${CHECK_INTERVAL_MS / 1000} s`
    );
  }

  return {
    createLaunch,
    recordDadoRoll,
    buildPendingView,
    buildRevealView,
    check,
    start
  };
}

const service = createService();

module.exports = {
  ...service,
  createService,
  MAX_DELAY_MINUTES,
  CHECK_INTERVAL_MS
};
