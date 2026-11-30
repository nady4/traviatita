const { MessageFlags } = require("discord.js");

const RESPONSE_TIMEOUT_MS = 5_000;

function withTimeout(request, timeoutMs) {
  let timer;
  const pendingRequest = Promise.resolve().then(request);
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timeout después de ${timeoutMs} ms`)),
      timeoutMs
    );
  });

  return Promise.race([pendingRequest, timeout]).finally(() =>
    clearTimeout(timer)
  );
}

async function editDeferredReply(
  interaction,
  content,
  tag,
  timeoutMs = RESPONSE_TIMEOUT_MS
) {
  const editPayload = typeof content === "string" ? content : { ...content };
  if (typeof editPayload === "object") delete editPayload.flags;

  try {
    await withTimeout(() => interaction.editReply(editPayload), timeoutMs);
    return;
  } catch (err) {
    console.error(`${tag} ⚠️ no pude editar la respuesta: ${err.message}`);
    const followUpPayload =
      typeof content === "string" ? { content } : { ...content };
    followUpPayload.flags = MessageFlags.Ephemeral;
    const results = await Promise.allSettled([
      withTimeout(() => interaction.followUp(followUpPayload), timeoutMs),
      withTimeout(() => interaction.deleteReply(), timeoutMs)
    ]);
    const [followUpResult, deleteResult] = results;
    if (followUpResult.status === "rejected") {
      console.error(
        `${tag} ⚠️ no pude enviar la respuesta alternativa: ${followUpResult.reason.message}`
      );
    }
    if (deleteResult.status === "rejected") {
      console.error(
        `${tag} ⚠️ no pude cerrar la respuesta pendiente: ${deleteResult.reason.message}`
      );
    }
  }
}

module.exports = { editDeferredReply };