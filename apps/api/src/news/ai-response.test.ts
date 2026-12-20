import assert from 'node:assert/strict';
import test from 'node:test';
import { AIResponseError, readAIText } from './ai-response';

const headers = { 'Content-Type': 'text/event-stream; charset=utf-8' };
const sse = (events: string[]) => new Response(events.join('\r\n\r\n') + '\r\n\r\n', { headers });
const event = (name: string, data: unknown) => 'event: ' + name + '\r\ndata: ' + JSON.stringify(data);
const finalOutput = {
  status: 'completed',
  output: [
    { type: 'reasoning', content: [{ type: 'reasoning_text', text: 'internal' }] },
    { type: 'message', content: [{ type: 'output_text', text: ' آماده ' }] },
  ],
};

test('reads Responses JSON output and ignores reasoning content', async () => {
  assert.equal(await readAIText(Response.json(finalOutput), 'responses'), 'آماده');
  await assert.rejects(readAIText(new Response('<!doctype html>'), 'responses'), { issue: 'invalid' });
});

test('uses only the completed Responses event and supports names from SSE headers', async () => {
  const stream = sse([
    ': keepalive',
    event('response.output_text.delta', { type: 'response.output_text.delta', delta: 'partial' }),
    event('response.completed', { response: finalOutput }),
  ]);
  assert.equal(await readAIText(stream, 'responses'), 'آماده');
});

test('returns at the completed event even if the server leaves the connection open', async () => {
  const bytes = new TextEncoder().encode(event('response.completed', { response: finalOutput }) + '\r\n\r\n');
  const split = bytes.indexOf(new TextEncoder().encode('آ')[0]) + 1;
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, split));
      controller.enqueue(bytes.slice(split));
    },
    cancel() { cancelled = true; },
  });
  assert.equal(await readAIText(new Response(body, { headers }), 'responses'), 'آماده');
  assert.ok(cancelled);
});

test('rejects an incomplete Responses stream without using partial text', async () => {
  const partial = event('response.output_text.delta', { type: 'response.output_text.delta', delta: 'partial' });
  await assert.rejects(readAIText(sse([partial]), 'responses'), { issue: 'incomplete' });
  await assert.rejects(readAIText(sse([partial, event('response.incomplete', {})]), 'responses'), {
    issue: 'incomplete',
  });
  await assert.rejects(readAIText(sse([event('response.failed', { response: { status: 'failed' } })]), 'responses'), {
    issue: 'provider-error',
  });
});

test('still reads Chat Completions JSON and streamed choices', async () => {
  assert.equal(await readAIText(Response.json({ choices: [{ message: { content: ' آماده ' } }] }), 'chat'), 'آماده');
  const stream = sse([
    'data: {"choices":[{"index":0,"delta":{"role":"assistant"}}]}',
    'data: {"choices":[{"index":0,"delta":{"content":"آماده"}},{"index":1,"delta":{"content":" ignored"}}]}',
    'data: {"choices":[{"index":0,"delta":{"content":" است"}}]}',
    'data: [DONE]',
  ]);
  assert.equal(await readAIText(stream, 'chat'), 'آماده است');
  await assert.rejects(readAIText(sse(['data: {"error":{"message":"request failed"}}']), 'chat'), AIResponseError);
});
