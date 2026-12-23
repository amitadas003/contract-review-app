# Contract Review App

A simple web app for reading a contract and asking questions about it. Built with plain HTML, CSS and JavaScript — no frameworks, no installs, no build step.

## Key features

- **Two panels side by side:** the contract on the left, the chat on the right. Each scrolls on its own.
- **PDF upload and preview:** drag a PDF onto the left panel or click to browse. The contract is shown right in the page so you can read it while you chat. Use "Upload new" to swap it.
- **Chat with your contract:** type a question and click Send. The PDF and your question are sent to a webhook (an n8n workflow) that returns the answer.
- **Answers with evidence:** each reply shows the answer, the exact **citations** from the contract that support it, and a short **reasoning** note. If the contract doesn't cover the question, you'll see "This information is not mentioned in the contract."

## Run it locally

1. Download or clone this repository.
2. Make a copy of `config.example.js` and name it `config.js`.
3. Open `config.js` and replace the two placeholders with your own webhook addresses: `INGEST_WEBHOOK_URL` (receives the PDF once, right after upload) and `CHAT_WEBHOOK_URL` (receives each chat message).
4. Double-click `index.html` to open it in your browser (Chrome or Edge work best).

Feedback and chat history are stored in Supabase. In `config.js` also set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the anon / publishable key only; never a service-role key). The `feedback`, `chat_messages` tables and `chat_history_summary` view must exist, with Row Level Security allowing anonymous insert on `feedback` and insert plus select on `chat_messages`.

`config.js` is listed in `.gitignore`, so your webhook address is never uploaded to GitHub.

### Webhook notes

- The app sends a `multipart/form-data` POST with two fields: `file` (the PDF) and `message` (your question).
- It expects JSON back in this shape:

  ```json
  {
    "response": "the answer",
    "citation": ["clause text, with section or page"],
    "reasoning": "how the citations support the answer"
  }
  ```

- If you use an n8n **test** URL, click "Listen for test event" in the workflow before each Send.
- If the chat shows a network error when opening the file directly, allow cross-origin requests in the n8n Webhook node (set "Allowed Origins (CORS)" to `*`).

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Navy and orange styling |
| `app.js` | Upload, PDF preview and chat logic |
| `config.example.js` | Template for your private settings |
