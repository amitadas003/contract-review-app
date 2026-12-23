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
  let currentContract = "Untitled contract"; // name used to save and look up chat history
  const shownIds = new Set(); // saved message ids already on screen, to avoid duplicates

  // "Acme NDA (v2).pdf" -> "Acme NDA (v2)"
  function contractNameFor(file) {
    const name = ((file && file.name) || "").replace(/\.[^./\\]+$/, "").trim();
    return name || "Untitled contract";
  }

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
        currentContract = contractNameFor(file);
        setChatEnabled(true);
        const loaded = addMessage("Loaded “" + file.name + "”. What would you like to know?", "bot");
        input.focus();
        restoreHistory(myId, currentContract, loaded); // not awaited: never delays the chat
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
  function buildAnswer(data) {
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

    return el;
  }

  function addAnswer(data) {
    messages.appendChild(buildAnswer(data));
    scrollDown();
  }

  // Shared with the history panel so past chats look identical to live ones.
  window.ChatUI = {
    buildAnswer,
    buildQuestion(text) {
      const el = document.createElement("div");
      el.className = "msg user";
      el.textContent = text;
      return el;
    },
    // Turns a saved chat_messages row into the shape buildAnswer expects.
    answerFromRow(row) {
      return {
        response: row.response,
        citation: Array.isArray(row.citation) ? row.citation.map(String) : [],
        reasoning: typeof row.reasoning === "string" ? row.reasoning : "",
      };
    },
  };

  // Saves a finished question/response pair. Fire-and-forget: a failure is only
  // logged, so chat never shows an error or waits on the database.
  function saveChat(contract, question, data) {
    if (!window.ChatStore) return;
    Promise.resolve()
      .then(() => window.ChatStore.save({
        contract_name: contract,
        question,
        response: data.response,
        citation: data.citation.length ? data.citation : null,
        reasoning: data.reasoning || null,
      }))
      .then((row) => {
        if (row && row.id) shownIds.add(row.id);
        window.dispatchEvent(new CustomEvent("chat-saved"));
      })
      .catch((err) => console.warn("Chat message was not saved:", err));
  }

  // Shows earlier saved messages for this contract name, above the "Loaded" note.
  async function restoreHistory(uploadId, contract, anchor) {
    if (!window.ChatStore) return;
    try {
      const rows = await window.ChatStore.loadConversation(contract);
      if (uploadId !== ingestId || !anchor.isConnected) return; // a newer upload took over
      const fresh = rows.filter((r) => !shownIds.has(r.id));
      if (!fresh.length) return;
      const frag = document.createDocumentFragment();
      fresh.forEach((r) => {
        shownIds.add(r.id);
        frag.append(window.ChatUI.buildQuestion(r.question), buildAnswer(window.ChatUI.answerFromRow(r)));
      });
      messages.insertBefore(frag, anchor);
      scrollDown();
    } catch (err) {
      console.warn("Could not load earlier chat history:", err);
    }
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
    const contract = currentContract; // captured now, in case a new file is loaded mid-request
    try {
      const data = await askWebhook(text);
      typing.remove();
      addAnswer(data);
      saveChat(contract, text, data);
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
