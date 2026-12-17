import { createServer, type Socket } from 'node:net';

/** A real loopback SMTP receiver for isolated end-to-end tests; no mail leaves the machine. */
export async function startSmtpCapture() {
  const messages: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket); socket.on('close', () => sockets.delete(socket));
    socket.setEncoding('utf8'); socket.write('220 Halora test SMTP\r\n');
    let buffer = '', data: string[] | null = null;
    socket.on('data', chunk => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        if (data) {
          if (line === '.') { messages.push(data.join('\r\n')); data = null; socket.write('250 Message accepted\r\n'); }
          else data.push(line.startsWith('..') ? line.slice(1) : line);
        } else if (/^EHLO|^HELO/i.test(line)) socket.write('250-Halora test SMTP\r\n250 8BITMIME\r\n');
        else if (/^DATA$/i.test(line)) { data = []; socket.write('354 End with a dot\r\n'); }
        else if (/^QUIT$/i.test(line)) socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {
    port: (server.address() as { port: number }).port,
    messages,
    close: () => new Promise<void>((resolve, reject) => { for (const socket of sockets) socket.destroy(); server.close(err => err ? reject(err) : resolve()); }),
  };
}

export function smtpText(source: string): string {
  const separator = source.indexOf('\r\n\r\n');
  const header = source.slice(0, separator), body = source.slice(separator + 4);
  if (/Content-Transfer-Encoding:\s*base64/i.test(header)) return Buffer.from(body.replace(/\s/g, ''), 'base64').toString('utf8');
  return body.replace(/=\r\n/g, '').replace(/=([A-F0-9]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}
