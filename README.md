# FRIDAY-AI

FRIDAY is a starter personal assistant for learning, exploring ideas, and planning projects. Its browser interface is connected to a small Node.js backend. No AI provider or paid service is configured yet.

## Run FRIDAY locally

1. Install Node.js 18 or newer.
2. Open a terminal in this project folder.
3. Run `npm start`.
4. Open <http://127.0.0.1:8000>.

The server listens on `127.0.0.1` only, so it is not exposed to your local network. You do not need to install packages.

## Current chat behavior

The interface sends messages to the local `/api/chat` endpoint. Because no provider is selected or configured, the backend returns a clear “not configured” message instead of making up an AI reply. Conversation history, prompt suggestions, voice input, and the responsive interface remain available.

Chat history is stored in this browser. To avoid presenting old starter-demo text as real model output, the first load of this version carries forward user messages but omits assistant demo replies.

## Backend layout

- `server.js` serves the website and validates `/api/chat` requests.
- `server/ai-service.js` defines the provider-neutral AI service and handles configuration/provider errors.
- `server/providers/registry.js` is where a verified provider adapter can be registered.
- `.env.example` shows the server-only settings; a real `.env` file is ignored by Git.

The provider adapter contract is `generateReply({ apiKey, messages, signal })`, returning a non-empty text string. Add the provider implementation only after verifying its current free-tier terms and API documentation. Register it by name in `server/providers/registry.js`; then set that name as `AI_PROVIDER` and the provider key as `AI_API_KEY` in the project-root `.env` file. The adapter must send the key only from the backend, use the abort signal, validate provider responses, and never log or return the key.

Never put an API key in `script.js`, HTML, browser storage, screenshots, or a public repository. Keep `.env` private and rotate a key immediately if it is exposed.

## Later setup on Android

You can run Node.js in Termux on the same Android phone:

1. Install Termux from its official source and install Node.js with `pkg install nodejs git`.
2. Clone this repository and change into its folder.
3. After a provider has been verified, create the ignored `.env` file with its provider name and key. Do not send the key in chat or commit it.
4. Run `npm start` in Termux, then open <http://127.0.0.1:8000> in the phone's browser.

If FRIDAY runs on a different computer, `127.0.0.1` means that computer itself, not your phone. Do not change the server binding to `0.0.0.0` without adding authentication and deployment protections.

## Tests

Run `npm test` to check static serving, security headers, request validation, and the expected “AI not configured” response. These tests do not call an AI provider or simulate AI answers.
