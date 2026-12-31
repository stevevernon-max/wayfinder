const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../snow-gates.js'),'utf8');
const now=Date.now();
const glencoe={road:'A82',name:'Glencoe',status:'Closed',latitude:56.68,longitude:-5.09};
const a9={road:'A9',name:'Dalwhinnie',status:'Closed',latitude:56.91,longitude:-4.24};
const data=(...alerts)=>({checkedAt:now,complete:true,alerts});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(initial,hidden=false,match=()=>true){
  const elements={},events={},requests=[];
  let result=initial,time=now,check;
  const el=()=>({dataset:{},hidden:true,open:false,children:[],textContent:'',
    append(child){this.children.push(child)},replaceChildren(...children){this.children=children},showModal(){this.open=true},close(){this.open=false}});
  const $=id=>elements[id]??=el();
  const addEventListener=(name,handler)=>events[name]=handler;
  const document={getElementById:$,createElement:el,addEventListener,hidden};
  const window={addEventListener,WayfinderGatePositions:require('../snow-worker/gate-positions.js')},navigator={onLine:true};
  class Clock extends Date{ static now(){return time} }
  vm.runInNewContext(source,{window,document,navigator,Date:Clock,AbortSignal,setInterval(cb){check=cb},
    fetch:async(url,options)=>{
      requests.push({url,options});
      if(result===null)throw Error('Offline');
      return Response.json(result);
    }});
  const setRoute=window.WayfinderSnowGates.start();
  setRoute(match);
  await settle();
  return {$,document,navigator,events,requests,check,setRoute,notice:$('snow-notice'),label:$('snow-label'),
    change(value,minutes){result=value;time+=minutes*60000;}};
}

