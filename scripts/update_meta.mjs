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
const versions = await versionsRes.json();
const latestPatch = versions[0];

const prevPatch = fs.existsSync(PATCH_FILE) ? fs.readFileSync(PATCH_FILE, 'utf8').trim() : '';
if (!FORCE_UPDATE && latestPatch === prevPatch) {
  console.log(`Nessuna nuova patch (${latestPatch}). Nessun aggiornamento Gist.`);
  process.exit(0);
}

const workerHeaders = {
  Accept: 'application/json',
  'Cache-Control': 'no-store'
};
if (BRIDGE_TOKEN) {
  workerHeaders.Authorization = `Bearer ${BRIDGE_TOKEN}`;
}

const workerRes = await fetch(WORKER_URL, { headers: workerHeaders });
if (!workerRes.ok) {
  const errBody = await workerRes.text();
  throw new Error(`Worker HTTP ${workerRes.status}: ${errBody.slice(0, 200)}`);
}
const workerMeta = await workerRes.json();

const gistRes = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
  headers: {
    Authorization: `Bearer ${GIST_TOKEN}`,
    Accept: 'application/vnd.github+json'
  }
});
if (!gistRes.ok) throw new Error(`GitHub Gist GET HTTP ${gistRes.status}`);
const gistData = await gistRes.json();

const currentContent = JSON.parse(gistData.files['lol-meta.json'].content);

for (const role of ROLES) {
  const existing = currentContent[role] || {};
  const incoming = workerMeta[role] || {};

  const incomingMasterGm = Array.isArray(incoming.master_gm) ? incoming.master_gm : [];
  const incomingMeta = Array.isArray(incoming.meta) ? incoming.meta : incomingMasterGm;

  const masterGm = [...new Set(incomingMasterGm.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, 10);
  const metaList = [...new Set(incomingMeta.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, 15);

  const allSet = new Set(
    (Array.isArray(existing.all) ? existing.all : [])
      .map((s) => String(s || '').trim())
      .filter(Boolean)
  );
  for (const champ of metaList) allSet.add(champ);
  if (role === 'MID') allSet.add('Locke');

  currentContent[role] = {
    master_gm: masterGm,
    meta: metaList,
    all: [...allSet].sort((a, b) => a.localeCompare(b))
  };
}

const patchRes = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
  method: 'PATCH',
  headers: {
    Authorization: `Bearer ${GIST_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    files: {
      'lol-meta.json': {
        content: JSON.stringify(currentContent, null, 2)
      }
    }
  })
});
if (!patchRes.ok) throw new Error(`GitHub Gist PATCH HTTP ${patchRes.status}`);

fs.writeFileSync(PATCH_FILE, `${latestPatch}\n`);
console.log(`Gist aggiornato alla patch ${latestPatch} dai dati del Worker.`);
