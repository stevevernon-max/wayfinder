// Request a shared, short-lived Traffic Scotland check, separate from the offline shell.
// Coordinates and journey details stay on this device.
window.WayfinderSnowGates=(()=>{
  'use strict';
  const feed='https://wayfinder-snow-gates.steve-vernon.workers.dev/gates.json';
  const minute=60000;
  const closed=gate=>/^closed$/i.test(gate.status);
  function usable(data,now){
    return Number.isFinite(data?.checkedAt) && now-data.checkedAt>=-2*minute &&
      now-data.checkedAt<5*minute && typeof data.complete==='boolean' &&
      Array.isArray(data.alerts) && data.alerts.every(gate=>
        /^[AB]\d{1,4}$/.test(gate?.road) && typeof gate.name==='string' && gate.name.trim() &&
        typeof gate.status==='string' && gate.status.trim() &&
        Number.isFinite(gate.latitude) && Number.isFinite(gate.longitude));
  }
  function label(alerts){
    const closures=alerts.filter(closed);
    const gates=closures.length?closures:alerts;
    if(!gates.length)return 'Snow gates · Check status';
    const roads=[...new Set(gates.map(gate=>gate.road))].join(' + ');
    const prefix=roads.length<=11?roads:'Your route';
    if(gates.length===1){
      const place=gates[0].name;
      const location=prefix.length+place.length<=17?prefix+' '+place:prefix;
      return location+(closures.length?' · Snow gate closed':' · Snow gate alert');
    }
    return prefix+' · '+gates.length+(closures.length?' snow gates closed':' snow gate alerts');
  }
  function start(showPanel=panel=>panel.showModal()){
    const $=id=>document.getElementById(id);
    const notice=$('snow-notice'), dialog=$('snow-dialog');
    let snapshot, pending=false, attempted=0, problem='';
    let onRoute, knownGate;
    const retry=$('snow-retry');
    function render(routeChanged=false){
      const fresh=usable(snapshot,Date.now());
      const matches=onRoute && snapshot?snapshot.alerts.filter(onRoute):[];
      const alerts=fresh?matches:[];
      const clear=fresh && snapshot.complete && !alerts.length && !problem;
      // A failed or partial national check matters only if this route crosses a gate.
      // Use the shared map when the service cannot supply a current alert list.
      const uncertain=Boolean(onRoute && !clear && !alerts.length && (problem || snapshot));
      if(uncertain && knownGate===undefined){
        knownGate=Object.values(window.WayfinderGatePositions||{}).some(
          ([latitude,longitude])=>onRoute({latitude,longitude}));
      }
      notice.hidden=!alerts.length && !(uncertain && (matches.length || knownGate));
      if(notice.hidden){
        $('snow-label').textContent='';
        $('snow-list').replaceChildren();
        if(routeChanged && dialog.open)dialog.close();
      }else{
        notice.dataset.tone=alerts.some(closed)?'closed':'warning';
        const summary=!alerts.length && problem?'Snow gates · '+problem:label(alerts);
        if($('snow-label').textContent!==summary)$('snow-label').textContent=summary;
      }
      if(!dialog.open)return;
      const checked=Number.isFinite(snapshot?.checkedAt)?new Date(snapshot.checkedAt).toLocaleTimeString('en-GB',{
        hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'
      }):'';
      const message={
        'Offline':'You’re offline. Reconnect to check the gates.',
        'Update overdue':'The last check is too old to rely on.',
        'Source unavailable':'Traffic Scotland didn’t return a current gate list.',
        'Connection failed':'Wayfinder couldn’t reach the snow gate service.'
      }[problem];
      const caution=pending?'Checking Traffic Scotland…':message||
        (!fresh?'Please check Traffic Scotland before travelling.':
        !snapshot.complete?'Some gates could not be checked.':
        clear?'No current snow gate alerts on your route.':'Conditions can change.');
      $('snow-checked').textContent=(fresh?'Traffic Scotland · Checked '+checked+' UK time. ':checked?'Last successful check '+checked+' UK time · expired. ':'')+caution;
      retry.hidden=clear || (!problem && fresh && snapshot.complete);
      retry.disabled=pending || navigator.onLine===false;
      const rows=alerts.sort((a,b)=>Number(closed(b))-Number(closed(a)));
      $('snow-list').replaceChildren(...rows.map(gate=>{
        const row=document.createElement('li'), status=document.createElement('strong');
        row.dataset.tone=closed(gate)?'closed':'warning';
        row.textContent=gate.road+' · '+gate.name;
        status.textContent=gate.status;
        row.append(status);
        return row;
      }));
    }
    async function refresh(force=false){
      if(!onRoute || document.hidden || pending)return;
      const now=Date.now();
      if(navigator.onLine===false){
        problem='Offline';
        render();
        return;
      }
      const interval=force?30000:problem?minute:2*minute;
      if(attempted && now-attempted<interval && (!snapshot || usable(snapshot,now)))return;
      attempted=now;
      pending=true;
      if(dialog.open || (snapshot && !usable(snapshot,now)))render();
      try{
        const res=await fetch(feed,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
          signal:AbortSignal.timeout(9000)});
        if(!res.ok){problem='Source unavailable';return;}
        const data=await res.json();
        if(!usable(data,Date.now())){
          problem=Number.isFinite(data?.checkedAt) && Date.now()-data.checkedAt>=5*minute?
            'Update overdue':'Source unavailable';
          return;
        }
        if(!usable(snapshot,Date.now()) || data.checkedAt>=snapshot.checkedAt)snapshot=data;
        problem='';
      }catch{problem=navigator.onLine===false?'Offline':'Connection failed';}
      finally{pending=false;render();}
    }
    retry.onclick=()=>{attempted=0;void refresh();};
    $('snow-open').onclick=()=>{
      if(notice.hidden)return;
      showPanel(dialog,$('snow-open'));
      render();
      if(problem)attempted=0;
      void refresh(true);
    };
    document.addEventListener('visibilitychange',()=>refresh(true));
    window.addEventListener('pageshow',()=>refresh(true));
    window.addEventListener('online',()=>{attempted=0;void refresh();});
    window.addEventListener('offline',()=>{problem='Offline';render();});
    setInterval(refresh,minute);
    // Refilter the shared snapshot immediately, even during a request or cooldown.
    return matchesRoute=>{
      onRoute=matchesRoute;
      knownGate=undefined;
      render(true);
      void refresh();
    };
  }
  return {start};
})();
