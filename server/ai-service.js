const { getProvider } = require("./providers/registry");

class AIServiceError extends Error {
  constructor(code, message, statusCode) {
    super(message);
    this.name = "AIServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function createAIService({
  providerName = process.env.AI_PROVIDER,
  apiKey = process.env.AI_API_KEY,
} = {}) {
  const selectedProvider = providerName?.trim();
  const provider = selectedProvider ? getProvider(selectedProvider) : undefined;

  return {
    get isConfigured() {
      return Boolean(selectedProvider && apiKey?.trim() && provider && provider.isConfigured !== false);
    },

    async generateReply(messages, { signal } = {}) {
      if (!selectedProvider) {
        throw new AIServiceError(
          "AI_NOT_CONFIGURED",
          "FRIDAY's AI provider has not been configured on the server yet.",
          503,
        );
      }
      if (!provider) {
        throw new AIServiceError(
          "AI_PROVIDER_UNAVAILABLE",
          "No adapter is registered for the configured AI provider.",
          503,
        );
      }
      if (!apiKey?.trim()) {
        throw new AIServiceError(
          "AI_KEY_MISSING",
          "The AI provider's API key is missing from the server environment.",
          503,
        );
      }
      if (provider.isConfigured === false) {
        throw new AIServiceError(
          "AI_MODEL_MISSING",
          "The AI model name is missing from the server environment.",
          503,
        );
      }

      try {
        const reply = await provider.generateReply({
          apiKey,
          messages,
          signal,
        });
        if (typeof reply !== "string" || !reply.trim()) {
          throw new Error("The provider returned no text.");
        }
        return reply.trim();
      } catch {
        throw new AIServiceError(
          "AI_PROVIDER_ERROR",
          "The AI provider could not complete the request. Please try again later.",
          502,
        );
      }
    },
  };
}

module.exports = { AIServiceError, createAIService };
