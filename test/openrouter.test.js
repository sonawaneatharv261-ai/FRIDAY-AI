const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createAIService } = require("../server/ai-service");
const { getProvider } = require("../server/providers/registry");
const { createOpenRouterProvider } = require("../server/providers/openrouter");

test("OpenRouter adapter supports provider/model IDs and keeps the key server-side", async () => {
  let capturedUrl;
  let capturedOptions;
  const provider = createOpenRouterProvider({
    getModel: () => "example-provider/example-model:free",
    fetchImpl: async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "  An OpenRouter response.  " } }],
        }),
      };
    },
  });

  const reply = await provider.generateReply({
    apiKey: "server-only-test-key",
    messages: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ],
  });

  assert.equal(reply, "An OpenRouter response.");
  assert.equal(capturedUrl, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers.Authorization, "Bearer server-only-test-key");
  assert.equal(capturedUrl.includes("server-only-test-key"), false);
  assert.deepEqual(JSON.parse(capturedOptions.body), {
    model: "example-provider/example-model:free",
    messages: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ],
  });
});

test("OpenRouter adapter requires a configured model and validates its ID", async () => {
  const missingModel = createOpenRouterProvider({ getModel: () => "" });
  assert.equal(missingModel.isConfigured, false);
  await assert.rejects(
    missingModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /OPENROUTER_MODEL is not configured/,
  );

  const invalidModel = createOpenRouterProvider({ getModel: () => "../unsafe model" });
  await assert.rejects(
    invalidModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /unsupported characters/,
  );
});

test("OpenRouter adapter rejects provider errors and empty response text", async () => {
  const failedProvider = createOpenRouterProvider({
    getModel: () => "example-provider/example-model",
    fetchImpl: async () => ({ ok: false, status: 429 }),
  });
  await assert.rejects(
    failedProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /HTTP 429/,
  );

  const emptyProvider = createOpenRouterProvider({
    getModel: () => "example-provider/example-model",
    fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [] }) }),
  });
  await assert.rejects(
    emptyProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /no text choice/,
  );
});

test("registry selects OpenRouter and requires its model configuration", async () => {
  assert.ok(getProvider("openrouter"));
  if (!process.env.OPENROUTER_MODEL) {
    const service = createAIService({
      providerName: "openrouter",
      apiKey: "test-key",
    });

    assert.equal(service.isConfigured, false);
    await assert.rejects(
      service.generateReply([{ role: "user", content: "Hi" }]),
      (error) => error.code === "AI_MODEL_MISSING" && error.statusCode === 503,
    );
  }
});
