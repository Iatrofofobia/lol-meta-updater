import fs from 'node:fs';

const GIST_ID = process.env.GIST_ID;
const GIST_TOKEN = process.env.GIST_TOKEN;
const PATCH_FILE = '.last_patch';

if (!GIST_ID || !GIST_TOKEN) {
  throw new Error('Mancano GIST_ID o GIST_TOKEN.');
}

const versionsRes = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
if (!versionsRes.ok) throw new Error(`Data Dragon HTTP ${versionsRes.status}`);
const versions = await versionsRes.json();
const latestPatch = versions[0];

const prevPatch = fs.existsSync(PATCH_FILE) ? fs.readFileSync(PATCH_FILE, 'utf8').trim() : '';
if (latestPatch === prevPatch) {
  console.log(`Nessuna nuova patch (${latestPatch}). Nessun aggiornamento Gist.`);
  process.exit(0);
}

const gistRes = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
  headers: {
    Authorization: `Bearer ${GIST_TOKEN}`,
    Accept: 'application/vnd.github+json'
  }
});
if (!gistRes.ok) throw new Error(`GitHub Gist GET HTTP ${gistRes.status}`);
const gistData = await gistRes.json();

const currentContent = JSON.parse(gistData.files['lol-meta.json'].content);

const roles = ['TOP', 'JNG', 'MID', 'ADC', 'SUP'];
for (const role of roles) {
  const entry = currentContent[role] || {};
  const baseList = Array.isArray(entry.master_gm) && entry.master_gm.length
    ? entry.master_gm
    : (entry.meta || []);

  entry.master_gm = [...new Set(baseList)].slice(0, 10);

  const allSet = new Set(Array.isArray(entry.all) ? entry.all : []);
  if (role === 'MID') allSet.add('Locke');
  entry.all = [...allSet];
  currentContent[role] = entry;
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
console.log(`Gist aggiornato alla patch ${latestPatch}.`);
