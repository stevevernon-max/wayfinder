const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const engine=require('../journey-engine.js');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function setup(saved={},now,snowFetch){
  const elements=new Map();
  function element(){
    return {children:[],open:false,value:'',textContent:'',innerHTML:'',dataset:{},style:{setProperty(){}},hidden:false,disabled:false,
      parentElement:{hidden:false},classList:{toggle(){},remove(){},add(){}},
      addEventListener(){},setAttribute(){},removeAttribute(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},showModal(){this.open=true},close(){this.open=false},querySelectorAll(){return []},querySelector(){return element()},focus(){}};
  }
  const $=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)};
  const storage=new Map([['wayfinder.v1',JSON.stringify(saved)]]);
  const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
  const document={getElementById:$,querySelectorAll:()=>[],createElement:element,addEventListener(){},hidden:false};
  const navigator={onLine:true};
  const window={WayfinderEngine:engine,addEventListener(){}};
  const context={window,document,navigator,localStorage,setInterval(){},clearTimeout(){},setTimeout(){},console,URL,URLSearchParams,AbortController,AbortSignal,Response,Date,fetch:async()=>{throw Error('Network disabled by test')}};
  if(now!==undefined)context.Date=class extends Date{static now(){return now}};
  if(snowFetch){
    context.fetch=snowFetch;
    context.globalThis=window;
    $('snow-notice').hidden=true;
    for(const path of ['../snow-worker/gate-positions.js','../snow-gates.js']){
      vm.runInNewContext(fs.readFileSync(require.resolve(path),'utf8'),context);
    }
  }
  const hook='  setInterval(tick,1000);';
  const injected=source.replace(hook,`  window.testAPI={state,render,tick,trackDeparture,detectStopArrival,routeConfidence,departure,planValid, get tracking(){return departureTracking;}, get events(){return timelineEvents;}, refreshRouteOnOpen, setRoute(value){routeData=value;}, routeNames, currentRoute,calcRoute, refreshJourneyTraffic, receiveLocation, searchRouteStops};\n  return;\n`+hook);
  vm.runInNewContext(injected,context);
  return {api:window.testAPI,$,context};
}
test('snow gates: use the actual legs, recheck a changed path and discard a mismatched plan',async()=>{
  const now=Date.now(),names=['A','B','C'];
  const point=(latitude,longitude)=>({latitude,longitude});
  const gates=require('../snow-worker/gate-positions.js');
  const alerts=[37,38].map(id=>({...point(...gates[id]),road:'A93',name:'Gate '+id,status:'Closed'}));
  const [lat,lon]=gates[37];
  const west=[point(lat,lon-.03),point(lat,lon-.01)];
  const east=[point(lat,lon+.01),point(lat,lon+.03)];
  const across=[point(lat,lon-.01),point(lat,lon+.01)];
  const route=paths=>({signature:JSON.stringify(names),coords:['56,-5','56.1,-5','56.2,-5'],paths,delays:[0,0],reasons:["",""],checkedAt:now});
  let calls=0;
  const {api,$,context}=setup({start:'A',destination:'C',stops:[{name:'B',stay:5,drive:30}],destinationDrive:20,
    cachedRoute:route([west,east])},now,async()=>{
      calls++;
      return Response.json({checkedAt:now,complete:true,alerts});
    });
  api.render();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal($('snow-notice').hidden,true,'no straight line across a gap between legs');
  assert.equal($('snow-label').textContent,'');
  for(const path of [undefined,[],[null,null],[point(lat,lon)],across.map(p=>({...p,latitude:lat+.002}))]){
    api.setRoute(route([west,path]));
    api.tick();
    assert.equal($('snow-notice').hidden,true,'missing geometry or parallel road');
  }
  api.setRoute(route([west,across]));
  api.tick();
  assert.equal($('snow-notice').hidden,false);
  assert.equal($('snow-label').textContent,'A93 Gate 37 · Snow gate closed');
  api.setRoute(route([across,across.slice().reverse()]));
  api.tick();
  assert.equal($('snow-label').textContent,'A93 Gate 37 · Snow gate closed','gate counted once on a return trip');
  api.state.destination='D';
  api.render();
  assert.equal($('snow-notice').hidden,true);
  assert.equal($('snow-label').textContent,'');
  assert.equal(calls,1);
  assert.equal(Object.keys(context.window.WayfinderGatePositions).length,19);
});
test('snow gates: offline on opening a saved plan only warns for a gate on the route',()=>{
  const now=Date.now(),[lat,lon]=require('../snow-worker/gate-positions.js')[43];
  const route=latitude=>({signature:JSON.stringify(['A','B']),coords:['56,-5','57,-5'],delays:[0],reasons:[""],checkedAt:now,
    paths:[[{latitude,longitude:lon-.01},{latitude,longitude:lon+.01}]]});
  const {api,$,context}=setup({start:'A',destination:'B',destinationDrive:20,cachedRoute:route(lat)},now,async()=>assert.fail());
  context.navigator.onLine=false;
  api.render();
  assert.equal($('snow-label').textContent,'Snow gates · Offline');
  api.setRoute(route(lat+.01));
  api.tick();
  assert.equal($('snow-notice').hidden,true);
  assert.equal($('snow-label').textContent,'');
});
test('actual app: empty stop never displays countdown, schedule or timeline',()=>{
  const {api,$}=setup();
  api.render();
  $('add-stop').onclick();
  assert.equal(api.planValid(),false);
  assert.equal($('trip-badge').hidden,true);
  assert.equal($('countdown').hidden,true);
  assert.equal($('planned-schedule').hidden,true);
  assert.equal($('leave-time').textContent,'—:—');
});
test('actual app: saved complete route retains estimate without claiming current traffic',()=>{
  const {api,$}=setup({start:'Fort William',destination:'Mallaig',stops:[{name:'Glenfinnan',drive:20,stay:20}],destinationDrive:30});
  api.render();
  assert.equal(api.planValid(),true);
  assert.equal($('trip-badge').hidden,false);
  assert.match(fs.readFileSync(require.resolve('../index.html'),'utf8'),/id="trip-badge"[^>]*>Estimate/);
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
  assert.equal($('trip-badge').hidden,true);
  assert.equal($('countdown').hidden,false);
  assert.match($('countdown').textContent,/^Leave in /);
});
test('actual app: incomplete provider response cannot generate a countdown',async()=>{
  const {api,$,context}=setup({start:'A',destination:'B',places:{A:'56,-5',B:'56.2,-5'}});
  context.window.WAYFINDER_TOMTOM_KEY='test-only';
  context.fetch=async()=>Response.json({routes:[{legs:[]}]});
  await api.calcRoute();
  assert.equal(api.planValid(),false);
  assert.match($('status').textContent,/incomplete route/);
});
test('dashboard: incomplete plan hides next stop, timeline and uses neutral tone',()=>{
  const {api,$}=setup();api.render();
  assert.equal($('next-stop-card').hidden,true);
  assert.equal($('journey-panel').hidden,true);
  assert.equal($('journey-status').dataset.dashboardTone,'neutral');
});
test('dashboard: planned route shows ordered stops and clearly labelled estimates',()=>{
  const {api,$}=setup({start:'Fort William',destination:'Mallaig',stops:[{name:'Glenfinnan',drive:20,stay:20}],destinationDrive:30,plannedTarget:{signature:JSON.stringify([['Fort William','Glenfinnan','Mallaig'],'15:00']),timestamp:Date.now()+3*3600000}});
  api.render();
  assert.match($('timeline').innerHTML,/Fort William.*Glenfinnan.*Mallaig/);
  assert.equal($('timeline').dataset.progressState,'planned');
  assert.equal($('timeline-title').textContent,'Planned timeline');
  assert.equal($('journey-panel').open,true);
  assert.equal($('next-stop-card').hidden,true);
  assert.equal($('planned-schedule').hidden,false);
  assert.equal(($('timeline').innerHTML.match(/class="wf-next-label"/g)||[]).length,1);
  assert.match($('timeline').innerHTML,/class="wf-next-label">Next stop<.*Glenfinnan/);
  assert.equal($('next-stop-card').dataset.mode,'planned');
  assert.equal($('live-stop').textContent,'Glenfinnan');
  assert.equal($('next-arrive-label').textContent,'Planned arrival');
  assert.equal($('journey-panel').hidden,false);
  assert.notEqual($('journey-status').dataset.dashboardTone,'green');
});
test('dashboard: the planned highlight switches off when tracking starts and returns on reset',()=>{
  const {api,$}=setup({start:'A',destination:'C',stops:[{name:'B',drive:20,stay:10}],destinationDrive:30});
  const rows=Array.from({length:3},()=>({
    classList:{toggle(name,on){if(name==='planned-next')this.highlighted=on;}},
    setAttribute(){},removeAttribute(){},querySelectorAll(){return []}
  }));
  $('timeline').querySelectorAll=()=>rows;
  const highlights=()=>rows.map(row=>row.classList.highlighted);
  api.render();
  assert.deepEqual(highlights(),[false,true,false]);
  api.tracking.leftAt=Date.now();
  api.tick();
  assert.deepEqual(highlights(),[false,false,false]);
  assert.equal($('next-stop-card').hidden,false);
  api.tracking.leftAt=null;
  api.tick();
  assert.deepEqual(highlights(),[false,true,false]);
  assert.equal($('next-stop-card').hidden,true);
});
test('dashboard: direct trips mark the destination and keep a single compact departure message',()=>{
  const now=new Date(2026,11,30,14,0).getTime();
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:20,arrive:'15:15'},now);
  const show=seconds=>{
    api.state.plannedTarget={signature:JSON.stringify([['A','B'],'15:15']),timestamp:now+1200000+seconds*1000};
    api.render();
    return $('countdown').textContent;
  };
  assert.equal(show(-594),'10 min late');
  assert.equal(show(-3594),'1h late');
  assert.equal(show(1810),'Leave in 30 min');
  assert.equal(show(4810),'Leave in 1h 20m');
  assert.equal(show(40),'Leave in 40s');
  assert.equal($('next-stop-card').hidden,true);
  assert.match($('timeline').innerHTML,/class="wf-next-label">Destination<.*<b>B<\/b>/);
  assert.doesNotMatch($('timeline').innerHTML,/Next stop/);
});
test('dashboard: the compact timer still warns about walking back to the starting point',()=>{
  const now=Date.now();
  const signature=JSON.stringify(['A','B']);
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:20,arrive:'15:15',
    cachedRoute:{signature,coords:['56,-5','56.2,-5'],checkedAt:now,delays:[0],reasons:['']},
    plannedTarget:{signature:JSON.stringify([['A','B'],'15:15']),timestamp:now+20*60000+30000}});
  api.render();
  api.receiveLocation({timestamp:now,coords:{latitude:56.002,longitude:-5,accuracy:5,speed:0}});
  assert.equal($('start-away').hidden,false);
  assert.match($('countdown').textContent,/^Walk back .* overdue$/);
  assert.equal($('start-journey').hidden,false);
});
function liveFixture(now,extra={}){
  const names=['A','B','C'],signature=JSON.stringify(names);
  const coords=['56,-5','56.2,-5','56.3,-5'];
  return {start:'A',destination:'C',destinationDrive:20,stops:[{name:'B',drive:20,stay:20}],
    cachedRoute:{signature,coords,delays:[0,0],reasons:['',''],checkedAt:now,forecastReliable:true},
    journeyTracking:{version:2,signature,leftAt:now-60000,targetArrival:now+90*60000,liveLeg:0,...extra}};
}
test('dashboard: live journey with no fresh GPS shows no invented ETA or position',()=>{
  const {api,$}=setup(liveFixture(Date.now()));api.render();
  assert.equal($('live-journey').hidden,false);
  assert.equal($('next-stop-card').hidden,false);
  assert.equal($('live-eta').textContent,'—');
  assert.equal($('timeline').dataset.progressState,'waiting');
  assert.equal($('journey-panel').open,true);
  assert.equal($('timeline-title').textContent,'Live timeline');
  assert.equal($('journey-status').dataset.dashboardTone,'neutral');
  assert.equal($('next-arrive-label').textContent,'Planned arrival');
});
test('dashboard: a fresh GPS fix updates next-stop arrival and vertical timeline progress',()=>{
  const now=Date.now(),{api,$}=setup(liveFixture(now));api.render();
  api.receiveLocation({timestamp:now,coords:{latitude:56.1,longitude:-5,accuracy:5,speed:10}});
  assert.equal($('timeline').dataset.progressState,'live');
  assert.equal(api.tracking.lastProgress.i,0);
  assert.ok(api.tracking.lastProgress.progress>0 && api.tracking.lastProgress.progress<1);
  assert.equal($('next-arrive-label').textContent,'Est. arrival');
  assert.equal($('next-depart-label').textContent,'Est. depart');
  assert.notEqual($('live-eta').textContent,'—');
  assert.equal($('next-stop-card').dataset.mode,'driving');
});
test('dashboard: parked stop shows leave-by and final arrival separately',()=>{
  const now=Date.now(),signature=JSON.stringify(['A','B','C']);
  const {api,$}=setup(liveFixture(now,{manualStop:{signature,index:0,arrivedAt:now-600000,parkedAt:{latitude:56.2,longitude:-5}}}));
  api.render();
  assert.equal($('parked-info').hidden,false);
  assert.equal($('next-stop-card').hidden,false);
  assert.equal($('next-stop-metrics').hidden,true);
  assert.equal($('next-stop-card').dataset.mode,'parked');
  assert.equal($('timeline').dataset.progressState,'parked');
  assert.notEqual($('parked-leave-by').textContent,'—');
  assert.notEqual($('live-eta').textContent,'—');
  assert.equal($('live-eta-label').textContent,'Estimated arrival');
});
test('dashboard: stale fix preserves last known position without a live ETA',()=>{
  const now=Date.now(),{api,$}=setup(liveFixture(now));api.render();
  const fix={timestamp:now,coords:{latitude:56.1,longitude:-5,accuracy:5,speed:10}};
  api.receiveLocation(fix);
  fix.timestamp=now-40000;
  api.tick();
  assert.equal($('timeline').dataset.progressState,'stale');
  assert.ok(api.tracking.lastProgress.progress>0);
  assert.equal($('live-eta').textContent,'—');
  assert.equal($('journey-status').dataset.dashboardTone,'neutral');
  assert.match($('gps-reading').textContent,/stale/);
});
test('dashboard: walking away from parked car shows return progress and walk estimate',()=>{
  const now=Date.now(),signature=JSON.stringify(['A','B','C']);
  const {api,$}=setup(liveFixture(now,{manualStop:{signature,index:0,arrivedAt:now-600000,parkedAt:{latitude:56.2,longitude:-5}}}));
  api.render();
  api.receiveLocation({timestamp:now,coords:{latitude:56.201,longitude:-5,accuracy:5,speed:0.8}});
  assert.equal($('next-stop-card').dataset.mode,'walking');
  assert.equal($('parked-return').hidden,false);
  assert.equal($('next-stop-label').textContent,'Away from car');
  assert.notEqual($('walk-duration').textContent,'—');
});
test('dashboard: completed journey retains a way to correct previous stop',()=>{
  const now=Date.now(),{api,$}=setup(liveFixture(now,{liveLeg:1,arrivedAt:now-1000,completedMargin:5}));
  api.render();
  assert.equal($('live-schedule-status').textContent,'Journey complete');
  assert.equal($('next-stop-card').hidden,false);
  assert.equal($('next-stop-metrics').hidden,true);
  assert.equal($('previous-stop').hidden,false);
  assert.equal($('timeline').dataset.progressState,'complete');
  assert.equal($('timeline-title').textContent,'Journey timeline');
});



