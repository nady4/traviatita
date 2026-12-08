process.env.TOKEN ||= "test-token";
process.env.TWEET_USER_ID ||= "12345678901234567";
process.env.STOCK_CHECK_MINUTES ||= "1";
process.env.TWEET_CHECK_MINUTES ||= "5";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { loadCommands } = require("../handlers/loadCommands");
const { runPunishment } = require("../utils/punishments");

test("runPunishment quita roles previos sin sobrescribir el rol recién asignado", async () => {
  const previousRoles = [
    config.roles.preso,
    config.roles.traviatense,
    config.roles.verificado100kg,
    config.roles.admin150kg,
    config.roles.admin200kg,
    config.roles.admin500kg
  ];
  const unrelatedRole = "unrelated-role";
  const memberRoles = new Set([...previousRoles, unrelatedRole]);
  const cachedRoles = new Set(memberRoles);
  const changes = [];
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      highest: { position: 1 },
      cache: {
        has: (roleId) => cachedRoles.has(roleId),
        keys: () => cachedRoles.keys()
      },
      async set(roleIds) {
        changes.push(["set", roleIds]);
        memberRoles.clear();
        for (const roleId of roleIds) memberRoles.add(roleId);
      },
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

  assert.deepEqual([...memberRoles], [unrelatedRole, config.roles.cuck]);
  assert.deepEqual(changes, [["set", [unrelatedRole, config.roles.cuck]]]);
});

function makeInteraction(targetRoles, { announcementPromise, replyPromise } = {}) {
  const memberRoles = new Set(targetRoles);
  const cachedRoles = new Set(memberRoles);
  const changes = [];
  const announcements = [];
  const generalAnnouncements = [];
  const jailAnnouncements = [];
  const replies = [];
  let resolveFirstAnnouncement;
  const firstAnnouncement = new Promise((resolve) => {
    resolveFirstAnnouncement = resolve;
  });
  const sendAnnouncement = async (target, payload) => {
    target.push(payload);
    resolveFirstAnnouncement(payload);
    if (announcementPromise) await announcementPromise;
  };
  const member = {
    id: "target",
    user: { bot: false, tag: "target#0001" },
    roles: {
      highest: { position: 1 },
      cache: cachedRoles,
      async set(roleIds) {
        changes.push(["set", roleIds]);
        memberRoles.clear();
        for (const roleId of roleIds) memberRoles.add(roleId);
      },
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
    client: {
      channels: {
        async fetch(channelId) {
          if (channelId === config.channels.general) {
            return {
              send: (payload) => sendAnnouncement(generalAnnouncements, payload)
            };
          }
          if (channelId === config.channels.jaula) {
            return {
              send: (payload) => sendAnnouncement(jailAnnouncements, payload)
            };
          }
          throw new Error(`canal desconocido: ${channelId}`);
        }
      }
    },
    channel: {
      send: (payload) => sendAnnouncement(announcements, payload)
    },
    async reply(payload) {
      replies.push(payload);
    },
    async deferReply() {},
    async editReply(payload) {
      replies.push(payload);
      if (replyPromise) await replyPromise;
    }
  };

  return {
    announcements,
    changes,
    firstAnnouncement,
    generalAnnouncements,
    jailAnnouncements,
    interaction,
    memberRoles,
    replies
  };
}

for (const {
  commandName,
  initialRoles,
  expectedRoles,
  expectedAnnouncements,
  successPattern
} of [
  {
    commandName: "cuckear",
    initialRoles: [config.roles.traviatense],
    expectedRoles: [config.roles.cuck],
    expectedAnnouncements: 1,
    successPattern: /Cuckeaste/
  },
  {
    commandName: "desenjaular",
    initialRoles: [config.roles.preso],
    expectedRoles: [config.roles.traviatense],
    expectedAnnouncements: 2,
    successPattern: /Desenjaulaste/
  }
]) {
  test(`${commandName} aplica los cambios antes de esperar la respuesta final`, async () => {
    let releaseReply;
    const replyPromise = new Promise((resolve) => {
      releaseReply = resolve;
    });
    const {
      announcements,
      firstAnnouncement,
      generalAnnouncements,
      interaction,
      jailAnnouncements,
      memberRoles,
      replies
    } = makeInteraction(
      initialRoles,
      { replyPromise }
    );
    const commandRun = loadCommands().get(commandName).execute(interaction);
    const announcedBeforeReply = await Promise.race([
      firstAnnouncement.then(() => true),
      new Promise((resolve) => setImmediate(() => resolve(false)))
    ]);
    const rolesBeforeReply = [...memberRoles];
    const announcementsBeforeReply =
      announcements.length +
      generalAnnouncements.length +
      jailAnnouncements.length;

    releaseReply();
    await commandRun;

    assert.equal(announcedBeforeReply, true);
    assert.deepEqual(rolesBeforeReply, expectedRoles);
    assert.equal(announcementsBeforeReply, expectedAnnouncements);
    assert.match(replies.at(-1), successPattern);
  });
}

test("enjaular responde sin esperar a que terminen los anuncios públicos", async () => {
  let releaseAnnouncement;
  const announcementPromise = new Promise((resolve) => {
    releaseAnnouncement = resolve;
  });
  const { interaction } = makeInteraction([config.roles.traviatense], {
    announcementPromise
  });
  const commandRun = loadCommands().get("enjaular").execute(interaction);
  const repliedBeforeAnnouncement = await Promise.race([
    commandRun.then(() => true),
    new Promise((resolve) => setImmediate(() => resolve(false)))
  ]);

  releaseAnnouncement();
  await commandRun;

  assert.equal(repliedBeforeAnnouncement, true);
});

test("enjaular envía un anuncio a general y otro a jaula", async () => {
  const {
    announcements,
    generalAnnouncements,
    interaction,
    jailAnnouncements
  } = makeInteraction([config.roles.traviatense]);

  await loadCommands().get("enjaular").execute(interaction);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(announcements.length, 0);
  assert.equal(generalAnnouncements.length, 1);
  assert.match(generalAnnouncements[0].content, /ha sido enjaulade/);
  assert.equal(jailAnnouncements.length, 1);
  assert.match(jailAnnouncements[0].content, /¡Bienvenide a la cárcel/);
});

test("desenjaular envía un anuncio a general y otro a jaula", async () => {
  const {
    announcements,
    generalAnnouncements,
    interaction,
    jailAnnouncements
  } = makeInteraction([config.roles.preso]);

  await loadCommands().get("desenjaular").execute(interaction);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(announcements.length, 0);
  assert.equal(generalAnnouncements.length, 1);
  assert.match(generalAnnouncements[0].content, /ha sido desenjaulade/);
  assert.equal(jailAnnouncements.length, 1);
  assert.match(jailAnnouncements[0].content, /salió de la cárcel/);
});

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
    const {
      announcements,
      changes,
      generalAnnouncements,
      interaction,
      jailAnnouncements,
      memberRoles
    } = makeInteraction(initialRoles);
    const command = loadCommands().get(commandName);

    assert.ok(command, `el comando ${commandName} debe estar registrado`);
    await command.execute(interaction);

    assert.deepEqual([...memberRoles], expectedRoles);
    assert.deepEqual(changes, [["set", expectedRoles]]);
    assert.equal(
      announcements.length + generalAnnouncements.length + jailAnnouncements.length,
      expectedAnnouncements
    );
  });
}