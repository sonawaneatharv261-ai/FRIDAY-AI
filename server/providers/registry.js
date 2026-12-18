const providers = new Map();
const { createGeminiProvider } = require("./gemini");
const { createGroqProvider } = require("./groq");
const { createOpenRouterProvider } = require("./openrouter");

registerProvider("gemini", createGeminiProvider());
registerProvider("groq", createGroqProvider());
registerProvider("openrouter", createOpenRouterProvider());

function registerProvider(name, adapter) {
  if (!/^[a-z0-9-]+$/.test(name)) {
    throw new TypeError("Provider names must use lowercase letters, numbers, and hyphens.");
  }
  if (!adapter || typeof adapter.generateReply !== "function") {
    throw new TypeError("A provider adapter must implement generateReply().");
  }
  if (providers.has(name)) {
    throw new Error(`The "${name}" provider has already been registered.`);
  }

  providers.set(name, adapter);
}

function getProvider(name) {
  return providers.get(name);
}

module.exports = { getProvider, registerProvider };