function routeStopFixture(){
  const coords=['56,-5','56.2,-5','56.3,-5'];
  const paths=[[{latitude:56,longitude:-5},{latitude:56.1,longitude:-5.02},{latitude:56.2,longitude:-5}],[{latitude:56.2,longitude:-5},{latitude:56.3,longitude:-5}]];
  const f=setup({start:'A',destination:'C',stops:[{name:'B',drive:20,stay:10}],destinationDrive:15,
    places:{A:coords[0],B:coords[1],C:coords[2]},cachedRoute:{signature:JSON.stringify(['A','B','C']),coords,paths}});
  f.context.window.WAYFINDER_TOMTOM_KEY='test-only';
  return {...f,paths};
}
const poi=(id,name,lat,seconds,offset=1000)=>({id,poi:{name},address:{freeformAddress:'Town '+id},position:{lat,lon:-5.01},detourTime:seconds,detourOffset:offset});
test('route stop: every leg uses actual road geometry and 300-second detour cap, then deduplicates and orders matches',async()=>{
  const {api,$,context,paths}=routeStopFixture();
  const calls=[];
  context.fetch=async(url,options)=>{
    calls.push({url:new URL(url),options});
    return Response.json({results:calls.length===1
      ?[poi('late','McDonald’s Late',56.15,120,9000),poi('early','McDonald’s Early',56.08,300,1000),poi('far','Too far',56.12,301),poi('missing','No time',56.11,undefined)]
      :[poi('late','McDonald’s Late',56.15,240),poi('next','McDonald’s Next',56.25,0)]});
  };
  await api.searchRouteStops("McDonald's");
  assert.equal(calls.length,2);
  for(let i=0;i<2;i++){
    assert.match(decodeURIComponent(calls[i].url.pathname),/searchAlongRoute\/McDonald's\.json/);
    assert.equal(calls[i].url.searchParams.get('maxDetourTime'),'300');
    assert.equal(calls[i].url.searchParams.get('spreadingMode'),'plan');
    assert.equal(calls[i].options.method,'POST');
    assert.deepEqual(JSON.parse(calls[i].options.body).route.points,paths[i].map(p=>({lat:p.latitude,lon:p.longitude})));
  }
  const rows=$('route-stop-results').children;
  assert.deepEqual(rows.map(row=>row.children[0].children[0].textContent),['McDonald’s Early','McDonald’s Late','McDonald’s Next']);
  assert.equal(rows[0].children[2].textContent,'+5 min extra driving');
  assert.match(rows[2].children[2].textContent,/No extra driving/);
  assert.equal($('route-stop-status').textContent,'3 matching stops');
});
test('route stop: adds selected POI before the correct existing stop and retains dwell, then recalculates',async()=>{
  const {api,$,context}=routeStopFixture();
  let calls=0;
  context.fetch=async(url)=>{
    if(String(url).includes('searchAlongRoute'))return Response.json({results:++calls===1?[poi('early','Cafe',56.08,60)]:[]});
    if(String(url).includes('open-meteo'))return Response.json({});
    return Response.json({routes:[{summary:{travelTimeInSeconds:1800},legs:Array.from({length:3},()=>({summary:{travelTimeInSeconds:600},points:[{latitude:56,longitude:-5},{latitude:56.2,longitude:-5}]}))}]});
  };
  await api.searchRouteStops('Cafe');
  await $('route-stop-results').children[0].children[0].onclick();
  assert.deepEqual(Array.from(api.state.stops,stop=>stop.name),['Cafe, Town early','B']);
  assert.equal(api.state.stops[0].stay,20);
  assert.equal(api.state.stops[1].stay,10);
  assert.equal(api.state.places['Cafe, Town early'],'56.08,-5.01');
  assert.equal(api.state.destinationDrive,10);
});
test('route stop: incomplete route prevents requests; partial failure is not reported as no matches',async()=>{
  const {api,$,context}=routeStopFixture();
  let calls=0;
  context.fetch=async()=>{calls++;return Response.json({}, {status:503});};
  await api.searchRouteStops('Cafe');
  assert.equal(calls,2);
  assert.match($('route-stop-status').textContent,/Could not complete/);
  api.state.destination='';
  await api.searchRouteStops('Cafe');
  assert.equal(calls,2);
  assert.match($('route-stop-status').textContent,/Complete your start/);
});
test('route stop: no matches, unfinished response and stale route are handled without false additions',async()=>{
  const {api,$,context}=routeStopFixture();
  context.fetch=async()=>Response.json({results:[]});
  await api.searchRouteStops('Cafe');
  assert.match($('route-stop-status').textContent,/No matches/);
  context.fetch=async()=>Response.json({results:[poi('early','Cafe',56.08,60)]});
  await api.searchRouteStops('Cafe');
  const add=$('route-stop-results').children[0].children[0];
  api.state.destination='D';
  await add.onclick();
  assert.equal(api.state.stops.length,1);
  assert.match($('route-stop-status').textContent,/route has changed/);
});

test('dashboard: long journeys use only the vertical timeline and preserve all stop names',()=>{
  const stops=['Dalwhinnie Distillery Visitor Centre','Jeffreys Dunkeld','McDonald’s'].map(name=>({name,drive:30,stay:20}));
  const {api,$}=setup({start:'Home town',destination:'Yeaman Shore',stops,destinationDrive:40});
  api.render();
  assert.match($('timeline').innerHTML,/Home town.*Dalwhinnie Distillery Visitor Centre.*Jeffreys Dunkeld.*McDonald’s.*Yeaman Shore/);
  assert.equal($('timeline-count').textContent,'5 locations');
  assert.doesNotMatch(fs.readFileSync(require.resolve('../index.html'),'utf8'),/id="route-tracker"/);
  assert.doesNotMatch(source,/renderTracker\(/);
});
test('layout: trip comes first and both trip tools follow the route editor',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(html,/<main class="shell">\s*<div id="snow-notice"[^>]* hidden>[\s\S]*?<\/div>\s*<section [^>]*id="journey-status"/);
  assert.doesNotMatch(html,/class="wf-(brand|header)"/);
  assert.match(html,/id="route-editor"[\s\S]*?<\/details>\s*<div class="wf-bottom-actions"[\s\S]*?id="saved-open"[\s\S]*?id="settings-open"[\s\S]*?id="saved-trips-panel"/);
  for(const id of ['saved-open','settings-open'])assert.equal(html.split('id="'+id+'"').length,2);
});
test('dashboard: the date stays inside the card when the trip starts',()=>{
  const now=new Date(2026,11,30,14,0).getTime(), trip=liveFixture(now);
  delete trip.journeyTracking;
  const {api,$}=setup({...trip,arrive:'15:15',plannedTarget:{signature:JSON.stringify([['A','B','C'],'15:15']),timestamp:now}},now);
  api.render();
  const date=new Date(now);
  assert.equal($('trip-title').textContent,'Today · '+date.toLocaleDateString('en-GB',{day:'numeric',month:'short'}));
  api.tracking.leftAt=now;
  api.tick();
  assert.equal($('journey-date').hidden,false);
  assert.equal($('journey-date').textContent,date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}));
});
test('dashboard: planned timeline respects closing until a new plan is ready',()=>{
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:20});
  api.render();
  const panel=$('journey-panel');
  panel.open=false;
  api.tick();
  api.render();
  assert.equal(panel.open,false);
  api.state.destination='';
  api.render();
  assert.equal(panel.hidden,true);
  api.state.destination='C';
  api.render();
  assert.equal(panel.hidden,false);
  assert.equal(panel.open,true);
});
test('dashboard: selecting a saved trip opens its plan even after closing another',()=>{
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:20});
  api.render();
  $('save-trip').onclick();
  api.state.destination='C';
  api.render();
  $('journey-panel').open=false;
  $('saved').onclick({target:{dataset:{},closest:()=>({dataset:{load:'0'}})}});
  assert.equal(api.state.destination,'B');
  assert.equal($('journey-panel').open,true);
});
test('dashboard: starting a journey reopens a manually closed planned timeline',()=>{
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:20});
  api.render();
  $('journey-panel').open=false;
  api.tracking.leftAt=Date.now();
  api.tick();
  assert.equal($('timeline-title').textContent,'Live timeline');
  assert.equal($('journey-panel').open,true);
});
test('dashboard: live timeline opens once but respects closing it',()=>{
  const {api,$}=setup(liveFixture(Date.now()));api.render();
  assert.equal($('journey-panel').open,true);
  $('journey-panel').open=false;
  api.tick();
  assert.equal($('journey-panel').open,false);
});
test('route editor: all four actions are retained, compact and have one responsive row',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const css=fs.readFileSync(require.resolve('../styles.css'),'utf8');
  assert.match(html,/id="add-stop"[^>]*>\+ Stop<.*id="stop-on-route"[^>]*>\+ On route<.*id="ev-lookup"[^>]*>EV chargers<.*id="toilet-lookup"[^>]*>Toilets</);
  assert.match(css,/#route-editor \.actions\{display:grid;grid-template-columns:minmax\(44px,\.8fr\) minmax\(44px,1\.3fr\) minmax\(44px,1\.3fr\) minmax\(44px,\.8fr\)/);
  assert.match(css,/#route-editor \.actions button\{[^}]*min-height:44px/);
});

test('layout: page and vertical scrollers contain horizontal overflow, not content width',()=>{
  const css=fs.readFileSync(require.resolve('../styles.css'),'utf8');
  assert.match(css,/html,body\{max-width:100%;overflow-x:hidden\}/);
  assert.match(css,/@supports\(overflow:clip\)\{html,body\{overflow-x:clip\}\}/);
  assert.match(css,/#saved \.trip-chip\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/);
  assert.match(css,/\.ev-station\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/#journey-status \.wf-live-metrics\{grid-template-columns:minmax\(0,1\.15fr\)/);
  assert.doesNotMatch(css,/overflow-x:\s*auto/);
});
test('layout: compact action grid has space for four 44px targets at common iPhone widths',()=>{
  // CSS geometry only: shell padding, card padding/borders, three 2px gaps.
  for(const width of [320,375,390,393,402,414,430,440]){
    const available=width-(width<=360?18:24)-26-6;
    const cols=[.8,1.3,1.3,.8].map(weight=>available*weight/4.2);
    assert.ok(cols.every(col=>col>=44),'four targets at '+width+'px');
  }
});

test('overdue unstarted plan displays an independently calculated arrival estimate without changing original target',()=>{
  const now=new Date(2026,11,30,15,5).getTime(),target=now-5*60000;
  const {api,$}=setup({start:'A',destination:'B',destinationDrive:65,arrive:'15:00',plannedTarget:{signature:JSON.stringify([['A','B'],'15:00']),timestamp:target}},now);
  api.render();
  assert.equal($('revised-arrival').hidden,false);
  assert.match($('revised-arrival-time').textContent,/\d{2}:\d{2}/);
  assert.equal($('trip-arrive').textContent,'15:00');
  assert.equal(api.state.plannedTarget.timestamp,target);
  assert.equal($('timeline-title').textContent,'Original plan · overdue');
  assert.match($('timeline').innerHTML,/1h 5m drive/);
  api.tracking.leftAt=now;
  api.tick();
  assert.equal($('revised-arrival').hidden,true);
});
test('route stop requests provider opening hours without adding separate lookups and labels unknown hours',async()=>{
  const {api,$,context}=routeStopFixture();
  context.fetch=async(url)=>{
    assert.equal(new URL(url).searchParams.get('openingHours'),'nextSevenDays');
    return Response.json({results:[poi('early','Cafe',56.08,60)]});
  };
  await api.searchRouteStops('Cafe');
  assert.match($('route-stop-results').children[0].children.at(-1).textContent,/Hours unknown/);
});

test('cancel returns each modal to the opening control and scroll position without changing the plan',()=>{
  const {$,context}=setup({start:'A',destination:'B',arrive:'15:00',destinationDrive:20});
  const {document,window,localStorage}=context;
  const saved=localStorage.getItem('wayfinder.v1');
  let locked=false,offset=null,scrolls=0,focuses=0;
  document.documentElement={
    style:{setProperty(k,v){offset=v},removeProperty(){offset=null}},
    classList:{add(){locked=true},remove(){locked=false}}
  };
  window.scrollY=534;
  window.scrollTo=({top})=>{assert.equal(top,534);assert.ok(!locked);scrolls++};
  for(const [trigger,name] of [['settings-open','settings'],['stop-on-route','route-stop-dialog']]){
    const btn=$(trigger),panel=$(name);
    const listeners=new Set();
    panel.addEventListener=(event,fn)=>{if(event==='close')listeners.add(fn)};
    panel.removeEventListener=(_,fn)=>listeners.delete(fn);
    btn.isConnected=true;
    btn.focus=opts=>{assert.ok(opts.preventScroll);focuses++};
    for(let i=0;i<10;i++){
      btn.onclick();
      assert.equal(panel.open,true);
      assert.ok(locked);
      assert.equal(offset,'-534px');
      panel.close();
      for(const f of listeners)f();
      assert.ok(!locked);
      assert.equal(offset,null);
    }
  }
  assert.equal(scrolls,20);
  assert.equal(focuses,20);
  assert.equal(localStorage.getItem('wayfinder.v1'),saved);
});

test('overdue estimates and displayed minutes agree across the half-minute and day boundary',()=>{
  const target=new Date(2026,11,30,23,55).getTime();
  const {api,$,context}=setup({start:'A',destination:'B',arrive:'23:55',destinationDrive:600,plannedTarget:{signature:JSON.stringify([['A','B'],'23:55']),timestamp:target}});
  let time=target-600*60000;
  context.Date=class Clock extends Date{static now(){return time}};
  for(const [sec,clock,delta] of [[269,'23:59','4 min late'],[270,'00:00','5 min late'],[10761,'02:54','2h 59m late']]){
    time=target-600*60000+sec*1000;
    api.render();
    assert.ok($('revised-arrival-time').textContent.endsWith(clock),$('revised-arrival-time').textContent);
    assert.equal($('countdown').textContent,delta);
    assert.equal(api.state.plannedTarget.timestamp,target);
  }
});

test('stop editing preserves separate full width controls at phone sizes and keeps zoom available',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const css=fs.readFileSync(require.resolve('../styles.css'),'utf8');
  assert.doesNotMatch(html,/maximum-scale|user-scalable=no/);
  assert.match(css,/dialog \.field :is\(input,select\).*font-size:max\(16px,1rem\)/);
  for(const width of [320,360,375,390,430]){
    const small=width<=360,mins=small?48:56;
    assert.ok(css.includes('44px minmax(0,1fr) '+mins+'px 44px'));
    assert.ok(width-(small?18:24)-26-2*44-mins-3*(small?3:4)>100);
  }
});

test('17:00 rollover: screenshot itinerary becomes tomorrow without losing stops, target time or timeline',()=>{
  const initial=new Date(2026,11,30,16,59,59).getTime();
  const target=new Date(2026,11,30,15,0).getTime(), next=new Date(2026,11,31,15,0).getTime();
  const names=['A','B','C','D','E','F'],signature=JSON.stringify(names);
  const stops=[{name:'B',drive:3,stay:30},{name:'C',drive:105,stay:60},{name:'D',drive:54,stay:60},{name:'E',drive:5,stay:60}];
  const plan={start:'A',destination:'F',arrive:'15:00',destinationDrive:44,stops,
    plannedTarget:{signature:JSON.stringify([names,'15:00']),timestamp:target},
    cachedRoute:{signature,coords:names.map((_,i)=>'56.'+i+',-5'),checkedAt:initial,forecastReliable:true,delays:[0,0,0,0,0],reasons:["","","","",""]}};
  const {api,$,context}=setup(plan,initial);
  let time=initial;
  context.Date=class extends Date{static now(){return time}};
  api.render();
  assert.equal($('trip-title').textContent,'Today · 30 Dec');
  assert.equal($('revised-arrival').hidden,false);
  const oldEvents=Array.from(api.events,event=>event.time);
  time+=1000;
  api.tick();
  assert.equal($('trip-title').textContent,'Tomorrow · 31 Dec');
  assert.equal($('timeline-title').textContent,'Planned timeline');
  assert.equal($('revised-arrival').hidden,true);
  assert.equal($('leave-time').textContent,'07:59');
  assert.equal($('trip-arrive').textContent,'15:00');
  assert.equal($('trip-total').textContent,'7h 1m');
  assert.equal($('journey-status').dataset.lateness,'none');
  assert.equal($('start-journey').hidden,false);
  assert.equal(api.state.plannedTarget.timestamp,next);
  assert.deepEqual(Array.from(api.events,event=>event.time),oldEvents.map(stamp=>stamp+86400000));
  assert.equal(api.routeConfidence(),'estimate');
  assert.equal(api.currentRoute().forecastReliable,false);
  const saved=JSON.parse(context.localStorage.getItem('wayfinder.v1'));
  assert.deepEqual(saved.stops,stops);
  assert.equal(saved.plannedTarget.timestamp,next);
  time+=56*60000;
  api.tick();
  assert.equal(api.state.plannedTarget.timestamp,next);
  const reopened=setup(saved,time);
  reopened.context.navigator.onLine=false;
  reopened.api.render();
  assert.equal(reopened.$('trip-title').textContent,'Tomorrow · 31 Dec');
  assert.equal(reopened.$('revised-arrival').hidden,true);
});
test('17:00 rollover: resumes offline after cutoff and catches up after missed days',()=>{
  const target=new Date(2026,11,30,15,0).getTime();
  const names=['A','B'],plan={start:'A',destination:'B',arrive:'15:00',destinationDrive:60,
    plannedTarget:{signature:JSON.stringify([names,'15:00']),timestamp:target}};
  const {api,$,context}=setup(plan,new Date(2026,11,30,16).getTime());
  let time=new Date(2026,11,30,16).getTime();
  context.Date=class extends Date{static now(){return time}};
  api.render();
  context.navigator.onLine=false;
  time=new Date(2026,11,30,17,56).getTime();
  api.refreshRouteOnOpen();
  assert.equal($('trip-title').textContent,'Tomorrow · 31 Dec');
  time=new Date(2027,0,2,12,0).getTime();
  api.refreshRouteOnOpen();
  assert.equal($('trip-title').textContent,'Today · 2 Jan');
  time=new Date(2027,0,2,17,0).getTime();
  api.refreshRouteOnOpen();
  assert.equal($('trip-title').textContent,'Tomorrow · 3 Jan');
});
test('17:00 rollover: underway or completed journey is never rescheduled at cutoff',()=>{
  const now=new Date(2026,11,30,17,0).getTime(), target=new Date(2026,11,30,15,0).getTime();
  for(const arrivedAt of [undefined,now-60000]){
    const plan=liveFixture(now,{leftAt:now-120000,targetArrival:target,arrivedAt});
    plan.plannedTarget={signature:JSON.stringify([['A','B','C'],plan.arrive||'15:00']),timestamp:target};
    const {api,$}=setup(plan,now);
    api.render();api.tick();
    assert.equal(api.state.plannedTarget.timestamp,target);
    assert.equal(api.tracking.targetArrival,target);
    assert.equal($('live-journey').hidden,false);
  }
});

function sixLocations(extra={}){
  const now=Date.now(),names=['Origin','A','B','C','Quarry','Shore'],signature=JSON.stringify(names);
  const points=names.map((_,i)=>({latitude:56+i/10,longitude:-5}));
  const paths=points.slice(1).map((p,i)=>[points[i],p]);
  const {api,$}=setup({start:'Origin',destination:'Shore',destinationDrive:20,
    stops:names.slice(1,-1).map(name=>({name,drive:20,stay:30})),
    cachedRoute:{signature,coords:points.map(p=>p.latitude+',-5'),paths,delays:[],reasons:[],checkedAt:now},
    journeyTracking:{version:2,signature,leftAt:now-3600000,liveLeg:0,...extra}});
  const rows=names.map(()=>({classList:{toggle(){}},setAttribute(){},removeAttribute(){},querySelectorAll(){return []}}));
  const label={textContent:'Arrive',dataset:{}},time={};
  rows.at(-1).querySelector=q=>q.endsWith('small')?label:time;
  $('timeline').querySelectorAll=()=>rows;
  api.render();
  const send=(age,latitude,options={})=>api.receiveLocation({timestamp:now-age,coords:{latitude,longitude:-5,accuracy:8,speed:12,...options}});
  return {api,$,send,label,time,visible:()=>names.filter((_,i)=>!rows[i].hidden)};
}
test('resume on final road requires two distinct forward fixes, then previous stop restores rows',()=>{
  const {api,$,send,visible}=sixLocations();
  send(16000,56.45);api.tick();api.tick();
  assert.equal(visible().length,6);
  send(10000,56.451);
  assert.deepEqual(visible(),['Quarry','Shore']);
  assert.equal($('timeline-count').textContent,'2 locations');
  assert.equal($('live-stop').textContent,'Shore');
  assert.equal(api.events.length,6);
  $('previous-stop').onclick();
  send(7000,56.452);send(0,56.453);
  assert.deepEqual(visible(),['C','Quarry','Shore']);
});
test('near destination while moving is not arrival, stopped fixes complete the journey',()=>{
  const {api,$,send,visible,label,time}=sixLocations({liveLeg:4});
  send(12000,56.5);
  assert.equal($('gps-status').textContent,'Near destination');
  assert.equal(label.textContent,'Est.');
  assert.equal(time.textContent,$('live-eta').textContent);
  assert.equal(api.tracking.arrivedAt,undefined);
  send(6000,56.5,{speed:0});send(0,56.5,{speed:0});
  assert.ok(api.tracking.arrivedAt);
  assert.equal(label.textContent,'Arrived');
  assert.equal(time.textContent,$('live-eta').textContent);
  assert.deepEqual(visible(),['Quarry','Shore']);
});
test('poor fixes, a shared road, reverse travel and off-route projections cannot advance progress',()=>{
  const {api,send}=sixLocations();
  send(26000,56.04);send(24000,56.45,{accuracy:60});send(18000,56.451,{accuracy:60});
  send(16000,56.46);send(10000,56.45);
  api.currentRoute().paths[2]=api.currentRoute().paths[4];
  send(8000,56.451);send(2000,56.452);send(0,56.49,{longitude:-4.9});
  assert.equal(api.tracking.liveLeg,0);
  assert.ok(Math.abs(api.tracking.lastProgress.progress-.4)<.01);
});
test('parked keeps one preceding location, leaving moves the window even offline',()=>{
  const {api,$,visible}=sixLocations({liveLeg:2,manualStop:{signature:JSON.stringify(['Origin','A','B','C','Quarry','Shore']),index:2,arrivedAt:Date.now()}});
  assert.deepEqual(visible(),['B','C','Quarry','Shore']);
  $('advance-stop').onclick();
  assert.deepEqual(visible(),['C','Quarry','Shore']);
});
test('reopening at a later stop recognises the shared endpoint and confirms parking',()=>{
  const {api,send,visible}=sixLocations();
  send(14000,56.3,{speed:0});send(8000,56.3,{speed:0});send(0,56.3,{speed:0});
  assert.equal(api.tracking.manualStop.index,2);
  assert.deepEqual(visible(),['B','C','Quarry','Shore']);
});

test('adaptive tracker: no guessed position, fresh and stale fixes, then off route',()=>{
  const now=Date.now(),{api,$}=setup(liveFixture(now),now);
  let position;
  const rail=$('route-progress');
  rail.style.setProperty=(key,value)=>{if(key==='--position')position=parseFloat(value)};
  api.render();
  assert.equal(rail.dataset.mode,'waiting');
  assert.equal($('route-car').hidden,true);
  const fix={timestamp:now,coords:{latitude:56.1,longitude:-5,accuracy:5,speed:10}};
  api.receiveLocation(fix);
  assert.equal(rail.dataset.mode,'live');
  assert.equal($('route-car').hidden,false);
  assert.ok(Math.abs(position-25)<.1);
  fix.timestamp-=40000;
  api.tick();
  assert.equal(rail.dataset.mode,'stale');
  assert.equal($('gps-brief').textContent,'GPS stale');
  assert.ok(Math.abs(position-25)<.1);
  api.receiveLocation({timestamp:now,coords:{latitude:56.1,longitude:-5.5,accuracy:5,speed:9}});
  assert.equal(rail.dataset.mode,'off-route');
  assert.equal($('route-car').hidden,true);
});
test('adaptive tracker: parked at waypoint with countdown, no driving estimate',()=>{
  const now=Date.now(),signature=JSON.stringify(['A','B','C']);
  const {api,$}=setup(liveFixture(now,{manualStop:{signature,index:0,arrivedAt:now-600000,parkedAt:{latitude:56.2,longitude:-5}}}),now);
  api.render();
  assert.equal($('route-progress').dataset.mode,'parked');
  assert.equal($('route-pins').dataset.next,'1');
  assert.equal($('next-stop-metrics').hidden,true);
  assert.ok($('stop-remaining').textContent);
  assert.ok($('parked-leave-by').textContent);
});
test('Option 5: 1 Jan itinerary retains the planned times and both stays',()=>{
  const now=new Date(2026,11,31,23,37).getTime();
  const names=['Current Location','Faskally Forest','Morrisons Fort William','Home'];
  const {api,$}=setup({start:names[0],destination:names[3],homeAddress:'Example address',arrive:'17:00',destinationDrive:49,
    stops:[{name:names[1],drive:69,stay:60},{name:names[2],drive:103,stay:40}]},now);
  api.setRoute({signature:JSON.stringify(api.routeNames()),coords:names.map((_,i)=>'56.'+i+',-5'),checkedAt:now,forecastReliable:true,delays:[0,0,0],reasons:['','','']});
  api.render();
  assert.equal($('route-progress').hidden,true);
  assert.equal($('start-journey').hidden,false);
  assert.equal($('leave-time').textContent,'11:39');
  assert.equal($('trip-total').textContent,'5h 21m');
  assert.match($('timeline').innerHTML,/12:48.*Faskally Forest.*Leave 13:48.*15:31.*Morrisons Fort William.*Leave 16:11.*17:00.*Home/);
});
