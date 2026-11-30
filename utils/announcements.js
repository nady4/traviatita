function sendAnnouncements(channel, payloads, tag) {
  const sends = payloads.map((payload) => {
    try {
      return Promise.resolve(channel.send(payload));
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