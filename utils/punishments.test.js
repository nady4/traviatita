process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { loadCommands } = require("../handlers/loadCommands");
const { runPunishment } = require("./punishments");

test("runPunishment quita roles previos sin sobrescribir el rol recién asignado", async () => {
  const previousRoles = [
    config.roles.preso,
    config.roles.traviatense,
    config.roles.verificado100kg,
    config.roles.admin150kg,
    config.roles.admin200kg,
    config.roles.admin500kg
  ];
  const memberRoles = new Set(previousRoles);
  const cachedRoles = new Set(memberRoles);
  const changes = [];
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      highest: { position: 1 },
      cache: { has: (roleId) => cachedRoles.has(roleId) },
      async add(roleId) {
        changes.push(["add", roleId]);
        memberRoles.add(roleId);
      },
      async remove(roleOrRoles) {
        changes.push(["remove", roleOrRoles]);
        if (Array.isArray(roleOrRoles)) {
          memberRoles.clear();
          for (const roleId of cachedRoles) {
            if (!roleOrRoles.includes(roleId)) memberRoles.add(roleId);
          }
          return;
        }
        memberRoles.delete(roleOrRoles);
      }
    }
  };

  await runPunishment({
    interaction: {
      guild: { ownerId: "owner" },
      user: { id: "actor", tag: "actor#0001" },
      member: { roles: { highest: { position: 10 } } },
      inGuild: () => true,
      options: { getMember: () => member },
      client: {},
      async deferReply() {},
      async editReply() {}
    },
    tag: "[test]",
    reasonPrefix: "Test",
    roleId: config.roles.cuck,
    rolesToRemove: previousRoles,
    messages: {
      notFound: () => "missing",
      bot: () => "bot",
      hierarchy: () => "hierarchy",
      already: () => "already",
      roleError: () => "role error",
      success: () => "success",
      partial: () => "partial"
    }
  });

  assert.deepEqual([...memberRoles], [config.roles.cuck]);
  assert.deepEqual(changes, [
    ["add", config.roles.cuck],
    ...previousRoles.map((roleId) => ["remove", roleId])
  ]);
});

function makeInteraction(targetRoles, { announcementPromise } = {}) {
  const memberRoles = new Set(targetRoles);
  const cachedRoles = new Set(memberRoles);
  const changes = [];
  const announcements = [];
  const replies = [];
  let resolveFirstReply;
  const firstReply = new Promise((resolve) => {
    resolveFirstReply = resolve;
  });
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      highest: { position: 1 },
      cache: cachedRoles,
      async add(roleId) {
        changes.push(["add", roleId]);
        memberRoles.add(roleId);
      },
      async remove(roleOrRoles) {
        changes.push(["remove", roleOrRoles]);
        if (Array.isArray(roleOrRoles)) {
          memberRoles.clear();
          for (const roleId of cachedRoles) {
            if (!roleOrRoles.includes(roleId)) memberRoles.add(roleId);
          }
          return;
        }
        memberRoles.delete(roleOrRoles);
      }
    }
  };
  const interaction = {
    guild: { ownerId: "owner" },
    user: { id: "actor", tag: "actor#0001" },
    member: {
      roles: {
        cache: new Set([config.roles.admin200kg]),
        highest: { position: 10 }
      }
    },
    inGuild: () => true,
    options: { getMember: () => member },
    channel: {
      async send(payload) {
        announcements.push(payload);
        if (announcementPromise) await announcementPromise;
      }
    },
    async reply(payload) {
      replies.push(payload);
    },
    async deferReply() {},
    async editReply(payload) {
      replies.push(payload);
      resolveFirstReply(payload);
    }
  };

  return {
    announcements,
    changes,
    firstReply,
    interaction,
    memberRoles,
    replies
  };
}

for (const { commandName, initialRoles, successPattern } of [
  {
    commandName: "cuckear",
    initialRoles: [config.roles.traviatense],
    successPattern: /Cuckeaste/
  },
  {
    commandName: "desenjaular",
    initialRoles: [config.roles.preso],
    successPattern: /Desenjaulaste/
  }
]) {
  test(`${commandName} responde mientras el anuncio público sigue pendiente`, async () => {
    let releaseAnnouncement;
    const announcementPromise = new Promise((resolve) => {
      releaseAnnouncement = resolve;
    });
    const { firstReply, interaction, replies } = makeInteraction(
      initialRoles,
      { announcementPromise }
    );
    const commandRun = loadCommands().get(commandName).execute(interaction);
    const repliedBeforeAnnouncement = await Promise.race([
      firstReply.then(() => true),
      new Promise((resolve) => setImmediate(() => resolve(false)))
    ]);

    releaseAnnouncement();
    await commandRun;

    assert.equal(repliedBeforeAnnouncement, true);
    assert.equal(replies[0], "⏳ Aplicando cambios...");
    assert.match(replies.at(-1), successPattern);
  });
}

const punishmentCases = [
  {
    commandName: "cuckear",
    initialRoles: [
      config.roles.preso,
      config.roles.traviatense,
      config.roles.verificado100kg,
      config.roles.admin150kg,
      config.roles.admin200kg,
      config.roles.admin500kg
    ],
    expectedRoles: [config.roles.cuck],
    expectedAnnouncements: 1
  },
  {
    commandName: "enjaular",
    initialRoles: [
      config.roles.cuck,
      config.roles.traviatense,
      config.roles.verificado100kg,
      config.roles.admin150kg,
      config.roles.admin200kg,
      config.roles.admin500kg
    ],
    expectedRoles: [config.roles.preso],
    expectedAnnouncements: 2
  },
  {
    commandName: "desenjaular",
    initialRoles: [config.roles.preso],
    expectedRoles: [config.roles.traviatense],
    expectedAnnouncements: 2
  },
  {
    commandName: "descuckear",
    initialRoles: [config.roles.cuck],
    expectedRoles: [config.roles.traviatense],
    expectedAnnouncements: 1
  }
];

for (const {
  commandName,
  initialRoles,
  expectedRoles,
  expectedAnnouncements
} of punishmentCases) {
  test(`${commandName} actualiza los roles aunque la caché original no cambie`, async () => {
    const { announcements, changes, interaction, memberRoles } =
      makeInteraction(initialRoles);
    const command = loadCommands().get(commandName);

    assert.ok(command, `el comando ${commandName} debe estar registrado`);
    await command.execute(interaction);

    assert.deepEqual([...memberRoles], expectedRoles);
    assert.ok(changes.every(([, roleOrRoles]) => !Array.isArray(roleOrRoles)));
    assert.equal(announcements.length, expectedAnnouncements);
  });
}