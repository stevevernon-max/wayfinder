// The same public JSON used by Traffic Scotland's snow gate map. No trip data is sent.
import {readList} from './official-list.mjs';
const list='https://www.traffic.gov.scot/traffic-information/snowgates';
const endpoint='https://www.traffic.gov.scot/tsis/snowgates';
const expected=[32,34,35,36,37,38,39,40,41,42,43,44,46,47,48,52,53,54,55];

export function snapshot(payload,checkedAt=Date.now()){
  if(payload?.status!=='ok' || !Array.isArray(payload.results) || !payload.results.length){
    throw Error('Traffic Scotland returned no snow gate list');
  }
  const ids=new Set(), alerts=[];
  let complete=true;
  for(const gate of payload.results){
    const id=Number(gate?.sid);
    let road=gate?.route?.trim();
    const name=gate?.realWorldLocation?.trim();
    const status=gate?.currentStatus?.trim();
    const latitude=Number(gate?.lat), longitude=Number(gate?.lng);
    if(!Number.isInteger(id) || !/^[AB]\d{1,4}$/.test(road) || !name || !status ||
       !(latitude>54 && latitude<61 && longitude>-9 && longitude<0)){
      complete=false;
      continue;
    }
    if(ids.has(id))complete=false;
    ids.add(id);
    if(/^open$/i.test(status))continue;
    // The map labels these two A889 gates A899. Keep their official location names.
    if(road==='A899' && [46,54].includes(id))road='A889';
    alerts.push({road,name,status,latitude,longitude});
  }
  return {checkedAt,complete:complete && expected.every(id=>ids.has(id)),alerts};
}

const origin='https://stevevernon-max.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'};

export async function serve(request,ctx,cache,load=(url,options)=>fetch(url,options)){
  const url=new URL(request.url);
  if(url.pathname!=='/gates.json' || url.search)return new Response(null,{status:404});
  if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
  const from=request.headers.get('Origin');
  if(from && from!==origin)return new Response(null,{status:403});
  // One shared result per edge for up to one minute, never cached by the browser.
  const key=new Request(url.origin+'/gates.json');
  try{
    const hit=await cache.match(key);
    if(hit){
      const value=await hit.json();
      const age=Date.now()-value.checkedAt;
      if(age>=0 && age<60000 && value.complete)return Response.json(value,{headers});
    }
  }catch{ /* A cache error should not prevent a live check. */ }
  const failures=[];
  for(const source of [list,endpoint]){
    try{
      const res=await load(source,{redirect:'manual',
        headers:{Accept:source===list?'text/html':'application/json',
          'User-Agent':'Wayfinder/1.0 (+https://stevevernon-max.github.io/wayfinder/)'},
        signal:AbortSignal.timeout(3500)});
      if(!res.ok){failures.push(res.status);continue;}
      const now=Date.now(),sourceTime=Date.parse(res.headers.get('date'));
      if(sourceTime<now-120000 || Number(res.headers.get('age'))>120){failures.push('old');continue;}
      const payload=source===list?readList(await res.text()):await res.json();
      const result=snapshot(payload,now);
      if(result.complete){
        const entry=Response.json(result,{headers:{'Cache-Control':'public, max-age=60'}});
        ctx.waitUntil(cache.put(key,entry).catch(()=>{}));
      }
      return Response.json(result,{headers});
    }catch(error){failures.push(error.name);}
  }
  return Response.json({error:'gate_lookup_failed',failures},{status:503,headers});
}

export default {
  fetch(request,env,ctx){return serve(request,ctx,caches.default);}
};
