function sendAnnouncements(channel, payloads, tag, client) {
  const sends = payloads.map((payload) => {
    const { channelId, ...message } = payload;

    try {
      if (!channelId) return Promise.resolve(channel.send(message));

      return Promise.resolve(client?.channels?.fetch(channelId)).then(
        (targetChannel) => {
          if (typeof targetChannel?.send !== "function") {
            throw new Error("canal de anuncios inválido");
          }
          return targetChannel.send(message);
        }
      );
    } catch (err) {
      return Promise.reject(err);
    }
  });

  void Promise.allSettled(sends).then((results) => {
    for (const result of results) {
      if (result.status === "rejected") {
        console.error(
          `${tag} ⚠️ no pude anunciar: ${result.reason?.message ?? result.reason}`
        );
      }
    }
  });
}

module.exports = { sendAnnouncements };