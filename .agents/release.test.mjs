import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepare,verify} from './release.mjs';
import {watch} from './watch.mjs';
import * as build from './build.mjs';

const source = [build.shell,build.worker].filter(Boolean).map(path => readFileSync(path,'utf8'));
const n = verify(source);
const sha = 'a'.repeat(40);
const noop = async () => {};

test('one increment per batch, no documentation bump, rejects stale baselines', () => {
  assert.deepEqual(prepare(['AGENTS.md'],n,source),source);
  const updated = prepare([build.shell],n,source);
  assert.equal(verify(updated),n+1);
  assert.deepEqual(prepare([build.shell],n,updated),updated);
  assert.throws(() => prepare([build.shell],n+2,source));
  assert.throws(() => verify(source,n+1));
});

test('stale worker or mixed deployment fails verification', () => {
  const [next] = prepare([build.shell],n,source);
  assert.throws(() => verify([next,source[1]],n+1));
});

test('watch waits for the correct SHA, rechecks stale HTML and never reports failed runs as live', async () => {
  const options = {sha,commitMs:10000,n,verify};
  const time = new Date(32000).toISOString();
  const response = (head_sha,conclusion) => ({workflow_runs:[{name:'pages build and deployment',head_sha,conclusion,updated_at:time}]});
  let calls=0, reads=0;
  const get = async (url,api) => {
    if (api) {
      assert.ok(url.endsWith(build.statusPath(sha)));
      return response(++calls === 1 ? 'old' : sha,'success');
    }
    if (url === build.site) return ++reads === 1 ? 'previous' : source[0];
    assert.equal(url, build.site + 'sw.js');
    return source[1];
  };
  const result = await watch(options,get,noop);
  assert.equal(result.stage,'live');
  assert.equal(result.commitToDeploySeconds,22);
  assert.equal(calls,2);
  assert.equal(reads,2);
  await assert.rejects(watch(options,async () => response(sha,'failure'),noop),/failure/);
  await assert.rejects(watch(options,async () => response(sha,null),noop),/No confirmed/);
  await assert.rejects(watch(options,async (_,api) => api ? response(sha,'success') : 'stale',noop),/unverified/);
});

test('shell and cached files stay together, preserving separate map config', () => {
  const [html,sw] = prepare(['styles.css'],n,source);
  const cfg = source[0].match(/tomtom-config\.js\?v=\d+/)[0];
  for (const text of [html,sw]) {
    assert.ok(text.includes(cfg));
    assert.ok(text.includes('styles.css?v=' + (n+1)));
  }
  assert.throws(() => verify([html,sw.replace('app.js?v=', 'app.js?old=')]));
});
