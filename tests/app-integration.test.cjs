const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const engine=require('../journey-engine.js');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function setup(saved={}){
  const elements=new Map();
  function element(){
    return {value:'',textContent:'',innerHTML:'',dataset:{},style:{},hidden:false,disabled:false,
      parentElement:{hidden:false},classList:{toggle(){},remove(){},add(){}},
      addEventListener(){},setAttribute(){},removeAttribute(){},append(){},querySelectorAll(){return []},querySelector(){return element()},focus(){}};
  }
  const $=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)};
  const storage=new Map([['wayfinder.v1',JSON.stringify(saved)]]);
  const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
  const document={getElementById:$,querySelectorAll:()=>[],createElement:element,addEventListener(){},hidden:false};
  const navigator={onLine:true};
  const window={WayfinderEngine:engine,addEventListener(){}};
  const context={window,document,navigator,localStorage,setInterval(){},clearTimeout(){},setTimeout(){},console,URL,URLSearchParams,AbortSignal,Response,Date,fetch:async()=>{throw Error('Network disabled by test')}};
  const hook='  setInterval(tick,1000);';
  const injected=source.replace(hook,`  window.testAPI={state,render,tick,trackDeparture,detectStopArrival,routeConfidence,departure,planValid, get tracking(){return departureTracking;}, setRoute(value){routeData=value;}, routeNames, currentRoute,calcRoute, refreshJourneyTraffic};\n  return;\n`+hook);
  vm.runInNewContext(injected,context);
  return {api:window.testAPI,$,context};
}
test('actual app: empty stop never displays countdown, schedule or timeline',()=>{
  const {api,$}=setup();
  api.render();
  $('add-stop').onclick();
  assert.equal(api.planValid(),false);
  assert.equal($('trip-badge').hidden,true);
  assert.equal($('countdown').textContent,'—');
  assert.equal($('leave-time').textContent,'—:—');
});
test('actual app: saved complete route retains estimate without claiming current traffic',()=>{
  const {api,$}=setup({start:'Fort William',destination:'Mallaig',stops:[{name:'Glenfinnan',drive:20,stay:20}],destinationDrive:30});
  api.render();
  assert.equal(api.planValid(),true);
  assert.equal($('trip-badge').hidden,false);
  assert.match($('trip-badge').textContent,/Estimate|Estimated/);
  assert.equal($('trip-badge').dataset.confidence,'estimate');
  assert.equal($('trip-total').textContent,'1h 10m');
});
test('actual app: active round trip at start not falsely completed before planned stop',()=>{
  const now=Date.now(),names=['A','B','A'],signature=JSON.stringify(names);
  const {api}=setup({start:'A',destination:'A',stops:[{name:'B',drive:20,stay:20}],destinationDrive:20,journeyTracking:{version:2,signature,leftAt:now-60000,liveLeg:0}});
  api.setRoute({signature,coords:['56,-5','56.2,-5','56,-5'],checkedAt:now});
  api.trackDeparture({timestamp:now-6000,coords:{latitude:56,longitude:-5,accuracy:5}});
  api.trackDeparture({timestamp:now,coords:{latitude:56,longitude:-5,accuracy:5}});
  assert.equal(api.tracking.arrivedAt,undefined);
});
test('actual app: end arrival requires fresh, repeated fixes on final leg',()=>{
  const now=Date.now(),signature=JSON.stringify(['A','B']);
  const {api}=setup({start:'A',destination:'B',destinationDrive:20,journeyTracking:{version:2,signature,leftAt:now-60000,liveLeg:0}});
  api.setRoute({signature,coords:['56,-5','56.2,-5'],checkedAt:now});
  const fix=timestamp=>({timestamp,coords:{latitude:56.2,longitude:-5,accuracy:5}});
  api.trackDeparture(fix(now-35000));assert.equal(api.tracking.arrivedAt,undefined);
  api.trackDeparture(fix(now-6000));assert.equal(api.tracking.arrivedAt,undefined);
  api.trackDeparture(fix(now));assert.equal(api.tracking.arrivedAt,now);
});
test('actual app: a driving pass-by does not record a stayed stop',()=>{
  const now=Date.now(),signature=JSON.stringify(['A','B','C']);
  const {api}=setup({start:'A',destination:'C',stops:[{name:'B',drive:20,stay:20}],destinationDrive:20,journeyTracking:{version:2,signature,leftAt:now-60000,liveLeg:0}});
  api.setRoute({signature,coords:['56,-5','56.2,-5','56.3,-5'],checkedAt:now});
  const fix=(timestamp,speed)=>({timestamp,coords:{latitude:56.2,longitude:-5,accuracy:5,speed}});
  api.detectStopArrival(fix(now-15000,12));api.detectStopArrival(fix(now-9000,12));
  assert.equal(api.tracking.manualStop,undefined);
  api.detectStopArrival(fix(now-6000,0));assert.equal(api.tracking.manualStop,undefined);
  api.detectStopArrival(fix(now,0));assert.equal(api.tracking.manualStop.index,0);
});
test('actual app: future planned departure is sent to TomTom and all route legs are validated',async()=>{
  const now=Date.now(),future=new Date(now+4*3600000);
  const arrive=String(future.getHours()).padStart(2,'0')+':'+String(future.getMinutes()).padStart(2,'0');
  const {api,$,context}=setup({start:'A',destination:'B',arrive,places:{A:'56,-5',B:'56.2,-5'}});
  context.window.WAYFINDER_TOMTOM_KEY='test-only';
  const urls=[];
  context.fetch=async url=>{
    if(String(url).includes('open-meteo'))return new Response('{}');
    urls.push(new URL(url));
    return Response.json({routes:[{summary:{travelTimeInSeconds:1800},legs:[{summary:{travelTimeInSeconds:1800,lengthInMeters:1000},points:[{latitude:56,longitude:-5},{latitude:56.2,longitude:-5}]}]}]});
  };
  await api.calcRoute();
  assert.equal(api.planValid(),true);
  assert.equal(urls.length,2);
  assert.ok(urls[1].searchParams.has('departAt'));
  assert.equal(api.currentRoute().forecastReliable,true);
  assert.equal($('trip-badge').textContent,'On schedule');
});
test('actual app: incomplete provider response cannot generate a countdown',async()=>{
  const {api,$,context}=setup({start:'A',destination:'B',places:{A:'56,-5',B:'56.2,-5'}});
  context.window.WAYFINDER_TOMTOM_KEY='test-only';
  context.fetch=async()=>Response.json({routes:[{legs:[]}]});
  await api.calcRoute();
  assert.equal(api.planValid(),false);
  assert.match($('status').textContent,/incomplete route/);
});
