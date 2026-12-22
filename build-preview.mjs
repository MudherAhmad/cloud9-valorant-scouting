import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { argv } from 'node:process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('./', import.meta.url);
const target = argv[2] ? pathToFileURL(resolve(argv[2]) + '/') : new URL('.local/public-preview/', root);
const assetNames = ['coach.css', 'stats.js', 'coach.js', 'workspace.js', 'evidence-model.js', 'evidence-finder.js',
  'review-evidence.js', 'reviewer-check.js', 'LICENSE'];
const source = await readFile(new URL('coach.html', root), 'utf8');
const index = source.replace(/^\s*<script defer src="historical-bootstrap\.js"><\/script>\r?\n/m, '')
  .replace('<title>VALORANT Scouting · Coach Review</title>', '<title>Scouting Workspace · Interactive Preview</title>')
  .replace('<body>', '<body data-workspace="public-preview">');
if (index.includes('historical-bootstrap')) throw new Error('Public preview references the private fallback');
const reviewer = (await readFile(new URL('reviewer-check.html', root), 'utf8'))
  .replace('<body>', '<body data-workspace="public-preview">');
await mkdir(target, { recursive: true });
await Promise.all(assetNames.map(name => copyFile(new URL(name, root), new URL(name, target))));
await writeFile(new URL('index.html', target), index);
await writeFile(new URL('reviewer-check.html', target), reviewer);
console.log(`Public preview prepared with ${assetNames.length + 2} allowlisted files and a synthetic reviewer check.`);
