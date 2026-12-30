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
async function setup(initial,hidden=false){
  const elements={},events={},requests=[];
  let result=initial,time=now,check;
  const el=()=>({dataset:{},hidden:true,open:false,children:[],textContent:'',
    append(child){this.children.push(child)},replaceChildren(...children){this.children=children},showModal(){this.open=true}});
  const $=id=>elements[id]??=el();
  const addEventListener=(name,handler)=>events[name]=handler;
  const document={getElementById:$,createElement:el,addEventListener,hidden};
  const window={addEventListener},navigator={onLine:true};
  class Clock extends Date{ static now(){return time} }
  vm.runInNewContext(source,{window,document,navigator,Date:Clock,AbortSignal,setInterval(cb){check=cb},
    fetch:async(url,options)=>{
      requests.push({url,options});
      if(result===null)throw Error('Offline');
      return Response.json(result);
    }});
  window.WayfinderSnowGates.start(g=>g.road==='A9');
  await settle();
  return {$,document,navigator,events,requests,check,notice:$('snow-notice'),label:$('snow-label'),
    change(value,minutes){result=value;time+=minutes*60000;}};
}

test('publisher: incomplete data cannot report all clear, equivalent gates stay distinct',async()=>{
  const {snapshot}=await import('../scripts/check-snow-gates.mjs');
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
  assert.match(ui.requests[0].url,/\/snow-gate-data\/gates.json$/);
});
test('closure: one compact warning, detail order prioritises the trip, reopens automatically',async()=>{
  const ui=await setup(data(glencoe));
  assert.equal(ui.notice.hidden,false);
  assert.equal(ui.notice.dataset.tone,'closed');
  assert.equal(ui.label.textContent,'A82 Glencoe · Snow gate closed');
  ui.change(data(glencoe,a9),5);
  await ui.check();
  assert.match(ui.label.textContent,/2 snow gates closed/);
  ui.$('snow-open').onclick();
  assert.equal(ui.$('snow-dialog').open,true);
  const rows=ui.$('snow-list').children;
  assert.equal(rows.length,2);
  assert.match(rows[0].textContent,/A9 · Dalwhinnie/);
  assert.match(rows[0].children[0].textContent,/Near your route/);
  ui.change(data(),5);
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
    assert.match(ui.label.textContent,/Check status/);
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
  assert.match(ui.label.textContent,/Check status/);
  ui.change({...data(),checkedAt:now+31*60000},0);
  ui.navigator.onLine=true;
  ui.events.online();
  await settle();
  assert.equal(ui.notice.hidden,true);
});
