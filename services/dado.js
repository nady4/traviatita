const { randomInt } = require("crypto");
const { EmbedBuilder } = require("discord.js");

const TAG = "🎲 [dado]";

const MAX_SIDES = 1_000_000;

function roll(sides) {
  return randomInt(sides) + 1;
}

function resultStandard(sides) {
  return {
    name: `d${sides}`,
    sides,
    value: roll(sides)
  };
}

function buildView(userId, r) {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0xff8ad8)
        .setDescription(
          `<@${userId}> tiró un dado de 🎲 **${r.sides}** y sacó **${r.value}**.`
        )
    ]
  };
}

module.exports = {
  roll,
  resultStandard,
  buildView,
  MAX_SIDES,
  TAG
};
