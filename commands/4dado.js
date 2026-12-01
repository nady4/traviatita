const { SlashCommandBuilder } = require("discord.js");
const dado = require("../services/dado");
const cuatroDado = require("../services/4dado");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("4dado")
    .setDescription("🎲 Tirada temporal con la cantidad de caras que elijas")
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

    await interaction.deferReply();
    const original = await interaction.fetchReply();
    const launch = cuatroDado.createLaunch({
      channelId: interaction.channelId,
      originalMessageId: original.id,
      userId: interaction.user.id,
      result
    });

    if (launch.mode === "past") {
      await interaction.deleteReply();
      await cuatroDado.check(interaction.client).catch((err) => {
        console.error("🎲 [4dado] ⚠️ revisión inmediata:", err.message);
      });
      return;
    }

    await interaction.editReply(
      cuatroDado.buildPendingView(
        interaction.user.id,
        launch.result.sides,
        launch.revealAt
      )
    );
    cuatroDado.check(interaction.client).catch((err) => {
      console.error("🎲 [4dado] ⚠️ revisión inmediata:", err.message);
    });
  }
};