test('worker: incomplete data cannot report all clear, equivalent gates stay distinct',async()=>{
  const {snapshot}=await import('../snow-worker/index.mjs');
  const gates=[32,34,35,36,37,38,39,40,41,42,43,44,46,47,48,52,53,54,55].map(sid=>
    ({sid:String(sid),route:'A82',currentStatus:'Open',realWorldLocation:'Test',lat:'56.4',lng:'-5'}));
  const source={status:'ok',results:gates};
  assert.deepEqual(snapshot(source,now),data());
  Object.assign(gates[12],{route:'A899',currentStatus:'Closed',realWorldLocation:'Catlodge'});
  Object.assign(gates[17],{route:'A899',currentStatus:'Warning',realWorldLocation:'Dalwhinnie Distillery'});
  assert.deepEqual(snapshot(source).alerts.map(g=>g.road),['A889','A889']);
  gates.pop();
  assert.equal(snapshot(source).complete,false);
  gates.push(gates[0]);
  assert.equal(snapshot(source).complete,false);
  assert.equal(snapshot(source).alerts.length,2);
  assert.throws(()=>snapshot({status:'error'}));
});
test('all reported open: no banner, one anonymous request, hidden tabs pause',async()=>{
  const ui=await setup(data(),true);
  assert.equal(ui.requests.length,0);
  ui.document.hidden=false;
  await ui.events.visibilitychange();await ui.events.pageshow();
  assert.equal(ui.notice.hidden,true);
  assert.equal(ui.requests.length,1);
  assert.equal(ui.requests[0].options.cache,'no-store');
  assert.equal(ui.requests[0].options.referrerPolicy,'no-referrer');
  assert.equal(ui.requests[0].options.credentials,'omit');
  assert.equal(ui.requests[0].url,'https://wayfinder-snow-gates.steve-vernon.workers.dev/gates.json');
});
test('only matching gates count towards the banner and details, including after a reroute',async()=>{
  const a93={...a9,road:'A93',name:'North',latitude:57.001774,longitude:-3.393437};
  const other={...a93,name:'South',latitude:56.811971,longitude:-3.457272};
  const ui=await setup(data(a93,other,a9,glencoe),false,g=>g.road==='A9');
  assert.equal(ui.label.textContent,'A9 Dalwhinnie · Snow gate closed');
  ui.$('snow-open').onclick();
  const list=ui.$('snow-list');
  assert.deepEqual(list.children.map(row=>row.textContent),['A9 · Dalwhinnie']);
  ui.setRoute(g=>g.road==='A93');
  assert.equal(ui.label.textContent,'A93 · 2 snow gates closed');
  assert.deepEqual(list.children.map(row=>row.textContent),['A93 · North','A93 · South']);
  ui.setRoute(g=>g.latitude===other.latitude);
  assert.equal(ui.label.textContent,'A93 South · Snow gate closed');
  assert.deepEqual(list.children.map(row=>row.textContent),['A93 · South']);
  ui.setRoute(()=>false);
  assert.equal(ui.notice.hidden,true);
  assert.equal(ui.label.textContent,'');
  assert.equal(ui.$('snow-dialog').open,false);
  assert.equal(list.children.length,0);
  assert.equal(ui.requests.length,1);
});
test('no route makes no requests and a late response cannot resurrect a removed route',async()=>{
  const ui=await setup(data(a9),false,null);
  await ui.events.pageshow();
  assert.equal(ui.requests.length,0);
  ui.setRoute(()=>true);
  ui.setRoute(null);
  await settle();
  assert.equal(ui.requests.length,1);
  assert.equal(ui.notice.hidden,true);
  ui.setRoute(()=>true);
  assert.match(ui.label.textContent,/A9 Dalwhinnie/);
  assert.equal(ui.requests.length,1);
});
test('off-route closures cannot turn an on-route advisory red',async()=>{
  const ui=await setup(data(glencoe,{...a9,status:'Restricted'}),false,g=>g.road==='A9');
  assert.equal(ui.notice.dataset.tone,'warning');
  assert.equal(ui.label.textContent,'A9 Dalwhinnie · Snow gate alert');
  ui.$('snow-open').onclick();
  const rows=ui.$('snow-list').children;
  assert.equal(rows.length,1);
  assert.equal(rows[0].children[0].textContent,'Restricted');
});
test('failed and incomplete checks only warn on routes with gates',async()=>{
  for(const input of [null,{...data(glencoe),complete:false},{...data(a9),checkedAt:now-600000}]){
    const ui=await setup(input,false,()=>false);
    assert.equal(ui.notice.hidden,true);
    ui.setRoute(g=>g.latitude===56.906523 && g.longitude===-4.237364);
    assert.equal(ui.notice.hidden,false);
    assert.equal(ui.notice.dataset.tone,'warning');
    assert.doesNotMatch(ui.label.textContent,/Glencoe|closed/);
    ui.setRoute(()=>false);
    ui.navigator.onLine=false;
    ui.events.offline();
    assert.equal(ui.notice.hidden,true);
  }
});
test('closure: one compact warning, closures first, reopens automatically',async()=>{
  const ui=await setup(data(glencoe));
  assert.equal(ui.notice.hidden,false);
  assert.equal(ui.notice.dataset.tone,'closed');
  assert.equal(ui.label.textContent,'A82 Glencoe · Snow gate closed');
  ui.change({...data({...a9,name:'North',status:'Restricted'},glencoe,a9),checkedAt:now+2*60000},2);
  await ui.check();
  assert.match(ui.label.textContent,/2 snow gates closed/);
  ui.$('snow-open').onclick();
  assert.equal(ui.$('snow-dialog').open,true);
  const rows=ui.$('snow-list').children;
  assert.equal(rows.length,3);
  assert.equal(rows[0].children[0].textContent,'Closed');
  assert.match(rows[1].textContent,/A9 · Dalwhinnie/);
  assert.equal(rows[2].children[0].textContent,'Restricted');
  ui.change({...data(),checkedAt:now+4*60000},2);
  await ui.check();
  assert.equal(ui.notice.hidden,true);
  assert.equal(ui.$('snow-list').children.length,0);
});
test('warnings are not labelled as closures and long names remain in the details',async()=>{
  const name='Dalwhinnie Distillery';
  const ui=await setup(data({...a9,name,road:'A889',status:'Restricted'}));
  assert.equal(ui.notice.dataset.tone,'warning');
  assert.equal(ui.label.textContent,'A889 · Snow gate alert');
  ui.$('snow-open').onclick();
  assert.match(ui.$('snow-list').children[0].textContent,/Dalwhinnie Distillery/);
});
test('stale, missing, malformed, incomplete or future results never signal open',async()=>{
  for(const input of [null,{}, {...data(),complete:false},data({}),{...data(a9),checkedAt:now-1800000},{...data(),checkedAt:now+180001}]){
    const ui=await setup(input);
    assert.equal(ui.notice.hidden,false);
    assert.match(ui.label.textContent,/Check status|unavailable|overdue|failed|Offline/);
    assert.equal(ui.notice.dataset.tone,'warning');
  }
});
test('preserve a recent closure during a network outage, retire it at expiry, recover online',async()=>{
  const ui=await setup(data(a9));
  ui.navigator.onLine=false;
  ui.events.offline();
  assert.match(ui.label.textContent,/closed/);
  ui.change(null,31);
  await ui.check();
  assert.match(ui.label.textContent,/Check status|unavailable|overdue|failed|Offline/);
  ui.change({...data(),checkedAt:now+31*60000},0);
  ui.navigator.onLine=true;
  ui.events.online();
  await settle();
  assert.equal(ui.notice.hidden,true);
});

