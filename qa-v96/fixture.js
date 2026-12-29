// Preview-only fabricated route and precise GPS for visual layout verification.
const mode=new URLSearchParams(location.search).get('mode')||'empty';
const now=Date.now(), format=t=>new Date(t).toTimeString().slice(0,5);
if(mode==='empty'){localStorage.removeItem('wayfinder.qa-v96.v1');Object.defineProperty(navigator,'geolocation',{value:{watchPosition(cb,err){err?.({code:2});return 1},getCurrentPosition(cb,err){err?.({code:2})},clearWatch(){}}});}
else{
  const names=['Fort William','Glenfinnan','Mallaig'],signature=JSON.stringify(names);
  const coords=['56.819,-5.106','56.872,-5.442','57.005,-5.83'],points=coords.map(value=>{const [latitude,longitude]=value.split(',').map(Number);return {latitude,longitude}});
  const target=now+100*60000;
  const tracking={version:2,signature,leftAt:now-28*60000,targetArrival:target,origin:coords[0],liveLeg:0};
  if(mode==='parked')tracking.manualStop={signature,index:0,arrivedAt:now-10*60000,parkedAt:{latitude:56.872,longitude:-5.442},automatic:true};
  const state={start:names[0],destination:names[2],arrive:format(target),stops:[{name:names[1],drive:40,stay:25}],destinationDrive:45,homeAddress:'',provider:'tomtom',morrisonsLookupVersion:1,liveLocation:mode!=='planned',
    cachedRoute:{signature,coords,paths:[[points[0],points[1]],[points[1],points[2]]],delays:[0,0],reasons:['',''],checkedAt:now-2*60000,forecastReliable:true,distanceMetres:65000},
    plannedTarget:{signature:JSON.stringify([names,format(target)]),timestamp:target},journeyTracking:mode==='planned'?{version:2,signature,leftAt:null}:tracking};
  localStorage.setItem('wayfinder.qa-v96.v1',JSON.stringify(state));
  const fix={timestamp:Date.now(),coords:mode==='parked'?{latitude:56.8725,longitude:-5.441,accuracy:5,speed:0}:{latitude:(points[0].latitude+points[1].latitude)/2,longitude:(points[0].longitude+points[1].longitude)/2,accuracy:5,speed:8}};
  Object.defineProperty(navigator,'geolocation',{value:{watchPosition(cb){setTimeout(()=>cb(fix),30);return setInterval(()=>cb({...fix,timestamp:Date.now()}),3000)},getCurrentPosition(cb){setTimeout(()=>cb({...fix,timestamp:Date.now()}),30)},clearWatch(id){clearInterval(id)}}});
}
window.fetch=async()=>new Response('{}',{status:503});
window.WAYFINDER_TOMTOM_KEY='';
