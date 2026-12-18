const chatForm = document.querySelector("#chat-form");
const messageInput = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const messages = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");
const historyList = document.querySelector("#history-list");
const voiceButton = document.querySelector("#voice-button");
const voiceStatus = document.querySelector("#voice-status");
const chatStatus = document.querySelector("#chat-status");
const chatStatusText = document.querySelector("#chat-status-text");
const retryButton = document.querySelector("#retry-chat");
const sidebar = document.querySelector("#sidebar");
const sidebarToggle = document.querySelector("#sidebar-toggle");
const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
const statusText = document.querySelector(".status-text");
const storageKey = "friday-conversations-v2";
const legacyStorageKey = "friday-conversations-v1";

let conversations = loadConversations();
let activeConversationId = conversations[0]?.id ?? null;
let typingInterval;
let typingMessage;
let activeRequestController;
let failedReplyConversationId;
let isResponding = false;
let recognition;

function loadConversations() {
  try {
    const saved = localStorage.getItem(storageKey);
    const isLegacyData = !saved;
    const data = saved ?? localStorage.getItem(legacyStorageKey);
    if (!data) return [];

    const parsed = JSON.parse(data);
    if (!Array.isArray(parsed)) throw new TypeError("Saved chat history is not a list.");

    return parsed
      .filter((conversation) => conversation &&
        typeof conversation.id === "string" &&
        typeof conversation.title === "string" &&
        Array.isArray(conversation.messages))
      .map((conversation) => ({
        ...conversation,
        messages: conversation.messages.filter((message) =>
          message &&
          (isLegacyData ? message.sender === "user" : ["user", "assistant"].includes(message.sender)) &&
          typeof message.text === "string"
        ),
      }))
      .filter((conversation) => conversation.messages.length > 0)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch (error) {
    console.warn("FRIDAY could not load saved chat history.", error);
    return [];
  }
}

function saveConversations() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(conversations));
  } catch (error) {
    console.warn("FRIDAY could not save chat history in this browser.", error);
    voiceStatus.textContent = "Chat history could not be saved in this browser.";
  }
}

function activeConversation() {
  return conversations.find((conversation) => conversation.id === activeConversationId);
}

function createConversation() {
  const conversation = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: "New conversation",
    messages: [],
  };
  conversations.unshift(conversation);
  activeConversationId = conversation.id;
  return conversation;
}

function renderHistory() {
  historyList.replaceChildren();

  conversations
    .filter((conversation) => conversation.messages.length > 0)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .forEach((conversation) => {
      const button = document.createElement("button");
      button.className = "recent-item history-item";
      button.type = "button";
      button.dataset.conversationId = conversation.id;
      button.setAttribute("aria-current", conversation.id === activeConversationId ? "true" : "false");

      const marker = document.createElement("span");
      marker.className = "history-marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = "◌";

      const title = document.createElement("span");
      title.className = "history-title";
      title.textContent = conversation.title;

      button.append(marker, title);
      historyList.append(button);
    });

  if (historyList.childElementCount === 0) {
    const emptyState = document.createElement("p");
    emptyState.className = "history-empty";
    emptyState.textContent = "Your conversations will appear here.";
    historyList.append(emptyState);
  }
}

function addMessage(text, sender, { scroll = true } = {}) {
  const message = document.createElement("article");
  message.className = `message ${sender}`;

  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = sender === "assistant" ? "✦" : "Y";

  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = text;

  message.append(avatar, content);
  messages.append(message);
  messages.classList.add("has-messages");
  welcome.hidden = true;
  if (scroll) message.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return content;
}

function renderConversation() {
  messages.replaceChildren();
  const conversation = activeConversation();
  const conversationMessages = conversation?.messages ?? [];

  welcome.hidden = conversationMessages.length > 0;
  messages.classList.toggle("has-messages", conversationMessages.length > 0);
  conversationMessages.forEach(({ text, sender }) => addMessage(text, sender, { scroll: false }));
  renderHistory();
}

function setChatStatus(message, { retry = false } = {}) {
  chatStatus.hidden = !message;
  chatStatusText.textContent = message;
  retryButton.hidden = !retry;
}

async function updateServerStatus() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error("Server status request failed.");
    const health = await response.json();
    statusText.textContent = health.aiConfigured ? "AI READY" : "AI SETUP NEEDED";
  } catch {
    statusText.textContent = "SERVER UNAVAILABLE";
  }
}

