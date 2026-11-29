const { REST, Routes } = require("discord.js");
const config = require("./config");
const { loadCommands } = require("./handlers/loadCommands");
const { registerCommands } = require("./utils/registerCommands");

async function main() {
  const commands = loadCommands().map((command) => command.data.toJSON());
  const rest = new REST().setToken(config.token);
  const app = await rest.get(Routes.currentApplication());
  await registerCommands({
    rest,
    applicationId: app.id,
    guildId: config.guildId,
    commands
  });
}

main().catch((err) => {
  console.error(`⚠️ [deploy] ${err.message}`);
  process.exit(1);
});
