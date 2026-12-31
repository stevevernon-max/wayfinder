import positions from './gate-positions.js';

export function readList(html){
  const items=html.split(/<div\s+class=["']item["']\s*>/i).slice(1);
  const results=[];
  for(const item of items){
    const sid=item.match(/sid=(\d+)(?:&amp;|&)type=snowgates/i)?.[1];
    if(!sid)continue;
    const [lat,lng]=positions[sid]||[];
    const fields={};
    for(const [,key,value] of item.matchAll(/<span\s+class=["']label["']>\s*(Status|Route|Location):\s*<\/span>([^<]*)<\/p>/gi)){
      fields[key.toLowerCase()]=value.trim().replaceAll('&amp;','&');
    }
    results.push({sid,lat,lng,route:fields.route,realWorldLocation:fields.location,currentStatus:fields.status});
  }
  return {status:'ok',results};
}
