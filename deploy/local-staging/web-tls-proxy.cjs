const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');

const key = fs.readFileSync('/tmp/web-tls.key');
const cert = fs.readFileSync('/tmp/web-tls.crt');

const server = https.createServer({ key, cert }, (incoming, outgoing) => {
  const headers = {
    ...incoming.headers,
    host: 'web:3000',
    'x-forwarded-host': incoming.headers.host ?? 'web-tls:3443',
    'x-forwarded-proto': 'https',
    'x-forwarded-port': '3443',
  };

  delete headers.connection;
  delete headers['proxy-connection'];

  const upstream = http.request(
    {
      hostname: 'web',
      port: 3000,
      method: incoming.method,
      path: incoming.url,
      headers,
    },
    (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    },
  );

  upstream.on('error', () => {
    if (outgoing.headersSent) {
      outgoing.destroy();
      return;
    }
    outgoing.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    outgoing.end('Local web upstream unavailable.');
  });

  incoming.pipe(upstream);
});

server.listen(3443, '0.0.0.0', () => {
  process.stdout.write('Local HTTPS test proxy is ready.\n');
});
