import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { practiceCards } from '../src/practice-cards.js';

const directory = process.argv[2] || process.env.STILL_REFERENCES;
if (!directory || process.argv.length > 3) {
  console.error('Specify the reference folder: npm run practice -- "/path/to/art/ref/master-copies"');
  process.exit(1);
}
const references = resolve(directory);
const catalog = JSON.stringify(practiceCards.map(({ file, ...card }) => card));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const images = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
};
const types = {
  ...images,
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};
const shell = new Set(['/index.html', '/sw.js', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']);

function allowedRequest(headers) {
  const host = headers.host?.toLowerCase();
  const local = host === '127.0.0.1:4174' || host === 'localhost:4174';
  // Tailscale Serve retains the browser's Host and sets the original protocol.
  if (headers['tailscale-funnel-request'] !== undefined) return false;
  if (!local && (headers['x-forwarded-proto'] !== 'https' || !/^(?:[a-z0-9-]+\.)+ts\.net$/.test(host))) return false;
  const origin = `${local ? 'http' : 'https'}://${host}`;
  return headers.origin === undefined || headers.origin === origin;
}

function reply(res, status, message, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(message);
}

async function isDirectory(path) {
  try {
    return (await lstat(path)).isDirectory();
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EIO', 'ESTALE'].includes(error.code)) return false;
    throw error;
  }
}

async function sendFile(res, root, file, mime, missing) {
  const parts = file.split('/');
  if (!mime || file.includes('\\') || parts.some(part => !part || part === '.' || part === '..')) {
    return reply(res, 404, missing);
  }
  const name = parts.pop();
  let path = root;
  // lstat rejects directory links. O_NOFOLLOW protects the final component at open time.
  for (const part of parts) {
    path = join(path, part);
    if (!await isDirectory(path)) return reply(res, 404, missing);
  }
  let handle;
  try {
    handle = await open(join(path, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile()) return reply(res, 404, missing);
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': stat.size });
    await pipeline(handle.createReadStream(), res);
  } catch (error) {
    if (['ENOENT', 'ELOOP', 'ENOTDIR', 'EACCES'].includes(error.code) && !res.headersSent) {
      return reply(res, 404, missing);
    }
    throw error;
  } finally {
    await handle?.close();
  }
}

async function serve(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  if (!allowedRequest(req.headers)) return reply(res, 403, 'Forbidden.');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return reply(res, 405, 'Use GET.');
  }

  // Match raw paths, without decoding or normalizing traversal sequences.
  const [path] = req.url.split('?', 1);
  if (path.startsWith('/practice/')) {
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none') return reply(res, 403, 'Forbidden.');
    const match = /^\/practice\/(0|[1-9]\d*)$/.exec(path);
    const card = match && practiceCards[match[1]];
    if (!card && path !== '/practice/available.json') return reply(res, 404, 'Unknown practice card.');
    if (!await isDirectory(references)) return reply(res, 503, 'Mount the reference folder and try again.');
    if (!card) return reply(res, 200, catalog, 'application/json');
    return sendFile(res, references, card.file, images[extname(card.file).toLowerCase()], 'Reference image not found.');
  }

  const url = path === '/' ? '/index.html' : path;
  if (!shell.has(url) && !/^\/assets\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(url)) return reply(res, 404, 'Not found.');
  if (!await isDirectory(dist)) return reply(res, 503, 'Run npm run build to create the app.');
  return sendFile(res, dist, url.slice(1), types[extname(url)], 'App file not found. Run npm run build.');
}

createServer((req, res) => {
  serve(req, res).catch(error => {
    if (res.destroyed) return;
    console.error('Could not serve the file:', error.code);
    if (res.headersSent) res.destroy();
    else reply(res, 500, 'Could not read the file.');
  });
}).listen(4174, '127.0.0.1', () => console.log('Still: http://127.0.0.1:4174/'));
