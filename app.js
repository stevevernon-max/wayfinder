(() => {
  'use strict';
  const engine=window.WayfinderEngine;
  const KEY='wayfinder.v1', TRIPS='wayfinder.trips.v1';
  const isHomeAlias=value=>/^home$/i.test(String(value||'').trim());
  const cleanHomeAddress=value=>typeof value==='string' && !isHomeAlias(value)?value.trim():'';
  const validHomeCoordinate=value=>{
    if(typeof value!=='string' || !/^-?\d{1,3}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?$/.test(value))return false;
    const [lat,lon]=value.split(',').map(Number);
    return Math.abs(lat)<=90 && Math.abs(lon)<=180;
  };
  const defaults={start:'Home',destination:'',arrive:'15:00',homeAddress:'',provider:'tomtom',adapterUrl:'',stops:[]};
  let state={...defaults};
  try { state={...defaults,...JSON.parse(localStorage.getItem(KEY)||'{}'),provider:'tomtom'}; } catch {}
  delete state.apiKey;
  state.homeAddress=cleanHomeAddress(state.homeAddress);
  if(!state.homeAddress || !validHomeCoordinate(state.homeCoordinate))delete state.homeCoordinate;
  let trips=[]; try { trips=JSON.parse(localStorage.getItem(TRIPS)||'[]'); if(!Array.isArray(trips)) trips=[]; } catch {}
  const $=id=>document.getElementById(id);
  // Safari can scroll the plan behind a modal even when its controls are inert.
  // Anchor the body before native focus and release it only on actual close.
  function showPlanDialog(panel,opener){
    if(panel.open)return;
    const root=document.documentElement, y=window.scrollY;
    root.style.setProperty('--plan-offset',-y+'px');
    root.classList.add('plan-dialog-open');
    const restore=()=>{
      panel.removeEventListener('close',restore);
      root.classList.remove('plan-dialog-open');
      root.style.removeProperty('--plan-offset');
      window.scrollTo({top:y,behavior:'instant'});
      if(opener?.isConnected)opener.focus({preventScroll:true});
    };
    panel.addEventListener('close',restore);
    try{panel.showModal();}
    catch(error){restore();throw error;}
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=v=>Math.max(0,Math.floor(Number(v)||0));
  const mins=val=>{const [h,m]=String(val||'0:0').split(':').map(Number);return (h||0)*60+(m||0)};
  const clock=m=>{m=(m%1440+1440)%1440;return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`};
  const duration=m=>`${Math.floor(m/60)?`${Math.floor(m/60)}h `:''}${m%60}m`;
  function departureStatus(seconds,late,walking,roundedLateMinutes=Math.round(seconds/60)){
    const action=walking?'Walk back':'Leave';
    if(!seconds)return action+' now';
    const minutes=late?roundedLateMinutes:Math.floor(seconds/60);
    const time=seconds<60?seconds+'s':minutes<60?minutes+' min':
      minutes%60?duration(minutes):minutes/60+'h';
    if(!late)return action+' in '+time;
    return walking?'Walk back '+time+' overdue':time+' late';
  }
  const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch{status('Could not save settings on this device. Check available storage.')}};
  const status=s=>{$('status').textContent=s};
  const loc=v=>isHomeAlias(v)?(state.homeAddress||'Home'):String(v||'').trim();
  const shortPlace=value=>/^Current Location \[/.test(String(value))?'Current Location':String(value||'').split(',').slice(0,2).join(',').trim();
  const localStores=[
    {match:/^mowi(?: scotland)?$/i,name:'Mowi Scotland - Lochailort',address:'Mowi Scotland - Lochailort, Inverness-shire, PH38 4LZ'},
    {match:/^morrisons(?:\s+(?:fort|for)(?:\s+william)?)?$/i,name:'Morrisons Fort William',address:'An Aird Road, Fort William, PH33 6AN'},
    {match:/^(?:m\s*&\s*s|marks and spencer)(?:\s+fort(?:\s+william)?)?$/i,name:'M&S Fort William',address:'Fort William Retail Park, North Road, Fort William'}
  ];
  const normalisePlaceQuery=value=>String(value||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
  const preferredStore=query=>{
    const text=normalisePlaceQuery(query);
    return localStores.find(store=>store.match.test(text) || text.toLowerCase()===store.name.toLowerCase()
      || text.toLowerCase().startsWith(store.name.toLowerCase()+','));
  };
  const storeSearchName=store=>store.address.toLowerCase().startsWith(store.name.toLowerCase())
    ?store.address:store.name+', '+store.address;
  const morrisons=localStores.find(store=>store.name==='Morrisons Fort William');
  const isMorrisonsSearch=value=>preferredStore(value)===morrisons
    || normalisePlaceQuery(value).toLowerCase()===morrisons.address.toLowerCase();
  const placeLabel=place=>{
    const name=place.poi?.name?.trim() || '';
    const address=place.address?.freeformAddress?.trim() || '';
    return name && address && !address.toLowerCase().startsWith(name.toLowerCase())?name+', '+address:name||address;
  };
  const resolvedPlaceLabels=new Map(Object.entries(state.placeLabels||{}));
  const mapsUrl=(place,coord)=>'https://maps.apple.com/?'+(coord
    ? 'll='+encodeURIComponent(coord)+'&q='+encodeURIComponent(shortPlace(place))
    : 'q='+encodeURIComponent(place));
  if(state.morrisonsLookupVersion!==1){
    const wrongLabels=new Set([...resolvedPlaceLabels].filter(([query,label])=>isMorrisonsSearch(query) && /wash[\s.-]*me/i.test(label)).map(([,label])=>label));
    let repairedTrips=false;
    for(const plan of [state,...trips]){
      for(const field of ['start','destination']){
        if(wrongLabels.has(plan[field])){plan[field]=morrisons.name;repairedTrips ||= plan!==state;}
      }
      for(const stop of plan.stops||[]){
        if(wrongLabels.has(stop.name)){stop.name=morrisons.name;repairedTrips ||= plan!==state;}
      }
    }
    for(const key of Object.keys(state.places||{})){
      if(isMorrisonsSearch(key))delete state.places[key];
    }
    for(const query of [...resolvedPlaceLabels.keys()]){
      if(isMorrisonsSearch(query))resolvedPlaceLabels.delete(query);
    }
    state.placeLabels=Object.fromEntries(resolvedPlaceLabels);
    if([state.start,...state.stops.map(stop=>stop.name),state.destination].some(isMorrisonsSearch))delete state.cachedRoute;
    state.morrisonsLookupVersion=1;
    persist();
    if(repairedTrips)try{localStorage.setItem(TRIPS,JSON.stringify(trips));}catch{status('Corrected trip names could not be saved on this device.');}
  }
  let routeData=state.cachedRoute, timelineEvents=[], gpsFix, gpsWatch, arrivalMargin=null;
  function newJourneyTracking(signature=''){
    return {version:2,signature,leftAt:null,origin:null};
  }
  const savedTracking=state.journeyTracking;
  let departureTracking=savedTracking?.version===2 && savedTracking.leftAt
    && (!savedTracking.arrivedAt || Date.now()-savedTracking.arrivedAt<3600000)
    ? savedTracking : newJourneyTracking();
  let departureSample, arrivalSample, stopArrivalSample;
  function beginJourney(route,timestamp){
    if(departureTracking.signature!==route.signature)departureTracking=newJourneyTracking(route.signature);
    departureTracking.targetArrival=plannedTarget();
    departureTracking.leftAt=timestamp;
    departureSample=undefined;
  }
  function trackDeparture(position){
    const route=currentRoute();
    if(!route || !planValid() || engine.gpsQuality(position)!=='good')return;
    if(departureTracking.signature!==route.signature){
      if(departureTracking.leftAt){
        departureTracking.signature=route.signature;
        departureTracking.liveLeg=0;
      }else departureTracking=newJourneyTracking(route.signature);
    }
    const fix=position.coords;
    const distanceTo=coordinate=>{
      const [latitude,longitude]=coordinate.split(',').map(Number);
      return 111000*Math.hypot(fix.latitude-latitude,
        (fix.longitude-longitude)*Math.cos(latitude*Math.PI/180));
    };
    const startDistance=distanceTo(route.coords[0]);
    if(departureTracking.leftAt){
      if(departureTracking.manualRewind)return;
      const nearFinal=(!Number.isFinite(fix.speed) || fix.speed<=3) && !departureTracking.arrivedAt && !departureTracking.manualStop &&
        (departureTracking.liveLeg||0)>=state.stops.length &&
        position.timestamp-departureTracking.leftAt>=20000 &&
        distanceTo(route.coords.at(-1))+fix.accuracy<=120;
      if(!nearFinal){arrivalSample=undefined;return;}
      const previous=arrivalSample;
      if(!previous || previous.tracking!==departureTracking || position.timestamp-previous.timestamp>30000){
        arrivalSample={tracking:departureTracking,timestamp:position.timestamp};return;
      }
      if(position.timestamp-previous.timestamp>=5000){
        arrivalSample=undefined;
        departureTracking.arrivedAt=position.timestamp;
        delete departureTracking.manualStop;
        departureTracking.completedMargin=departureTracking.targetArrival
          ? Math.round((departureTracking.targetArrival-position.timestamp)/60000) : null;
      }
      return;
    }
    // Capture the phone's position near Start so geocoding offsets cannot trigger departure.
    if(!departureTracking.origin){
      if(startDistance<=150){
        departureTracking.origin=fix.latitude+','+fix.longitude;
        departureTracking.originAt=position.timestamp;
      }
      return;
    }
    const match=roadProgress(route.paths?.[0],fix);
    if(!match || match.distance>Math.max(40,fix.accuracy*1.5)){
      departureSample=undefined;
      return;
    }
    const previous=departureSample;
    const elapsed=previous?.tracking===departureTracking?(position.timestamp-previous.position.timestamp)/1000:Infinity;
    if(elapsed<8)return;
    departureSample={tracking:departureTracking,position,along:match.along};
    if(elapsed>45 || distanceTo(departureTracking.origin)-fix.accuracy<80)return;
    const before=previous.position.coords;
    const speed=Number.isFinite(fix.speed) && Number.isFinite(before.speed)
      ? Math.min(fix.speed,before.speed)
      : (metresBetween(fix,before)-fix.accuracy-before.accuracy)/elapsed;
    if(speed>=5 && match.along-previous.along>=25)beginJourney(route,position.timestamp);
  }

  const metresBetween=(a,b)=> {
    const rad=Math.PI/180, lat=(a.latitude+b.latitude)/2*rad;
    return Math.hypot((a.latitude-b.latitude)*111195*rad/(Math.PI/180),
      (a.longitude-b.longitude)*111195*Math.cos(lat));
  };
  function recordStop(index,position,automatic=false){
    const route=currentRoute();
    if(!route || !state.stops[index] || departureTracking.manualStop?.signature===route.signature)return;
    const coord=position?.coords && position.coords.accuracy<=65
      ? {latitude:position.coords.latitude,longitude:position.coords.longitude}
      : null;
    delete departureTracking.manualRewind;
    departureTracking.manualStop={signature:route.signature,index,arrivedAt:position?.timestamp||Date.now(),
      parkedAt:coord,automatic};
    departureTracking.liveLeg=index;
    state.journeyTracking=departureTracking;
    persist();
  }
  function detectStopArrival(position){
    const route=currentRoute(),tracking=departureTracking;
    if(!route || !tracking.leftAt || tracking.arrivedAt || tracking.signature!==route.signature
      || tracking.manualStop || !['good','fair'].includes(engine.gpsQuality(position)) || position.coords.accuracy>50)return;
    const index=tracking.liveLeg||0;
    if(index>=state.stops.length || !n(state.stops[index].stay))return;
    const point=route.coords[index+1];
    if(!point)return;
    const [latitude,longitude]=point.split(',').map(Number);
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return;
    const nearby=metresBetween(position.coords,{latitude,longitude})+position.coords.accuracy<=85;
    if(!nearby || (Number.isFinite(position.coords.speed) && position.coords.speed>3)){
      stopArrivalSample=undefined;return;
    }
    const previous=stopArrivalSample;
    if(!previous || previous.tracking!==tracking || previous.index!==index || position.timestamp-previous.timestamp>30000){
      stopArrivalSample={tracking,index,timestamp:position.timestamp};return;
    }
    if(position.timestamp-previous.timestamp>=5000){stopArrivalSample=undefined;recordStop(index,position,true);}
  }
  let parkedDepartureSample;
  function detectStopDeparture(position){
    const route=currentRoute(), tracking=departureTracking, stop=tracking.manualStop;
    if(!route || tracking.arrivedAt || stop?.signature!==route.signature
      || position.coords.accuracy>50 || Date.now()-position.timestamp>30000)return;
    const fix=position.coords;
    const previous=parkedDepartureSample;
    parkedDepartureSample={stop,position};
    const point=route.coords[stop.index+1]?.split(',').map(Number);
    const parked=stop.parkedAt || (point && {latitude:point[0],longitude:point[1]});
    if(!parked)return;
    if(tracking.manualRewind){
      if(metresBetween(fix,parked)>50)return;
      delete tracking.manualRewind;
    }
    const away=metresBetween(fix,parked)-fix.accuracy;
    if(away<100)return;
    // A distant fix also recovers a stop if the app missed the drive while suspended.
    if(away<5000){
      if(previous?.stop!==stop)return;
      const before=previous.position;
      const seconds=(position.timestamp-before.timestamp)/1000;
      if(seconds<=0 || seconds>45)return;
      const measuredSpeed=(metresBetween(fix,before.coords)-fix.accuracy-before.coords.accuracy)/seconds;
      const movingByCar=(fix.speed>=4 && before.coords.speed>=4) || measuredSpeed>=4;
      if(!movingByCar || metresBetween(fix,parked)<=metresBetween(before.coords,parked))return;
    }
    leaveTrackedStop(tracking,stop);
  }

  function leaveTrackedStop(tracking,stop){
    delete tracking.manualRewind;
    tracking.liveLeg=Math.max(tracking.liveLeg||0,stop.index+1);
    delete tracking.manualStop;
    parkedDepartureSample=undefined;
    walkingEstimate=null;
    delete tracking.lastProgress;
  }
  const weather=new Map();
  const total=()=>state.stops.reduce((a,s)=>a+n(s.drive)+n(s.stay),0)+n(state.destinationDrive);
  function planValid(){return engine.validatePlan(routeNames(),state.stops,state.destinationDrive,state.arrive);}
  function plannedTarget(){
    const now=Date.now(), signature=JSON.stringify([routeNames(),state.arrive]);
    const saved=state.plannedTarget;
    const previous=saved?.signature===signature && Number.isFinite(saved.timestamp);
    const base=previous?saved.timestamp:engine.arrivalTarget(state.arrive,now)??now;
    if(!planValid())return base;
    const timestamp=!departureTracking.leftAt && !departureTracking.arrivedAt
      ?engine.rolloverTarget(base,total(),now):base;
    if(timestamp!==base){
      // Traffic for the missed departure is not a forecast for the new day.
      const route=currentRoute();
      if(route){route.checkedAt=0;route.forecastReliable=false;route.plannedDeparture=null;}
    }
    if(!previous || timestamp!==base){state.plannedTarget={signature,timestamp};persist();}
    return timestamp;
  }
  function departure(){return new Date(plannedTarget()-total()*60000);}
  function routeConfidence(now=Date.now()){
    const route=currentRoute();
    if(!route || !Number.isFinite(route.checkedAt))return 'estimate';
    return now-route.checkedAt<=30*60000 && route.forecastReliable!==false?'checked':'estimate';
  }
  function renderStops(){ $('stops').innerHTML=(state.stops.length ? '<div class="stop-head" aria-hidden="true"><span></span><span>Stops</span><span>Stay</span></div>' : '')+state.stops.map((s,i)=>`<div class="stop-row" data-i="${i}"><button type="button" class="reorder" data-reorder="${i}" aria-label="Reorder stop ${i+1}. Drag or use the up and down arrow keys." title="Drag to reorder">≡</button><div class="stop-place"><a class="map-link" data-map="${i}" aria-label="Open stop ${i+1} in Apple Maps"></a><textarea rows="2" autocomplete="off" data-field="name" aria-label="Stop ${i+1}" placeholder="Stop ${i+1}">${esc(shortPlace(s.name))}</textarea></div><select class="stop-time stay-time" data-field="stay" aria-label="Stay minutes at stop ${i+1}">${Array.from({length:61},(_,k)=>k*5).map(v=>`<option value="${v}" ${n(s.stay)===v?'selected':''}>${v}</option>`).join('')}</select><button class="remove" data-remove="${i}" aria-label="Remove stop">×</button></div>`).join(''); }
  function render(){
    closeLookup();
    $('start').value=shortPlace(state.start);
    $('destination').value=shortPlace(state.destination);
    $('destination-drive').value=state.destinationDrive ?? '';
    renderStops();
    renderTrips();
    updatePlan();
  }
  function updatePlan(){
    state.journeyTracking=departureTracking;
    $('destination-clear').hidden=!$('destination').value;
    const driving=state.stops.reduce((sum, stop)=>sum+n(stop.drive), n(state.destinationDrive));
    const staying=total()-driving;
    const [hour, minute]=state.arrive.split(':');
    $('arrive-open').innerHTML='Arrive by <b>'+esc(hour)+':'+esc(minute)+'</b>';
    $('arrive-open').setAttribute('aria-label', 'Arrive by '+state.arrive+', change time');
    $('total-time').textContent=planValid()?duration(total()):'—';
    $('drive-time').textContent=duration(driving);
    $('stay-time').textContent=duration(staying);
    renderTimeline();
    setMaps();
    persist();
    tick();
  }
  function journeyIcon(kind){
    const shapes={
      Forest:'<path d="M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4"/>',
      Car:'<path d="M3 17V12L6 6H18L21 12V17ZM3 12H21M6 15H7M17 15H18M5 17V19M19 17V19"/>',
      Start:'<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>',
      End:'<path d="M5 22V3m0 1h14l-3 5 3 5H5"/>',
      Charging:'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
      Toilets:'<circle cx="12" cy="4" r="2"/><path d="M8 9h8v6h-2v7m-4 0v-7H8z"/>',
      Parking:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M10 17V7h3a3 3 0 0 1 0 6h-3"/>',
      Food:'<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M18 3c-3 4-3 8 0 10h2V3m0 10v8"/>',
      Shop:'<path d="M3 4h2l3 12h10l3-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
      Sight:'<path d="m2 19 7-12 4 7 3-4 6 9z"/>',
      Stop:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
      Rain:'<path d="M3 12a9 9 0 0 1 18 0H3zm9 0v7a2 2 0 0 0 4 0M12 1v2"/>'
    };
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(shapes[kind]||shapes.Stop)+'</svg>';
  }
  function placeType(title,facility){
    if(/\bforest\b/i.test(title) && !facility)return {label:"Forest"};
    if(facility==='charger' || /\b(charg(?:er|ing)|supercharger|bp pulse|tesla)\b/i.test(title))return {icon:'⚡',label:'Charging'};
    if(facility==='toilet' || /\b(toilets?|restrooms?)\b/i.test(title))return {icon:'🚻',label:'Toilets'};
    if(facility==='parking' || /\b(car parks?|parking|park and ride)\b/i.test(title))return {icon:'🅿️',label:'Parking'};
    if(/\b(mcdonald'?s?|restaurant|cafe|café|burger|food|kfc|greggs|pub|inn)\b/i.test(title))return {icon:'🍔',label:'Food'};
    if(/\b(morrisons|aldi|tesco|lidl|m&s|shop|supermarket|sainsbury'?s?|asda|co-op)\b/i.test(title))return {icon:'🛒',label:'Shop'};
    if(/\b(falls?|waterfall|glen|viewpoint|trail|beach|castle|loch|museum|walk|visitor cent(?:re|er)|gardens?)\b/i.test(title))return {icon:'🥾',label:'Sight'};
    return {icon:'📍',label:'Stop'};
  }
  function timeOnDay(value,stamp){
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||''))return null;
    const date=new Date(stamp),[hours,minutes]=value.split(':').map(Number);
    date.setHours(hours,minutes,0,0);
    return date.getTime();
  }
  function timingBadges(event){
    const place=event.range?state.stops[event.location-1]:state;
    const closing=event.range?place.closes:state.destinationCloses;
    const deadline=event.range?place.arrivalBy:state.destinationArrivalBy;
    const badges=[];
    const closes=timeOnDay(closing,event.forecastTime);
    if(closes!==null){
      const slack=Math.round((closes-event.time)/60000);
      badges.push('<span class="timeline-pill '+(slack<=5?'warning-pill':'neutral-pill')+'">Closes '+esc(closing)
        +(slack<0?' · visit ends '+Math.abs(slack)+' min after closing':slack<=5?' · '+slack+' min spare':'')+'</span>');
    }
    const due=timeOnDay(deadline,event.forecastTime);
    if(due!==null){
      const slack=Math.round((due-event.forecastTime)/60000);
      badges.push('<span class="timeline-pill '+(slack<=5?'warning-pill':'neutral-pill')+'">'
        +(slack<0?Math.abs(slack)+' min past arrival deadline':slack+' min arrival buffer')+'</span>');
    }
    return badges.join('');
  }
  function renderTimeline(){
    if(!state.destination.trim()){ timelineEvents=[]; $('timeline').innerHTML='<div class="empty">Add a destination to see your plan.</div>'; return; }
    if(!planValid()){timelineEvents=[];$('timeline').innerHTML='<div class="empty">Complete every stop and update travel times to see your plan.</div>';return;}
    const start=departureTracking.targetArrival && departureTracking.signature===JSON.stringify(routeNames()) ? departureTracking.targetArrival-total()*60000 : departure().getTime();
    let time=start;
    const names=routeNames();
    const route=currentRoute();
    const events=[{time,title:shortPlace(state.start||'Home').split(',')[0],location:0,forecastTime:start}];
    state.stops.forEach((stop,index)=>{
      time+=n(stop.drive)*60000;
      const arrival=time;
      time+=n(stop.stay)*60000;
      events.push({time,forecastTime:arrival,title:(stop.name||'Stop').split(',')[0].trim(),range:true,
        location:index+1,facility:stop.facility,delay:route?.delays[index],note:n(stop.stay)?n(stop.stay)+' min stay':''});
    });
    time+=n(state.destinationDrive)*60000;
    events.push({time,forecastTime:time,title:(state.destination).split(',')[0].trim(),
      location:names.length-1,delay:route?.delays.at(-1)});
    timelineEvents=events;
    $('timeline').innerHTML=events.map((event,index)=>{
      const next=events[index+1];
      const driveMinutes=next?Math.max(0,(next.forecastTime-event.time)/60000):0;
      const stayMinutes=Math.max(0,(event.time-event.forecastTime)/60000);
      const driveHeight=next?Math.max(8,driveMinutes*.95):0;
      const stayHeight=stayMinutes*.95;
      const coord=route?.coords[event.location] || selectedPlaces.get(names[event.location]);
      const hourly=weather.get(coord);
      const hour=Math.ceil(event.forecastTime/3600000)*3600;
      const probability=hourly?.precipitation_probability[hourly.time.indexOf(hour)];
      const rain=Number.isFinite(probability) && probability>20?'<span class="rain'+(probability>50?' rain-high':'')+'" title="Hourly precipitation probability">'+journeyIcon('Rain')+' '+probability+'%</span>':'';
      const timeText=stamp=>{
        const date=new Date(stamp);
        return clock(date.getHours()*60+date.getMinutes());
      };
      const loop=names[0]===names.at(-1) || (route?.coords?.length && metresBetween(walkBackPoint(route.coords[0]),walkBackPoint(route.coords.at(-1)))<=100);
      const times=event.location===0?'<small>Leave</small><time>'+timeText(event.time)+'</time>'
        :event.range?'<time><small>Arr</small> '+timeText(event.forecastTime)+'</time><time class="stop-end-time"><small>Dep</small> '+timeText(event.time)+'</time>'
        :'<small>'+(loop?'Arrive back':'Arrive')+'</small><time>'+timeText(event.time)+'</time>';
      const delayReason=route?.reasons[event.location-1]||'Reason unavailable';
      const significantDelay=event.delay>=5;
      const roadworks=event.delay>=5 && delayReason.includes('Roadworks');
      const delayText=event.delay>=5?'+'+event.delay+(event.delay===1?' minute':' minutes'):'';
      const delay=roadworks
        ? '<span class="timeline-pill roadworks-pill'+(significantDelay?' warning-pill':'')+'" title="'+esc(delayReason)+'">Roadworks · '+delayText+'</span>'
        : delayText?' <span class="inline-delay'+(significantDelay?' warning-delay':'')+'" title="'+esc(delayReason)+'">'+delayText+'</span>':'';
      const facility=event.facility || (
        /\b(public toilets?|restrooms?)\b/i.test(event.title)?'toilet':
        /\b(charging station|ev charger|supercharger|bp pulse)\b/i.test(event.title)?'charger':
        /\b(car parks?|parking|park and ride|park & ride)\b/i.test(event.title)?'parking':'');
      const facilityLabel={charger:'Charging',toilet:'Toilets'}[facility];
      const type=placeType(event.title,facility);
      const details=(event.note?'<small>'+esc(event.note)+' · Leave '+timeText(event.time)+'</small>':'')
        +(facilityLabel?'<span class="timeline-pill facility-pill">'+facilityLabel+'</span>':'')
        +(roadworks?delay:'')+(event.location>0?timingBadges(event):'');
      const endpoint=event.location===0?'S':event.location===names.length-1?'E':'';
      const markerLabel=endpoint==='S'?'Start':endpoint==='E'?'End':type.label;
      const marker=journeyIcon(markerLabel);
      const track='<span class="track'+(marker?' facility-track':'')+(endpoint==='S'?' endpoint-start':endpoint==='E'?' endpoint-end':'')+'">'+(marker?'<span class="facility-marker" role="img" aria-label="'+markerLabel+'">'+marker+'</span>':'')
        +(event.location<events.length-1?'<span class="timeline-segments" aria-hidden="true">'+'<i></i>'+'</span>':'')+'</span>';
      return '<div class="event" style="--leg-height:'+driveHeight+'px;--stay-height:'+stayHeight+'px"><div class="event-times">'+times+'</div>'+track+'<div>'
        +(index===1?'<span class="wf-next-label">'+(next?'Next stop':'Destination')+'</span>':'')
        +'<div class="event-heading"><b'+(significantDelay?' class="roadworks-location"':'')+'>'+esc(event.title)+(roadworks?'':delay)+'</b>'+rain+'</div>'
        +(details?'<div class="event-details">'+details+'</div>':'')
+(next?'<div class="leg-drive">'+journeyIcon('Car')+duration(Math.round(driveMinutes))+' drive</div>':'')+'</div></div>';
    }).join('');
    drawProgress();
  }
  function routeNames(){
    return [state.start,...state.stops.map(stop=>stop.name),state.destination].map(value=>{
      const name=loc(value);
      const store=preferredStore(name);
      return store?storeSearchName(store):name;
    });
  }
  function currentRoute(){
    return routeData?.signature===JSON.stringify(routeNames()) ? routeData : null;
  }

  async function loadWeather(coords){
    const unique=[...new Set(coords.filter(Boolean))];
    if(!unique.length)return;
    const points=unique.map(coord=>coord.split(','));
    const params=new URLSearchParams({
      latitude:points.map(point=>point[0]).join(','),
      longitude:points.map(point=>point[1]).join(','),
      hourly:'precipitation_probability', timeformat:'unixtime', past_days:'1', forecast_days:'3'
    });
    try{
      const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(12000)});
      if(!response.ok)return;
      const body=await response.json();
      const forecasts=Array.isArray(body)?body:[body];
      forecasts.forEach((forecast,index)=>{
        if(forecast.hourly?.time && forecast.hourly?.precipitation_probability)weather.set(unique[index],forecast.hourly);
      });
      renderTimeline();
    }catch{ /* Forecasts are optional when offline or unavailable. */ }
  }

  // Match GPS to the closest point on the road geometry for the scheduled leg.
  function roadProgress(points,fix){
    if(!points || points.length<2)return null;
    const scale=Math.cos(fix.latitude*Math.PI/180);
    let totalDistance=0,bestDistance=Infinity,bestAlong=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const x=(b.longitude-a.longitude)*scale,y=b.latitude-a.latitude;
      const length=Math.hypot(x,y);
      if(!length)continue;
      const px=(fix.longitude-a.longitude)*scale,py=fix.latitude-a.latitude;
      const fraction=Math.max(0,Math.min(1,(px*x+py*y)/(length*length)));
      const distance=Math.hypot(px-fraction*x,py-fraction*y);
      if(distance<bestDistance){bestDistance=distance;bestAlong=totalDistance+fraction*length;}
      totalDistance+=length;
    }
    const distance=bestDistance*111000;
    return totalDistance
      ? {progress:bestAlong/totalDistance,distance,along:bestAlong*111000} : null;
  }
  let walkingEstimate=null, walkingRequest=null, lastWalkingAttempt;
  function updateWalkingEstimate(position,parkedAt,context){
    if(!parkedAt || !position || position.coords.accuracy>65)return;
    const point=position.coords, now=Date.now();
    if(walkingRequest || (lastWalkingAttempt?.context===context && now-lastWalkingAttempt.time<30000)
      || (walkingEstimate?.context===context && now-walkingEstimate.time<45000
        && metresBetween(point,walkingEstimate.from)<45))return;
    lastWalkingAttempt={context,time:now};
    const request=walkingRequest={context};
    void (async ()=>{
      try{
        const coords=[point.latitude+','+point.longitude,parkedAt.latitude+','+parkedAt.longitude];
        const response=await tomTom({coords,pedestrian:true});
        if(!response.ok)return;
        const summary=(await response.json()).routes?.[0]?.summary;
        if(summary && Number.isFinite(summary.travelTimeInSeconds)
          && (departureTracking.manualStop===context || (!departureTracking.leftAt && currentRoute()===context))){
          walkingEstimate={context,from:{latitude:point.latitude,longitude:point.longitude},
            time:Date.now(),seconds:summary.travelTimeInSeconds,metres:summary.lengthInMeters};
          tick();
        }
      }catch{/* Fall back to approximate walking distance. */}
      finally{if(walkingRequest===request)walkingRequest=null;}
    })();
  }
  function recentWalkingRoute(context,point,now){
    return walkingEstimate?.context===context && now-walkingEstimate.time<90000
      && metresBetween(point,walkingEstimate.from)<100;
  }
  let walkBackArrivalFix;
  function clearWalkBackProgress(){
    walkBackArrivalFix=undefined;
    if(!state.walkBackProgress)return;
    delete state.walkBackProgress;
    persist();
  }
  function walkBackPoint(coordinate){
    const [latitude,longitude]=coordinate.split(',').map(Number);
    return {latitude,longitude};
  }
  function startWalkBack(route,position,now){
    const point=position?.coords;
    let start=route?.coords[0];
    if(!start || !point || point.accuracy>30 || now-position.timestamp>30000)return null;
    const savedStart=state.walkBackProgress?.start;
    if(savedStart){
      if(metresBetween(walkBackPoint(savedStart),walkBackPoint(start))<=50)start=savedStart;
      else clearWalkBackProgress();
    }
    const car=walkBackPoint(start);
    const distance=metresBetween(point,car);
    if(!Number.isFinite(distance))return null;
    if(distance-point.accuracy<50){
      if(state.walkBackProgress && distance+point.accuracy<=50){
        const timestamp=position.timestamp;
        const elapsed=timestamp-(walkBackArrivalFix ?? timestamp);
        if(elapsed>=10000 && elapsed<=45000)clearWalkBackProgress();
        else if(walkBackArrivalFix===undefined || elapsed>45000)walkBackArrivalFix=timestamp;
      }else walkBackArrivalFix=undefined;
      return null;
    }
    walkBackArrivalFix=undefined;
    const previous=Number(state.walkBackProgress?.farthest)||0;
    const farthest=Math.max(previous,Math.ceil(distance/5)*5);
    if(farthest!==previous){
      state.walkBackProgress={start,farthest};
      persist();
    }
    if(!document.hidden)updateWalkingEstimate(position,car,route);
    const estimate=walkBackEstimate(route,position,car,now);
    return {...estimate,distance, progress:(1-distance/farthest)*100};

  }
  const timerString=milliseconds=>{
    const seconds=Math.max(0,Math.ceil(Math.abs(milliseconds)/1000));
    return String(Math.floor(seconds/3600)).padStart(2,'0')+':'
      +String(Math.floor(seconds%3600/60)).padStart(2,'0')+':'
      +String(seconds%60).padStart(2,'0');
  };
  let liveEstimate, lastLiveRequest, liveRequestPending=false;
  function refreshLiveEstimate(route,leg,position){
    const fix=position.coords;
    const now=Date.now();
    const previous=lastLiveRequest;
    if(document.hidden || navigator.onLine===false || liveRequestPending || (previous && now-previous.time<5*60000))return;
    const tracking=departureTracking;
    lastLiveRequest={route,leg,time:now,latitude:fix.latitude,longitude:fix.longitude};
    liveRequestPending=true;
    const coords=[fix.latitude+','+fix.longitude,...route.coords.slice(leg+1)];
    void (async ()=>{
      try{
        const response=await tomTom({coords,chargerDrive:true});
        if(!response.ok)return;
        const seconds=(await response.json()).routes?.[0]?.summary?.travelTimeInSeconds;
        if(Number.isFinite(seconds) && currentRoute()===route && departureTracking===tracking
          && !tracking.arrivedAt)liveEstimate={route,tracking,leg,time:now,seconds};
      }catch{ /* Keep the estimate from the planned route while live routing is unavailable. */ }
      finally{liveRequestPending=false;}
    })();
  }

  let walkingPaceSample;
  function observeWalkingPace(position,context){
    if(position.coords.accuracy>20)return;
    const previous=walkingPaceSample;
    if(!previous || previous.context!==context){walkingPaceSample={position,context};return;}
    const seconds=(position.timestamp-previous.position.timestamp)/1000;
    if(seconds<20)return;
    walkingPaceSample={position,context};
    if(seconds>90 || position.coords.speed>2.5 || previous.position.coords.speed>2.5)return;
    let metres=metresBetween(position.coords,previous.position.coords);
    if(metres/seconds>2.5)return;
    if(metres<Math.max(position.coords.accuracy,previous.position.coords.accuracy)*1.5)return;
    const saved=state.walkingPace || {metres:0,seconds:0};
    const weight=saved.seconds>600?600/saved.seconds:1;
    state.walkingPace={metres:saved.metres*weight+metres,seconds:saved.seconds*weight+seconds};
    persist();
  }
  function walkBackEstimate(context,position,car,now){
    if(!car || !position || position.coords.accuracy>30 || now-position.timestamp>30000)return null;
    const straight=metresBetween(position.coords,car);
    if(!Number.isFinite(straight))return null;
    if(straight>50)observeWalkingPace(position,context);
    const measured=state.walkingPace?.seconds>=60;
    const pace=measured?Math.max(.4,Math.min(1.3,state.walkingPace.metres/state.walkingPace.seconds)):1;
    const routed=recentWalkingRoute(context,position.coords,now);
    const distance=straight<=50?straight:routed && Number.isFinite(walkingEstimate.metres)
      ?Math.max(straight,walkingEstimate.metres):straight*1.3;
    const milliseconds=straight<=50?0:Math.max(routed?walkingEstimate.seconds*1000:0,distance/pace*1000);
    return {straight,distance,milliseconds,routed,measured};
  }
  function parkedReturn(stop,position,now){
    if(!stop?.parkedAt || !position || position.coords.accuracy>30 || now-position.timestamp>30000)return null;
    const estimate=walkBackEstimate(stop,position,stop.parkedAt,now);
    if(!estimate)return null;
    const distance=estimate.straight;
    const farthest=Math.max(Number(stop.farthestMetres)||0,Math.ceil(distance/5)*5);
    if(stop.returnSampleAt!==position.timestamp){
      const last=stop.returnDistance;
      if(Number.isFinite(last)){
        if(distance<last-15 || farthest-distance>Math.max(30,position.coords.accuracy*2))stop.returning=true;
        if(distance>last+30)stop.returning=false;
      }
      stop.returnDistance=distance;
      stop.returnSampleAt=position.timestamp;
      stop.farthestMetres=farthest;
      state.journeyTracking=departureTracking;
      persist();
    }
    return {...estimate,distance,progress:distance<=50?100:farthest?Math.max(0,Math.min(100,(1-distance/farthest)*100)):0,
      returning:Boolean(stop.returning)};
  }
  function parkedDepartureOptions(stop,walk,now){
    if(!walk)return null;
    const returnNow=now+walk.milliseconds+120000;
    const plannedStay=Math.max(stop.arrivedAt+n(state.stops[stop.index]?.stay)*60000,returnNow);
    return {returnNow,plannedStay,selected:walk.returning?returnNow:plannedStay};
  }
  function predictParkedDeparture(stop,walk,now){
    return parkedDepartureOptions(stop,walk,now)?.selected ?? null;
  }
  const formatTime=timestamp=>Number.isFinite(timestamp)?new Date(timestamp).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'—';
  // The rail gives each leg equal space. Only show a position confirmed by the
  // current route match, a stop, or a previously recorded GPS fix.
  function updateRail(mode,best,nextIndex){
    const rail=$('route-progress'),legs=timelineEvents.length-1;
    rail.hidden=legs<1 || mode==='planned' || mode==='complete';
    if(rail.hidden)return;
    const pins=$('route-pins');
    if(pins.dataset.legs!==String(legs) || pins.dataset.next!==String(nextIndex)){
      pins.dataset.legs=String(legs);
      pins.dataset.next=String(nextIndex);
      pins.innerHTML=timelineEvents.map((_,i)=>i===nextIndex?'<i class="target"></i>':'<i></i>').join('');
    }
    const position=mode==='parked'?nextIndex:mode==='off-route'?null:best?best.i+best.progress:null;
    const percent=Math.max(0,Math.min(100,100*position/legs));
    rail.style.setProperty('--position',percent+'%');
    rail.dataset.mode=mode;
    $('route-car').hidden=position===null;
    rail.setAttribute('role','img');
    rail.setAttribute('aria-label',mode==='off-route'?'Off route':position===null?'Waiting for GPS':mode==='parked'?'Parked at stop '+nextIndex:
      (mode==='live'?'Current':'Last known')+' position, leg '+(best.i+1)+' of '+legs+', '+Math.round(best.progress*100)+'%');
  }
  function drawProgress(){
    const rows=$('timeline').querySelectorAll('.event');
    const now=Date.now();
    const route=planValid()?currentRoute():null;
    const tracking=route && departureTracking.signature===route.signature && departureTracking.leftAt && !departureTracking.arrivedAt;
    const fresh=['good','fair'].includes(engine.gpsQuality(gpsFix,now));
    const previous=departureTracking.liveLeg||0;
    let best;
    let liveEta=null, nextArrival=null;
    let predictedDeparture=null;
    let returnWalk=null;
    arrivalMargin=null;
    const manualStop=departureTracking.manualStop;
    const atStop=tracking && manualStop?.signature===route.signature && state.stops[manualStop.index];
    if(tracking && fresh && !atStop){
      const path=route.paths?.[previous];
      const points=path?.length>=2?path:route.coords.slice(previous,previous+2).map(point=>walkBackPoint(point));
      const match=roadProgress(points,gpsFix.coords);
      if(match && timelineEvents[previous+1]){
        const nearby=match.distance<=Math.max(120,gpsFix.coords.accuracy*2);
        const saved=departureTracking.lastProgress;
        // A perpendicular projection far from the road is not evidence of progress.
        const progress=nearby?match.progress:saved?.signature===route.signature && saved.i===previous?saved.progress:0;
        const i=previous;
        best={i,progress,distance:match.distance};
        const next=timelineEvents[i+1];
        const drive=n(i<state.stops.length?state.stops[i].drive:state.destinationDrive)*60000;
        const stays=state.stops.slice(i).reduce((sum,stop)=>sum+n(stop.stay),0)*60000;
        const plannedRemaining=Math.max(0,timelineEvents.at(-1).time-next.forecastTime)+(1-progress)*drive;
        const rejoinTime=nearby?0:best.distance/8*1000;
        nextArrival=now+(1-progress)*drive+rejoinTime;
        const estimate=liveEstimate;
        const routed=estimate?.route===route && estimate.tracking===departureTracking
          && estimate.leg===i && now-estimate.time<10*60000;
        liveEta=routed?Math.max(now,estimate.time+estimate.seconds*1000)+stays:now+plannedRemaining+rejoinTime;
        const target=departureTracking.targetArrival||timelineEvents.at(-1).time;
        arrivalMargin=Math.round((target-liveEta)/60000);
        $('gps-status').textContent=nearby ? (metresBetween(gpsFix.coords,walkBackPoint(route.coords[i+1]))<=120
          ? (i===state.stops.length?'Near destination':'Near stop')
          : Math.min(99,Math.round(progress*100))+'% of current leg')
          : routed ? 'Off route · ETA via remaining stops' : 'Off route · approximate ETA while checking roads';
        refreshLiveEstimate(route,i,gpsFix);
      }
    }
    if(atStop){
      const stop=timelineEvents[manualStop.index+1];
      const target=departureTracking.targetArrival||timelineEvents.at(-1).time;
      const downstream=Math.max(0,timelineEvents.at(-1).time-stop.time);
      const plannedLeave=target-downstream;
      returnWalk=parkedReturn(manualStop,gpsFix,now);
      const walkingMs=returnWalk?.milliseconds ?? 0;
      predictedDeparture=predictParkedDeparture(manualStop,returnWalk,now);
      const minimumStay=n(state.stops[manualStop.index]?.stay)*60000;
      const earliestLeave=predictedDeparture ?? Math.max(manualStop.arrivedAt+minimumStay,now+walkingMs);
      liveEta=earliestLeave+downstream;
      arrivalMargin=Math.round((target-liveEta)/60000);
      $('gps-status').textContent=manualStop.automatic?'Stop detected by GPS':'Stop marked manually';
    }
    if(best){
      const saved=departureTracking.lastProgress;
      if(!saved || saved.i!==best.i || Math.round(saved.progress*1000)!==Math.round(best.progress*1000)){
        departureTracking.lastProgress={i:best.i,progress:best.progress,signature:route.signature};
        state.journeyTracking=departureTracking;
        persist();
      }
    }else if(tracking && !fresh && !atStop && departureTracking.lastProgress?.signature===route.signature
      && departureTracking.lastProgress.i===previous){
      best=departureTracking.lastProgress;
    }
    if(liveEta===null){
      if(!tracking || atStop)best=undefined;
      if(gpsFix)$('gps-status').textContent=departureTracking.arrivedAt && departureTracking.signature===route?.signature
        ? 'Destination reached.'
        : !route ? 'Route changed. Tap Get travel times to refresh the ETA.'
        : !fresh ? 'Waiting for a fresh, accurate GPS reading.'
        : tracking ? 'Route geometry unavailable. Tap Get travel times.'
        : departureTracking.origin ? 'GPS ready. Waiting for driving movement.' : 'Waiting for an accurate GPS reading near Start.';
    }
    $('live-margin').textContent=arrivalMargin===null?'—':Math.abs(arrivalMargin)+' min';
    const stayIndex=atStop ? manualStop.index+1 : tracking && fresh ? currentStayIndex(route.coords,best?.i ?? previous,gpsFix.coords) : -1;
    const activeStopIndex=stayIndex>=0?stayIndex:tracking?(best?.i ?? previous)+1:-1;
    const activeStop=timelineEvents[activeStopIndex];
    const completed=Boolean(departureTracking.arrivedAt);
    const nextIndex=completed?timelineEvents.length-1:atStop?manualStop.index+1:tracking?Math.min(timelineEvents.length-1,(best?.i??previous)+1):1;
    const upcoming=timelineEvents[nextIndex];
    const hasUpcoming=Boolean(upcoming);
    const stopCard=$('next-stop-card');
    const canRewind=Boolean(route && (departureTracking.liveLeg>0 || departureTracking.progressHistory?.some(step=>step.signature===route.signature)));
    // The plan shows its next stop in the timeline. Keep the live card for ETA and stop controls.
    const planned=!departureTracking.leftAt && !completed;
    stopCard.hidden=planned || !hasUpcoming || (completed && !canRewind);
    $('next-stop-label').textContent=completed?'Destination reached':atStop?(returnWalk?.straight>50?'Away from car':'At stop'):nextIndex===timelineEvents.length-1?'Destination':'Next stop';
    $('live-stop').textContent=upcoming?.title||'Waiting for live progress';
    const upcomingStay=nextIndex>0 && nextIndex<timelineEvents.length-1?state.stops[nextIndex-1]:null;
    const arriveTime=atStop?manualStop.arrivedAt:nextArrival;
    $('next-arrive-label').textContent=atStop?'Arrived':arriveTime!==null?'Est. arrival':'Planned arrival';
    $('next-arrive').textContent=formatTime(arriveTime??upcoming?.forecastTime);
    $('next-stay-cell').hidden=!upcomingStay;
    $('next-depart-cell').hidden=!upcomingStay;
    $('next-stay').textContent=upcomingStay?duration(n(upcomingStay.stay)):'—';
    $('next-depart').textContent=upcomingStay?formatTime((arriveTime??upcoming.forecastTime)+n(upcomingStay.stay)*60000):'—';
    $('next-depart-label').textContent=arriveTime!==null?'Est. depart':'Plan depart';
    $('next-stop-metrics').hidden=Boolean(atStop || completed);
    stopCard.dataset.mode=completed?'arrived':atStop?(returnWalk?.straight>50?'walking':'parked'):tracking?'driving':'planned';
    const stay=timelineEvents[stayIndex];
    const destination=timelineEvents.at(-1);
    const leaveBy=stay && destination
      ? (departureTracking.targetArrival||destination.time)-Math.max(0,destination.time-stay.time)
      : null;
    const info=$('parked-info');
    if(atStop && leaveBy!==null){
      const remaining=leaveBy-now;
      const returnPanel=$('parked-return');
      returnPanel.hidden=!returnWalk || returnWalk.distance<=50;
      if(!returnPanel.hidden){
        $('parked-return-progress').value=Math.round(returnWalk.progress);
        $('parked-return-detail').textContent=Math.round(returnWalk.progress)+'% back to car';
      }
      const options=parkedDepartureOptions(manualStop,returnWalk,now);
      $('predicted-departure').hidden=!options;
      if(options){
        const show=timestamp=>new Date(timestamp).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
        const describe=timestamp=>{
          const margin=Math.round((leaveBy-timestamp)/60000);
          return margin===0?'On time':Math.abs(margin)+' min '+(margin>0?'early':'late');
        };
        $('predicted-departure-time').textContent=show(options.returnNow);
        $('planned-stay-departure').textContent=show(options.plannedStay);
        $('return-now-margin').textContent=describe(options.returnNow);
        $('planned-stay-margin').textContent=describe(options.plannedStay);
        $('predicted-departure-note').textContent=(returnWalk.returning?'Margin uses return now':'Margin uses full planned stay')
          +' · includes 2 min to get ready';
      }
      const straight=returnWalk?.straight ?? null;
      if(straight!==null && straight>50 && !document.hidden)updateWalkingEstimate(gpsFix,manualStop.parkedAt,manualStop);
      const routed=Boolean(returnWalk?.routed);
      const distance=returnWalk?Math.round(returnWalk.routed?returnWalk.distance:returnWalk.straight):null;
      const walkMs=returnWalk?.milliseconds ?? null;
      $('walk-pace-note').textContent=returnWalk
        ? (returnWalk.measured?'Based on your observed pace':'Cautious pace estimate')+(routed?' · walking route':' · approximate path')
        : 'Waiting for accurate GPS';
      const returnDeadline=walkMs===null?null:leaveBy-walkMs-120000;
      const warning=returnDeadline!==null && straight>50 && now>=returnDeadline;
      info.hidden=false;
      info.dataset.warning=warning?'true':'false';
      $('stop-remaining').textContent=timerString(remaining);
      $('stop-remaining').dataset.tone=remaining<0?'late':remaining<300000?'warning':'normal';
      $('departure-timer-label').textContent=remaining<0?'DEPARTURE OVERDUE':'TIME UNTIL DEPARTURE';
      $('parked-leave-by').textContent=new Date(leaveBy).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      $('parked-badge').textContent=straight===null?'Parked':straight<=50?'Parked · at car':'Parked · away from car';
      $('car-distance').textContent=distance===null?'—':distance>=1000?(distance/1000).toFixed(1)+' km':distance+' m';
      $('car-distance-detail').textContent=straight===null?'Waiting for car position':straight<=50?'Within 50 m':routed?'Walking route':'Straight line';
      $('walk-duration').textContent=walkMs===null?'—':Math.ceil(walkMs/60000)+' min';
      $('return-by').textContent=returnDeadline===null?''
        :straight<=50?'Ready to depart'
        :'Start by '+new Date(returnDeadline).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+(routed?'':' · estimated');
      $('car-warning').textContent=warning?'Head back to the car now to leave on time.':'';
      $('car-warning').hidden=!warning;
    }else{
      info.hidden=true;
      $('parked-return').hidden=true;
      $('predicted-departure').hidden=true;
    }
    $('parked-badge').hidden=info.hidden;
    $('live-eta-label').textContent='Estimated arrival';
    $('live-eta').textContent=formatTime(liveEta);
    const arrived=departureTracking.signature===route?.signature && Boolean(departureTracking.arrivedAt);
    const waitingToDepart=Boolean(route && !departureTracking.leftAt && !departureTracking.arrivedAt);

    const timeline=$('timeline');
    const endRow=rows[rows.length-1];
    const endTime=endRow?.querySelector?.('.event-times time');
    if(endTime && timelineEvents.length){
      const label=endRow.querySelector('.event-times small');
      const destinationTime=arrived?departureTracking.arrivedAt:liveEta??destination.time;
      const caption=arrived?'Arrived':tracking?(liveEta===null?'Planned':'Est.'):label.dataset.plan;
      if(!label.dataset.plan)label.dataset.plan=label.textContent;
      if(caption && label.textContent!==caption)label.textContent=caption;
      const value=formatTime(destinationTime);
      if(endTime.textContent!==value)endTime.textContent=value;
    }
    const progressState=arrived?'complete':atStop?'parked':!tracking?'planned':!best?'waiting':fresh?'live':'stale';
    updateRail(progressState==='live' && best.distance>Math.max(120,gpsFix.coords.accuracy*2)?'off-route':progressState,best,nextIndex);
    timeline.dataset.progressState=progressState;
    timeline.setAttribute('aria-label',progressState==='stale'?'Timeline, last known GPS progress':
      progressState==='waiting'?'Timeline, waiting for GPS':progressState==='live'?'Timeline, live GPS progress':'Timeline');
    const firstVisible=arrived?Math.max(0,timelineEvents.length-2):tracking?Math.max(0,nextIndex-1):0;
    const visible=timelineEvents.length-firstVisible;
    const count=visible?visible+' locations':'';
    if($('timeline-count').textContent!==count)$('timeline-count').textContent=count;
    rows.forEach((row,i)=>{
      row.hidden=i<firstVisible;
      row.classList.toggle('planned-next',planned && i===nextIndex);
      const isStay=i>0 && i<timelineEvents.length-1 && timelineEvents[i].time>timelineEvents[i].forecastTime;
      const stayCompleted=isStay && (arrived || (tracking && i!==stayIndex &&
        (stayIndex>=0 ? i<stayIndex : i<=Math.max(previous,best?.i ?? previous))));
      row.classList.toggle('stop-completed',Boolean(arrived || (tracking && (stayIndex>=0 ? i<stayIndex : i<activeStopIndex))));
      const isActive=Boolean(activeStop) && i===activeStopIndex;
      row.classList.toggle('stop-active',isActive);
      if(isActive)row.setAttribute('aria-current','step');
      else row.removeAttribute('aria-current');
      row.classList.toggle('stay-current',isStay && i===stayIndex);
      row.classList.toggle('stay-complete',Boolean(stayCompleted));
      const segments=row.querySelectorAll('.timeline-segments i');
      updateTimelineSegments(segments,i,best,arrived,waitingToDepart,stayIndex);
    });
  }

  function currentStayIndex(coords,leg,fix){
    let closest=-1,distanceLimit=100;
    // The phone can match either of the two driving legs that meet at this stop.
    for(const index of [leg,leg+1]){
      if(index<1 || !n(state.stops[index-1]?.stay) || !coords[index])continue;
      const [latitude,longitude]=coords[index].split(',').map(Number);
      const distance=111000*Math.hypot(fix.latitude-latitude,
        (fix.longitude-longitude)*Math.cos(fix.latitude*Math.PI/180));
      if(distance<distanceLimit){closest=index;distanceLimit=distance;}
    }
    return closest;
  }

  function updateTimelineSegments(segments,leg,best,arrived,waitingToDepart,stayIndex=-1){
    const event=timelineEvents[leg],next=timelineEvents[leg+1];
    const stayMs=event?Math.max(0,event.time-event.forecastTime):0;
    const driveMs=next?Math.max(0,next.forecastTime-event.time):0;
    const durationMs=stayMs+driveMs;
    const staying=stayIndex===leg;
    const driving=stayIndex<0 && best?.i===leg;
    const passed=stayIndex>=0?leg<stayIndex:leg<best?.i;
    const recorded=departureTracking.manualStop;
    const arrival=recorded?.index===leg-1?recorded.arrivedAt:event?.forecastTime;
    const elapsedStay=Math.min(stayMs,Math.max(0,Date.now()-(arrival||Date.now())));
    const elapsed=staying?elapsedStay:driving?stayMs+Math.max(0,Math.min(1,best.progress))*driveMs:0;
    const progress=arrived || passed?1:durationMs?Math.min(1,elapsed/durationMs):0;
    segments.forEach((segment,index)=>{
      segment.style.setProperty('--line-progress',Math.round(progress*100)+'%');
      segment.style.setProperty('--stay-share',durationMs?Math.round(stayMs/durationMs*100)+'%':'0%');
      segment.dataset.hasStay=String(stayMs>0);
      segment.classList.toggle('complete',progress>=1);
      segment.classList.toggle('current',Boolean(staying || driving || (waitingToDepart && leg===0 && index===0)));
    });
  }

  function setMaps(){
    const names=routeNames();
    const route=currentRoute();
    document.querySelectorAll('[data-map]').forEach(link=>{
      const field=link.dataset.map;
      const index=field==='start'?0:field==='destination'?names.length-1:Number(field)+1;
      const place=names[index];
      if(place && place!=='Home'){
        link.href=mapsUrl(place,route?.coords[index]||selectedPlaces.get(place));
        link.target='_blank';
        link.rel='noopener';
      }else link.removeAttribute('href');
    });
  }
  function renderTrips(){ $('saved').innerHTML=trips.length?trips.map((t,i)=>`<button class="trip-chip" data-load="${i}">${esc(t.name)}<span data-delete="${i}" aria-label="Delete">×</span></button>`).join(''):'<span class="empty">Saved journeys appear here.</span>'; }
  let timelineMode=null;
  function tick(){
    const now=Date.now();
    if(departureTracking.arrivedAt && now-departureTracking.arrivedAt>=3600000){
      departureTracking=newJourneyTracking();
      state.journeyTracking=departureTracking;
      persist();
      renderTimeline();
    }
    // Rebuild the dated events at the cutoff, including after a suspended tab resumes.
    if(!departureTracking.leftAt && planValid() && timelineEvents.at(-1)?.time!==plannedTarget())renderTimeline();
    drawProgress();
    const underway=Boolean(departureTracking.leftAt);
    const arrived=departureTracking.arrivedAt;
    $('journey-status').dataset.phase=arrived?'arrived':underway?(departureTracking.manualStop?'parked':'driving'):'planned';
    $('planned-status').hidden=underway;
    $('live-journey').hidden=!underway;
    const route=planValid()?currentRoute():null;
    syncSnowRoute(arrived?null:route?.paths);
    const atStop=route && departureTracking.manualStop?.signature===route.signature;
    $('advance-stop').hidden=!underway || Boolean(arrived) || !route || (!atStop && (departureTracking.liveLeg||0)>=state.stops.length);
    $('advance-stop').textContent=atStop?'Leave stop':'Mark at stop';
    $('previous-stop').hidden=!underway || !route || (!departureTracking.manualStop && !(departureTracking.liveLeg>0)
      && !departureTracking.progressHistory?.some(step=>step.signature===route.signature));
    $('departure-action').hidden=!underway || Boolean(arrived || departureTracking.manualStop || departureTracking.liveLeg);
    $('start-journey').hidden=underway || !route;
    $('live-margin').hidden=!underway;
    $('margin-label').hidden=!underway;
    $('journey-phase').textContent=arrived?'Journey complete':underway?'Journey underway':'';
    $('journey-phase').parentElement.hidden=!underway;
    $('journey-phase').classList.toggle('is-live',underway && !arrived);
    if(arrived)$('live-eta-label').textContent='Arrived';
    if(arrived){
      $('live-stop').textContent=shortPlace(state.destination);
      $('live-eta').textContent=clock(new Date(arrived).getHours()*60+new Date(arrived).getMinutes());
      arrivalMargin=departureTracking.completedMargin ?? null;
      $('live-margin').textContent=arrivalMargin===null?'—':(arrivalMargin>=0?'+':'−')+Math.abs(arrivalMargin)+' min';
    }
    $('margin-label').textContent=arrivalMargin===null?'ETA pending':arrivalMargin===0?'On time':arrivalMargin<0?'Late by':'To spare';
    $('live-target').textContent=formatTime(departureTracking.targetArrival||plannedTarget());
    $('live-margin').dataset.tone=arrivalMargin===null?'unknown':arrivalMargin<0?'late':'early';
    const quality=engine.gpsQuality(gpsFix,now);
    const gpsAge=gpsFix?Math.max(0,Math.floor((now-gpsFix.timestamp)/1000)):null;
    $('gps-reading').textContent=gpsFix ? (quality==='stale'?'GPS stale':quality==='poor'?'Weak GPS':'GPS')+' ±'+Math.round(gpsFix.coords.accuracy)+' m'+(gpsAge>=60?' · '+Math.floor(gpsAge/60)+' min ago':gpsAge>=10?' · '+gpsAge+' s ago':'') : 'No GPS reading';
    const leave=departure();
    if(underway)clearWalkBackProgress();
    const hasPlan=planValid();
    const walk=!underway && hasPlan ? startWalkBack(route,gpsFix,now) : null;
    const deadline=leave.getTime()-(walk?.milliseconds ?? 0);
    const seconds=Math.ceil(Math.abs(deadline-now)/1000);
    const late=!underway && hasPlan && deadline<now;
    $('timeline').classList.toggle('departure-overdue',late);
    $('planned-schedule').hidden=!hasPlan;
    // Keep the saved target and original timeline intact. Estimate leaving now with
    // the full remaining plan and any known walk back to the starting vehicle.
    const lateByMinutes=Math.round((now-deadline)/60000);
    $('revised-arrival').hidden=!late;
    if(late){
      // Use the same rounded interval as the overdue label, including at midnight.
      const projected=leave.getTime()+(total()+lateByMinutes)*60000;
      const date=new Date(projected);
      const day=date.toDateString()===new Date(now).toDateString()?'':date.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+' ';
      $('revised-arrival-time').textContent=day+formatTime(projected);
      $('revised-arrival-label').textContent=walk?'If returning now':'If leaving now';
    }
    const startAway=$('start-away');
    startAway.hidden=!walk;
    if(walk){
      const minutes=Math.max(1,Math.ceil(walk.milliseconds/60000));
      const distance=walk.distance>=1000?(walk.distance/1000).toFixed(1)+' km':Math.round(walk.distance/10)*10+' m';
      const percent=Math.round(walk.progress);
      $('walk-back-minutes').textContent=(walk.routed?'':'About ')+minutes+' min';
      $('start-away-detail').textContent=distance+' from start · '+percent+'% back';
      $('walk-back-progress').value=percent;
      $('gps-status').textContent='Away from start';
    }
    const confidence=routeConfidence(now);
    const target=new Date(underway && departureTracking.targetArrival?departureTracking.targetArrival:leave.getTime()+total()*60000);
    const tomorrow=new Date(now);
    tomorrow.setDate(tomorrow.getDate()+1);
    const day=target.toDateString();
    const when=day===new Date(now).toDateString()?'Today':day===tomorrow.toDateString()?'Tomorrow':'';
    const date=hasPlan?target.toLocaleDateString('en-GB',{weekday:underway || !when?'short':undefined,day:'numeric',month:'short'}):'';
    $('journey-date').hidden=!hasPlan || !underway;
    $('journey-date').textContent=underway?date:'';
    $('trip-title').textContent=!hasPlan?'Plan your trip':when?when+' · '+date:date;
    const panel=$('journey-panel');
    panel.hidden=!hasPlan;
    // Keep the native disclosure's tap target stable while the clock ticks.
    const title=arrived?'Journey timeline':underway?'Live timeline':late?'Original plan · overdue':'Planned timeline';
    if($('timeline-title').textContent!==title)$('timeline-title').textContent=title;
    // Open on entry to a valid plan or live journey, never on an ordinary refresh.
    const nextMode=!hasPlan?null:underway?'live':'planned';
    if(nextMode && nextMode!==timelineMode)panel.open=true;
    timelineMode=nextMode;
    const routeChecked=route?.checkedAt;
    const checkedAge=Number.isFinite(routeChecked)&&routeChecked>0?Math.max(0,Math.floor((now-routeChecked)/60000)):null;
    $('traffic-freshness').textContent=checkedAge===null?'Traffic not checked':(route?.forecastReliable===false?'Traffic estimate':checkedAge>=30?'Traffic stale':'Traffic checked')+' · '+(checkedAge===0?'just now':checkedAge+' min ago');
    const schedule=$('live-schedule-status');
    const trusted=Boolean(arrived || confidence==='checked' && ['good','fair'].includes(quality));
    schedule.textContent=arrived?'Journey complete':arrivalMargin===null?'Waiting for live ETA':!trusted?'Estimated schedule':arrivalMargin<0?'Running late':arrivalMargin<5?'Tight schedule':'On schedule';
    const dashboardTone=underway?(arrivalMargin===null?'neutral':arrivalMargin< -15?'red':arrivalMargin<5 || !trusted?'amber':'green'):
      !hasPlan?'neutral':late?(now-deadline>15*60000?'red':'amber'):confidence!=='checked'?'amber':'green';
    $('journey-status').dataset.dashboardTone=dashboardTone;
    $('trip-badge').hidden=!hasPlan || confidence==='checked';
    $('trip-badge').dataset.confidence=confidence;
    $('trip-arrive').textContent=state.arrive;
    $('trip-total').textContent=hasPlan?duration(total()):'—';
    const tone=!hasPlan?'unknown':late?'late':confidence==='checked'?'early':'unknown';
    $('leave-time').dataset.tone=tone;
    $('countdown').dataset.tone=tone;
    const journeyLate=late || (underway && arrivalMargin<0);
    $('live-eta').dataset.tone=journeyLate?'late':arrivalMargin===null?'unknown':'early';
    $('timeline').dataset.tone=journeyLate?'late':hasPlan && confidence==='checked'?'early':'unknown';
    $('journey-status').dataset.tone=$('timeline').dataset.tone;
    const lateMinutes=underway ? Math.max(0,-(arrivalMargin ?? 0)) : late?(now-deadline)/60000:0;
    $('journey-status').dataset.lateness=lateMinutes>15?'red':lateMinutes>0?'amber':'none';
    if(!$('gps-status').textContent)$('gps-status').textContent=gpsFix?'GPS ready':'Waiting for GPS';
    $('gps-status').dataset.signal=['good','fair'].includes(quality)?'ok':'issue';
    if(!underway && gpsFix && quality==='stale')$('gps-status').textContent='Waiting for fresh GPS';
    const brief=$('gps-brief'),gps=$('gps-status').textContent;
    brief.dataset.signal=$('gps-status').dataset.signal;
    brief.textContent=gps.startsWith('Location access denied')?'GPS denied':gps.startsWith('Live location needs')?'GPS unavailable':quality==='poor'?'Weak GPS':
      !gpsFix?'Waiting for GPS':quality==='stale'?'GPS stale':gps.startsWith('Off route')?'Off route':gps.startsWith('GPS ready')?'GPS ready':
      gps.length<=28?gps:brief.dataset.signal==='ok'?'GPS details':'Waiting for GPS';
    $('walk-summary').textContent=atStop?[$('walk-duration').textContent,$('return-by').textContent].filter(Boolean).join(' · '):'';
    $('leave-time').textContent=hasPlan?clock(leave.getHours()*60+leave.getMinutes()):'—:—';
    const countdown=$('countdown');
    countdown.hidden=!hasPlan || underway;
    const message=countdown.hidden?'':departureStatus(seconds,late,Boolean(walk),lateByMinutes);
    if(countdown.textContent!==message){
      countdown.textContent=message;
      countdown.classList.toggle('long-status',message.length>11);
    }
  }

  function changeDepartureStatus(){
    const route=currentRoute();
    if(departureTracking.leftAt){
      if(departureTracking.arrivedAt || departureTracking.manualStop || departureTracking.liveLeg)return;
      departureTracking=newJourneyTracking(route?.signature);
      departureSample=undefined;
      if(gpsFix)trackDeparture(gpsFix);
    }else{
      if(!route)return;
      beginJourney(route,Date.now());
      startLocation();
    }
    state.journeyTracking=departureTracking;
    persist();
    renderTimeline();
    tick();
  }
  $('start-journey').addEventListener('click',changeDepartureStatus);
  $('replan-arrival').onclick=event=>$('arrive-open').onclick(event);
  // Only reveal the route on an explicit expansion, never on startup.
  const editor=$('route-editor');
  $('edit-open').addEventListener('click',()=>{
    editor.open=!editor.open;
    if(editor.open)editor.scrollIntoView({block:'start',behavior:'instant'});
  });
  editor.addEventListener('toggle',()=>$('edit-open').setAttribute('aria-expanded',String(editor.open)));
  editor.querySelector('summary').addEventListener('click',()=>{
    if(editor.open)return;
    requestAnimationFrame(()=>{
      if(editor.open&&$('start').getBoundingClientRect().bottom>window.innerHeight-16)
        editor.querySelector('summary').scrollIntoView({block:'start',behavior:'instant'});
    });
  });
  $('saved-open').addEventListener('click',()=>{
    const panel=$('saved-trips-panel');
    panel.open=!panel.open;
    if(panel.open)panel.scrollIntoView({block:'start',behavior:'instant'});
    $('saved-open').setAttribute('aria-expanded',String(panel.open));
  });
  $('saved-trips-panel').addEventListener('toggle',()=>$('saved-open').setAttribute('aria-expanded',String($('saved-trips-panel').open)));
  $('departure-action').addEventListener('click',changeDepartureStatus);
  for(const field of ['start','destination']){
    $(field).addEventListener('input', event=>{
      if(state[field]!==event.target.value){
        if(field==='start'){if(state.stops.length)state.stops[0].drive='';else state.destinationDrive='';}
        else state.destinationDrive='';
        $('destination-drive').value=state.destinationDrive??'';
      }
      state[field]=event.target.value;
      if(field==='destination'){state.destinationCloses='';state.destinationArrivalBy='';}
      updatePlan();
    });
  }
  $('destination-clear').addEventListener('click', ()=>{
    const destination=$('destination');
    routeRequest++;
    routeData=undefined;
    $('calculate').disabled=false;
    state.destinationDrive='';
    $('destination-drive').value='';
    destination.value='';
    destination.dispatchEvent(new Event('input',{bubbles:true}));
    destination.focus();
    status('');
  });
  $('destination-drive').addEventListener('input', event=>{
    state.destinationDrive=event.target.value;
    updatePlan();
  });
  $('stops').addEventListener('input', event=>{
    const row=event.target.closest('[data-i]');
    const field=event.target.dataset.field;
    if(!row || !field)return;
    const stop=state.stops[Number(row.dataset.i)];
    if(field==='name' && stop.name!==event.target.value){
      stop.drive='';
      const following=state.stops[Number(row.dataset.i)+1];
      if(following)following.drive='';else state.destinationDrive='';
    }
    stop[field]=event.target.value;
    if(field==='name'){delete stop.closes;delete stop.arrivalBy;}
    updatePlan();
  });

  const arrivalDialog=$('arrival-dialog');
  const wheelSize=38;
  function setupWheel(id,length){
    const wheel=$(id);
    const value=()=>Math.max(0,Math.min(length-1,Math.round(wheel.scrollTop/wheelSize)));
    const showValue=()=>wheel.setAttribute('aria-valuenow',String(value()));
    for(let i=0;i<length;i++){
      const item=document.createElement('div');
      item.textContent=String(i).padStart(2,'0');
      item.setAttribute('aria-hidden','true');
      item.onclick=()=>{wheel.scrollTop=i*wheelSize;showValue();};
      wheel.append(item);
    }
    wheel.addEventListener('scroll',showValue);
    wheel.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      event.preventDefault();
      const next=event.key==='Home'?0:event.key==='End'?length-1:value()+(event.key==='ArrowDown'?1:-1);
      wheel.scrollTop=next*wheelSize;
      showValue();
    });
    return {value,select(index){wheel.scrollTop=index*wheelSize;showValue();}};
  }
  const hourWheel=setupWheel('arrival-hour',24);
  const minuteWheel=setupWheel('arrival-minute',60);
  $('arrive-open').onclick=event=>{
    closeLookup();
    const [hour,minute]=state.arrive.split(':').map(Number);
    arrivalDialog.returnValue='';
    showPlanDialog(arrivalDialog,event?.currentTarget||$('arrive-open'));
    hourWheel.select(hour);
    minuteWheel.select(minute);
  };
  arrivalDialog.addEventListener('submit',event=>{
    if(event.submitter?.value!=='done')return;
    delete state.plannedTarget;
    state.arrive=[hourWheel.value(),minuteWheel.value()].map(value=>String(value).padStart(2,'0')).join(':');
    if(departureTracking.leftAt && !departureTracking.arrivedAt){
      const target=new Date(departureTracking.targetArrival||Date.now());
      target.setHours(Math.floor(mins(state.arrive)/60),mins(state.arrive)%60,0,0);
      departureTracking.targetArrival=target.getTime();
    }
    if(routeData)routeData.checkedAt=0;
    updatePlan();
    if(routeNames().every(name=>name && name!=='Home'))void calcRoute();
  });
  $('stops').addEventListener('click',event=>{
    const button=event.target.closest('[data-remove]');
    if(!button)return;
    const index=Number(button.dataset.remove);
    const stop=state.stops[index];
    if(stop && confirm('Remove '+(stop.name || 'this stop')+'?')){
      state.stops.splice(index,1);
      if(state.stops[index])state.stops[index].drive='';else state.destinationDrive='';
      render();
    }
  });
  function moveStop(from,to){
    if(from===to || to<0 || to>=state.stops.length)return;
    const [stop]=state.stops.splice(from,1);
    state.stops.splice(to,0,stop);
    // Drive times are for the incoming leg, so only keep unchanged legs.
    const previous=[...state.stops];
    previous.splice(to,1);
    previous.splice(from,0,stop);
    state.stops.forEach((item,i)=>{
      const oldIndex=previous.indexOf(item);
      if(previous[oldIndex-1]!==state.stops[i-1])item.drive='';
    });
    if(previous.at(-1)!==state.stops.at(-1))state.destinationDrive='';
    routeData=undefined;
    render();
    $('stops').querySelector('[data-reorder="'+to+'"]')?.focus({preventScroll:true});
    if(!routeNames().some(name=>!name || name==='Home'))void calcRoute();
    else status('Stops reordered. Enter new drive times for the changed legs.');
  }
  let stopDrag;
  $('stops').addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-reorder]');
    if(!handle || event.button!==0)return;
    const index=Number(handle.dataset.reorder);
    stopDrag={pointer:event.pointerId,from:index,to:index};
    handle.setPointerCapture(event.pointerId);
  });
  $('stops').addEventListener('pointermove',event=>{
    if(stopDrag?.pointer!==event.pointerId)return;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.stop-row');
    if(target)stopDrag.to=Number(target.dataset.i);
    $('stops').querySelectorAll('.stop-row').forEach(row=>{
      row.classList.toggle('drop-stop',Number(row.dataset.i)===stopDrag.to && stopDrag.to!==stopDrag.from);
    });
  });
  function finishStopDrag(event){
    if(stopDrag?.pointer!==event.pointerId)return;
    const {from,to}=stopDrag;
    stopDrag=undefined;
    $('stops').querySelector('.drop-stop')?.classList.remove('drop-stop');
    if(event.type==='pointerup')moveStop(from,to);
  }
  $('stops').addEventListener('pointerup',finishStopDrag);
  $('stops').addEventListener('pointercancel',finishStopDrag);
  $('stops').addEventListener('keydown',event=>{
    if(event.target.dataset.reorder===undefined || !['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const from=Number(event.target.dataset.reorder);
    moveStop(from,from+(event.key==='ArrowUp'?-1:1));
  });
  $('add-stop').onclick=()=>{state.stops.push({name:'',drive:'',stay:20});state.destinationDrive='';render();$('stops').lastElementChild?.querySelector('[data-field=name]')?.focus()};
  $('clear-plan').onclick=()=>{if(!confirm('Clear this journey? Saved trips will stay.'))return;departureTracking=newJourneyTracking();routeData=undefined;delete state.cachedRoute;delete state.plannedTarget;state={...state,journeyTracking:departureTracking,start:state.homeAddress?'Home':'',destination:'',destinationDrive:'',destinationCloses:'',destinationArrivalBy:'',stops:[]};render();$('route-editor').open=true;status('Journey cleared.')};
  function readImportedTrip(trip){
    const text=value=>typeof value==='string' && value.length<=2000;
    const time=value=>value==='' || ((typeof value==='number' || typeof value==='string') && Number.isFinite(Number(value)) && Number(value)>=0 && Number(value)<=525600);
    if(!trip || !text(trip.name) || !trip.name.trim() || !text(trip.start) || !text(trip.destination)
      || !trip.destination.trim() || typeof trip.arrive!=='string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(trip.arrive)
      || !time(trip.destinationDrive??'') || !Array.isArray(trip.stops) || trip.stops.length>100){
      throw Error('This file contains an invalid trip.');
    }
    const stops=trip.stops.map(stop=>{
      if(!stop || !text(stop.name) || !time(stop.drive??'') || !time(stop.stay??'')){
        throw Error('This file contains an invalid stop.');
      }
      const {name,drive='',stay='',facility,closes,arrivalBy}=stop;
      return {name,drive,stay,...(['charger','toilet'].includes(facility)?{facility}:{}),...(closes?{closes}:{}),...(arrivalBy?{arrivalBy}:{})};
    });
    return {name:trip.name.trim(),start:trip.start,destination:trip.destination,arrive:trip.arrive,stops,destinationDrive:trip.destinationDrive??'',destinationCloses:trip.destinationCloses||'',destinationArrivalBy:trip.destinationArrivalBy||''};
  }
  const transferStatus=message=>{$('trip-transfer-status').textContent=message};
  $('export-trips').onclick=()=>{
    if(!trips.length){transferStatus('Save a trip before exporting.');return;}
    const file=new Blob([JSON.stringify({format:'wayfinder-trips',version:1,trips})],{type:'application/json'});
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;
    link.download='wayfinder-trips.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    transferStatus('Exported saved trips. This file contains your trip locations.');
  };
  $('import-trips').onclick=()=>$('trip-file').click();
  $('trip-file').onchange=async event=>{
    const input=event.currentTarget;
    const file=input.files[0];
    input.value='';
    if(!file)return;
    try{
      if(file.size>1000000)throw Error('This trip file is too large.');
      const data=JSON.parse(await file.text());
      if(data?.format!=='wayfinder-trips' || data.version!==1 || !Array.isArray(data.trips)){
        throw Error('Choose a Wayfinder trips export file.');
      }
      const incoming=data.trips.map(readImportedTrip);
      const merged=[...trips];
      const names=new Set(merged.map(trip=>trip.name));
      for(const trip of incoming){
        let name=trip.name;
        for(let copy=2;names.has(name);copy++)name=trip.name+' ('+copy+')';
        merged.push({...trip,name});
        names.add(name);
      }
      localStorage.setItem(TRIPS,JSON.stringify(merged));
      trips=merged;
      renderTrips();
      transferStatus('Imported '+incoming.length+(incoming.length===1?' trip.':' trips.'));
    }catch(error){
      transferStatus(error instanceof SyntaxError?'Choose a Wayfinder trips export file.':error.message);
    }
  };
  $('save-trip').onclick=()=>{if(!state.destination.trim()){status('Add a destination before saving this trip.');return}const name=$('trip-name').value.trim()||`${loc(state.destination)} trip`;trips=trips.filter(t=>t.name!==name.trim());trips.push({name:name.trim(),start:state.start,destination:state.destination,arrive:state.arrive,stops:state.stops.map(s=>({...s})),destinationDrive:state.destinationDrive||'',destinationCloses:state.destinationCloses||'',destinationArrivalBy:state.destinationArrivalBy||''});try{localStorage.setItem(TRIPS,JSON.stringify(trips))}catch{status('Could not save this trip in browser storage.');return}$('trip-name').value='';renderTrips();status(`Saved “${name.trim()}”.`)};
  $('saved').onclick=e=>{
    const del=e.target.dataset.delete,load=e.target.closest('[data-load]')?.dataset.load;
    if(del!==undefined){trips.splice(+del,1);localStorage.setItem(TRIPS,JSON.stringify(trips));renderTrips();return}
    if(load===undefined)return;
    const t=trips[+load];
    delete state.plannedTarget;
    Object.assign(state,{...t,destinationCloses:t.destinationCloses||'',destinationArrivalBy:t.destinationArrivalBy||'',stops:t.stops.map(stop=>({...stop}))});
    timelineMode=null;
    render();
    void calcRoute();
  };
  const dialog=$('settings'); $('settings-open').onclick=()=>openSettings();
  function openSettings(){ $('tomtom-key').value=localStorage.getItem('wayfinder.tomtom-key')||''; $('keep-location').checked=Boolean(state.liveLocation); $('home-address').value=state.homeAddress||'';$('provider').value=state.provider||'manual';$('adapter-url').value=state.adapterUrl||'';showPlanDialog(dialog,$('settings-open')) }
  function updateHomeAddress(value){
    const next=cleanHomeAddress(value);
    const previous=state.homeAddress;
    if(next===previous)return false;
    state.homeAddress=next;
    delete state.homeCoordinate;
    if(previous){
      selectedPlaces.delete(previous);
      resolvedPlaceLabels.delete(previous);
      state.places=Object.fromEntries(selectedPlaces);
      state.placeLabels=Object.fromEntries(resolvedPlaceLabels);
    }
    const journey=[state.start,...state.stops.map(stop=>stop.name),state.destination];
    if(journey.some(isHomeAlias)){
      routeRequest++;
      routeData=undefined;
      delete state.cachedRoute;
      departureTracking=newJourneyTracking();
      departureSample=undefined;
      state.journeyTracking=departureTracking;
      state.stops.forEach((stop,index)=>{
        if(isHomeAlias(journey[index]) || isHomeAlias(stop.name))stop.drive='';
      });
      if(isHomeAlias(journey.at(-2)) || isHomeAlias(state.destination))state.destinationDrive='';
      $('calculate').disabled=false;
    }
    return true;
  }
  $('settings-save').onclick=()=>{
    const homeChanged=updateHomeAddress($('home-address').value);
    localStorage.setItem('wayfinder.tomtom-key',$('tomtom-key').value.trim());
    if($('keep-location').checked){startLocation()}else{stopLocation()}
    state.adapterUrl=$('adapter-url').value.trim();
    persist();render();
    status(homeChanged?(state.homeAddress?'Home saved on this device. Calculate travel times when ready.':'Home removed from this device. Saved trips are unchanged.'):'Settings saved on this device.');
  };
  function tomTom(body, signal=AbortSignal.timeout(20000)){
    const key=localStorage.getItem('wayfinder.tomtom-key') || window.WAYFINDER_TOMTOM_KEY || '';
    if(!key)return Promise.resolve(Response.json({error:'Add your TomTom key in Settings.'},{status:503}));
  const coordinate = value => typeof value === 'string' && /^-?\d{1,3}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?$/.test(value);
  let url, options={};
  if (typeof body?.alongRouteQuery==='string' && body.alongRouteQuery.trim() && body.alongRouteQuery.length<=100
    && Array.isArray(body.points) && body.points.length>=2 && body.points.every(point=>
      Number.isFinite(point.latitude) && Number.isFinite(point.longitude) &&
      Math.abs(point.latitude)<=90 && Math.abs(point.longitude)<=180)) {
    url=new URL('https://api.tomtom.com/search/2/searchAlongRoute/'+encodeURIComponent(body.alongRouteQuery.trim())+'.json');
    url.search=new URLSearchParams({maxDetourTime:'300',limit:'20',detourOffset:'true',sortBy:'detourOffset',spreadingMode:'plan',language:'en-GB',openingHours:'nextSevenDays',timeZone:'iana'});
    options={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({route:{points:body.points.map(point=>({lat:point.latitude,lon:point.longitude}))}})};
  } else if (coordinate(body?.toiletNear)) {
    const [lat, lon] = body.toiletNear.split(',');
    url = new URL('https://api.tomtom.com/search/2/poiSearch/public%20toilet.json');
    url.search = new URLSearchParams({lat, lon, radius:'25000', limit:'12', countrySet:'GB', categorySet:'9932'});
  } else if (coordinate(body?.chargerNear)) {
    const [lat, lon] = body.chargerNear.split(',');
    url = new URL('https://api.tomtom.com/search/2/nearbySearch/.json');
    url.search = new URLSearchParams({lat, lon, radius:'25000', limit:'12', minPowerKW:'60.01'});
  } else if (typeof body?.query === 'string' && body.query.trim() && body.query.length <= 500) {
    url = new URL('https://api.tomtom.com/search/2/search/' + encodeURIComponent(body.query.trim()) + '.json');
    url.searchParams.set('countrySet', 'GB');
    url.searchParams.set('limit', body.storeMatch ? '10' : body.suggestions ? '5' : '1');
    if (body.suggestions) url.searchParams.set('typeahead', 'true');
    url.searchParams.set('language', 'en-GB');
  } else if (Array.isArray(body?.coords) && body.coords.length >= 2 && body.coords.length <= 150
    && body.coords.every(coordinate)) {
    url = new URL('https://api.tomtom.com/routing/1/calculateRoute/' + body.coords.join(':') + '/json');
    url.searchParams.set('traffic', body.pedestrian ? 'false' : 'true');
    url.searchParams.set('routeType', 'fastest');
    if(body.departAt && !body.pedestrian)url.searchParams.set('departAt',body.departAt);
    if(body.pedestrian)url.searchParams.set('travelMode','pedestrian');
    else url.searchParams.set('computeTravelTimeFor', 'all');
    if (body.chargerDrive) url.searchParams.set('routeRepresentation', 'summaryOnly');
    else url.searchParams.set('sectionType', 'traffic');
  } else {
    return Response.json({error:'Invalid search or route'},{status:400});
  }
  url.searchParams.set('key', key);

    return fetch(url,{...options,signal,cache:'no-store',credentials:'omit'});
  }
  async function geocode(address){
    if(address===state.homeAddress && validHomeCoordinate(state.homeCoordinate))return state.homeCoordinate;
    const current=String(address).match(/^Current Location \[(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\]$/);
    if(current && Math.abs(Number(current[1]))<=90 && Math.abs(Number(current[2]))<=180)return current[1]+','+current[2];
    if(selectedPlaces.has(address)){
      const cached=selectedPlaces.get(address);
      if(address===state.homeAddress && validHomeCoordinate(cached)){
        state.homeCoordinate=cached;
        persist();
      }
      return cached;
    }
    const storeMatch=isMorrisonsSearch(address);
    const r=await tomTom({query:storeMatch?storeSearchName(morrisons):normalisePlaceQuery(address),storeMatch});
    if(!r.ok)throw Error(r.status===401?'TomTom rejected the key. Check its website and product restrictions.':`Place search failed (${r.status})`);
    const matches=(await r.json()).results||[];
    const place=storeMatch?matches.find(result=>/^morrisons\b/i.test(result.poi?.name||'')
      && /fort william/i.test(result.address?.freeformAddress||result.address?.municipality||'')):matches[0];
    if(storeMatch && !place)throw Error('Could not confirm Morrisons Fort William. Search and select the supermarket from the suggestions.');
    const p=place?.position;
    if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lon))throw Error(`Could not find “${address}”.`);
    const coord=`${p.lat},${p.lon}`,label=placeLabel(place);
    selectedPlaces.set(address,coord);
    if(label){
      resolvedPlaceLabels.set(address,label);
      selectedPlaces.set(label,coord);
    }
    state.places=Object.fromEntries(selectedPlaces);
    state.placeLabels=Object.fromEntries(resolvedPlaceLabels);
    if(address===state.homeAddress && validHomeCoordinate(coord)){
      state.homeCoordinate=coord;
      persist();
    }
    return coord;
  }

  function trafficReasons(route){
    const categories={JAM:'Congestion',ROAD_WORK:'Roadworks',ROAD_CLOSURE:'Road closure'};
    const incidents=(route.sections||[]).filter(section=>section.sectionType==='TRAFFIC'
      && (section.simpleCategory!=='ROAD_WORK' || section.delayInSeconds>0));
    let offset=0;
    return route.legs.map(leg=>{
      const start=offset;
      const end=start+(leg.points?.length||0)-1;
      const incident=incidents.filter(section=>section.startPointIndex<end && section.endPointIndex>offset && categories[section.simpleCategory])
        .sort((a,b)=>(b.delayInSeconds||0)-(a.delayInSeconds||0))[0];
      offset=end+1;
      const roadworks=incidents.some(section=>section.startPointIndex<end && section.endPointIndex>start && section.simpleCategory==='ROAD_WORK');
      return roadworks && incident?.simpleCategory!=='ROAD_WORK'
        ? [categories[incident?.simpleCategory],'Roadworks'].filter(Boolean).join(' · ')
        : categories[incident?.simpleCategory];
    });
  }
  let lastRouteAttempt=0;
  function refreshJourneyTraffic(){
    const {leftAt,arrivedAt}=departureTracking;
    if(arrivedAt || document.hidden || navigator.onLine===false || $('calculate').disabled || !(localStorage.getItem('wayfinder.tomtom-key')||window.WAYFINDER_TOMTOM_KEY))return;
    if(routeNames().some(name=>!name || name==='Home'))return;
    const route=currentRoute();
    const delayMinutes=(route?.delays||[]).reduce((sum,delay)=>sum+delay,0);
    const minutesToDeparture=(departure().getTime()-Date.now())/60000;
    const interval=engine.refreshInterval({underway:Boolean(leftAt),minutesToDeparture,delayMinutes});
    if(Date.now()-Math.max(lastRouteAttempt,route?.checkedAt||0)<interval)return;
    void calcRoute();
  }
  function refreshRouteOnOpen(){
    if(document.hidden)return;
    tick();
    if(navigator.onLine===false || $('calculate').disabled)return;
    if(Date.now()-lastRouteAttempt<30000 || routeNames().some(name=>!name || name==='Home'))return;
    const route=currentRoute();
    if(!route || !route.checkedAt || Date.now()-route.checkedAt>5*60000)void calcRoute();
  }

  let routeRequest=0;
  async function calcRoute({collapse=false}={}){
    const request=++routeRequest;
    const names=routeNames();
    if(names.some(name=>!name || name==='Home')){
      $('calculate').disabled=false;
      status(!state.homeAddress && names.includes('Home')?'Set Home in Settings or enter an address.':'Add a start address, destination and a place for every stop.');
      return;
    }
    let signature=JSON.stringify(names);
    const button=$('calculate');
    button.disabled=true;
    lastRouteAttempt=Date.now();
    if(departureTracking.leftAt && !departureTracking.arrivedAt){
      departureTracking.lastTrafficRequestAt=Date.now();
      state.journeyTracking=departureTracking;
      persist();
    }
    status('Getting current travel times…');
    try{
      const coords=[...(currentRoute()?.coords || [])];
      for(let index=0;index<names.length;index++){
        const name=names[index];
        if(!coords[index] || (!selectedPlaces.has(name) && !resolvedPlaceLabels.has(name)))coords[index]=await geocode(name);
      }
      if(request!==routeRequest || signature!==JSON.stringify(routeNames()))return;
      const expectedArrival=state.arrive;
      const ongoing=Boolean(departureTracking.leftAt && !departureTracking.arrivedAt);
      const stayMinutes=state.stops.reduce((sum,stop)=>sum+n(stop.stay),0);
      const targetArrival=plannedTarget();
      let plannedDeparture=!ongoing && planValid()?engine.forecastDeparture(targetArrival,total()):null;
      async function getRoute(departAt){
        const response=await tomTom({coords,departAt});
        if(!response.ok)throw Error('TomTom routing failed ('+response.status+').');
        const result=(await response.json()).routes?.[0];
        if(result?.legs?.length!==names.length-1 || result.legs.some(leg=>!Number.isFinite(leg.summary?.travelTimeInSeconds)))throw Error('TomTom returned an incomplete route.');
        return result;
      }
      let route, forecastReliable=true;
      try{route=await getRoute(plannedDeparture);}catch(error){
        if(!plannedDeparture)throw error;
        route=await getRoute(null);plannedDeparture=null;forecastReliable=false;
      }
      if(!ongoing){
        const estimatedMinutes=stayMinutes+route.legs.reduce((sum,leg)=>sum+Math.round(leg.summary.travelTimeInSeconds/60),0);
        const refined=engine.forecastDeparture(targetArrival,estimatedMinutes);
        if(refined && (!plannedDeparture || Math.abs(Date.parse(refined)-Date.parse(plannedDeparture))>=10*60000)){
          try{route=await getRoute(refined);plannedDeparture=refined;forecastReliable=true;}catch{forecastReliable=false;}
        }
      }
      if(state.arrive!==expectedArrival)return;
      // A refresh begun before 17:00 may finish after the plan has rolled over.
      const latestTarget=ongoing?targetArrival:plannedTarget();
      if(latestTarget!==targetArrival){forecastReliable=false;plannedDeparture=null;}
      const legs=route?.legs;
      if(legs?.length!==names.length-1 || legs.some(leg=>!Number.isFinite(leg.summary?.travelTimeInSeconds)))throw Error('TomTom returned an incomplete route.');
      if(request!==routeRequest || signature!==JSON.stringify(routeNames()))return;
      const labels=names.map(name=>resolvedPlaceLabels.get(name));
      if(labels[0] && !preferredStore(state.start) && !/^home$/i.test(state.start) && !state.start.startsWith('Current Location ['))state.start=labels[0];
      state.stops.forEach((stop,index)=>{if(labels[index+1] && !preferredStore(stop.name) && !isHomeAlias(stop.name))stop.name=labels[index+1];});
      if(labels.at(-1) && !preferredStore(state.destination) && !/^home$/i.test(state.destination))state.destination=labels.at(-1);
      signature=JSON.stringify(routeNames());
      const previousTotal=currentRoute()?total():null;
      const minutes=leg=>Math.max(0,Math.round(leg.summary.travelTimeInSeconds/60));
      state.stops.forEach((stop,index)=>{stop.drive=minutes(legs[index]);});
      state.destinationDrive=minutes(legs.at(-1));
      routeData={signature,coords,checkedAt:latestTarget!==targetArrival?0:Date.now(),plannedDeparture,forecastReliable,distanceMetres:legs.reduce((sum,leg)=>sum+(leg.summary.lengthInMeters||0),0),reasons:trafficReasons(route),paths:legs.map(leg=>leg.points),delays:legs.map(leg=>Math.ceil(Math.max(0,leg.summary.trafficDelayInSeconds||0)/60))};
      state.cachedRoute=routeData;
      if(!ongoing)state.plannedTarget={signature:JSON.stringify([routeNames(),state.arrive]),timestamp:latestTarget};
      if(gpsFix)trackDeparture(gpsFix);
      state.journeyTracking=departureTracking;
      render();
      if(collapse)$('route-editor').open=false;
      const checkedAt=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const change=previousTotal===null?0:total()-previousTotal;
      const difference=change===0?'': ' · Drive estimate '+Math.abs(change)+' min '+(change>0?'longer':'shorter');
      status((forecastReliable?'TomTom traffic checked at ':'Traffic estimate · future forecast unavailable · ')+checkedAt+(plannedDeparture?' · planned departure':'')+difference);
      void loadWeather(coords);
    }catch(error){
      if(request===routeRequest){
        if(currentRoute()){routeData.forecastReliable=false;persist();tick();}
        status((error.message||'Travel times unavailable.')+' Existing times kept as estimates.');
      }
    }finally{
      if(request===routeRequest)button.disabled=false;
    }
  }
  function routeLookupSamples(points){
    const samples=[];
    let distance=0;
    let next=4;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const length=111*Math.hypot(b.latitude-a.latitude,
        (b.longitude-a.longitude)*Math.cos(a.latitude*Math.PI/180));
      while(next<distance+length){
        const fraction=(next-distance)/length;
        samples.push((a.latitude+(b.latitude-a.latitude)*fraction).toFixed(6)+','+
          (a.longitude+(b.longitude-a.longitude)*fraction).toFixed(6));
        next+=8;
      }
      distance+=length;
    }
    if(!samples.length && points.length>2){
      const middle=points[Math.floor(points.length/2)];
      samples.push(middle.latitude+','+middle.longitude);
    }
    return samples;
  }

  async function addFacilityStop(place,button,signal,facility){
    const names=routeNames();
    const signature=JSON.stringify(names);
    if(names.some(name=>!name || name==='Home')){
      button.textContent='Complete your route first';
      return;
    }
    for(const choice of $('ev-results').querySelectorAll('.ev-add'))choice.disabled=true;
    const label=button.textContent;
    button.textContent='Finding best position…';
    try{
      const cached=currentRoute();
      const coords=cached?.coords || await Promise.all(names.map(name=>geocode(name)));
      const options=[];
      let incomplete=false;
      for(let index=0;index<coords.length-1;index++){
        if(signal.aborted || signature!==JSON.stringify(routeNames()))return;
        try{
          const direct=await tomTom({coords:coords.slice(index,index+2),chargerDrive:true},signal);
          if(!direct.ok)throw Error();
          const original=(await direct.json()).routes?.[0]?.summary?.travelTimeInSeconds;
          const via=await tomTom({coords:[coords[index],place.coord,coords[index+1]],chargerDrive:true},signal);
          if(!via.ok)throw Error();
          const seconds=(await via.json()).routes?.[0]?.summary?.travelTimeInSeconds;
          if(!Number.isFinite(seconds)||!Number.isFinite(original))throw Error();
          options.push({index,extra:seconds-original});
        }catch{
          incomplete=true;
        }
      }
      if(signal.aborted || signature!==JSON.stringify(routeNames()))return;
      if(!options.length)throw Error();
      const {index}=options.sort((a,b)=>a.extra-b.extra)[0];
      const name=place.address && !place.name.endsWith(place.address) ? place.name+', '+place.address : place.name;
      selectedPlaces.set(name,place.coord);
      state.places=Object.fromEntries(selectedPlaces);
      if(index<state.stops.length)state.stops[index].drive='';
      else state.destinationDrive='';
      state.stops.splice(index,0,{name,drive:'',stay:20,facility});
      evDialog.close();
      render();
      await calcRoute();
      if(incomplete && !$('status').textContent)status('Stop added using the detours TomTom could check.');
    }catch{
      if(!signal.aborted)button.textContent=label+' · detour unavailable, tap to retry';
    }finally{
      if(!signal.aborted){
        if(button.textContent==='Finding best position…')button.textContent=label;
        for(const choice of $('ev-results').querySelectorAll('.ev-add'))choice.disabled=false;
      }
    }
  }

  // Use the actual route geometry, not a radius around sampled locations.
  const routeStopDialog=$('route-stop-dialog');
  let routeStopLookup;
  const routeStopStatus=message=>{$('route-stop-status').textContent=message;};
  routeStopDialog.addEventListener('close',()=>routeStopLookup?.abort());
  $('stop-on-route').onclick=()=>{
    routeStopLookup?.abort();
    $('route-stop-query').value='';
    $('route-stop-results').replaceChildren();
    $('route-stop-search').disabled=false;
    routeStopStatus('');
    showPlanDialog(routeStopDialog,$('stop-on-route'));
  };
  $('route-stop-form').onsubmit=event=>{
    event.preventDefault();
    return searchRouteStops($('route-stop-query').value);
  };

  function routeStopMatches(results,index,existing){
    return results.flatMap(result=>{
      const name=result?.poi?.name?.trim();
      const address=result?.address?.freeformAddress||result?.address?.municipality||'';
      const lat=result?.position?.lat,lon=result?.position?.lon;
      const seconds=result?.detourTime;
      if(!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180 ||
        !Number.isFinite(seconds) || seconds>300)return [];
      const coord=lat+','+lon;
      if(existing.some(value=>{
        const [a,b]=value.split(',').map(Number);
        return Math.hypot(lat-a,(lon-b)*Math.cos(lat*Math.PI/180))<0.00045;
      }))return [];
      return [{id:result.id||coord,name,address,coord,seconds:Math.max(0,seconds),offset:Number.isFinite(result.detourOffset)?result.detourOffset:Infinity,index,hours:result.poi.openingHours,zone:result.poi.timeZone?.ianaId}];
    });
  }

  async function searchRouteStops(value){
    routeStopLookup?.abort();
    const controller=new AbortController();
    routeStopLookup=controller;
    const {signal}=controller;
    const query=String(value||'').trim().slice(0,100);
    const output=$('route-stop-results'),button=$('route-stop-search');
    output.replaceChildren();
    button.disabled=false;
    const names=routeNames(),signature=JSON.stringify(names);
    const current=()=>!signal.aborted && signature===JSON.stringify(routeNames());
    if(!query){routeStopStatus('Enter a place or type of stop.');return;}
    if(names.some(name=>!name || name==='Home')){routeStopStatus('Complete your start, end and any existing stops first.');return;}
    button.disabled=true;
    routeStopStatus('Finding your driving route…');
    const timeoutSignal=()=>typeof AbortSignal.any==='function'?AbortSignal.any([signal,AbortSignal.timeout(20000)]):signal;
    try{
      const cached=currentRoute();
      const coords=cached?.coords||await Promise.all(names.map(name=>geocode(name)));
      if(!current())return;
      let paths=cached?.paths;
      const validPaths=items=>Array.isArray(items) && items.length===names.length-1 &&
        items.every(points=>Array.isArray(points) && points.length>=2);
      if(!validPaths(paths)){
        const response=await tomTom({coords},timeoutSignal());
        if(!response.ok)throw Error('Routing unavailable');
        paths=(await response.json()).routes?.[0]?.legs?.map(leg=>leg.points);
      }
      if(!current())return;
      if(!validPaths(paths))throw Error('Incomplete route');
      const found=new Map();
      let failed=0;
      // Search every leg independently so the selected stop keeps the existing itinerary order.
      for(let index=0;index<paths.length;index++){
        if(!current())return;
        routeStopStatus('Searching route · '+(index+1)+' of '+paths.length+' sections…');
        try{
          const response=await tomTom({alongRouteQuery:query,points:paths[index]},timeoutSignal());
          if(!response.ok)throw Error('Search unavailable');
          const results=(await response.json()).results;
          if(!Array.isArray(results))throw Error('Incomplete search');
          if(!current())return;
          for(const place of routeStopMatches(results,index,coords)){
            const previous=found.get(place.id);
            if(!previous || place.seconds<previous.seconds)found.set(place.id,place);
          }
        }catch{if(!current())return;failed++;}
      }
      if(!current())return;
      const matches=[...found.values()].sort((a,b)=>a.index-b.index || a.offset-b.offset || a.seconds-b.seconds);
      for(const place of matches){
        const row=document.createElement('div');
        row.className='ev-station';
        const add=document.createElement('button');
        add.type='button';add.className='ev-add';
        add.setAttribute('aria-label','Add '+place.name+', '+place.address+' as a stop');
        const name=document.createElement('span');name.textContent=place.name;
        const action=document.createElement('span');action.textContent='+ Add';
        add.append(name,action);
        add.onclick=async()=>{
          if(!current()){routeStopStatus('Your route has changed. Search again.');return;}
          add.disabled=true;
          const label=place.address && !place.name.endsWith(place.address)?place.name+', '+place.address:place.name;
          selectedPlaces.set(label,place.coord);
          state.places=Object.fromEntries(selectedPlaces);
          if(place.index<state.stops.length)state.stops[place.index].drive='';
          else state.destinationDrive='';
          state.stops.splice(place.index,0,{name:label,drive:'',stay:20});
          routeStopDialog.close();
          render();
          await calcRoute();
        };
        const address=document.createElement('small');address.textContent=place.address;
        const details=document.createElement('span');details.className='ev-details';
        details.textContent=place.seconds===0?'No extra driving estimated':'+'+Math.ceil(place.seconds/60)+' min extra driving';
        const context=document.createElement('small');
        context.textContent=shortPlace(names[place.index]).split(',')[0]+' → '+shortPlace(names[place.index+1]).split(',')[0];
        const hours=document.createElement('small');
        const path=paths[place.index];
        const length=path.slice(1).reduce((sum,point,i)=>sum+metresBetween(path[i],point),0);
        const initial=planValid()?Math.max(Date.now(),departure().getTime()):null;
        const legMinutes=place.index<state.stops.length?n(state.stops[place.index].drive):n(state.destinationDrive);
        const previousMinutes=state.stops.slice(0,place.index).reduce((sum,stop)=>sum+n(stop.drive)+n(stop.stay),0);
        const arrival=initial!==null && !departureTracking.leftAt && length>0 && Number.isFinite(place.offset)
          ? initial+(previousMinutes+legMinutes*Math.max(0,Math.min(1,place.offset/length)))*60000+place.seconds*1000:null;
        const availability=engine.openingEstimate(place.hours,place.zone,arrival);
        hours.textContent=availability==='unknown'?'Hours unknown · check before visiting':
          (availability==='open'?'Listed open':'May be closed')+' around '+formatTime(arrival)+' · estimated arrival';
        row.append(add,address,details,context,hours);
        output.append(row);
      }
      const count=matches.length;
      routeStopStatus(count?count+' matching '+(count===1?'stop':'stops')+(failed?' · some sections could not be checked':''):
        failed?'Could not complete the search. Please try again.':'No matches within 5 extra driving minutes.');
    }catch{if(current())routeStopStatus('Could not search your driving route. Check your connection or route and try again.');}
    finally{
      if(routeStopLookup===controller && !signal.aborted){
        button.disabled=false;
        if(!current())routeStopStatus('Your route has changed. Search again.');
      }
    }
  }

  const evDialog=$('ev-dialog');
  let evLookup;
  evDialog.addEventListener('close',()=>evLookup?.abort());
  $('ev-lookup').onclick=()=>lookupFacilities(false);
  $('toilet-lookup').onclick=()=>lookupFacilities(true);
  async function lookupFacilities(toilets){
    const label=toilets?'public toilets':'chargers';
    $('ev-title').textContent=toilets?'Public toilets':'EV chargers';
    $('ev-note').textContent=(toilets?'Up':'Over 60 kW and up')+' to 10 minutes’ drive from a stop, your destination or a checked point on the route.';
    evLookup?.abort();
    evLookup=new AbortController();
    const {signal}=evLookup;
    const output=$('ev-results');
    const stops=state.stops.map((stop,index)=>({name:stop.name,label:'Stop '+(index+1),event:timelineEvents[index+1]}));
    stops.push({name:state.destination,label:'End',event:timelineEvents.at(-1)});
    const places=stops.filter(stop=>stop.name.trim());
    output.textContent=places.length?'Looking up '+label+'…':'Add a stop or destination first.';
    showPlanDialog(evDialog,$(toilets?'toilet-lookup':'ev-lookup'));
    if(!places.length)return;
    const routeStatus=document.createElement('p');
    routeStatus.className='ev-context';
    output.replaceChildren(routeStatus);
    const names=routeNames();
    const legs=[];
    if(names.every(name=>name && name!=='Home')){
      routeStatus.textContent='Finding the roads between your stops…';
      try{
        let paths=currentRoute()?.paths;
        if(!paths){
          const coords=await Promise.all(names.map(name=>geocode(name)));
          const response=await tomTom({coords},signal);
          if(!response.ok)throw Error();
          paths=(await response.json()).routes?.[0]?.legs?.map(leg=>leg.points);
        }
        if(!paths?.length)throw Error();
        const labels=[state.start,...state.stops.map(stop=>stop.name),state.destination];
        paths.forEach((points,index)=>{
          const anchors=routeLookupSamples(points||[]);
          if(anchors.length)legs.push({label:'On the road',name:labels[index].split(',')[0]+' → '+labels[index+1].split(',')[0],anchors});
        });
        routeStatus.textContent='Checking stops, destination and points along each driving leg.';
      }catch{
        if(signal.aborted)return;
        routeStatus.textContent='Could not load the driving route. Checking individual stops and destination.';
      }
    }else{
      routeStatus.textContent='Complete the route to also check the roads between stops.';
    }
    const found=new Map();
    const rows=new Map();
    const progress=document.createElement('p');
    progress.className='ev-context';
    progress.textContent='Checking driving times…';
    output.append(progress);
    let adding=false;

    function showMatch(key,place){
      let row=rows.get(key);
      if(!row){
        row=document.createElement('div');
        row.className='ev-station';
        rows.set(key,row);
        output.append(row);
      }
      if(adding)return;
      const button=document.createElement('button');
      button.type='button';
      button.className='ev-add';
      button.textContent=place.name+' ＋';
      button.setAttribute('aria-label','Add '+place.name+' as a stop');
      button.onclick=async ()=>{
        if(adding)return;
        adding=true;
        try{await addFacilityStop(found.get(key),button,signal,toilets?'toilet':'charger');}
        finally{
          adding=false;
          if(!signal.aborted)for(const [id,match] of found)if(id!==key)showMatch(id,match);
        }
      };
      const details=document.createElement('span');
      details.className='ev-details';
      details.textContent=(toilets?'':place.power+' kW · ')+Math.ceil(place.seconds/60)+' min drive from nearest checked point';
      row.replaceChildren(button);
      if(place.address && !place.name.endsWith(place.address)){
        const address=document.createElement('small');
        address.textContent=place.address;
        row.append(address);
      }
      const context=document.createElement('small');
      context.textContent=[...place.contexts].join(' / ');
      row.append(details,context);
    }
    let incomplete=false;
    for(const stop of [...places,...legs]){
      if(signal.aborted)return;
      const scheduled=stop.event && new Date(stop.event.forecastTime).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      const context=stop.label+' · '+stop.name.split(',')[0]+(scheduled?' · '+scheduled:'');
      progress.textContent='Checking '+context+'…';
      try{
        const anchors=stop.anchors||[await geocode(loc(stop.name))];
        for(const anchor of anchors){
          if(signal.aborted)return;
          try{
            const response=await tomTom(toilets?{toiletNear:anchor}:{chargerNear:anchor},signal);
            if(!response.ok)throw Error();
            const data=await response.json();
            const stations=(data.results||[]).map(place=>{
              const poi=place.poi?.name?.trim();
              const address=place.address?.freeformAddress||place.address?.municipality||'';
              const area=[place.address?.streetName,place.address?.municipality].filter(Boolean).join(', ');
              const generic=!poi || /^(public )?(toilets?|restrooms?|wc)$/i.test(poi);
              const name=toilets && generic
                ? 'Public toilets'+(area || address?' – '+(area||address):'')
                : poi||'EV charger';
              return {
                id:place.id,name,address,
                coord:place.position && place.position.lat+','+place.position.lon,
                power:Math.max(0,...(place.chargingPark?.connectors||[]).map(c=>Number(c.ratedPowerKW)||0))
              };
            }).filter(place=>place.coord && (toilets || place.power>60)).slice(0,12);
            const drives=await Promise.allSettled(stations.map(async place=>{
              if(place.coord===anchor)return {...place,seconds:0};
              const route=await tomTom({coords:[anchor,place.coord],chargerDrive:true},signal);
              if(!route.ok)throw Error();
              const body=await route.json();
              const seconds=body.routes?.[0]?.summary?.travelTimeInSeconds;
              if(!Number.isFinite(seconds))throw Error();
              return {...place,seconds};
            }));
            if(signal.aborted)return;
            incomplete ||= drives.some(result=>result.status==='rejected');
            for(const result of drives){
              if(result.status!=='fulfilled' || result.value.seconds>600)continue;
              const place=result.value;
              const key=place.id||place.coord;
              const previous=found.get(key);
              const contexts=previous?.contexts||new Set();
              contexts.add(context);
              if(!previous || place.seconds<previous.seconds)found.set(key,{...place,contexts});
              showMatch(key,found.get(key));
            }
          }catch{
            if(signal.aborted)return;
            incomplete=true;
          }
        }
      }catch{
        if(signal.aborted)return;
        incomplete=true;
      }
    }
    progress.textContent=found.size
      ? found.size+' matching locations'+(incomplete?' · some checks could not be completed':'')
      : incomplete?'Could not complete all '+label+' checks.':'No matching '+label+' found within 10 minutes.';
  }

  const selectedPlaces=new Map(Object.entries(state.places||{}));
  if(state.homeAddress && validHomeCoordinate(state.homeCoordinate))selectedPlaces.set(state.homeAddress,state.homeCoordinate);
  const results=document.createElement('div');
  results.id='place-results';
  results.className='place-results';
  results.setAttribute('role','listbox');
  results.setAttribute('aria-label','Place suggestions');
  results.hidden=true;

  let activeInput, lookupTimer, lookupRequest, highlighted=-1, choices=[], selectingPlace=false;
  function closeLookup(){
    clearTimeout(lookupTimer);
    lookupRequest?.abort();
    activeInput?.setAttribute('aria-expanded','false');
    activeInput?.removeAttribute('aria-activedescendant');
    activeInput=null;
    results.hidden=true;
    choices=[];
    highlighted=-1;
  }

  function showResults(message){
    if(message)results.innerHTML='<div class="lookup-message" role="status">'+esc(message)+'</div>';
    if(!activeInput || !activeInput.isConnected)return;
    activeInput.parentElement.append(results);
    results.hidden=false;
    activeInput.setAttribute('aria-expanded','true');
  }

  function pickPlace(index){
    const place=choices[index];
    if(!place || !activeInput)return;
    const input=activeInput;
    const label=placeLabel(place);
    if(!label)return;
    const query=normalisePlaceQuery(input.value);
    resolvedPlaceLabels.set(query,label);
    state.placeLabels=Object.fromEntries(resolvedPlaceLabels);
    if(place.position)selectedPlaces.set(label,place.position.lat+','+place.position.lon);
    state.places=Object.fromEntries(selectedPlaces);
    closeLookup();
    input.value=label;
    selectingPlace=true;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.value=shortPlace(label);
    input.scrollTop=0;
    input.focus();
    selectingPlace=false;
    void loadWeather([selectedPlaces.get(label)]);
  }

  function lookupPlace(input){
    if(selectingPlace || !input.matches('#start,#destination,[data-field="name"]'))return;
    closeLookup();
    const query=normalisePlaceQuery(input.value);
    const preferred=preferredStore(query);
    if((query.length<3 && !preferred) || /^home$/i.test(query))return;
    activeInput=input;
    input.setAttribute('role','combobox');
    input.setAttribute('aria-autocomplete','list');
    input.setAttribute('aria-controls',results.id);
    input.setAttribute('aria-expanded','false');
    if(preferred){
      choices=[{poi:{name:preferred.name},address:{freeformAddress:preferred.address}}];
      results.innerHTML='<button type="button" role="option" tabindex="-1" aria-selected="true" id="place-option-0" data-place="0">'
        +esc(preferred.name)+'<small>'+esc(preferred.address)+'</small></button>';
      highlighted=0;
      input.setAttribute('aria-activedescendant','place-option-0');
      showResults();
      return;
    }
    lookupTimer=setTimeout(async()=>{
      const request=new AbortController();
      lookupRequest=request;
      showResults('Looking up places…');
      try{
        const response=await tomTom({query, suggestions:true},request.signal);
        if(!response.ok)throw Error('Lookup failed');
        const data=await response.json();
        if(request.signal.aborted || activeInput!==input)return;
        choices=(data.results||[]).filter(place=>Number.isFinite(place.position?.lat)
          && Number.isFinite(place.position?.lon) && (place.poi?.name || place.address?.freeformAddress));
        if(!choices.length){showResults('No matches. Try a town or postcode.');return;}
        results.innerHTML=choices.map((place,index)=>{
          const address=place.address?.freeformAddress||'';
          const name=place.poi?.name||address;
          return '<button type="button" role="option" tabindex="-1" aria-selected="false" id="place-option-'+index+'" data-place="'+index+'">'
            +esc(name)+(address&&address!==name?'<small>'+esc(address)+'</small>':'')+'</button>';
        }).join('');
        showResults();
      }catch{
        if(!request.signal.aborted && activeInput===input)showResults('Place lookup unavailable. Check your connection and TomTom Search access.');
      }
    },350);
  }
  document.addEventListener('input',event=>lookupPlace(event.target));
  results.addEventListener('pointerdown',event=>{
    if(event.target.closest('[data-place]'))event.preventDefault();
  });
  results.addEventListener('click',event=>{
    const option=event.target.closest('[data-place]');
    if(option)pickPlace(Number(option.dataset.place));
  });
  function placeValue(input){
    if(input.id==='start' || input.id==='destination')return state[input.id];
    const row=input.closest('[data-i]');
    return row && input.dataset.field==='name' ? state.stops[Number(row.dataset.i)]?.name : undefined;
  }
  document.addEventListener('focusin',event=>{
    const value=placeValue(event.target);
    if(value!==undefined){
      event.target.value=value;
      lookupPlace(event.target);
    }
  });
  document.addEventListener('focusout',event=>{
    if(event.target===activeInput && !results.contains(event.relatedTarget)){
      const input=activeInput;
      setTimeout(()=>{
        if(activeInput===input && document.activeElement!==input && !results.contains(document.activeElement))closeLookup();
      },150);
    }
    const value=placeValue(event.target);
    if(value!==undefined){event.target.value=shortPlace(value);if(event.target.matches('textarea'))event.target.scrollTop=0;}
  });

  let gpsRequestPending=false, gpsSession=0;
  const gpsOptions={enableHighAccuracy:true,maximumAge:0,timeout:12000};
  // Only distinct GPS samples can advance a leg. Timers and redraws cannot.
  let pendingLeg;
  function recoverLeg(position){
    const tracking=departureTracking,route=currentRoute(),from=tracking.liveLeg||0;
    const prior=pendingLeg;
    pendingLeg=undefined;
    if(!route || !planValid() || !tracking.leftAt || tracking.arrivedAt || tracking.manualStop ||
      tracking.manualRewind || tracking.signature!==route.signature || from>=state.stops.length ||
      engine.gpsQuality(position)!=='good' || route.paths?.length!==route.coords.length-1)return;
    const fix=position.coords;
    const matches=route.paths.map(points=>roadProgress(points,fix));
    if(matches.some(m=>!m || !Number.isFinite(m.distance)))return;
    // Reject overlapping roads, including earlier legs of a return trip.
    const i=matches.findIndex(m=>m.distance<=50);
    if(i<=from)return;
    const {along}=matches[i];
    const stoppedAtEnd=metresBetween(fix,walkBackPoint(route.coords[i+1]))+fix.accuracy<=120 &&
      (!Number.isFinite(fix.speed) || fix.speed<=3);
    // Both adjacent roads meet at a planned stop. A stationary fix there belongs
    // to the inbound leg until the usual parking checks confirm departure.
    if(matches.some((m,j)=>j!==i && !(stoppedAtEnd && j===i+1) && m.distance<120))return;
    const elapsed=position.timestamp-prior?.timestamp;
    if(prior?.tracking!==tracking || prior.route!==route || prior.from!==from || prior.i!==i ||
      elapsed>30000 || along<prior.along-30){
      pendingLeg={tracking,route,from,i,along,timestamp:position.timestamp,stoppedAtEnd};
      return;
    }
    const moving=along-prior.along>=Math.max(40,elapsed*.004);
    if(elapsed<5000 || !(moving || (stoppedAtEnd && prior.stoppedAtEnd))){
      pendingLeg=prior;
      return;
    }
    tracking.liveLeg=i;
    delete tracking.lastProgress;
    pendingLeg=undefined;
    liveEstimate=null;
  }
  function receiveLocation(position){
    if(engine.gpsQuality(position)==='stale' || (gpsFix && position.timestamp<=gpsFix.timestamp))return;
    state.liveLocation=true;
    gpsFix=position;
    recoverLeg(position);
    trackDeparture(position);
    const wasAtStop=Boolean(departureTracking.manualStop);
    detectStopDeparture(position);
    if(!wasAtStop)detectStopArrival(position);
    state.journeyTracking=departureTracking;
    persist();
    tick();
  }
  function locationError(error){
    if(error.code===1){
      stopLocation();
      $('gps-status').textContent='Location access denied. Allow location for Wayfinder in your phone settings, then retry GPS.';
    }else $('gps-status').textContent='Waiting for a fresh GPS reading. Keep Wayfinder visible.';
  }
  function stopLocation(){
    gpsSession++;
    gpsRequestPending=false;
    if(gpsWatch!==undefined)navigator.geolocation.clearWatch(gpsWatch);
    gpsWatch=undefined;
    gpsFix=undefined;
    state.liveLocation=false;
    persist();
    $('gps-status').textContent='';
    drawProgress();
  }
  function requestFreshLocation(){
    if(document.hidden || gpsRequestPending || gpsWatch===undefined)return;
    gpsRequestPending=true;
    const session=gpsSession;
    navigator.geolocation.getCurrentPosition(position=>{
      if(session===gpsSession){gpsRequestPending=false;receiveLocation(position);}
    },error=>{
      if(session===gpsSession){gpsRequestPending=false;locationError(error);}
    },gpsOptions);
  }
  function startLocation(){
    if(gpsWatch!==undefined)return;
    if(!navigator.geolocation || !window.isSecureContext){
      $('gps-status').textContent='Live location needs an HTTPS site and browser location access.';
      return;
    }
    state.liveLocation=true;
    persist();
    $('gps-status').textContent='Waiting for GPS…';
    const session=++gpsSession;
    gpsWatch=navigator.geolocation.watchPosition(
      position=>{if(session===gpsSession)receiveLocation(position);},
      error=>{if(session===gpsSession)locationError(error);},
      gpsOptions);
  }
  setInterval(requestFreshLocation,15000);
  document.addEventListener('keydown',event=>{
    if(event.target!==activeInput || results.hidden)return;
    if(event.key==='Escape'){event.preventDefault();closeLookup();return;}
    if(!choices.length)return;
    if(event.key==='Enter' && highlighted>=0){
      event.preventDefault();
      pickPlace(highlighted);
    }
    if(event.key==='ArrowDown' || event.key==='ArrowUp'){
      event.preventDefault();
      highlighted=highlighted<0 ? (event.key==='ArrowDown'?0:choices.length-1)
        : (highlighted+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length;
      const options=[...results.querySelectorAll('[role="option"]')];
      options.forEach((option,index)=>option.setAttribute('aria-selected',String(index===highlighted)));
      activeInput.setAttribute('aria-activedescendant',options[highlighted].id);
      options[highlighted].scrollIntoView({block:'nearest'});
    }
  });
  function retryGps(){
    gpsRequestPending=false;
    if(gpsWatch!==undefined)navigator.geolocation.clearWatch(gpsWatch);
    gpsWatch=undefined;
    startLocation();
    requestFreshLocation();
  };
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && state.liveLocation)retryGps();
  });
  $('use-current-location').onclick=()=>{
    const button=$('use-current-location');
    if(!navigator.geolocation || !window.isSecureContext){
      status('Current Location needs browser location access on HTTPS.');
      return;
    }
    button.disabled=true;
    status('Finding your current location…');
    navigator.geolocation.getCurrentPosition(position=>{
      button.disabled=false;
      if(position.coords.accuracy>50){
        status('Location is accurate to '+Math.round(position.coords.accuracy)+' m. Move somewhere with a clearer GPS signal and try Current Location again.');
        return;
      }
      const latitude=position.coords.latitude.toFixed(6);
      const longitude=position.coords.longitude.toFixed(6);
      const label='Current Location ['+latitude+' '+longitude+']';
      routeRequest++;
      routeData=undefined;
      delete state.cachedRoute;
      state.start=label;
      selectedPlaces.set(label,latitude+','+longitude);
      state.places=Object.fromEntries(selectedPlaces);
      gpsFix=position;
      render();
      startLocation();
      status('Start set to your current location.');
      if(routeNames().every(name=>name && name!=='Home'))void calcRoute();
    },error=>{
      button.disabled=false;
      status(error.code===1?'Allow location access in your phone settings, then tap Current Location again.':'Could not get your current location. Please try again.');
    },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  };
  $('calculate').onclick=()=>{
    startLocation();
    void calcRoute({collapse:true});
  };
  $('previous-stop').onclick=()=>{
    const tracking=departureTracking,route=currentRoute();
    if(!tracking.leftAt || !route)return;
    const history=(tracking.progressHistory||[]).filter(step=>step.signature===route.signature);
    let previous=history.at(-1)?.liveLeg<(tracking.liveLeg||0)-1?null:history.pop();
    if(!previous){
      const leg=tracking.liveLeg||0;
      if(!tracking.manualStop && leg<=0)return;
      previous={liveLeg:tracking.manualStop?leg:Math.max(0,leg-1),manualStop:null};
    }
    tracking.progressHistory=history;
    tracking.liveLeg=Math.max(0,Math.min(previous.liveLeg,state.stops.length));
    if(previous.manualStop)tracking.manualStop=previous.manualStop;
    else delete tracking.manualStop;
    delete tracking.arrivedAt;
    delete tracking.completedMargin;
    tracking.manualRewind=true;
    delete tracking.lastProgress;
    parkedDepartureSample=undefined;
    walkingEstimate=null;
    liveEstimate=null;
    state.journeyTracking=tracking;
    persist();
    tick();
  };
  $('advance-stop').onclick=()=>{
    const tracking=departureTracking;
    const route=currentRoute();
    if(!tracking.leftAt || tracking.arrivedAt || !route)return;
    const manual=tracking.manualStop;
    if(!manual && (tracking.liveLeg||0)>=state.stops.length)return;
    tracking.progressHistory=(tracking.progressHistory||[]).filter(step=>step.signature===route.signature);
    tracking.progressHistory.push({signature:route.signature,liveLeg:tracking.liveLeg||0,
      manualStop:manual?{...manual}:null});
    tracking.progressHistory=tracking.progressHistory.slice(-80);
    delete tracking.manualRewind;
    if(manual?.signature===route.signature){
      leaveTrackedStop(tracking,manual);
    }else{
      const index=tracking.liveLeg||0;
      if(index>=state.stops.length)return;
      recordStop(index,gpsFix && Date.now()-gpsFix.timestamp<30000?gpsFix:null);
    }
    state.journeyTracking=tracking;
    persist();
    tick();
  };
  // A recalculation can change the roads even when the stop names stay the same.
  const setSnowRoute=window.WayfinderSnowGates?.start(showPlanDialog);
  let snowPaths;
  function syncSnowRoute(paths){
    if(!setSnowRoute || paths===snowPaths)return;
    snowPaths=paths;
    const legs=Array.isArray(paths)?paths.filter(points=>Array.isArray(points) && points.length>=2 &&
      points.every(point=>Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude))):[];
    // Match each routed road separately, allowing for small map-pin offsets.
    // Never join stops with straight lines when road geometry is missing.
    setSnowRoute(legs.length?gate=>legs.some(leg=>roadProgress(leg,gate)?.distance<=60):null);
  }
  setInterval(tick,1000);
  setInterval(refreshJourneyTraffic,15000);
  document.addEventListener('visibilitychange',refreshRouteOnOpen);
  window.addEventListener('online',refreshJourneyTraffic);
  render();
  if(!planValid())$('route-editor').open=true;
  if(state.liveLocation)startLocation();
  refreshRouteOnOpen();
  void loadWeather(routeNames().map(name=>selectedPlaces.get(name)));
  if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
})();