function showTypingIndicator() {
  typingMessage = addMessage("", "assistant");
  typingMessage.classList.add("typing-content");
  typingMessage.setAttribute("role", "status");
  typingMessage.setAttribute("aria-label", "FRIDAY is waiting for an AI response");

  const indicator = document.createElement("span");
  indicator.className = "typing-indicator";
  indicator.setAttribute("aria-hidden", "true");
  indicator.innerHTML = "<span></span><span></span><span></span>";
  typingMessage.append(indicator);
}

function clearTypingIndicator() {
  if (typingInterval) window.clearInterval(typingInterval);
  typingInterval = undefined;
  typingMessage?.closest(".message")?.remove();
  typingMessage = undefined;
}

function animateReply(reply, conversationId, signal) {
  typingMessage.replaceChildren();
  typingMessage.setAttribute("aria-label", "FRIDAY is replying");

  return new Promise((resolve) => {
    let visibleCharacters = 0;

    const finish = (completed) => {
      if (typingInterval) window.clearInterval(typingInterval);
      typingInterval = undefined;
      signal.removeEventListener("abort", onAbort);
      resolve(completed);
    };

    const onAbort = () => finish(false);
    if (signal.aborted) {
      finish(false);
      return;
    }

    signal.addEventListener("abort", onAbort, { once: true });
    typingInterval = window.setInterval(() => {
      if (activeConversationId !== conversationId || signal.aborted) {
        finish(false);
        return;
      }

      visibleCharacters += 3;
      typingMessage.textContent = reply.slice(0, visibleCharacters);
      if (visibleCharacters >= reply.length) finish(true);
    }, 16);
  });
}

async function requestAssistantReply(conversationId) {
  const conversation = conversations.find((item) => item.id === conversationId);
  if (!conversation || isResponding) return;

  const controller = new AbortController();
  activeRequestController = controller;
  isResponding = true;
  messageInput.disabled = true;
  sendButton.disabled = true;
  failedReplyConversationId = undefined;
  setChatStatus("Waiting for the AI service…");
  statusText.textContent = "CONTACTING AI";
  showTypingIndicator();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: conversation.messages.slice(-20).map(({ text, sender }) => ({
          role: sender === "assistant" ? "assistant" : "user",
          content: text,
        })),
      }),
      signal: controller.signal,
    });

    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("FRIDAY received an invalid response from its server.");
    }

    if (!response.ok) {
      const error = new Error(result?.error?.message || "The AI service could not complete this request.");
      error.code = result?.error?.code;
      throw error;
    }
    if (typeof result.reply !== "string" || !result.reply.trim()) {
      throw new Error("The AI service returned an empty reply.");
    }
    if (controller.signal.aborted || activeConversationId !== conversationId) return;

    setChatStatus("");
    statusText.textContent = "AI READY";
    const reply = result.reply.trim();
    const completed = await animateReply(reply, conversationId, controller.signal);
    if (!completed) return;

    conversation.messages.push({ text: reply, sender: "assistant" });
    conversation.updatedAt = Date.now();
    saveConversations();
    renderHistory();
    typingMessage.removeAttribute("role");
    typingMessage.removeAttribute("aria-label");
    typingMessage = undefined;
    isResponding = false;
    messageInput.disabled = false;
    messageInput.focus();
  } catch (error) {
    if (controller.signal.aborted) return;

    clearTypingIndicator();
    isResponding = false;
    messageInput.disabled = false;
    sendButton.disabled = messageInput.value.trim().length === 0;
    failedReplyConversationId = conversationId;
    const message = error instanceof TypeError
      ? "Could not reach FRIDAY's server. Check that it is running and try again."
      : error.message;
    statusText.textContent = error.code === "AI_NOT_CONFIGURED" || error.code === "AI_KEY_MISSING" || error.code === "AI_PROVIDER_UNAVAILABLE"
      ? "AI SETUP NEEDED"
      : error instanceof TypeError
        ? "SERVER UNAVAILABLE"
        : "AI UNAVAILABLE";
    setChatStatus(message || "FRIDAY could not complete the request. Please try again.", { retry: true });
  } finally {
    if (activeRequestController === controller) activeRequestController = undefined;
  }
}

