const assert = require("node:assert/strict");
const test = require("node:test");
const { fetchAllGuildMembers } = require("../services/guildMembers");

test("fetchAllGuildMembers shares an in-flight full member request", async () => {
  let fetchCalls = 0;
  let resolveFetch;
  const members = new Map([["member", { id: "member" }]]);
  const guild = {
    id: "shared-fetch-guild",
    memberCount: 1,
    members: {
      cache: new Map(),
      list() {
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
  assert.deepEqual(await first, members);
});

test("fetchAllGuildMembers allows a new request after a failed one", async () => {
  let fetchCalls = 0;
  const members = new Map();
  members.set("member", { id: "member" });
  const guild = {
    id: "retry-fetch-guild",
    memberCount: 1,
    members: {
      cache: new Map(),
      async list() {
        fetchCalls++;
        if (fetchCalls === 1) throw new Error("rate limited");
        return members;
      }
    }
  };

  await assert.rejects(fetchAllGuildMembers(guild), /rate limited/);
  assert.deepEqual(await fetchAllGuildMembers(guild), members);
  assert.equal(fetchCalls, 2);
});

test("fetchAllGuildMembers paginates large guilds without a gateway member request", async () => {
  const firstPage = new Map(
    Array.from({ length: 1000 }, (_, index) => {
      const id = `member-${String(index).padStart(4, "0")}`;
      return [id, { id }];
    })
  );
  const lastId = [...firstPage.keys()].at(-1);
  const secondPage = new Map([["member-1000", { id: "member-1000" }]]);
  const requests = [];
  const guild = {
    id: "paginated-fetch-guild",
    memberCount: 1001,
    members: {
      cache: new Map(),
      async list(options) {
        requests.push(options);
        return options.after ? secondPage : firstPage;
      },
      async fetch() {
        assert.fail("should not request all members through the gateway");
      }
    }
  };

  const members = await fetchAllGuildMembers(guild);

  assert.equal(members.size, 1001);
  assert.deepEqual(requests, [{ limit: 1000 }, { limit: 1000, after: lastId }]);
});

test("fetchAllGuildMembers rejects an incomplete REST member listing", async () => {
  const guild = {
    id: "incomplete-fetch-guild",
    memberCount: 2,
    members: {
      cache: new Map(),
      async list() {
        return new Map([["member", { id: "member" }]]);
      }
    }
  };

  await assert.rejects(
    fetchAllGuildMembers(guild),
    /Discord devolvió 1 de 2 miembros/
  );
});