import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';
import { argv } from 'node:process';

const port = Number(argv[2] ?? 4177);
const mobileAddress = argv[3] === '--mobile' ? argv[4] : undefined;
if (argv.length > 3 && (!mobileAddress || !isIPv4(mobileAddress) ||
  !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(mobileAddress))) {
  throw new Error('Mobile preview requires a private IPv4 address: node coach-server.mjs 4179 --mobile 192.168.x.x');
}
const host = mobileAddress ?? '127.0.0.1';
const pairingKey = mobileAddress ? randomBytes(18).toString('base64url') : null;
const pairingCookie = 'scouting_pair';
const paths = new Map([
  ['/', ['coach.html', 'text/html;charset=utf-8']],
  ['/coach.css', ['coach.css', 'text/css;charset=utf-8']],
  ['/coach.js', ['coach.js', 'text/javascript;charset=utf-8']],
  ['/workspace.js', ['workspace.js', 'text/javascript;charset=utf-8']],
  ['/stats.js', ['stats.js', 'text/javascript;charset=utf-8']],
  ['/historical-bootstrap.js', ['historical-bootstrap.js', 'text/javascript;charset=utf-8']],
  ['/haven-layout.png', ['.local/haven-layout.png', 'image/png']],
  ['/evidence-model.js', ['evidence-model.js', 'text/javascript;charset=utf-8']],
  ['/evidence-finder.js', ['evidence-finder.js', 'text/javascript;charset=utf-8']],
  ['/reviewer-check', ['reviewer-check.html', 'text/html;charset=utf-8']],
  ['/reviewer-check.js', ['reviewer-check.js', 'text/javascript;charset=utf-8']],
  ['/review-evidence.js', ['review-evidence.js', 'text/javascript;charset=utf-8']],
  ['/workspace-data', ['.local/coach-workspace.json', 'application/json;charset=utf-8']]
]);
const server = createServer(async (req, res) => {
  const actualPort = server.address().port;
  const allowedHosts = mobileAddress ? [`${host}:${actualPort}`] : [`127.0.0.1:${actualPort}`, `localhost:${actualPort}`];
  if (req.method !== 'GET' || !allowedHosts.includes(req.headers.host)) {
    res.writeHead(404).end();
    return;
  }
  if (pairingKey) {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === `/pair/${pairingKey}`) {
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': `${pairingCookie}=${pairingKey}; HttpOnly; SameSite=Lax; Path=/`
      }).end();
      return;
    }
    if (!req.headers.cookie?.split(';').some(cookie => cookie.trim() === `${pairingCookie}=${pairingKey}`)) {
      res.writeHead(403, { 'Content-Type': 'text/plain;charset=utf-8' }).end('Open the private pairing link to view the workspace.');
      return;
    }
  }
  const [pathname] = req.url.split('?', 1);
  const file = paths.get(pathname);
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(file[0], import.meta.url));
    res.writeHead(200, {
      'Content-Type': file[1], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    }).end(body);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
server.listen(port, host, () => {
  const address = `http://${host}:${server.address().port}`;
  console.log(pairingKey ? `Mobile pairing link: ${address}/pair/${pairingKey}` : `Coach workspace: ${address}/`);
});
