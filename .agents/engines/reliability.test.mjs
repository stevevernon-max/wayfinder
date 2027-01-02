import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluate} from './reliability.mjs';

const sha='a'.repeat(40), next='b'.repeat(40);
const row={sha,scenario:'today-drone',device:'phone1',runtime:'production',scope:['startup','offline'],
  checkId:'example',productionUsefulSeconds:[1.2,1.3,1.4,1.5,1.6],build:'71',installed:'71',
  checks:{offline:'pass',responsive:'pass'}};

test('five real starts and responsive controls are required for this scope only',()=>{
  const sample=patch=>evaluate({...row,...patch},sha);
  assert.equal(sample({}).outcome,'scoped-checks-passed');
  for(const patch of [{runtime:'expo'},{device:'phone2',runtime:'fixture'},{productionUsefulSeconds:[1]},
      {productionUsefulSeconds:[1,2,3,4,0]},{checks:{offline:'pass'}},{checkId:undefined},{installed:'unknown'}])
    assert.equal(sample(patch).outcome,'unverified');
  assert.equal(sample({productionUsefulSeconds:[1,1,1,1,2]}).outcome,'failed');
  assert.equal(sample({productionUsefulSeconds:[3,3,3,3,3]}).startup.underTwo,0);
  assert.equal(sample({checks:{responsive:'fail',offline:'pass'}}).outcome,'failed');
});
test('independent evidence and network recovery, no inferred release',()=>{
  const scope=['main','published','mac','installed','worker','weakNetwork','offline','stale','interrupted','recovery'];
  const state=evaluate({...row,scope,productionUsefulSeconds:undefined,main:sha,published:next,worker:'map-v8',observedWorker:'map-v7'},sha);
  assert.equal(state.status.main,'matched');
  assert.deepEqual(state.failed,['published','worker']);
  assert.deepEqual(state.gaps,['mac','weakNetwork','stale','interrupted','recovery']);
  assert.equal(evaluate(row,next).status.local,'mismatch');
  assert.throws(()=>evaluate({...row,scope:['bogus']},sha));
});
test('regressions, resolution and relative timings require comparable runs',()=>{
  const previous=evaluate(row,sha);
  const slower={...row,sha:next,productionUsefulSeconds:[2,2,2.1,2,3],checks:{responsive:'pass',offline:'fail'}};
  const result=evaluate(slower,next,[previous]);
  assert.deepEqual(result.regressions,['startup','offline']);
  assert.equal(result.trend.medianChangePct,42.9);
  assert.equal(evaluate({...slower,device:'other'},next,[previous]).trend,null);
  assert.deepEqual(evaluate(row,sha,[previous,result]).resolved,['startup','offline']);
});
test('targeted impact, concurrent edits, remote changes and private evidence log',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'engineering-11-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const script=fileURLToPath(new URL('./reliability.mjs',import.meta.url));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const cli=(action,input,expected=0)=>{
    const r=spawnSync(process.execPath,[script,action],{cwd,input:JSON.stringify(input),encoding:'utf8'});
    assert.equal(r.status,expected,r.stderr);
    return r.stdout && JSON.parse(r.stdout);
  };
  git('init','-q','-b','main');
  git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');
  git('config','commit.gpgsign','false');git('config','core.hooksPath','/dev/null');
  git('remote','add','origin',cwd);
  const write=(f,content)=>writeFileSync(join(cwd,f),content);
  write('base.ts','export const n=1');write('view.ts',"export {n} from './base'");
  write('view.test.ts',"import './view.ts'");write('other.test.ts','');
  git('add','.');git('commit','-qm','fixture');git('checkout','-qb','candidate');
  write('base.ts','export const n=2');write('app.json','{}');
  const impact=cli('impact');assert.deepEqual(impact.consumers,['view.ts']);
  assert.deepEqual(impact.suggestedTests,['view.test.ts']);assert.deepEqual(impact.review,['nativeConfig']);
  git('add','.');const frozen=cli('review');git('commit','-qm','candidate');
  assert.ok(cli('guard',frozen).reviewedTree);
  cli('guard',{...frozen,tree:'changed'},2);
  write('view.ts','changed');cli('guard',frozen,2);
  write('view.ts',"export {n} from './base'");
  git('update-ref','refs/heads/main',git('rev-parse','HEAD')); cli('guard',frozen,2);
  cli('record',{...row,sha:git('rev-parse','HEAD'),unexpected:'private'});
  const log=join(cwd,'.git','engineering-1.1.jsonl');
  assert.equal(statSync(log).mode & 0o077,0);
  assert(!readFileSync(log,'utf8').includes('private'));
});