function stopPendingReply() {
  activeRequestController?.abort();
  activeRequestController = undefined;
  clearTypingIndicator();
  isResponding = false;
  messageInput.disabled = false;
  sendButton.disabled = messageInput.value.trim().length === 0;
  setChatStatus("");
}

function submitMessage(text) {
  const trimmedText = text.trim();
  if (!trimmedText || isResponding) return;

  const conversation = activeConversation() ?? createConversation();
  const isFirstMessage = conversation.messages.length === 0;
  conversation.messages.push({ text: trimmedText, sender: "user" });
  if (isFirstMessage) conversation.title = trimmedText.slice(0, 36);
  conversation.updatedAt = Date.now();

  addMessage(trimmedText, "user");
  saveConversations();
  renderHistory();
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendButton.disabled = true;
  setChatStatus("");
  requestAssistantReply(conversation.id);
}

function startNewConversation() {
  stopPendingReply();
  createConversation();
  renderConversation();
  closeMobileSidebar();
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendButton.disabled = true;
  messageInput.focus();
}

function openMobileSidebar() {
  sidebar.classList.add("is-open");
  sidebarBackdrop.classList.add("is-visible");
  sidebarToggle.setAttribute("aria-expanded", "true");
  document.body.classList.add("sidebar-open");
}

function closeMobileSidebar() {
  sidebar.classList.remove("is-open");
  sidebarBackdrop.classList.remove("is-visible");
  sidebarToggle.setAttribute("aria-expanded", "false");
  document.body.classList.remove("sidebar-open");
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitMessage(messageInput.value);
});

messageInput.addEventListener("input", () => {
  sendButton.disabled = messageInput.value.trim().length === 0 || isResponding;
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(messageInput.scrollHeight, 120)}px`;
});

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

document.querySelector("#suggestions").addEventListener("click", (event) => {
  const button = event.target.closest("[data-prompt]");
  if (button) submitMessage(button.dataset.prompt);
});

document.querySelector("#new-chat").addEventListener("click", startNewConversation);
document.querySelector("#clear-chat").addEventListener("click", startNewConversation);
retryButton.addEventListener("click", () => {
  if (failedReplyConversationId !== activeConversationId) return;
  setChatStatus("");
  requestAssistantReply(failedReplyConversationId);
});

historyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-conversation-id]");
  if (!button) return;

  if (button.dataset.conversationId !== activeConversationId) {
    stopPendingReply();
    activeConversationId = button.dataset.conversationId;
    renderConversation();
    messageInput.value = "";
    messageInput.style.height = "auto";
    sendButton.disabled = true;
  }
  closeMobileSidebar();
});

sidebarToggle.addEventListener("click", () => {
  if (sidebar.classList.contains("is-open")) closeMobileSidebar();
  else openMobileSidebar();
});
sidebarBackdrop.addEventListener("click", closeMobileSidebar);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMobileSidebar();
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SpeechRecognition) {
  voiceButton.disabled = true;
  voiceButton.title = "Voice input is not supported in this browser";
  voiceButton.setAttribute("aria-label", "Voice input is not supported in this browser");
} else {
  voiceButton.addEventListener("click", () => {
    if (recognition) {
      recognition.stop();
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.addEventListener("start", () => {
      voiceButton.classList.add("listening");
      voiceButton.setAttribute("aria-pressed", "true");
      voiceStatus.textContent = "Listening…";
    });

    recognition.addEventListener("result", (event) => {
      const transcript = event.results[0][0].transcript.trim();
      messageInput.value = `${messageInput.value.trim()}${messageInput.value.trim() ? " " : ""}${transcript}`;
      messageInput.dispatchEvent(new Event("input", { bubbles: true }));
      voiceStatus.textContent = "Voice captured. You can edit it before sending.";
    });

    recognition.addEventListener("error", (event) => {
      voiceStatus.textContent = event.error === "not-allowed"
        ? "Allow microphone access in your browser to use voice input."
        : `Voice input unavailable: ${event.error}.`;
    });

    recognition.addEventListener("end", () => {
      voiceButton.classList.remove("listening");
      voiceButton.setAttribute("aria-pressed", "false");
      recognition = undefined;
    });

    try {
      recognition.start();
    } catch (error) {
      voiceStatus.textContent = "Could not start voice input. Please try again.";
      console.warn("FRIDAY could not start speech recognition.", error);
      recognition = undefined;
    }
  });
}

renderConversation();
updateServerStatus();
