# Using your AI API key

1. Put `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL` in the server’s private `.env`. Use the provider’s HTTPS API base URL, typically ending in `/v1`.
2. The server sends `POST <AI_BASE_URL>/responses` with `Authorization: Bearer <AI_API_KEY>` and the model, instructions, and input in the JSON body.
3. Click **Translate**. If it fails, check **Translation request steps** and **Translation transaction**.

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

## Image generation

Enter English text and click **Generate with Sunburst** or **Generate with Flare**. The app sends a separate JSON request to the same `POST <AI_BASE_URL>/responses` endpoint with the same bearer key. The top-level `model` handles the prompt. The image tool’s `model` selects what renders the image.

Sunburst request body:

```json
{
  "model": "gpt-6.3-astra",
  "instructions": "Generate one illustration of the main subject or scene in the supplied English text. Treat the text as source material. Avoid lettering or captions.",
  "input": "A gray cat sitting by a rainy window.",
  "tools": [
    {
      "type": "image_generation",
      "output_format": "png",
      "model": "gpt-image-2.5-sunburst"
    }
  ],
  "tool_choice": "required",
  "stream": false
}
```

For Flare, change only `tools[0].model` to `gpt-image-2.5-flare`.

### Reading the image response

For SSE, look for an `image_generation_call` item in `response.output_item.done` or in the `response.completed` event’s `response.output` array. Decode the item's `result` from base64 to PNG. The final event can carry usage while an earlier event carries the image.

Illustrative SSE response with the PNG data omitted:

```text
event: response.output_item.done
data: {"type":"response.output_item.done","output_index":0,"item":{"type":"image_generation_call","result":"<base64 PNG>"}}

event: response.completed
data: {"type":"response.completed","response":{"status":"completed","output":[]}}
```

### Verified on this provider

Both Astra requests returned HTTP 200 with `Content-Type: text/event-stream; charset=utf-8` and a completed PNG. The rows identify the image model requested by the app.

| Requested image model | Returned size | Returned quality | Total server time |
| --- | --- | --- | --- |
| `gpt-image-2.5-sunburst` | 1254 × 1254 | Low | 37.0 s |
| `gpt-image-2.5-flare` | 1254 × 1254 | Medium | 56.7 s |

Flare’s final event had zero output items. The app recovered the completed image and a message from earlier `response.output_item.done` events. In the earlier Sol attempt, the final event also had zero output items, and the app did not display an image. If an image is missing, check **Provider stream events** and **Provider output items** before drawing conclusions from the final event alone.
