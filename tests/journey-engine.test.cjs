const {test}=require('node:test');
const assert=require('node:assert/strict');
const e=require('../journey-engine.js');
const n=Date.parse('2026-12-29T10:00:00Z');
test('empty destination and empty stop cannot form a valid schedule',()=>{
  assert.equal(e.validatePlan(['Fort William','','Mallaig'],[{stay:20,drive:15}],40,'15:00'),false);
  assert.equal(e.validatePlan(['Fort William',''],[{stay:20,drive:''}],undefined,'15:00'),false);
});
test('unresolved Home cannot form a valid schedule',()=>assert.equal(e.validatePlan(['Home','Mallaig'],[],40,'15:00'),false));
test('all drive legs must have explicit durations',()=>{
  assert.equal(e.validatePlan(['Fort William','Glenfinnan','Mallaig'],[{stay:20,drive:15}],'','15:00'),false);
  assert.equal(e.validatePlan(['Fort William','Glenfinnan','Mallaig'],[{stay:20,drive:15}],40,'15:00'),true);
  assert.equal(e.validMinutes(0),true);
  for(const value of [null,undefined,'',-1,Infinity,NaN])assert.equal(e.validMinutes(value),false);
});
test('arrival time must be valid',()=>assert.equal(e.validatePlan(['A','B'],[],10,'25:00'),false));
test('arrival date rolls to tomorrow only for a newly selected passed time',()=>{
  assert.equal(e.arrivalTarget('15:00',n),Date.parse('2026-12-29T15:00:00Z'));
  assert.equal(e.arrivalTarget('09:00',n),Date.parse('2026-12-30T09:00:00Z'));
});
test('forecast date includes driving and dwell times; never request past departure',()=>{
  assert.equal(e.forecastDeparture(e.arrivalTarget('15:00',n),120,n),'2026-12-29T13:00:00.000Z');
  assert.equal(e.forecastDeparture(e.arrivalTarget('10:15',n),30,n),null);
});
test('GPS freshness and accuracy are validated independently',()=>{
  const fix=(accuracy,timestamp=n)=>({coords:{latitude:56,longitude:-5,accuracy},timestamp});
  assert.equal(e.gpsQuality(fix(10),n),'good');
  assert.equal(e.gpsQuality(fix(50),n),'fair');
  assert.equal(e.gpsQuality(fix(100),n),'poor');
  assert.equal(e.gpsQuality(fix(10,n-30000),n),'stale');
  assert.equal(e.gpsQuality(fix(10,n+6000),n),'stale');
  assert.equal(e.gpsQuality(fix(-1),n),'stale');
  assert.equal(e.gpsQuality(undefined,n),'stale');
});
test('traffic refresh is adaptive and bounded',()=>{
  assert.equal(e.refreshInterval({underway:true,delayMinutes:5}),300000);
  assert.equal(e.refreshInterval({underway:true,delayMinutes:0}),600000);
  assert.equal(e.refreshInterval({underway:false,minutesToDeparture:30}),600000);
  assert.equal(e.refreshInterval({underway:false,minutesToDeparture:120}),1200000);
  assert.equal(e.refreshInterval({underway:false,minutesToDeparture:240}),1800000);
});
test('opening hours use dated provider ranges and local POI time; outside coverage is unknown',()=>{
  const range={mode:'nextSevenDays',timeRanges:[{startTime:{date:'2026-12-30',hour:22,minute:0},endTime:{date:'2026-12-31',hour:2,minute:0}}]};
  assert.equal(e.openingEstimate(range,'Europe/London',Date.parse('2026-12-31T01:00Z'),Date.parse('2026-12-30T18:00Z')),'open');
  assert.equal(e.openingEstimate(range,'Europe/London',Date.parse('2026-12-31T05:00Z'),Date.parse('2026-12-30T18:00Z')),'closed');
  assert.equal(e.openingEstimate(range,'Europe/London',Date.parse('2027-01-08T01:00Z'),Date.parse('2026-12-30T18:00Z')),'unknown');
  assert.equal(e.openingEstimate(null,'Europe/London',n,n),'unknown');
});

test('17:00 rollover uses local departure day and preserves scheduled arrival clock',()=>{
  const stamp=(day,hour,min=0)=>new Date(2026,11,day,hour,min).getTime();
  const target=stamp(30,15);
  assert.equal(e.rolloverTarget(target,421,stamp(30,16,59)),target);
  assert.equal(e.rolloverTarget(target,421,stamp(30,17)),stamp(31,15));
  assert.equal(e.rolloverTarget(stamp(31,15),421,stamp(30,18)),stamp(31,15));
  assert.equal(e.rolloverTarget(target,421,stamp(31,12)),stamp(31,15));
  assert.equal(e.rolloverTarget(stamp(31,1),600,stamp(30,17)),stamp(32,1));
  assert.equal(e.rolloverTarget(stamp(30,22),60,stamp(30,17)),stamp(30,22));
  assert.equal(e.rolloverTarget(stamp(30,22),60,stamp(30,21)),stamp(31,22));
});
test('17:00 rollover preserves local arrival clock across the spring DST boundary',()=>{
  const target=new Date(2027,2,27,15).getTime();
  const rolled=e.rolloverTarget(target,60,new Date(2027,2,27,17).getTime());
  assert.equal(rolled,new Date(2027,2,28,15).getTime());
});
