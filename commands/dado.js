const { SlashCommandBuilder } = require("discord.js");
const dado = require("../services/dado");
const cuatroDado = require("../services/4dado");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("dado")
    .setDescription("🎲 Tirá un dado con la cantidad de caras que elijas")
    .addIntegerOption((option) =>
      option
        .setName("caras")
        .setDescription("Cantidad de caras del dado (por defecto: 100)")
        .setMinValue(2)
        .setMaxValue(dado.MAX_SIDES)
        .setRequired(false)
    ),

  async execute(interaction) {
    const sides = interaction.options.getInteger("caras") ?? 100;
    const createdAt = Date.now();
    const result = dado.resultStandard(sides);
    await interaction.reply(dado.buildView(interaction.user.id, result));

    try {
      const message = await interaction.fetchReply();
      cuatroDado.recordDadoRoll({
        channelId: interaction.channelId,
        messageId: message.id,
        userId: interaction.user.id,
        result,
        createdAt
      });
    } catch (err) {
      console.error("🎲 [dado] ⚠️ no pude guardar la tirada histórica:", err.message);
    }
  }
};
