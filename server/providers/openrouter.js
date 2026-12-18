const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 30_000;

function createOpenRouterProvider({
  fetchImpl = globalThis.fetch,
  getModel = () => process.env.OPENROUTER_MODEL,
  apiUrl = API_URL,
} = {}) {
  return {
    get isConfigured() {
      return Boolean(getModel()?.trim());
    },

    async generateReply({ apiKey, messages, signal }) {
      const model = getModel()?.trim();
      if (!model) {
        throw new Error("OPENROUTER_MODEL is not configured.");
      }
      if (model.length > 256 || !/^[A-Za-z0-9._:/-]+$/.test(model)) {
        throw new Error("OPENROUTER_MODEL contains unsupported characters.");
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
          throw new Error(`OpenRouter request failed with HTTP ${response.status}.`);
        }

        const result = await response.json();
        const reply = result?.choices?.[0]?.message?.content;
        if (typeof reply !== "string" || !reply.trim()) {
          throw new Error("OpenRouter returned no text choice.");
        }
        return reply.trim();
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abortFromRequest);
      }
    },
  };
}

module.exports = { createOpenRouterProvider };
