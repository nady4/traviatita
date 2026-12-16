process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const bateria = require("../services/bateria");

test("battery reminder tags admin in bots channel", async () => {
  const fetched = [];
  const sent = [];
  const client = {
    channels: {
      async fetch(channelId) {
        fetched.push(channelId);
        return {
          isTextBased: () => true,
          async send(payload) { sent.push(payload); }
        };
      }
    }
  };

  await bateria.sendReminder(client);

  assert.deepEqual(fetched, [config.channels.bots]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].content, /Me estoy por quedar sin bateria >n</);
  assert.match(sent[0].content, /<@239882510048165889>/);
  assert.deepEqual(sent[0].allowedMentions, { users: ["239882510048165889"] });
});

test("battery reminder repeats exactly every 3 days and resets from start", () => {
  const start = Date.UTC(2026, 11, 16, 12, 0, 0);
  const first = bateria.nextAfter(start, start);
  assert.equal(first, start + bateria.INTERVAL_MS);
  assert.equal(bateria.nextAfter(first, first + 1), start + 2 * bateria.INTERVAL_MS);
});
