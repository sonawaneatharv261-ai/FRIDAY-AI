const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createAIService, AIServiceError } = require("./server/ai-service");

const ROOT = __dirname;
const MAX_BODY_BYTES = 96 * 1024;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4000;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
]);

class RequestError extends Error {
  constructor(code, message, statusCode) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

function loadEnvironmentFile(filePath = path.join(ROOT, ".env")) {
  let contents;
  try {
    contents = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith("#") || process.env[match[1]] !== undefined) continue;

    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadEnvironmentFile();

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Content-Security-Policy", "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const mediaType = request.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw new RequestError("UNSUPPORTED_MEDIA_TYPE", "Send the message as JSON.", 415);
  }

  const chunks = [];
  let byteLength = 0;
  for await (const chunk of request) {
    byteLength += chunk.length;
    if (byteLength > MAX_BODY_BYTES) {
      throw new RequestError("REQUEST_TOO_LARGE", "The chat request is too large.", 413);
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError("INVALID_JSON", "The chat request is not valid JSON.", 400);
  }
}

function validateMessages(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) {
    throw new RequestError(
      "INVALID_MESSAGES",
      `Send between 1 and ${MAX_MESSAGES} chat messages.`,
      400,
    );
  }

  const messages = value.map((message) => {
    if (
      !message ||
      !["user", "assistant"].includes(message.role) ||
      typeof message.content !== "string" ||
      !message.content.trim() ||
      message.content.length > MAX_MESSAGE_LENGTH
    ) {
      throw new RequestError(
        "INVALID_MESSAGE",
        `Each message must have a user or assistant role and contain 1–${MAX_MESSAGE_LENGTH} characters.`,
        400,
      );
    }
    return { role: message.role, content: message.content.trim() };
  });

  if (messages.at(-1).role !== "user") {
    throw new RequestError("INVALID_MESSAGES", "The last chat message must be from the user.", 400);
  }

  return messages;
}

function isSameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;

  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function checkRateLimit(request, rateLimits) {
  const now = Date.now();
  const address = request.socket.remoteAddress || "unknown";
  const current = rateLimits.get(address);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    rateLimits.set(address, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  return true;
}

function createServer({ aiService = createAIService() } = {}) {
  const rateLimits = new Map();

  return http.createServer(async (request, response) => {
    setSecurityHeaders(response);

    const requestUrl = new URL(request.url, "http://127.0.0.1");
    if (requestUrl.pathname === "/api/health" && request.method === "GET") {
      sendJson(response, 200, { status: "ok", aiConfigured: aiService.isConfigured });
      return;
    }

    if (requestUrl.pathname === "/api/chat") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        sendJson(response, 405, { error: { code: "METHOD_NOT_ALLOWED", message: "Use POST for chat requests." } });
        return;
      }
      if (!isSameOrigin(request)) {
        sendJson(response, 403, { error: { code: "ORIGIN_NOT_ALLOWED", message: "This chat request was not allowed." } });
        return;
      }
      if (!checkRateLimit(request, rateLimits)) {
        sendJson(response, 429, { error: { code: "RATE_LIMITED", message: "Please wait a moment before sending another message." } });
        return;
      }

      const controller = new AbortController();
      response.on("close", () => {
        if (!response.writableEnded) controller.abort();
      });

      try {
        const body = await readJsonBody(request);
        const messages = validateMessages(body?.messages);
        const reply = await aiService.generateReply(messages, { signal: controller.signal });
        if (!response.writableEnded) sendJson(response, 200, { reply });
      } catch (error) {
        if (response.writableEnded) return;
        const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
        const code = error.code || "INTERNAL_ERROR";
        const message = error instanceof RequestError || error instanceof AIServiceError
          ? error.message
          : "FRIDAY could not complete the request. Please try again.";
        if (statusCode >= 500) console.error(`FRIDAY API error: ${code}`);
        sendJson(response, statusCode, { error: { code, message } });
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      sendJson(response, 405, { error: { code: "METHOD_NOT_ALLOWED", message: "This method is not allowed." } });
      return;
    }

    const file = STATIC_FILES.get(requestUrl.pathname);
    if (!file) {
      sendJson(response, 404, { error: { code: "NOT_FOUND", message: "Page not found." } });
      return;
    }

    try {
      const content = await fs.promises.readFile(path.join(ROOT, file[0]));
      response.writeHead(200, {
        "Content-Type": file[1],
        "Content-Length": content.length,
      });
      response.end(request.method === "HEAD" ? undefined : content);
    } catch (error) {
      console.error(`FRIDAY static file error: ${error.code || "UNKNOWN"}`);
      sendJson(response, 500, { error: { code: "STATIC_FILE_ERROR", message: "FRIDAY could not load this page." } });
    }
  });
}

if (require.main === module) {
  const host = process.env.HOST || "0.0.0.0";
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be a valid port number.");
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.listen(port, host, () => {
      console.log(`FRIDAY is listening on ${host}:${port}`);
    });
    server.on("error", (error) => {
      console.error(`FRIDAY server could not start: ${error.code || "UNKNOWN"}`);
      process.exitCode = 1;
    });
  }
}

module.exports = { createServer, loadEnvironmentFile };
