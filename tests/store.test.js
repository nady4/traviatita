process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.TWEET_CHECK_MINUTES ||= "5";
process.env.STOCK_CHECK_MINUTES ||= "1";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const store = require("../lib/store");

function createMemoryPool(initial = []) {
  const rows = new Map(initial);

  return {
    rows,
    async query(sql, params = []) {
      if (sql.startsWith("CREATE TABLE")) return { rows: [] };
      if (sql === "SELECT key FROM bot_state") {
        return { rows: [...rows.keys()].map((key) => ({ key })) };
      }
      if (sql === "SELECT key, value FROM bot_state") {
        return {
          rows: [...rows].map(([key, value]) => ({ key, value }))
        };
      }
      if (sql.startsWith("INSERT INTO bot_state")) {
        const [key, serialized] = params;
        if (!sql.includes("ON CONFLICT (key) DO NOTHING") || !rows.has(key)) {
          rows.set(key, JSON.parse(serialized));
        }
        return { rows: [] };
      }
      throw new Error(`consulta inesperada: ${sql}`);
    },
    async end() {}
  };
}

test("Neon importa solo estados ausentes y excluye autoroles versionado", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "traviatita-store-"));
  const pool = createMemoryPool([
    ["stock.json", { source: "database" }]
  ]);

  fs.writeFileSync(
    path.join(dataDir, "hormonas.json"),
    JSON.stringify({ users: { user: { interval: "1d" } } })
  );
  fs.writeFileSync(
    path.join(dataDir, "stock.json"),
    JSON.stringify({ source: "file" })
  );
  fs.writeFileSync(
    path.join(dataDir, "dias.json.tmp"),
    JSON.stringify({ users: { recovered: { date: "2025-01-01" } } })
  );
  fs.writeFileSync(
    path.join(dataDir, "autoroles.json"),
    JSON.stringify({ "paises-1": "12345678901234567" })
  );

  try {
    await store.initialize({ pool, dataDir });

    assert.deepEqual(
      store.create("hormonas.json", "test").load({}),
      { users: { user: { interval: "1d" } } }
    );
    assert.deepEqual(
      store.create("stock.json", "test").load({}),
      { source: "database" }
    );
    assert.deepEqual(
      store.create("dias.json", "test").load({}),
      { users: { recovered: { date: "2025-01-01" } } }
    );
    assert.equal(pool.rows.has("autoroles.json"), false);

    const hormones = store.create("hormonas.json", "test");
    await hormones.save({ users: { user: { interval: "1w" } } });
    assert.deepEqual(pool.rows.get("hormonas.json"), {
      users: { user: { interval: "1w" } }
    });

    const autoroles = store.create("autoroles.json", "test", { dir: dataDir });
    assert.deepEqual(autoroles.load({}), { "paises-1": "12345678901234567" });
  } finally {
    await store.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});