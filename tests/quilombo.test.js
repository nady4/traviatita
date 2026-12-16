process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const quilombo = require("../services/quilombo");

test("quilombo announcements are sent to general", async () => {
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

  await quilombo.announce(client, { streak: "**2 días y 3 horas**" });

  assert.deepEqual(fetched, [config.channels.general]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].embeds[0].data.title, "💥 Se armó un quilombo");
  assert.match(sent[0].embeds[0].data.description, /Racha perdida/);
});
