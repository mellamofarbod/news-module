export type AIProtocol = 'responses' | 'chat';

type ResponseIssue = 'empty' | 'incomplete' | 'invalid' | 'provider-error';

export class AIResponseError extends Error {
  constructor(readonly issue: ResponseIssue) {
    super(issue);
  }
}

interface CompletionChoice {
  index?: number;
  message?: { content?: unknown };
  delta?: { content?: unknown };
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};

function firstChoice(value: unknown): CompletionChoice | undefined {
  const { choices, error } = record(value);
  if (error) throw new AIResponseError('provider-error');
  if (!Array.isArray(choices)) return;
  return choices.find((choice): choice is CompletionChoice =>
    choice !== null && typeof choice === 'object' && (choice.index === undefined || choice.index === 0));
}

function responsesOutput(value: unknown) {
  const { status, output, output_text: outputText, error } = record(value);
  if (error || status === 'failed' || status === 'cancelled') throw new AIResponseError('provider-error');
  if (status && status !== 'completed') throw new AIResponseError('incomplete');
  if (typeof outputText === 'string' && outputText.trim()) return outputText;
  if (!Array.isArray(output)) return '';

  return output.flatMap(item => {
    const { type, content } = record(item);
    if (type !== 'message' || !Array.isArray(content)) return [];
    return content.flatMap(part => {
      const { type, text } = record(part);
      return type === 'output_text' && typeof text === 'string' ? [text] : [];
    });
  }).join('');
}

type Event = { name: string; data: string };
type AIStream = {
  getReader(): {
    read(): Promise<{ done: boolean; value?: Uint8Array }>;
    cancel(): Promise<void>;
    releaseLock(): void;
  };
};

async function* streamEvents(body: AIStream): AsyncGenerator<Event> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let name = '';
  let data: string[] = [];
  try {
    for (;;) {
      const chunk = await reader.read();
      buffer += chunk.done ? decoder.decode() + '\n\n' : decoder.decode(chunk.value, { stream: true });
      let end = buffer.indexOf('\n');
      while (end !== -1) {
        const line = buffer.slice(0, end).replace(/\r$/, '');
        buffer = buffer.slice(end + 1);
        if (line === '') {
          if (data.length) yield { name, data: data.join('\n') };
          name = '';
          data = [];
        } else if (line.startsWith('event:')) {
          name = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          data.push(line.slice(5).replace(/^ /, ''));
        }
        end = buffer.indexOf('\n');
      }
      if (chunk.done) return;
    }
  } finally {
    try { await reader.cancel(); } catch { /* The provider may already have closed or aborted the stream. */ }
    reader.releaseLock();
  }
}

function parseEvent(data: string): Record<string, unknown> {
  try { return record(JSON.parse(data)); }
  catch { throw new AIResponseError('invalid'); }
}

function requireText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new AIResponseError('empty');
  return value.trim();
}

type ProviderResponse = { headers: { get(name: string): string | null }; body: AIStream | null; json(): Promise<unknown> };

function pngResult(value: unknown): Buffer<ArrayBuffer> | undefined {
  const { type, result } = record(value);
  if (type !== 'image_generation_call' || typeof result !== 'string' || !result) return;
  if (result.length > 24 * 1024 * 1024) throw new AIResponseError('invalid');
  const bytes = Buffer.from(result, 'base64');
  if (bytes.length < 45 || bytes.readBigUInt64BE(0) !== 0x89504e470d0a1a0an ||
      bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes.toString('ascii', bytes.length - 8, bytes.length - 4) !== 'IEND') throw new AIResponseError('invalid');
  return bytes;
}

function completedImage(value: unknown, earlier?: Buffer<ArrayBuffer>): Buffer<ArrayBuffer> {
  const { output, error, status } = record(value);
  if (error || status === 'failed' || status === 'cancelled') throw new AIResponseError('provider-error');
  if (status && status !== 'completed') throw new AIResponseError('incomplete');
  if (earlier) return earlier;
  if (Array.isArray(output)) for (const item of output) {
    const png = pngResult(item);
    if (png) return png;
  }
  throw new AIResponseError('empty');
}

export async function readAIImage(response: ProviderResponse): Promise<Buffer<ArrayBuffer>> {
  if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    return completedImage(await response.json());
  }
  if (!response.body) throw new AIResponseError('empty');
  // Flare can deliver the only copy of the PNG before an empty completion.
  let earlier: Buffer<ArrayBuffer> | undefined;
  for await (const event of streamEvents(response.body)) {
    if (!event.data.trim()) continue;
    if (event.data.trim() === '[DONE]') break;
    const data = parseEvent(event.data);
    const name = data.type ?? event.name;
    if (name === 'response.failed' || name === 'error' || data.error) throw new AIResponseError('provider-error');
    if (name === 'response.incomplete') throw new AIResponseError('incomplete');
    if (name === 'response.output_item.done') earlier ??= pngResult(data.item);
    if (name === 'response.completed') return completedImage(data.response, earlier);
  }
  throw new AIResponseError('incomplete');
}

export async function readAIText(
  response: ProviderResponse,
  protocol: AIProtocol,
): Promise<string> {
  const type = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!type.includes('text/event-stream')) {
    let data: unknown;
    try { data = await response.json(); }
    catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new AIResponseError('invalid');
    }
    return requireText(protocol === 'responses' ? responsesOutput(data) : firstChoice(data)?.message?.content);
  }

  if (!response.body) throw new AIResponseError('empty');
  const chunks: string[] = [];
  for await (const event of streamEvents(response.body)) {
    if (!event.data.trim()) continue;
    if (event.data.trim() === '[DONE]') break;
    const data = parseEvent(event.data);
    if (protocol === 'responses') {
      const name = typeof data.type === 'string' ? data.type : event.name;
      if (name === 'response.completed') return requireText(responsesOutput(data.response));
      if (name === 'response.incomplete') throw new AIResponseError('incomplete');
      if (name === 'response.failed' || name === 'error' || data.error) throw new AIResponseError('provider-error');
    } else {
      const choice = firstChoice(data);
      const text = choice?.delta?.content ?? choice?.message?.content;
      if (typeof text === 'string') chunks.push(text);
    }
  }
  if (protocol === 'responses') throw new AIResponseError('incomplete');
  return requireText(chunks.join(''));
}
