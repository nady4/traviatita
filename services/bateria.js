const config = require("../config");
const { getTextChannel } = require("../utils/discord");

const TAG = "🔋 [bateria]";
const CHANNEL_ID = config.channels.bots;
const ADMIN_USER_ID = "239882510048165889";
const INTERVAL_MS = 3 * 24 * 60 * 60_000;
const RETRY_MS = 15 * 60_000;
const REMINDER_TEXT = "Me estoy por quedar sin bateria >n<";

function reminderContent() {
  return `${REMINDER_TEXT}\n<@${ADMIN_USER_ID}>`;
}

function nextAfter(previous, now) {
  let next = previous + INTERVAL_MS;
  while (next <= now) next += INTERVAL_MS;
  return next;
}

async function sendReminder(client) {
  const channel = await getTextChannel(client, CHANNEL_ID);
  await channel.send({
    content: reminderContent(),
    allowedMentions: { users: [ADMIN_USER_ID] }
  });
}

function createScheduler({
  client,
  anchor = Date.now(),
  send = sendReminder,
  now = Date.now,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  retryMs = RETRY_MS,
  logger = console
} = {}) {
  let next = anchor + INTERVAL_MS;
  let timer = null;
  let stopped = false;

  function schedule(delay) {
    if (stopped) return;
    timer = setTimeoutFn(run, Math.max(0, delay));
    timer?.unref?.();
  }

  async function run() {
    if (stopped) return;
    const current = now();
    if (current < next) {
      schedule(next - current);
      return;
    }

    try {
      await send(client);
      logger.log(`${TAG} 🔔 recordatorio enviado`);
      next = nextAfter(next, current);
    } catch (err) {
      logger.error(`${TAG} ⚠️ no pude enviar el recordatorio: ${err.message}`);
      schedule(retryMs);
      return;
    }

    schedule(next - now());
  }

  schedule(next - now());

  return {
    stop() {
      stopped = true;
      clearTimeoutFn(timer);
    },
    trigger() {
      return run();
    },
    get next() {
      return next;
    }
  };
}

function start(client) {
  const scheduler = createScheduler({ client });
  console.log(`${TAG} ✅ recordatorio cada 3 días · próximo ${new Date(scheduler.next).toISOString()}`);
  return scheduler;
}

module.exports = {
  CHANNEL_ID,
  ADMIN_USER_ID,
  INTERVAL_MS,
  REMINDER_TEXT,
  reminderContent,
  nextAfter,
  sendReminder,
  createScheduler,
  start
};
