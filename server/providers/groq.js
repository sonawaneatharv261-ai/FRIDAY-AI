const API_URL = "https://api.groq.com/openai/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 30_000;

function createGroqProvider({
  fetchImpl = globalThis.fetch,
  getModel = () => process.env.GROQ_MODEL,
  apiUrl = API_URL,
} = {}) {
  return {
    get isConfigured() {
      return Boolean(getModel()?.trim());
    },

    async generateReply({ apiKey, messages, signal }) {
      const model = getModel()?.trim();
      if (!model) {
        throw new Error("GROQ_MODEL is not configured.");
      }
      if (!/^[A-Za-z0-9._-]+$/.test(model)) {
        throw new Error("GROQ_MODEL contains unsupported characters.");
      }
      if (typeof fetchImpl !== "function") {
        throw new Error("This Node.js version does not provide fetch().");
      }

      const timeoutController = new AbortController();
      const timeout = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
      const abortFromRequest = () => timeoutController.abort();
      signal?.addEventListener("abort", abortFromRequest, { once: true });
      if (signal?.aborted) timeoutController.abort();

      try {
        const response = await fetchImpl(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: messages.map(({ role, content }) => ({ role, content })),
          }),
          signal: timeoutController.signal,
        });

        if (!response.ok) {
          throw new Error(`Groq request failed with HTTP ${response.status}.`);
        }

        const result = await response.json();
        const reply = result?.choices?.[0]?.message?.content;
        if (typeof reply !== "string" || !reply.trim()) {
          throw new Error("Groq returned no text choice.");
        }
        return reply.trim();
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abortFromRequest);
      }
    },
  };
}

module.exports = { createGroqProvider };
