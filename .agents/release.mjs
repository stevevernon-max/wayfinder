// Run from the repository root. No packages, CI dispatch, staging or push.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFileSync, existsSync, readFileSync, writeFileSync, lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import * as build from './build.mjs';
import {watch} from './watch.mjs';

const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:8*1024*1024});
const files = [build.shell, build.worker].filter(Boolean);
const version = source => {
  const matches = [...source.matchAll(build.versionPattern)];
  assert.equal(matches.length, 1, 'Expected exactly one visible build label');
  return Number(matches[0][1]);
};
const read = path => readFileSync(path,'utf8');

export function verify(contents, expected = version(contents[0])) {
  assert.equal(version(contents[0]), expected, 'Different build on this copy');
  build.validate?.(contents[0], contents[1], expected);
  return expected;
}

export function prepare(paths, base, contents) {
  const current = verify(contents);
  if (!paths.some(build.affects)) return contents;
  const next = base + 1;
  assert.ok(current === base || current === next, 'Recheck concurrent version change');
  const output = build.update(contents[0], contents[1], current, next, paths);
  verify(output, next);
  return output;
}

async function run([action, arg, ...paths]) {
  if (action === 'check' || action === 'prepare') {
    for (const file of files) assert.ok(lstatSync(file).isFile(), 'Expected normal file ' + file);
    const contents = files.map(read);
    if (action === 'check') {
      console.log(build.app, 'consistent build', verify(contents));
      return;
    }
    // In a connector-only workspace pass the original number and exact reviewed paths.
    let base;
    if (arg === undefined) {
      base = version(git('show','HEAD:' + build.shell));
      paths = git('diff','--name-only','--no-renames','-z','HEAD','--').split('\0').filter(Boolean);
    } else {
      assert.ok(/^\d+$/.test(arg) && paths.length, 'Supply the original build and changed paths');
      base = Number(arg);
    }
    const output = prepare(paths, base, contents);
    files.forEach((path,i) => {
      if (contents[i] !== output[i]) writeFileSync(path, output[i]);
    });
    console.log(build.app, 'build', verify(output), 'affected files', paths.filter(build.affects));
    return;
  }

  const local = name => git('rev-parse','--git-path',name).trim();
  const log = local('release-times.jsonl');
  const timer = local('release-start.json');
  const sha = git('rev-parse','HEAD').trim();
  const record = data => {
    const row = {app:build.app,sha,at:new Date().toISOString(),...data};
    appendFileSync(log, JSON.stringify(row) + '\n',{mode:0o600});
    console.log(JSON.stringify(row));
  };
  if (action === 'start') {
    writeFileSync(timer, JSON.stringify({base:sha,ms:Date.now()}),{mode:0o600});
    return record({stage:'started'});
  }
  assert.ok(['watch','finish'].includes(action), 'Use start, prepare, check, watch or finish');
  const committed = files.map(path => git('show',sha + ':' + path));
  const n = verify(committed);
  const start = existsSync(timer) && JSON.parse(read(timer));
  const parents = git('show','-s','--format=%P',sha).trim().split(' ');
  const elapsed = () => start && parents.includes(start.base) ? Math.round((Date.now()-start.ms)/1000) : null;
  if (action === 'watch') {
    const commitMs = Number(git('show','-s','--format=%ct',sha)) * 1000;
    try {
      const result = await watch({sha,commitMs,n,verify,local,committed});
      record({stage:result.stage,build:n,...result,elapsedSeconds:elapsed(),device:'unverified'});
    } catch (error) {
      record({stage:'unverified',build:n,elapsedSeconds:elapsed()});
      throw error;
    }
  } else {
    assert.match(arg || '', /^(?:v?\d+|unverified|excluded)$/, 'Supply observed number, unverified or excluded');
    const observed = arg.replace(/^v/,'');
    const device = /^\d+$/.test(observed) ? (Number(observed) === n ? 'matched' : 'mismatch') : observed;
    record({stage:'finish',build:n,device,observed,elapsedSeconds:elapsed()});
    assert.notEqual(device,'mismatch','Check installed build before testing');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
