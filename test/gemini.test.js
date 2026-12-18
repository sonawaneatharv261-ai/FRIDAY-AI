const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createAIService } = require("../server/ai-service");
const { getProvider } = require("../server/providers/registry");
const { createGeminiProvider } = require("../server/providers/gemini");

test("Gemini adapter sends roles and API key through a server-side request", async () => {
  let capturedUrl;
  let capturedOptions;
  const provider = createGeminiProvider({
    getModel: () => "gemini-test-model",
    fetchImpl: async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{ text: "Hello " }, { text: "from Gemini." }],
            },
          }],
        }),
      };
    },
  });

  const reply = await provider.generateReply({
    apiKey: "server-only-test-key",
    messages: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
      { role: "user", content: "Continue" },
    ],
  });

  assert.equal(reply, "Hello from Gemini.");
  assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers["x-goog-api-key"], "server-only-test-key");
  assert.equal(capturedUrl.includes("server-only-test-key"), false);
  assert.deepEqual(JSON.parse(capturedOptions.body).contents, [
    { role: "user", parts: [{ text: "Hi" }] },
    { role: "model", parts: [{ text: "Hello" }] },
    { role: "user", parts: [{ text: "Continue" }] },
  ]);
});

test("Gemini adapter requires a configured model and rejects invalid model IDs", async () => {
  const missingModel = createGeminiProvider({ getModel: () => "" });
  assert.equal(missingModel.isConfigured, false);
  await assert.rejects(
    missingModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /GEMINI_MODEL is not configured/,
  );

  const invalidModel = createGeminiProvider({ getModel: () => "../unsafe" });
  await assert.rejects(
    invalidModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /unsupported characters/,
  );
});

test("Gemini adapter rejects provider errors and empty response text", async () => {
  const failedProvider = createGeminiProvider({
    getModel: () => "gemini-test-model",
    fetchImpl: async () => ({ ok: false, status: 429 }),
  });
  await assert.rejects(
    failedProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /HTTP 429/,
  );

  const emptyProvider = createGeminiProvider({
    getModel: () => "gemini-test-model",
    fetchImpl: async () => ({ ok: true, json: async () => ({ candidates: [] }) }),
  });
  await assert.rejects(
    emptyProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /no text candidate/,
  );
});

test("registry selects Gemini and reports missing model configuration", async () => {
  const provider = getProvider("gemini");
  const service = createAIService({
    providerName: "gemini",
    apiKey: "test-key",
  });

  assert.ok(provider);
  if (!process.env.GEMINI_MODEL) {
    assert.equal(service.isConfigured, false);
    await assert.rejects(
      service.generateReply([{ role: "user", content: "Hi" }]),
      (error) => error.code === "AI_MODEL_MISSING" && error.statusCode === 503,
    );
  }
});
