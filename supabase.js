// Minimal Supabase REST client (PostgREST) for the browser.
// Uses ONLY the anon / publishable key from config.js. Never put a service-role
// key in frontend code: access is limited by the Row Level Security policies.
(function () {
  const cfg = window.APP_CONFIG || {};
  const BASE = (cfg.SUPABASE_URL || "").replace(/\/+$/, "");
  const KEY = cfg.SUPABASE_ANON_KEY || "";
  const TIMEOUT_MS = 15000;
  const HISTORY_LIMIT = 200; // latest messages loaded per contract

  function isConfigured() {
    return /^https:\/\//.test(BASE) && KEY && !/^PASTE_/.test(KEY);
  }

  async function request(path, { method = "GET", body, prefer } = {}) {
    if (!isConfigured()) throw new Error("Supabase isn’t configured. Add SUPABASE_URL and SUPABASE_ANON_KEY to config.js.");
    const headers = { apikey: KEY, "Content-Type": "application/json" };
    if (prefer) headers.Prefer = prefer;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(BASE + "/rest/v1/" + path, {
        method, headers, signal: ctrl.signal,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      if (!res.ok) {
        let detail = "";
        try { detail = JSON.parse(text).message || ""; } catch (_) { /* not JSON */ }
        throw new Error(detail || "Request failed (" + res.status + ").");
      }
      return text ? JSON.parse(text) : null;
    } catch (err) {
      if (err.name === "AbortError") throw new Error("The request timed out.");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  const enc = encodeURIComponent;

  window.Supa = {
    isConfigured,
    insert: (table, row) => request(table, { method: "POST", body: row, prefer: "return=minimal" }),
  };

  // Chat history storage (table: chat_messages)
  window.ChatStore = {
    HISTORY_LIMIT,

    // Saves one question/response pair. Resolves with {id}.
    async save(row) {
      const rows = await request("chat_messages?select=id", { method: "POST", body: row, prefer: "return=representation" });
      return rows && rows[0];
    },

    // One row per contract: {contract_name, question_count, last_message_at}, newest activity first.
    loadSummary() {
      return request("chat_history_summary?select=contract_name,question_count,last_message_at&order=last_message_at.desc");
    },

    // Latest messages for a contract, returned oldest first.
    async loadConversation(contractName) {
      const rows = await request(
        "chat_messages?select=id,question,response,citation,reasoning,created_at" +
        "&contract_name=eq." + enc(contractName) +
        "&order=created_at.desc&limit=" + HISTORY_LIMIT
      );
      return (rows || []).reverse();
    },
  };
})();
