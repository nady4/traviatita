const { Events, REST } = require("discord.js");
const config = require("../config");
const { registerCommands } = require("../utils/registerCommands");
const otokonoko = require("../services/otokonoko");
const astrovials = require("../services/astrovials");
const resumenes = require("../services/resumenes");
const hormonas = require("../services/hormonas");
const miembros = require("../services/miembros");
const travestir = require("../services/travestir");
const verificaciones = require("../services/verificaciones");
const tweets = require("../services/tweets");
const autoroles = require("../services/autoroles");
const logs = require("../services/logs");
const spam = require("../services/spam");
const cuatroDado = require("../services/4dado");
const bateria = require("../services/bateria");

module.exports = {
  name: Events.ClientReady,
  once: true,

  async execute(client) {
    console.log(`${client.user.tag} conectada 🫪`);
    try {
      await registerCommands({
        rest: new REST().setToken(config.token),
        applicationId: client.application.id,
        guildId: config.guildId,
        commands: client.commands.map((command) => command.data.toJSON())
      });
    } catch (err) {
      console.error(`⚠️ [comandos] no pude sincronizar comandos: ${err.message}`);
    }

    otokonoko.start(client);
    astrovials.start(client);
    resumenes.start(client);
    hormonas.start(client);
    miembros.start(client);
    travestir.start(client);
    if (config.verificationEnabled) {
      verificaciones.start(client);
    }
    tweets.start(client);
    autoroles.start(client);
    logs.start(client);
    spam.start(client);
    cuatroDado.start(client);
    bateria.start(client);
  }
};
