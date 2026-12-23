(function () {
  const openBtn = document.getElementById("history-btn");
  const dialog = document.getElementById("history-dialog");
  const body = document.getElementById("history-body");
  const title = document.getElementById("history-title");
  const backBtn = document.getElementById("history-back");
  const closeBtn = document.getElementById("history-close");

  let view = 0; // bumped on every navigation so a slow response can't overwrite a newer view
  let lastContract = null; // the contract last opened, to restore focus on "back"

  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const formatTime = (iso) => fmt.format(new Date(iso));

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  const reasonOf = (err) => String((err && err.message) || "Something went wrong").replace(/[.\s]+$/, "");

  function setHeader(text, showBack) {
    title.textContent = text;
    title.title = text;
    backBtn.hidden = !showBack;
  }

  // ---- States ---------------------------------------------------------------
  function showLoading() {
    body.replaceChildren();
    const wrap = el("div", "history-loading");
    wrap.setAttribute("role", "status");
    wrap.append(el("span", "sr-only", "Loading…"));
    for (let i = 0; i < 3; i++) {
      const row = el("div", "skeleton-row");
      row.setAttribute("aria-hidden", "true");
      row.append(el("span", "skeleton-line skeleton-line--title"), el("span", "skeleton-line skeleton-line--meta"));
      wrap.append(row);
    }
    body.append(wrap);
  }

  function showEmpty(heading, text) {
    body.replaceChildren();
    const box = el("div", "empty-state");
    box.append(el("p", "empty-title", heading), el("p", "empty-text", text));
    body.append(box);
  }

  function showError(message, onRetry) {
    body.replaceChildren();
    const box = el("div", "empty-state");
    const banner = el("p", "banner banner--danger", message);
    banner.setAttribute("role", "alert");
    const retry = el("button", "btn-secondary", "Try again");
    retry.type = "button";
    retry.addEventListener("click", onRetry);
    box.append(banner, retry);
    body.append(box);
    retry.focus();
  }

  // ---- List of contracts ----------------------------------------------------
  async function showList() {
    const mine = ++view;
    setHeader("Chat history", false);
    showLoading();
    try {
      const rows = await window.ChatStore.loadSummary();
      if (mine !== view) return;
      if (!rows.length) {
        showEmpty("No chat history yet", "Questions you ask about a contract will show up here.");
        return;
      }
      const list = el("ul", "history-list");
      rows.forEach((r) => {
        const li = el("li");
        const btn = el("button", "history-item");
        btn.type = "button";
        btn.dataset.contract = r.contract_name;
        const name = el("span", "history-item-name", r.contract_name);
        name.title = r.contract_name;
        const count = r.question_count + (r.question_count === 1 ? " question" : " questions");
        const meta = el("span", "history-item-meta", count + " · Last message " + formatTime(r.last_message_at));
        btn.append(name, meta);
        btn.addEventListener("click", () => showConversation(r.contract_name));
        li.append(btn);
        list.append(li);
      });
      body.replaceChildren(list);
      const again = lastContract && Array.from(list.querySelectorAll(".history-item")).find((b) => b.dataset.contract === lastContract);
      (again || list.querySelector(".history-item")).focus();
    } catch (err) {
      if (mine !== view) return;
      showError("Couldn’t load your chat history (" + reasonOf(err) + "). Please try again.", showList);
    }
  }

  // ---- One contract's conversation -------------------------------------------
  async function showConversation(contract) {
    const mine = ++view;
    lastContract = contract;
    setHeader(contract, true);
    showLoading();
    try {
      const rows = await window.ChatStore.loadConversation(contract);
      if (mine !== view) return;
      if (!rows.length) {
        showEmpty("No messages yet", "There are no saved messages for this contract.");
        backBtn.focus();
        return;
      }
      // Same message components as the live chat
      const thread = el("div", "messages history-thread");
      rows.forEach((r) => {
        thread.append(window.ChatUI.buildQuestion(r.question), window.ChatUI.buildAnswer(window.ChatUI.answerFromRow(r)));
      });
      body.replaceChildren(thread);
      if (rows.length >= window.ChatStore.HISTORY_LIMIT) {
        body.append(el("p", "history-note", "Showing the latest " + window.ChatStore.HISTORY_LIMIT + " messages."));
      }
      backBtn.focus();
    } catch (err) {
      if (mine !== view) return;
      showError("Couldn’t load this conversation (" + reasonOf(err) + "). Please try again.", () => showConversation(contract));
    }
  }

  // ---- Open / close ---------------------------------------------------------
  openBtn.addEventListener("click", () => {
    lastContract = null;
    dialog.showModal();
    showList(); // refetched on every open, so newly saved chats appear without a reload
  });
  backBtn.addEventListener("click", showList);
  closeBtn.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { view++; openBtn.focus(); });

  // If the panel is open when a message finishes saving, refresh the list view
  window.addEventListener("chat-saved", () => {
    if (dialog.open && backBtn.hidden) showList();
  });
})();
