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
  return {validMinutes,validClock,validatePlan,arrivalTarget,forecastDeparture,gpsQuality,refreshInterval};
});
