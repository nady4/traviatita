const { Events } = require("discord.js");
const conteo = require("../services/conteo");

module.exports = {
  name: Events.MessageCreate,

  async execute(message) {
    try {
      await conteo.handle(message);
    } catch (err) {
      console.error(`⚠️ [conteo] no pude procesar el mensaje: ${err.message}`);
    }
  }
};