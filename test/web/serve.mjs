// Serves the exported site the way GitHub Pages does: under its base path, unknown addresses get the app.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('../../dist', import.meta.url).pathname;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png',
  '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.css': 'text/css',
};

createServer((request, response) => {
  const asked = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!asked.startsWith('/namely-wild/')) return void response.writeHead(404).end();
  const path = asked.slice('/namely-wild'.length);
  const wanted = join(ROOT, path);
  const file = existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(ROOT, 'index.html');
  response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(response);
}).listen(4174);
