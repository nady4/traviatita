process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { createCounter, createHandler } = require("../services/conteo");

test("the counter advances and persists the next number", () => {
  const saved = [];
  const counter = createCounter({ nextNumber: "1" }, (state) => saved.push(state));

  assert.deepEqual(counter.check("1"), { correct: true, expected: "1" });
  assert.equal(counter.nextNumber, "2");
  assert.deepEqual(saved, [{ nextNumber: "2" }]);
});

test("an incorrect number resets the counter to one", () => {
  const saved = [];
  const counter = createCounter({ nextNumber: "8" }, (state) => saved.push(state));

  assert.deepEqual(counter.check("9"), { correct: false, expected: "8" });
  assert.equal(counter.nextNumber, "1");
  assert.deepEqual(saved, [{ nextNumber: "1" }]);
});

test("the counter ignores bots and messages outside the configured channel", async () => {
  const reactions = [];
  const sent = [];
  const handle = createHandler(createCounter({ nextNumber: "1" }));
  const message = {
    channelId: "another-channel",
    author: { id: "user-1", bot: false },
    content: "wrong",
    async react(reaction) { reactions.push(reaction); },
    channel: { async send(payload) { sent.push(payload); } }
  };

  await handle(message);
  await handle({
    ...message,
    channelId: config.channels.conteo,
    author: { ...message.author, bot: true }
  });
  await handle({ ...message, channelId: config.channels.conteo, webhookId: "webhook-1" });

  assert.deepEqual(reactions, []);
  assert.deepEqual(sent, []);
});

test("a correct number gets a green-check reaction", async () => {
  const reactions = [];
  const sent = [];
  const counter = createCounter({ nextNumber: "1" });
  const handle = createHandler(counter);

  await handle({
    channelId: config.channels.conteo,
    author: { id: "user-1", bot: false },
    content: "1",
    async react(reaction) { reactions.push(reaction); },
    channel: { async send(payload) { sent.push(payload); } }
  });

  assert.deepEqual(reactions, ["✅"]);
  assert.deepEqual(sent, []);
  assert.equal(counter.nextNumber, "2");
});

test("a wrong number gets a red-cross reaction and a public pink embed", async () => {
  const reactions = [];
  const sent = [];
  const counter = createCounter({ nextNumber: "2" });
  const handle = createHandler(counter);

  await handle({
    channelId: config.channels.conteo,
    author: { id: "user-1", bot: false },
    content: "3",
    async react(reaction) { reactions.push(reaction); },
    channel: { async send(payload) { sent.push(payload); } }
  });

  assert.deepEqual(reactions, ["❌"]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].embeds[0].data.color, 0xff8ad8);
  assert.match(sent[0].embeds[0].data.description, /vuelve a empezar desde \*\*1\*\*/);
  assert.equal(counter.nextNumber, "1");
});
test("a new record is announced in the counting channel", async () => {
  const sent = [];
  const counter = createCounter({ nextNumber: "10", record: "9" });
  const handle = createHandler(counter);

  await handle({
    channelId: config.channels.conteo,
    author: { id: "user-1", bot: false },
    content: "10",
    async react() {},
    channel: { async send(payload) { sent.push(payload); } }
  });

  assert.equal(sent.length, 1);
  assert.equal(sent[0].embeds[0].data.color, 0xf1c40f);
  assert.match(sent[0].embeds[0].data.title, /récord de conteo/i);
  assert.match(sent[0].embeds[0].data.description, /\*\*10\*\*/);
  assert.equal(counter.record, "10");
});

test("mistakes reset the streak but keep the record", () => {
  const counter = createCounter({ nextNumber: "5", record: "9" });

  assert.equal(counter.check("5").record, false);
  assert.equal(counter.check("6").record, false);
  assert.equal(counter.check("5").record, false);
  assert.equal(counter.nextNumber, "1");
  assert.equal(counter.record, "9");
  assert.equal(counter.check("1").record, false);
  assert.equal(counter.record, "9");
});
