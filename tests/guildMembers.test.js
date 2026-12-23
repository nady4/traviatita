const assert = require("node:assert/strict");
const test = require("node:test");
const { fetchAllGuildMembers } = require("../services/guildMembers");

test("fetchAllGuildMembers shares an in-flight full member request", async () => {
  let fetchCalls = 0;
  let resolveFetch;
  const members = new Map([["member", { id: "member" }]]);
  const guild = {
    id: "shared-fetch-guild",
    memberCount: 2,
    members: {
      cache: new Map(),
      fetch() {
        fetchCalls++;
        return new Promise((resolve) => {
          resolveFetch = resolve;
        });
      }
    }
  };

  const first = fetchAllGuildMembers(guild);
  const second = fetchAllGuildMembers(guild);

  assert.equal(first, second);
  assert.equal(fetchCalls, 1);
  resolveFetch(members);
  assert.equal(await first, members);
});

test("fetchAllGuildMembers allows a new request after a failed one", async () => {
  let fetchCalls = 0;
  const members = new Map();
  const guild = {
    id: "retry-fetch-guild",
    memberCount: 1,
    members: {
      cache: new Map(),
      async fetch() {
        fetchCalls++;
        if (fetchCalls === 1) throw new Error("rate limited");
        return members;
      }
    }
  };

  await assert.rejects(fetchAllGuildMembers(guild), /rate limited/);
  assert.equal(await fetchAllGuildMembers(guild), members);
  assert.equal(fetchCalls, 2);
});