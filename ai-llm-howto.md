# Using your AI API key

1. Put `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL` in the server’s private `.env`. Use the provider’s HTTPS API base URL, typically ending in `/v1`.
2. The server sends `POST <AI_BASE_URL>/responses` with `Authorization: Bearer <AI_API_KEY>` and the model, instructions, and input in the JSON body.
3. Click **Translate**. If it fails, check **Request steps** and **LLM transaction**.

- **HTTP 401 or 403** means check the key and its permissions.
- **HTTP 200 with a parse error** means check `Content-Type`. This provider returned SSE (`text/event-stream`) even with `stream: false`. Read the translation from the `response.completed` event if the reply is SSE. If it returns HTML, check the base URL.

## Verified example

Request body sent to `POST /v1/responses`:

```json
{
  "model": "gpt-6.2-sol",
  "instructions": "Translate the English text into Spanish. Return only the translation.",
  "input": "Good morning.",
  "stream": false
}
```

The server returned `HTTP 200` with `Content-Type: text/event-stream; charset=utf-8`. The `response.completed` event contained a translation. Its captured fields are shown below. The test did not save the translated text or the full stream.

```text
event: response.completed
data: {"response":{"status":"completed","usage":{"total_tokens":32}}}
```
