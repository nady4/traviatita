const { SlashCommandBuilder } = require("discord.js");
const dado = require("../services/dado");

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
    const result = dado.resultStandard(sides);
    await interaction.reply(dado.buildView(interaction.user.id, result));
  }
};
