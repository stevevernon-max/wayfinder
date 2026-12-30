/* Pure timing and GPS rules used by the browser and Node regression tests. */
(function(root,factory){
  const engine=factory();
  if(typeof module==='object' && module.exports)module.exports=engine;
  else root.WayfinderEngine=engine;
})(typeof globalThis==='object'?globalThis:this,()=> {
  'use strict';
  const validMinutes=value=>value!==null && value!==undefined && String(value).trim()!=='' &&
    Number.isFinite(Number(value)) && Number(value)>=0 && Number(value)<=525600;
  const validClock=value=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||'');
  function validatePlan(names,stops,destinationDrive,arrive){
    if(!names.every(name=>typeof name==='string' && name.trim() && !/^home$/i.test(name.trim())))return false;
    return validClock(arrive) && stops.every(s=>validMinutes(s.drive) && validMinutes(s.stay)) &&
      validMinutes(destinationDrive);
  }
  function arrivalTarget(time,now=Date.now()){
    if(!validClock(time))return null;
    const [hours,minutes]=time.split(':').map(Number), date=new Date(now);
    date.setHours(hours,minutes,0,0);
    if(date.getTime()<=now)date.setDate(date.getDate()+1);
    return date.getTime();
  }
  // An unstarted, missed departure rolls forward on the local calendar.
  // Preserve an intentional evening departure until it is actually due.
  function rolloverTarget(target,minutes,now=Date.now()){
    if(!Number.isFinite(target) || !validMinutes(minutes) || !Number.isFinite(now))return target;
    const leave=new Date(target-minutes*60000), today=new Date(now);
    if(leave.getTime()>now)return target;
    const next=new Date(today);
    if(today.getHours()>=17)next.setDate(next.getDate()+1);
    // Calendar days, not 24-hour intervals: preserve local arrival time over DST.
    const day=date=>Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;
    const days=day(next)-day(leave);
    if(days<=0)return target;
    const shifted=new Date(target);
    shifted.setDate(shifted.getDate()+days);
    return shifted.getTime();
  }
  function forecastDeparture(target,minutes,now=Date.now()){
    const stamp=target-minutes*60000;
    return Number.isFinite(stamp) && stamp>=now+5*60000?new Date(stamp).toISOString():null;
  }
  function gpsQuality(position,now=Date.now()){
    const c=position?.coords, age=now-position?.timestamp;
    if(!c || ![c.latitude,c.longitude,c.accuracy,position.timestamp].every(Number.isFinite) ||
      Math.abs(c.latitude)>90 || Math.abs(c.longitude)>180 || c.accuracy<0 || age< -5000 || age>=30000)return 'stale';
    return c.accuracy<=30?'good':c.accuracy<=65?'fair':'poor';
  }
  function refreshInterval({underway,minutesToDeparture,delayMinutes}){
    if(underway)return delayMinutes>=5?5*60000:10*60000;
    if(minutesToDeparture<=60)return 10*60000;
    if(minutesToDeparture<=180)return 20*60000;
    return 30*60000;
  }
  // Compare in the POI's own local calendar, including cross-midnight ranges.
  function openingEstimate(hours,zone,arrival,checkedAt=Date.now()){
    if(hours?.mode!=='nextSevenDays' || !Array.isArray(hours.timeRanges) || !zone ||
      !Number.isFinite(arrival) || !Number.isFinite(checkedAt))return 'unknown';
    const localStamp=stamp=>{
      const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',
        month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(stamp).map(p=>[p.type,p.value]));
      return Date.parse(parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute+':00Z');
    };
    const edge=value=>{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value?.date||'') || !Number.isInteger(value.hour) ||
        value.hour<0 || value.hour>24 || !Number.isInteger(value.minute) || value.minute<0 || value.minute>59 ||
        (value.hour===24 && value.minute!==0))return NaN;
      return Date.parse(value.date+'T00:00:00Z')+(value.hour*60+value.minute)*60000;
    };
    try{
      const point=localStamp(arrival),start=Math.floor(localStamp(checkedAt)/86400000)*86400000;
      if(point<start || point>=start+7*86400000 || !hours.timeRanges.length)return 'unknown';
      const ranges=hours.timeRanges.map(r=>[edge(r.startTime),edge(r.endTime)]);
      if(ranges.some(([a,b])=>!Number.isFinite(a)||!Number.isFinite(b)||b<=a))return 'unknown';
      return ranges.some(([a,b])=>point>=a && point<b)?'open':'closed';
    }catch{return 'unknown';}
  }
  return {validMinutes,validClock,validatePlan,arrivalTarget,rolloverTarget,forecastDeparture,gpsQuality,refreshInterval,openingEstimate};
});