test('a failed check retries when opened and a manual retry can recover immediately',async()=>{
  const ui=await setup(null);
  assert.match(ui.label.textContent,/Connection failed/);
  ui.$('snow-open').onclick();
  await settle();
  assert.equal(ui.requests.length,2);
  assert.equal(ui.$('snow-retry').hidden,false);
  assert.match(ui.$('snow-checked').textContent,/couldn’t reach/);
  ui.change(data(glencoe),0);
  ui.$('snow-retry').onclick();
  await settle();
  assert.equal(ui.requests.length,3);
  assert.equal(ui.$('snow-retry').hidden,true);
  assert.match(ui.label.textContent,/Glencoe · Snow gate closed/);
});

test('an old all-clear triggers a new check on tap with no manual publishing step',async()=>{
  const ui=await setup({...data(),checkedAt:now-89*60000});
  assert.match(ui.label.textContent,/overdue/);
  ui.change(data(),0);
  ui.$('snow-open').onclick();
  await settle();
  assert.equal(ui.notice.hidden,true);
  assert.match(ui.$('snow-checked').textContent,/No current snow gate alerts on your route/);
});

const page=()=>[32,34,35,36,37,38,39,40,41,42,43,44,46,47,48,52,53,54,55].map(id=>
  `<div class="item"><div class="fore">
    <p><span class="label">Status: </span>${id===32?'Closed':'Open'}</p>
    <p><span class="label">Route: </span>A82</p>
    <p><span class="label">Location: </span>Glencoe</p>
    </div><a href="/more-details?sid=${id}&amp;type=snowgates">More details</a></div>`
).join('');
const url='https://wayfinder-snow-gates.steve-vernon.workers.dev/gates.json';
const origin='https://stevevernon-max.github.io';

test('official list: checks the current public page, shares only fresh data, never passes device details',async()=>{
  const {serve}=await import('../snow-worker/index.mjs');
  let calls=0,stored;
  const cache={async match(){return stored?.clone()},async put(key,value){stored=value}};
  const ctx={waitUntil(){}};
  const load=async (path,opts)=>{
    calls++;
    assert.equal(path,'https://www.traffic.gov.scot/traffic-information/snowgates');
    assert.equal(new Headers(opts.headers).has('cookie'),false);
    assert.equal(new Headers(opts.headers).has('referer'),false);
    return new Response(page());
  };
  const check=()=>serve(new Request(url,{headers:{Origin:origin,Cookie:'test=local'}}),ctx,cache,load);
  const res=await check();
  assert.equal(res.status,200);
  assert.equal(res.headers.get('access-control-allow-origin'),origin);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const answer=await res.json();
  assert.equal(answer.complete,true);
  assert.equal(answer.alerts.length,1);
  assert.equal(answer.alerts[0].name,'Glencoe');
  assert.equal(answer.alerts[0].status,'Closed');
  assert.deepEqual(await (await check()).json(),answer);
  assert.equal(calls,1);
  stored=Response.json({...data(),checkedAt:now-61000});
  assert.equal((await (await check()).json()).alerts.length,1);
  assert.equal(calls,2);
});

test('worker: stale sources and errors cannot produce a cached all-clear or act as an open proxy',async()=>{
  const {serve}=await import('../snow-worker/index.mjs');
  let count=0;
  const check=(req,load)=>serve(req,{waitUntil(){}},{match:async()=>null,put:async()=>{count++;}},load);
  for(const load of [async()=>new Response(page(),{headers:{Age:'300'}}),async()=>new Response('down',{status:503}),async()=>new Response('unexpected')]){
    assert.equal((await check(new Request(url),load)).status,503);
  }
  assert.equal((await check(new Request(url,{headers:{Origin:'https://example.invalid'}}))).status,403);
  assert.equal((await check(new Request(url+'?trip=private'))).status,404);
  assert.equal((await check(new Request(url,{method:'POST'}))).status,405);
  assert.equal(count,0);
});
test('expired source retains last successful check timestamp in detail without an all-clear',async()=>{
  const ui=await setup(data());
  ui.change(null,8);
  await ui.check();
  ui.$('snow-open').onclick();
  assert.equal(ui.notice.hidden,false);
  assert.match(ui.$('snow-checked').textContent,/Last successful check/);
  assert.doesNotMatch(ui.$('snow-checked').textContent,/reported open|No current snow gate alerts/);
});
