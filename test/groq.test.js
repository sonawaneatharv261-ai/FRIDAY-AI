const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createAIService } = require("../server/ai-service");
const { getProvider } = require("../server/providers/registry");
const { createGroqProvider } = require("../server/providers/groq");

test("Groq adapter sends model, chat history, and a server-only bearer key", async () => {
  let capturedUrl;
  let capturedOptions;
  const provider = createGroqProvider({
    getModel: () => "groq-test-model",
    fetchImpl: async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "  A response from Groq.  " } }],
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

  assert.equal(reply, "A response from Groq.");
  assert.equal(capturedUrl, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(capturedOptions.method, "POST");
  assert.equal(capturedOptions.headers.Authorization, "Bearer server-only-test-key");
  assert.equal(capturedUrl.includes("server-only-test-key"), false);
  assert.deepEqual(JSON.parse(capturedOptions.body), {
    model: "groq-test-model",
    messages: [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ],
  });
});

test("Groq adapter requires a configured model and validates its ID", async () => {
  const missingModel = createGroqProvider({ getModel: () => "" });
  assert.equal(missingModel.isConfigured, false);
  await assert.rejects(
    missingModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /GROQ_MODEL is not configured/,
  );

  const invalidModel = createGroqProvider({ getModel: () => "../unsafe" });
  await assert.rejects(
    invalidModel.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /unsupported characters/,
  );
});

test("Groq adapter rejects provider errors and empty response text", async () => {
  const failedProvider = createGroqProvider({
    getModel: () => "groq-test-model",
    fetchImpl: async () => ({ ok: false, status: 429 }),
  });
  await assert.rejects(
    failedProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /HTTP 429/,
  );

  const emptyProvider = createGroqProvider({
    getModel: () => "groq-test-model",
    fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [] }) }),
  });
  await assert.rejects(
    emptyProvider.generateReply({ apiKey: "key", messages: [{ role: "user", content: "Hi" }] }),
    /no text choice/,
  );
});

test("registry selects Groq and requires its model configuration", async () => {
  assert.ok(getProvider("groq"));
  if (!process.env.GROQ_MODEL) {
    const service = createAIService({
      providerName: "groq",
      apiKey: "test-key",
    });

    assert.equal(service.isConfigured, false);
    await assert.rejects(
      service.generateReply([{ role: "user", content: "Hi" }]),
      (error) => error.code === "AI_MODEL_MISSING" && error.statusCode === 503,
    );
  }
});
