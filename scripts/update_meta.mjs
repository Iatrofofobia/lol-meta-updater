import fs from 'node:fs';

const GIST_ID = process.env.GIST_ID;
const GIST_TOKEN = process.env.GIST_TOKEN;
const WORKER_URL = process.env.WORKER_URL || 'https://meta.iatrofobia1.workers.dev/';
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || '';
const FORCE_UPDATE = process.env.FORCE_UPDATE === 'true';
const PATCH_FILE = '.last_patch';
const ROLES = ['TOP', 'JNG', 'MID', 'ADC', 'SUP'];

if (!GIST_ID || !GIST_TOKEN) {
  throw new Error('Mancano GIST_ID o GIST_TOKEN.');
}

const versionsRes = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
if (!versionsRes.ok) throw new Error(`Data Dragon HTTP ${versionsRes.status}`);
const latestPatch = (await versionsRes.json())[0];

const prevPatch = fs.existsSync(PATCH_FILE) ? fs.readFileSync(PATCH_FILE, 'utf8').trim() : '';
if (!FORCE_UPDATE && latestPatch === prevPatch) {
  console.log(`Nessuna nuova patch (${latestPatch}). Nessun aggiornamento Gist.`);
  process.exit(0);
}

const workerHeaders = { Accept: 'application/json', 'Cache-Control': 'no-store' };
if (BRIDGE_TOKEN) workerHeaders.Authorization = `Bearer ${BRIDGE_TOKEN}`;

const workerRes = await fetch(WORKER_URL, { headers: workerHeaders });
if (!workerRes.ok) {
  const errBody = await workerRes.text();
  throw new Error(`Worker HTTP ${workerRes.status}: ${errBody.slice(0, 2000)}`);
}
const workerMeta = await workerRes.json();
if (workerMeta.flexError) console.warn(`Flex non aggiornata: ${workerMeta.flexError}`);

const gistHeaders = {
  Authorization: `Bearer ${GIST_TOKEN}`,
  Accept: 'application/vnd.github+json'
};
const gistUrl = `https://api.github.com/gists/${GIST_ID}`;

const gistRes = await fetch(gistUrl, { headers: gistHeaders });
if (!gistRes.ok) throw new Error(`GitHub Gist GET HTTP ${gistRes.status}`);
const gistData = await gistRes.json();
const currentContent = JSON.parse(gistData.files['lol-meta.json'].content);

const clean = (list, max) =>
  [...new Set((Array.isArray(list) ? list : []).map((s) => String(s || '').trim()).filter(Boolean))].slice(0, max);

for (const role of ROLES) {
  const existing = currentContent[role] || {};
  const incoming = workerMeta[role] || {};

  const masterGm = clean(incoming.master_gm, 10);
  const metaList = clean(incoming.meta ?? incoming.master_gm, 15);
  const flex = clean(incoming.flex, 10);

  const allSet = new Set(clean(existing.all));
  for (const champ of [...metaList, ...flex]) allSet.add(champ);
  if (role === 'MID') allSet.add('Locke');

  currentContent[role] = {
    master_gm: masterGm,
    meta: metaList,
    flex: flex.length ? flex : clean(existing.flex, 10),
    all: [...allSet].sort((a, b) => a.localeCompare(b))
  };
}

const patchRes = await fetch(gistUrl, {
  method: 'PATCH',
  headers: { ...gistHeaders, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    files: { 'lol-meta.json': { content: JSON.stringify(currentContent, null, 2) } }
  })
});
if (!patchRes.ok) throw new Error(`GitHub Gist PATCH HTTP ${patchRes.status}`);

fs.writeFileSync(PATCH_FILE, `${latestPatch}\n`);
console.log(`Gist aggiornato alla patch ${latestPatch} dai dati del Worker.`);
