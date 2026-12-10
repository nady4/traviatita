const { Client, GatewayIntentBits, Partials } = require("discord.js");
const config = require("./config");
const { loadCommands } = require("./handlers/loadCommands");
const { loadEvents } = require("./handlers/loadEvents");
const { startRenderKeepAlive } = require("./utils/renderKeepAlive");
const { close: closeStore, initialize: initializeStore } = require("./lib/store");

const keepAlive = startRenderKeepAlive();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

client.on("error", (err) => {
  console.error("⚠️ [gateway] error:", err.message);
});

client.on("shardError", (err) => {
  console.error("⚠️ [gateway] error de shard:", err.message);
});

client.on("warn", (info) => {
  console.warn(`⚠️ [gateway] ${info}`);
});

process.on("unhandledRejection", (reason) => {
  console.error(
    "⚠️ [proceso] rechazo de promesa no manejado:",
    reason instanceof Error ? reason.message : reason
  );
});

process.on("uncaughtException", (err) => {
  console.error("⚠️ [proceso] excepción no capturada:", err.stack ?? err.message);
});

async function start() {
  await initializeStore();
  client.commands = loadCommands();
  loadEvents(client);
  await client.login(config.token);
}

start().catch(async (err) => {
  console.error("⚠️ no pude iniciar:", err.message);
  await Promise.allSettled([keepAlive?.close(), closeStore()]);
  process.exit(1);
});

let shutdownPromise;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (shutdownPromise) return;
    console.log(`\n${signal} recibido, cerrando...`);
    shutdownPromise = (async () => {
      await Promise.allSettled([client.destroy(), keepAlive?.close()]);
      try {
        await closeStore();
      } catch (err) {
        console.error("⚠️ no pude vaciar la persistencia:", err.message);
        process.exitCode = 1;
      }
      process.exit(process.exitCode ?? 0);
    })();
  });
}
