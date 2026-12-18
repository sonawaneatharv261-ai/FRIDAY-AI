const chatForm = document.querySelector("#chat-form");
const messageInput = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const messages = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");

function addMessage(text, sender) {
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
  message.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function getDemoReply(message) {
  const text = message.toLowerCase();

  if (text.includes("plan") || text.includes("day")) {
    return "Let’s make your day feel manageable. Start by writing down your top three priorities, then pick the smallest first step for each. What’s one thing you’d like to get done today?";
  }

  if (text.includes("idea") || text.includes("brainstorm") || text.includes("project")) {
    return "Let’s explore it together! A good place to start is with something you enjoy, a problem you’ve noticed, or a skill you’d like to practice. Which of those sounds most interesting to you?";
  }

  if (text.includes("explain") || text.includes("learn") || text.includes("simple")) {
    return "Absolutely. Tell me the topic and what you already know about it, and I’ll break it into simple steps with an example.";
  }

  return "Thanks for sharing that with me. I’m a starter demo, so my replies are limited right now—but your message is a great place to begin. Next, we can connect FRIDAY to an AI service so it can have a real conversation.";
}

function submitMessage(text) {
  const trimmedText = text.trim();
  if (!trimmedText) return;

  addMessage(trimmedText, "user");
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendButton.disabled = true;

  window.setTimeout(() => {
    addMessage(getDemoReply(trimmedText), "assistant");
    messageInput.focus();
  }, 350);
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitMessage(messageInput.value);
});

messageInput.addEventListener("input", () => {
  sendButton.disabled = messageInput.value.trim().length === 0;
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

function startNewConversation() {
  messages.replaceChildren();
  messages.classList.remove("has-messages");
  welcome.hidden = false;
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendButton.disabled = true;
  messageInput.focus();
}

document.querySelector("#new-chat").addEventListener("click", startNewConversation);
document.querySelector("#clear-chat").addEventListener("click", startNewConversation);
