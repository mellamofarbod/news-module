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
  if (input.stream !== false || typeof input.instructions !== 'string' || typeof input.input !== 'string') {
    response.writeHead(400).end();
    return;
  }
  const source = JSON.parse(input.input);
  const content = source.headline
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
