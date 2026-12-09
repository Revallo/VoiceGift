// A tiny static server for the video studio: /assets/* = the app's own files (public/assets), everything else = this folder.
//   node videopromosi/studio/server.mjs   → http://localhost:4600
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const pub = join(here, '..', '..', 'public');
const PORT = Number(process.env.STUDIO_PORT || 4600);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const base = path.startsWith('/assets/') ? pub : here;
  const file = normalize(join(base, path === '/' ? '/compose.html' : path));
  if (!file.startsWith(normalize(base))) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(PORT, () => console.log(`studio on http://localhost:${PORT}`));
