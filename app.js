(function () {
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("file-input");
  const frame = document.getElementById("pdf-frame");
  const topFile = document.getElementById("top-file-name");
  const replaceBtn = document.getElementById("replace-btn");
  const uploadError = document.getElementById("upload-error");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const messages = document.getElementById("messages");

  const CONFIG = window.APP_CONFIG || {};
  const INGEST_WEBHOOK_URL = CONFIG.INGEST_WEBHOOK_URL;
  const CHAT_WEBHOOK_URL = CONFIG.CHAT_WEBHOOK_URL;
  const sendBtn = form.querySelector("button[type=submit]");
  let objectUrl = null;
  let currentFile = null; // set only once the contract has been indexed
  let ingestId = 0;       // identifies the latest upload, so stale responses are ignored

  function setChatEnabled(enabled) {
    input.disabled = !enabled;
    sendBtn.disabled = !enabled;
  }

  // Sends the PDF once to the ingestion webhook (binary form-data, field "data").
  async function ingestFile(file) {
    if (!INGEST_WEBHOOK_URL || INGEST_WEBHOOK_URL.startsWith("PASTE_")) {
      throw new Error("The ingestion webhook address is missing. Add it to config.js.");
    }
    const body = new FormData();
    body.append("data", file, file.name);
    const res = await fetch(INGEST_WEBHOOK_URL, { method: "POST", body });
    if (!res.ok) throw new Error("Server returned " + res.status + ".");
  }

  // ---- Upload & preview ----
  function showError(msg) {
    uploadError.textContent = msg;
    uploadError.hidden = !msg;
  }

  function loadFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("That file isn’t a PDF. Please choose a .pdf contract.");
      return;
    }
    showError("");
    currentFile = null;
    const myId = ++ingestId;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    frame.src = objectUrl;
    frame.hidden = false;
    dropzone.hidden = true;
    topFile.textContent = file.name;
    topFile.title = file.name;
    topFile.hidden = false;
    replaceBtn.hidden = false;

    setChatEnabled(false);
    const status = addMessage("Indexing contract…", "bot");
    ingestFile(file).then(
      () => {
        if (myId !== ingestId) return;
        status.remove();
        currentFile = file;
        setChatEnabled(true);
        addMessage("Loaded “" + file.name + "”. What would you like to know?", "bot");
        input.focus();
      },
      (err) => {
        if (myId !== ingestId) return;
        status.remove();
        showError("Couldn’t index the contract. " + err.message + " Please upload it again.");
      }
    );
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
  });
  replaceBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files[0]);
    fileInput.value = ""; // allow re-selecting the same file
  });

  // Drag & drop works on the whole contract panel, so a new file can replace the current one
  const panel = document.querySelector(".contract-panel");
  ["dragenter", "dragover"].forEach((ev) =>
    panel.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("dragover"); })
  );
  ["dragleave", "drop"].forEach((ev) =>
    panel.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("dragover"); })
  );
  panel.addEventListener("drop", (e) => loadFile(e.dataTransfer.files[0]));

  // ---- Chat ----
  function scrollDown() { messages.scrollTop = messages.scrollHeight; }

  function addMessage(text, who) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.textContent = text;
    messages.appendChild(el);
    scrollDown();
    return el;
  }

  function showTyping() {
    const el = document.createElement("div");
    el.className = "msg bot typing";
    el.innerHTML = "<span></span><span></span><span></span>";
    messages.appendChild(el);
    scrollDown();
    return el;
  }

  // Builds an assistant bubble: answer, then citations and reasoning beneath it.
  function addAnswer(data) {
    const el = document.createElement("div");
    el.className = "msg bot answer";

    const body = document.createElement("div");
    body.className = "answer-text";
    body.textContent = data.response;
    el.appendChild(body);

    if (data.citation.length) {
      const sec = document.createElement("div");
      sec.className = "answer-section";
      const h = document.createElement("div");
      h.className = "answer-label";
      h.textContent = "Citations";
      sec.appendChild(h);
      data.citation.forEach((c) => {
        const q = document.createElement("blockquote");
        q.className = "citation";
        q.textContent = c;
        sec.appendChild(q);
      });
      el.appendChild(sec);
    }

    if (data.reasoning) {
      const sec = document.createElement("div");
      sec.className = "answer-section";
      const h = document.createElement("div");
      h.className = "answer-label";
      h.textContent = "Reasoning";
      const p = document.createElement("div");
      p.className = "reasoning";
      p.textContent = data.reasoning;
      sec.append(h, p);
      el.appendChild(sec);
    }

    messages.appendChild(el);
    scrollDown();
  }

  // Normalises the webhook JSON (n8n may wrap it in an array) to {response, citation[], reasoning}.
  function parseReply(raw) {
    let data = JSON.parse(raw);
    if (Array.isArray(data)) data = data[0];
    if (!data || typeof data.response !== "string") {
      throw new Error("Unexpected response format from the server.");
    }
    return {
      response: data.response,
      citation: Array.isArray(data.citation) ? data.citation.map(String) : [],
      reasoning: typeof data.reasoning === "string" ? data.reasoning : "",
    };
  }

  async function askWebhook(message) {
    if (!CHAT_WEBHOOK_URL || CHAT_WEBHOOK_URL.startsWith("PASTE_")) {
      throw new Error("The chat webhook address is missing. Add it to config.js.");
    }
    const body = new FormData();
    body.append("message", message);
    const res = await fetch(CHAT_WEBHOOK_URL, { method: "POST", body });
    const raw = await res.text();
    if (!res.ok) throw new Error("Server returned " + res.status + ".");
    return parseReply(raw);
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;

    if (!currentFile) {
      addMessage(text, "user");
      input.value = "";
      addMessage("Please upload a contract first so I can answer from it.", "bot");
      return;
    }

    addMessage(text, "user");
    input.value = "";
    sendBtn.disabled = true;
    const typing = showTyping();
    try {
      const data = await askWebhook(text);
      typing.remove();
      addAnswer(data);
    } catch (err) {
      typing.remove();
      const el = addMessage("Sorry, I couldn’t get an answer. " + err.message + " Please try again.", "bot");
      el.classList.add("error-msg");
    } finally {
      // Stay disabled if a new upload started indexing while this answer was in flight
      if (currentFile) {
        sendBtn.disabled = false;
        input.focus();
      }
    }
  });
})();
