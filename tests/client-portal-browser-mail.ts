import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  createEmailSender,
  type EmailMessage,
} from '../src/modules/email/email.sender.js';
import { smtpFixture } from './email-smtp-fixture.js';

/** Test-only loopback SMTP capture; never mounted on the application server. */
export async function clientPortalBrowserMail() {
  const smtp = await smtpFixture();
  const transport = createEmailSender({
    host: '127.0.0.1',
    port: smtp.port,
    secure: false,
    requireTLS: false,
    from: 'agency@example.test',
    replyTo: 'help@example.test',
  });
  const messages: EmailMessage[] = [];
  const reader = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1:4314');
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET') {
      response.writeHead(405).end('{}');
      return;
    }
    if (url.pathname === '/health') {
      response.end(JSON.stringify({ ready: true }));
      return;
    }
    if (url.pathname !== '/messages' || !url.searchParams.get('to')) {
      response.writeHead(404).end('{}');
      return;
    }
    const recipient = url.searchParams.get('to')!.toLowerCase();
    response.end(
      JSON.stringify(messages.filter((message) => message.to === recipient)),
    );
  });
  reader.listen(4314, '127.0.0.1');
  try {
    await once(reader, 'listening');
  } catch (error) {
    transport.close();
    await smtp.close();
    throw error;
  }
  return {
    sender: {
      ...transport,
      async send(message: EmailMessage) {
        const result = await transport.send(message);
        messages.push(message);
        return result;
      },
    },
    async close() {
      transport.close();
      reader.closeAllConnections();
      await new Promise<void>((resolve) => reader.close(() => resolve()));
      await smtp.close();
    },
  };
}
