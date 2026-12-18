# FRIDAY-AI

FRIDAY is a starter personal assistant for learning, exploring ideas, and planning projects. Its browser interface is connected to a small Node.js backend. No AI provider or paid service is configured yet.

## Run FRIDAY locally

1. Install Node.js 18 or newer.
2. Open a terminal in this project folder.
3. Run `npm start`.
4. Open <http://127.0.0.1:3000>.

The default server listens on `0.0.0.0:3000`, as required by many cloud hosts. For local-only use, set `HOST=127.0.0.1`. You do not need to install packages.

## Current chat behavior

The interface sends messages to the local `/api/chat` endpoint. Because no provider is selected or configured, the backend returns a clear “not configured” message instead of making up an AI reply. Conversation history, prompt suggestions, voice input, and the responsive interface remain available.

Chat history is stored in this browser. To avoid presenting old starter-demo text as real model output, the first load of this version carries forward user messages but omits assistant demo replies.

## Backend layout

- `server.js` serves the website and validates `/api/chat` requests.
- `server/ai-service.js` defines the provider-neutral AI service and handles configuration/provider errors.
- `server/providers/gemini.js` sends chat history to Gemini from the backend using the `generateContent` REST API.
- `server/providers/groq.js` sends chat history to Groq from the backend using its OpenAI-compatible chat completions API.
- `server/providers/openrouter.js` sends chat history to OpenRouter from the backend using its OpenAI-compatible chat completions API.
- `server/providers/registry.js` registers the Gemini, Groq, and OpenRouter adapters.
- `.env.example` shows the server-only settings; a real `.env` file is ignored by Git.

To enable OpenRouter, first verify the selected model's current availability and pricing. Set `AI_PROVIDER=openrouter`, put its model ID (for example, in `provider/model` format) in `OPENROUTER_MODEL`, and add your OpenRouter API key to `AI_API_KEY`. Alternatively, select `AI_PROVIDER=groq` with `GROQ_MODEL` or `AI_PROVIDER=gemini` with `GEMINI_MODEL`. The model name and key are required: FRIDAY will not make provider calls until both are configured. For cloud hosting, set these values in the host's private environment/secret settings; set `HOST=0.0.0.0` and the host-provided `PORT` if needed. Provider adapters send the key only in backend request headers, enforce request timeouts, validate response text, and never log or return the key.

Never put an API key in `script.js`, HTML, browser storage, screenshots, or a public repository. Keep `.env` private and rotate a key immediately if it is exposed.

## Later setup on Android

You can run Node.js in Termux on the same Android phone:

1. Install Termux from its official source and install Node.js with `pkg install nodejs git`.
2. Clone this repository and change into its folder.
3. After a provider has been verified, create the ignored `.env` file with its provider name and key. Do not send the key in chat or commit it.
4. Set `HOST=127.0.0.1` and `PORT=3000`, run `npm start` in Termux, then open <http://127.0.0.1:3000> in the phone's browser.

If FRIDAY runs on a different computer, `127.0.0.1` means that computer itself, not your phone. Hosting FRIDAY publicly exposes the chat endpoint; add authentication and deployment protections before sharing a public deployment.

## Tests

Run `npm test` to check static serving, security headers, request validation, provider request formatting, and the expected “AI not configured” response. Provider tests use mocked HTTP responses and do not call Gemini, Groq, or OpenRouter or verify a live AI response.
