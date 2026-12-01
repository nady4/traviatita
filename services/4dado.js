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

function createService({
  storage,
  now = Date.now,
  chooseDelay = randomInt
} = {}) {
  const persistence = storage ?? create("4dado.json", TAG);
  let state = loadState();
  let started = false;

  function loadState() {
    const raw = persistence.load({ launches: {} });
    const launches = {};

    for (const [id, launch] of Object.entries(raw.launches ?? {})) {
      if (
        launch?.id !== id ||
        !VALID_STATUSES.has(launch.status) ||
        !/^\d{17,20}$/.test(launch.channelId ?? "") ||
        !/^\d{17,20}$/.test(launch.originalMessageId ?? "") ||
        !/^\d{17,20}$/.test(launch.userId ?? "") ||
        !Number.isFinite(Date.parse(launch.createdAt)) ||
        !Number.isFinite(Date.parse(launch.revealAt)) ||
        !Number.isInteger(launch.result?.sides) ||
        !Number.isInteger(launch.result?.value)
      ) {
        continue;
      }
      launches[id] = launch;
    }

    return { launches };
  }

  function saveState() {
    persistence.save(state);
  }

  function createLaunch({ channelId, originalMessageId, userId, result }) {
    const delayMinutes = chooseDelay(0, MAX_DELAY_MINUTES + 1);
    if (
      !Number.isInteger(delayMinutes) ||
      delayMinutes < 0 ||
      delayMinutes > MAX_DELAY_MINUTES
    ) {
      throw new Error("el tiempo aleatorio de revelación no es válido");
    }

    const createdAt = now();
    const id = randomUUID();
    const launch = {
      id,
      channelId,
      originalMessageId,
      userId,
      result: { name: result.name, sides: result.sides, value: result.value },
      delayMinutes,
      createdAt: new Date(createdAt).toISOString(),
      revealAt: new Date(createdAt + delayMinutes * 60_000).toISOString(),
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
    const elapsedMinutes = Math.max(
      0,
      Math.floor(
        (Date.parse(launch.deliveryStartedAt ?? launch.revealAt) -
          Date.parse(launch.createdAt)) /
          60_000
      )
    );
    const hours = Math.floor(elapsedMinutes / 60);
    const minutes = elapsedMinutes % 60;
    const duration = `${hours} ${hours === 1 ? "hora" : "horas"} y ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
    const createdTimestamp = Math.floor(Date.parse(launch.createdAt) / 1000);

    return {
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setDescription(
            `<@${launch.userId}> tiró un 🎲 dado de 4 dimensiones de ${launch.result.sides} caras hace **${duration}** el <t:${createdTimestamp}:F> y el resultado es **${launch.result.value}**.`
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

  return { createLaunch, buildPendingView, buildRevealView, check, start };
}

const service = createService();

module.exports = {
  ...service,
  createService,
  MAX_DELAY_MINUTES,
  CHECK_INTERVAL_MS
};
