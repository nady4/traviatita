process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const test = require("node:test");
const { meetsSpamThreshold } = require("../services/spam");

test("spam threshold requires three distinct channels", () => {
  assert.equal(
    meetsSpamThreshold([
      { channelId: "channel-1" },
      { channelId: "channel-2" },
      { channelId: "channel-3" }
    ]),
    true
  );
  assert.equal(
    meetsSpamThreshold([
      { channelId: "channel-1" },
      { channelId: "channel-1" },
      { channelId: "channel-1" },
      { channelId: "channel-2" }
    ]),
    false
  );
});