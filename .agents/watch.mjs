import {setTimeout as wait} from 'node:timers/promises';
import {app,site,deployment,statusPath} from './build.mjs';

async function load(url, api = false) {
  const headers = {Accept:api ? 'application/vnd.github+json' : '*/*'};
  if (api && process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const res = await fetch(url, {headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if (!res.ok) throw Error((api ? 'GitHub' : 'Live site') + ' returned ' + res.status);
  return api ? res.json() : res.text();
}

// Read only the target commit. Never send GitHub credentials to the public site.
export async function watch({sha,commitMs,n,verify}, get=load, delay=wait) {
  const url = 'https://api.github.com/repos/stevevernon-max/' + app + '/' + statusPath(sha);
  let done;
  for (const pause of [0,10000,10000,10000,15000,20000,25000]) {
    if (pause) await delay(pause);
    const run = deployment(await get(url,true),sha);
    if (!run?.result) continue;
    if (run.result !== 'success') throw Error('Deployment ended with ' + run.result);
    done = Date.parse(run.at);
    break;
  }
  if (!Number.isFinite(done)) throw Error('No confirmed deployment for this commit yet');
  const seconds = done >= commitMs ? Math.round((done-commitMs)/1000) : null;
  console.log('Provider success',sha,'commit to deployment seconds',seconds);
  for (const pause of [0,5000,10000,15000]) {
    if (pause) await delay(pause);
    const live = await Promise.all([get(site),get(site + 'sw.js')]);
    try {
      verify(live,n);
      return {stage:'live',commitToDeploySeconds:seconds,providerCompleted:new Date(done).toISOString()};
    } catch (err) {
      if (pause === 15000) throw Error('Provider succeeded but live version is unverified: ' + err.message);
    }
  }
}
