const { Routes } = require("discord.js");

async function registerCommands({
  rest,
  applicationId,
  guildId,
  commands,
  logger = console
}) {
  const commandNames = commands.map((command) => command.name).join(", ");

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(applicationId, guildId), {
      body: commands
    });
    logger.log(
      `⚡ ${commands.length} comandos registrados en el servidor ${guildId} para la aplicación ${applicationId}: ${commandNames}`
    );

    const globalCommands = await rest.get(
      Routes.applicationCommands(applicationId)
    );
    if (globalCommands.length > 0) {
      await rest.put(Routes.applicationCommands(applicationId), { body: [] });
      logger.log(
        `🧹 ${globalCommands.length} comandos globales eliminados (pueden tardar hasta 1 h en desaparecer del cliente)`
      );
    }
    return;
  }

  await rest.put(Routes.applicationCommands(applicationId), { body: commands });
  logger.log(
    `⚡ ${commands.length} comandos registrados globalmente para la aplicación ${applicationId}: ${commandNames}`
  );
}

module.exports = { registerCommands };