// Engineering Reliability 1.1 and Performance 1.1. Run at the checkout root.
// Never execute suggested tests or publish anything. Only guard queries origin.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFileSync, constants, existsSync, lstatSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';

const git = (...args) => execFileSync('git', args, {
  encoding:'utf8', maxBuffer:32*1024*1024, timeout:15000,
  env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'},stdio:['ignore','pipe','pipe']
}).trimEnd();
const paths = (...args) => git(...args).split('\0').filter(Boolean);
const rev = ref => git('rev-parse','--verify','--end-of-options',ref+'^{commit}');
const testFile = p => /(?:[.](?:test|spec)\.|(?:^|\/)test_)/.test(p);
const source = /\.(?:[cm]?[jt]sx?|html?|css|py)$/;
const omitted = /(?:^|\/)(?:vendor|dist|node_modules|generated)\/|\.min\./;
const stem = p => p.replace(source,'').replace(/\/(?:index)$/,'');
const local = name => git('rev-parse','--git-path',name);

export function impact(base='HEAD') {
  const parent = rev(base);
  const changed = paths('diff','--name-only','--no-renames','-z',parent,'--');
  const untracked = paths('ls-files','-o','--exclude-standard','-z');
  const keys = new Set(changed.concat(untracked).map(stem));
  const uses = new Map(), skipped = [];
  const files = paths('ls-files','-z').filter(p => source.test(p) && !omitted.test(p) && existsSync(p));
  for (const file of files) {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size>2*1024*1024) {skipped.push(file);continue}
    const code = readFileSync(file,'utf8');
    const edges = new Set();
    for (const [,ref] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*|(?:href|src)\s*=\s*|@import\s*)['"]([^'"?#\s]+)/g)) {
      if (ref.startsWith('.') || file.endsWith('.html') && !ref.includes(':'))
        edges.add(stem(posix.join(posix.dirname(file),ref.replace(/^\//,''))));
    }
    uses.set(file, edges);
  }
  const depends = (file, set) => [...uses.get(file)].some(ref => set.has(ref));
  const consumers = files.filter(f=>!keys.has(stem(f)) && !testFile(f) && depends(f,keys));
  const related = new Set([...keys,...consumers.map(stem)]);
  const suggestedTests = files.filter(f=>testFile(f) &&
    (related.has(stem(f)) || related.has(stem(f).replace(/\.(test|spec)$/,'').replace(/(^|\/)test_/,'$1')) || depends(f,related)));
  const combined = changed.concat(untracked);
  const areas = {
    nativeConfig:/^(app\.json|app\.config\.|package(?:-lock)?\.json|eas\.json|ios\/|android\/)/,
    worker:/^(cloud|functions|supabase)\/|\/worker\/|(?:^|\/)sw\.js$/,
    delivery:/forecast-(?:connection|endpoint|session|edge-cache)|weather-cache|worker-forecast|startup|offline-plan/i,
    assets:/\.(css|html?|svg|png|woff2?)$/,
    tooling:/^\.agents\//
  };
  return {parent,changed,untracked,consumers,suggestedTests,skipped,
    review:Object.keys(areas).filter(key=>combined.some(f=>areas[key].test(f))),
    limits:'Static direct imports and markup only. Inspect dynamic, global, native, generated and other cross-boundary uses manually. Stage new files to analyse their imports.'};
}

// Bind the review to a specific staged tree without writing Git objects.
const fingerprint = entries => createHash('sha256').update(entries).digest('hex');
export function review() {
  assert(!git('ls-files','-u'), 'Resolve merge conflicts first');
  assert(!git('diff','--name-only','--'), 'Review unstaged changes before freezing the staged batch');
  const parent = rev('HEAD');
  const staged = paths('diff','--cached','--name-only','--no-renames','-z',parent,'--');
  assert(staged.length, 'No staged batch');
  const index = paths('ls-files','--stage','-z').map(row=>row.replace(/ 0\t/,'\t'));
  return {parent,staged,tree:fingerprint(index.join('\0'))};
}

export function guard(snapshot) {
  const head = rev('HEAD');
  assert.equal(git('show','-s','--format=%P',head),snapshot.parent,'Reviewed parent changed');
  const entries = paths('ls-tree','-rz',head).map(row=>row.replace(/^([0-7]+) (blob|commit) /,'$1 '));
  assert.equal(fingerprint(entries.join('\0')),snapshot.tree,'Committed tree differs from staged review');
  assert(!git('status','--porcelain','--untracked-files=no'),'Tracked files changed after review');
  const main = git('ls-remote','--exit-code','origin','refs/heads/main').split(/\s/)[0];
  assert.equal(main,snapshot.parent,'Remote main changed. Reconcile before release');
  assert.equal(rev('HEAD'),head,'Local HEAD moved during guard');
  return {head,main,reviewedTree:true};
}

const positive = n => Number.isFinite(n) && n>0;
const identifier = v => typeof v==='string' && /^[a-zA-Z0-9._-]{1,80}$/.test(v) &&
  !/^(?:null|none|unknown|unverified|excluded|pending|undefined)$/i.test(v);
const same = (observed, expected) => !identifier(observed) || !identifier(expected) ?
  'unverified' : observed===expected ? 'matched' : 'mismatch';
const median = xs => xs.slice().sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const delta = (before,after) => Math.round((after/before-1)*1000)/10;

export function evaluate(input, head, history=[]) {
  const {scenario,sha,scope,device,build,worker,checkId}=input;
  assert(identifier(scenario) && identifier(device), 'Supply anonymised scenario and device IDs');
  assert(typeof sha==='string' && /^[0-9a-f]{40,64}$/.test(sha) && sha.length===head.length,'Supply full intended SHA');
  const stages = {
    local:same(head,sha),main:same(input.main,sha),published:same(input.published,sha),
    mac:same(input.mac,sha),installed:same(input.installed,build),worker:same(input.observedWorker,worker)
  };
  const checks = {};
  const fields = ['weakNetwork','offline','stale','interrupted','recovery','responsive',
    'correctness','integrity','accessibility','privacy','regression'];
  for (const key of fields) {
    const state=input.checks?.[key];
    checks[key]=['pass','fail'].includes(state)?state:'unverified';
  }
  const valid = ['startup',...fields,...Object.keys(stages)];
  assert(Array.isArray(scope) && scope.length && scope.every(k=>valid.includes(k)), 'Declare affected checks');
  const selected = new Set(['local',...scope]);
  if (selected.has('startup')) {selected.add('installed');selected.add('responsive')}
  const status = {...stages,...checks};
  const samples = input.productionUsefulSeconds;
  assert(samples===undefined || selected.has('startup'),'Add startup to scope when using launch samples');
  const expected = Array.isArray(samples) && samples.length===5 && samples.every(positive);
  const useSamples = selected.has('startup') && input.runtime==='production' && expected;
  const startup = useSamples ? {
    seconds:samples, underTwo:samples.filter(x=>x<2).length, medianSeconds:median(samples), worstSeconds:Math.max(...samples)
  } : null;
  status.startup = startup ? startup.underTwo===5?'pass':'fail' : 'unverified';
  const gaps = [...selected].filter(k=>status[k]==='unverified');
  if (!identifier(checkId)) gaps.push('checkId');
  const failed = Object.keys(status).filter(k=>status[k]==='mismatch'||status[k]==='fail');
  const comparable = history.filter(r=>r.scenario===scenario && r.device===device && r.runtime===input.runtime);
  const previous = comparable.slice().reverse().find(r=>r.sha!==sha && r.startup && r.status.local==='matched' && r.status.installed==='matched' && r.checkId);
  const trend = startup && previous ? {
    previousSha:previous.sha,medianChangePct:delta(previous.startup.medianSeconds,startup.medianSeconds),
    worstChangePct:delta(previous.startup.worstSeconds,startup.worstSeconds)
  } : null;
  const regressions = [], resolved = [];
  for (const key of selected) {
    const last=comparable.slice().reverse().find(r=>r.scope.includes(key) && r.checkId && r.status.local==='matched' && ['pass','fail'].includes(r.status[key]));
    if (last?.status[key]==='pass' && status[key]==='fail') regressions.push(key);
    if (last?.status[key]==='fail' && status[key]==='pass') resolved.push(key);
  }
  const timings={};
  for (const key of ['providerMs','interactionMs','endToEndMs'])
    if (positive(input[key])) timings[key]=input[key];
  assert(['production','expo','fixture','source'].includes(input.runtime),'Identify runtime');
  if (checkId!==undefined) assert(identifier(checkId),'Expected an anonymous evidence ID');
  const evidence = {};
  for (const key of ['build','installed','main','mac','published','worker','observedWorker'])
    if (identifier(input[key])) evidence[key]=input[key];
  return {at:new Date().toISOString(),sha,head,scenario,device,runtime:input.runtime,checkId,evidence,scope:[...selected],
    status,failed,gaps,startup,timings,trend,regressions,resolved,
    outcome:failed.length?'failed':gaps.length?'unverified':'scoped-checks-passed'};
}

function record(input) {
  const log=local('engineering-1.1.jsonl');
  const history=[];
  if (existsSync(log)) {
    const st=lstatSync(log);
    assert(st.isFile() && (st.mode & 0o077)===0,'History must be a private regular file');
    for(const line of readFileSync(log,'utf8').split('\n')) if(line)history.push(JSON.parse(line));
  }
  const row=evaluate(input,rev('HEAD'),history);
  appendFileSync(log,JSON.stringify(row)+'\n',{mode:0o600,flag:constants.O_WRONLY|constants.O_NOFOLLOW|constants.O_CREAT|constants.O_APPEND});
  return row;
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  try {
    assert(!git('rev-parse','--show-prefix'),'Run at the repository root');
    const [command,base]=process.argv.slice(2);
    const stdin=()=>JSON.parse(readFileSync(0,'utf8'));
    const actions={impact:()=>impact(base),review,guard:()=>guard(stdin()),record:()=>record(stdin())};
    assert(Object.hasOwn(actions,command),'Use impact [base], review, guard or record');
    const result=actions[command]();
    console.log(JSON.stringify(result,null,2));
    if (result.outcome==='failed') process.exitCode=1;
    if (result.outcome==='unverified') process.exitCode=2;
  } catch(error) {
    console.error(error.code==='ERR_ASSERTION' ? error.message : 'Unable to verify. Check inputs, Git state, access and history.');
    process.exitCode=2;
  }
}
