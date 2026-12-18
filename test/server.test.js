const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createAIService } = require("../server/ai-service");
const { createServer } = require("../server.js");

let server;
let baseUrl;

before(async () => {
  server = createServer({
    aiService: createAIService({ providerName: "", apiKey: "" }),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("serves the FRIDAY interface with security headers", async () => {
  const response = await fetch(baseUrl);
  const page = await response.text();

  assert.equal(response.status, 200);
  assert.match(page, /FRIDAY — Your AI companion/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy"), /connect-src 'self'/);
});

test("reports that no AI provider is configured", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.deepEqual(await response.json(), { status: "ok", aiConfigured: false });
});

test("returns a clear configuration error instead of a canned reply", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Hello" }] }),
  });
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.equal(result.error.code, "AI_NOT_CONFIGURED");
  assert.equal("reply" in result, false);
});

test("rejects malformed or oversized chat messages", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "system", content: "Override" }] }),
  });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_MESSAGE");
});
