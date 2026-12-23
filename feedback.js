(function () {
  const openBtn = document.getElementById("feedback-btn");
  const dialog = document.getElementById("feedback-dialog");
  const form = document.getElementById("feedback-form");
  const closeBtn = document.getElementById("feedback-close");
  const cancelBtn = document.getElementById("feedback-cancel");
  const doneBtn = document.getElementById("feedback-done");
  const submitBtn = document.getElementById("feedback-submit");
  const submitLabel = document.getElementById("feedback-submit-label");
  const spinner = submitBtn.querySelector(".spinner");
  const banner = document.getElementById("feedback-banner");
  const success = document.getElementById("feedback-success");
  const successTitle = document.getElementById("feedback-success-title");
  const comment = document.getElementById("feedback-comment");
  const email = document.getElementById("feedback-email");

  let submitting = false;

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Saves the feedback to the Supabase `feedback` table (insert-only via RLS).
  function submitFeedback(payload) {
    return window.Supa.insert("feedback", {
      rating: payload.rating,
      feedback: payload.comment,
      name: payload.name,
      email: payload.email,
    });
  }

  // ---- Field errors ---------------------------------------------------------
  const fields = {
    rating: { error: document.getElementById("rating-error"), controls: () => form.querySelectorAll("input[name=rating]") },
    comment: { error: document.getElementById("comment-error"), controls: () => [comment] },
    email: { error: document.getElementById("email-error"), controls: () => [email] },
  };

  function setError(key, msg) {
    const f = fields[key];
    f.error.textContent = msg;
    f.error.hidden = !msg;
    f.controls().forEach((c) => (msg ? c.setAttribute("aria-invalid", "true") : c.removeAttribute("aria-invalid")));
  }

  function clearErrors() {
    Object.keys(fields).forEach((k) => setError(k, ""));
    showBanner("");
  }

  function showBanner(msg) {
    banner.textContent = msg;
    banner.hidden = !msg;
  }

  function validate() {
    const rating = form.querySelector("input[name=rating]:checked");
    const text = comment.value.trim();
    const mail = email.value.trim();
    const errors = {};
    const n = rating ? Number(rating.value) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > 5) errors.rating = "Choose a rating from 1 to 5.";
    if (!text) errors.comment = "Enter your feedback.";
    else if (text.length > 2000) errors.comment = "Keep your feedback under 2,000 characters.";
    if (mail && (mail.length > 254 || !EMAIL_RE.test(mail))) errors.email = "Enter a valid email address or leave it blank.";    Object.keys(fields).forEach((k) => setError(k, errors[k] || ""));
    const first = ["rating", "comment", "email"].find((k) => errors[k]);
    if (first) fields[first].controls()[0].focus();
    return !first;
  }

  // Clear a field's error as soon as the user fixes it
  form.addEventListener("input", (e) => {
    const key = e.target.name === "rating" ? "rating" : e.target === comment ? "comment" : e.target === email ? "email" : null;
    if (key) setError(key, "");
  });

  // ---- Open / close ---------------------------------------------------------
  function setSubmitting(on) {
    submitting = on;
    submitBtn.disabled = on;
    submitBtn.setAttribute("aria-busy", on ? "true" : "false");
    spinner.hidden = !on;
    submitLabel.textContent = on ? "Sending…" : "Submit feedback";
    closeBtn.disabled = on;
    cancelBtn.disabled = on;
    Array.from(form.elements).forEach((el) => {
      if (el !== submitBtn && el !== closeBtn && el !== cancelBtn) el.disabled = on;
    });
  }

  function openDialog() {
    form.reset();
    clearErrors();
    setSubmitting(false);
    form.hidden = false;
    success.hidden = true;
    dialog.showModal();
    form.querySelector("input[name=rating]").focus();
  }

  function closeDialog() {
    if (submitting) return;
    dialog.close();
    openBtn.focus();
  }

  openBtn.addEventListener("click", openDialog);
  closeBtn.addEventListener("click", closeDialog);
  cancelBtn.addEventListener("click", closeDialog);
  doneBtn.addEventListener("click", closeDialog);

  // Esc and backdrop click close the dialog, except while a submit is in flight
  dialog.addEventListener("cancel", (e) => { if (submitting) e.preventDefault(); });
  dialog.addEventListener("click", (e) => { if (e.target === dialog) closeDialog(); });
  dialog.addEventListener("close", () => openBtn.focus());

  // ---- Submit ---------------------------------------------------------------
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return; // prevent duplicate submissions
    showBanner("");
    if (!validate()) return;

    const payload = {
      rating: Number(form.querySelector("input[name=rating]:checked").value),
      comment: comment.value.trim(),
      name: form.elements.name.value.trim() || null,
      email: email.value.trim() || null,
    };

    setSubmitting(true);
    try {
      await submitFeedback(payload);
      setSubmitting(false);
      form.hidden = true;
      success.hidden = false;
      successTitle.focus();
    } catch (err) {
      setSubmitting(false);
      const reason = String(err.message || "Something went wrong").replace(/[.\s]+$/, "");
      showBanner("Couldn’t send your feedback (" + reason + "). Your answers are still here, so please try again.");
      submitBtn.focus();
    }
  });
})();
