const assert = require("node:assert/strict");
const test = require("node:test");
const command = require("../commands/dado");

test("dado usa una opción de caras y un valor predeterminado de 100", async () => {
  const [option] = command.data.toJSON().options;
  assert.equal(option.type, 4);
  assert.equal(option.name, "caras");
  assert.equal(option.required, false);
  assert.equal(option.min_value, 2);
  assert.equal(option.max_value, 1_000_000);

  for (const [input, sides] of [[null, 100], [20, 20]]) {
    const replies = [];
    await command.execute({
      options: { getInteger: () => input },
      user: { id: "user-id" },
      reply: async (payload) => replies.push(payload)
    });

    assert.equal(replies.length, 1);
    assert.equal("components" in replies[0], false);
    const embed = replies[0].embeds[0].toJSON();
    assert.equal(embed.color, 0xff8ad8);
    const result = embed.description.match(
      new RegExp(
        `<@user-id> tiró un dado de 🎲 ${sides} y sacó \\*\\*(\\d+)\\*\\*\\.`
      )
    );
    assert.ok(result);
    assert.ok(Number(result[1]) >= 1 && Number(result[1]) <= sides);
  }
});