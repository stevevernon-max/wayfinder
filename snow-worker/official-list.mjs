// Gate positions from Traffic Scotland’s public map, keyed by its details page IDs.
const positions={
  32:[56.680283,-5.094964],
  34:[56.465545,-4.723145],
  35:[55.824509,-2.86714],
  36:[55.773271,-2.792418],
  37:[56.811971,-3.457272],
  38:[57.001774,-3.393437],
  39:[57.164837,-3.229121],
  40:[57.21908,-3.266515],
  41:[58.133524,-3.636551],
  42:[57.060115,-4.088637],
  43:[56.906523,-4.237364],
  44:[56.755318,-3.800446],
  46:[57.008042,-4.263264],
  47:[57.802753,-5.0563],
  48:[57.695085,-4.789068],
  52:[57.403476,-2.651855],
  53:[56.514497,-4.76838],
  54:[56.939181,-4.239245],
  55:[58.179416,-3.508832],
};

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
