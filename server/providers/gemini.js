const DEFAULT_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const REQUEST_TIMEOUT_MS = 30_000;

function createGeminiProvider({
  fetchImpl = globalThis.fetch,
  getModel = () => process.env.GEMINI_MODEL,
  apiBaseUrl = DEFAULT_API_BASE_URL,
} = {}) {
  return {
    get isConfigured() {
      return Boolean(getModel()?.trim());
    },

    async generateReply({ apiKey, messages, signal }) {
      const model = getModel()?.trim();
      if (!model) {
        throw new Error("GEMINI_MODEL is not configured.");
      }
      if (!/^[A-Za-z0-9._-]+$/.test(model)) {
        throw new Error("GEMINI_MODEL contains unsupported characters.");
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
        const response = await fetchImpl(
          `${apiBaseUrl}/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              contents: messages.map(({ role, content }) => ({
                role: role === "assistant" ? "model" : "user",
                parts: [{ text: content }],
              })),
            }),
            signal: timeoutController.signal,
          },
        );

        if (!response.ok) {
          throw new Error(`Gemini request failed with HTTP ${response.status}.`);
        }

        const result = await response.json();
        const reply = result?.candidates?.[0]?.content?.parts
          ?.map((part) => typeof part.text === "string" ? part.text : "")
          .join("")
          .trim();

        if (!reply) {
          throw new Error("Gemini returned no text candidate.");
        }
        return reply;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abortFromRequest);
      }
    },
  };
}

module.exports = { createGeminiProvider };
