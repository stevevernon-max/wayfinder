// The same public JSON used by Traffic Scotland's snow gate map. No trip data is sent.
import {pathToFileURL} from 'node:url';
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

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const res=await fetch(endpoint,{signal:AbortSignal.timeout(15000),cache:'no-store'});
  if(!res.ok)throw Error('Traffic Scotland HTTP '+res.status);
  const checkedAt=Date.now();
  const responseTime=Date.parse(res.headers.get('date'));
  if(responseTime<checkedAt-5*60000 || Number(res.headers.get('age'))>300)throw Error('Outdated response');
  console.log(JSON.stringify(snapshot(await res.json(),checkedAt)));
}
