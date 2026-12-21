import { createServer } from 'node:http';

createServer(async (request, response) => {
  if (request.url === '/health') { response.end('ok'); return; }
  if (request.method !== 'POST' || request.url !== '/v1/responses' || request.headers.authorization !== 'Bearer test-token') {
    response.writeHead(404).end();
    return;
  }
  let body = '';
  for await (const chunk of request) body += chunk;
  const input = JSON.parse(body);
  if (input.tools && Array.isArray(input.input)) {
    const [text, photo] = input.input[0].content;
    if (text.type !== 'input_text' || photo.type !== 'input_image' || !photo.image_url.startsWith('data:image/jpeg;base64,')) {
      response.writeHead(400).end();
      return;
    }
    if (text.text === 'reject-reference') { response.writeHead(415).end(); return; }
    input.input = text.text;
  }
  if (input.stream !== false || typeof input.instructions !== 'string' || typeof input.input !== 'string') {
    response.writeHead(400).end();
    return;
  }
  if (input.tools) {
    const tool = input.tools[0];
    if (input.model !== 'gpt-6.3-astra' || input.tool_choice !== 'required' || tool.type !== 'image_generation'
      || !['medium', 'high'].includes(tool.quality) || tool.output_format !== 'png' || !['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'].includes(tool.model)) {
      response.writeHead(400).end();
      return;
    }
    if (input.input === 'fail' || (input.input === 'fallback' && tool.model.endsWith('flare'))) {
      response.writeHead(503).end();
      return;
    }
    const item = { type: 'image_generation_call', result: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' };
    await new Promise(resolve => setTimeout(resolve, input.input === 'fallback' ? 100 : 1600));
    response.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(
      'event: response.output_item.done\ndata: ' + JSON.stringify({ item }) +
      '\n\nevent: response.completed\ndata: {"response":{"status":"completed","output":[]}}\n\n',
    );
    return;
  }
  const source = JSON.parse(input.input);
  if (source.reports && (source.writingMode === 'attributed') !== input.instructions.includes('Retell')) {
    response.writeHead(400).end();
    return;
  }
  const content = input.instructions.includes('visual brief') ? 'An editorial still life illustrating the economy.' : source.headline
    ? 'ایران سیاست‌های ارزی تازه را اعلام کرد'
    : JSON.stringify({
      headline: 'پیش‌نویس تحریریه', lead: 'خلاصه گزارش منبع [1]',
      body: 'بر اساس گزارش منبع، تغییرات اعلام شد. [1]\n\nجزئیات در گزارش آمده است. [1]', citations: [1],
    });
  response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' }).end(
    'event: response.completed\ndata: ' + JSON.stringify({
      type: 'response.completed',
      response: {
        id: 'resp-newsroom-test', status: 'completed', model: input.model,
        output: [{ type: 'message', content: [{ type: 'output_text', text: content }] }],
      },
    }) + '\n\n',
  );
}).listen(3419, '127.0.0.1');
