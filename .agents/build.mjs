import assert from 'node:assert/strict';

export const app = 'wayfinder';
export const site = 'https://stevevernon-max.github.io/wayfinder/';
export const shell = 'index.html';
export const worker = 'sw.js';
export const versionPattern = /id="build-version">v(\d+)</g;
const scripts = ['styles.css','journey-engine.js','snow-worker/gate-positions.js','snow-gates.js','app.js'];
const config = 'tomtom-config.js';
export const affects = path => [shell,worker,...scripts,config,'manifest.webmanifest'].includes(path) ||
  /^(?:highland-road|road-mark|apple-touch-icon).*\.png$/.test(path);

export function statusPath(sha) { return 'actions/runs?head_sha=' + sha + '&per_page=20'; }
export function deployment(data, sha) {
  const runs = data.workflow_runs.filter(r => r.head_sha === sha && r.name === 'pages build and deployment');
  const latest = runs.sort((a,b) => b.id - a.id)[0];
  return latest && {result: latest.conclusion, at: latest.updated_at};
}

export function validate(html, sw, n) {
  assert.equal(sw.split("'wayfinder-shell-v" + n + "'").length, 2, 'Cache version mismatch');
  for (const path of [...scripts, config]) {
    const prefix = path + '?v=';
    assert.equal(html.split(prefix).length, 2, 'Check HTML entry for ' + path);
    assert.equal(sw.split(prefix).length, 2, 'Check cache entry for ' + path);
    const tag = html.split(prefix)[1].split('"')[0];
    assert.match(tag, /^\d+$/);
    if (path !== config) assert.equal(tag, String(n), 'Script version mismatch for ' + path);
    assert.ok(sw.includes("'./" + prefix + tag + "'"), 'Cache mismatch for ' + path);
  }
}

export function update(html, sw, current, next, paths) {
  validate(html, sw, current);
  html = html.replace(versionPattern, 'id="build-version">v' + next + '<');
  sw = sw.replace('wayfinder-shell-v' + current, 'wayfinder-shell-v' + next);
  for (const path of paths.includes(config) ? [...scripts,config] : scripts) {
    const prefix = path + '?v=';
    const old = prefix + html.split(prefix)[1].split('"')[0];
    html = html.replace(old, prefix + next);
    sw = sw.replace(old, prefix + next);
  }
  return [html, sw];
}
