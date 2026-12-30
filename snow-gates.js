// GitHub Pages cannot read Traffic Scotland's map across origins. Fetch the small,
// shared snapshot separately from the offline app shell, with no trip identifiers.
window.WayfinderSnowGates=(()=>{
  'use strict';
  const feed='https://raw.githubusercontent.com/stevevernon-max/wayfinder/snow-gate-data/gates.json';
  const minute=60000;
  const closed=gate=>/^closed$/i.test(gate.status);
  function usable(data,now){
    return Number.isFinite(data?.checkedAt) && now-data.checkedAt>=-2*minute &&
      now-data.checkedAt<30*minute && typeof data.complete==='boolean' &&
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
    const prefix=roads.length<=11?roads:'Scotland';
    if(gates.length===1){
      const place=gates[0].name;
      const location=prefix.length+place.length<=17?prefix+' '+place:prefix;
      return location+(closures.length?' · Snow gate closed':' · Snow gate alert');
    }
    return prefix+' · '+gates.length+(closures.length?' snow gates closed':' snow gate alerts');
  }
  function start(nearRoute){
    const $=id=>document.getElementById(id);
    const notice=$('snow-notice'), dialog=$('snow-dialog');
    let snapshot, pending=false, attempted=0, failed=false;
    function render(){
      const fresh=usable(snapshot,Date.now());
      const alerts=fresh?snapshot.alerts:[];
      const clear=fresh && snapshot.complete && !alerts.length && !failed;
      notice.hidden=clear;
      if(!clear){
        notice.dataset.tone=alerts.some(closed)?'closed':'warning';
        const summary=label(alerts);
        if($('snow-label').textContent!==summary)$('snow-label').textContent=summary;
      }
      if(!dialog.open)return;
      const checked=fresh?new Date(snapshot.checkedAt).toLocaleTimeString('en-GB',{
        hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'
      }):'';
      const caution=!fresh?'Status unavailable. Check Traffic Scotland before travelling.':
        failed?'Could not refresh. Check for changes.':!snapshot.complete?'Some gates could not be checked.':
        clear?'All listed gates reported open.':'Conditions can change.';
      $('snow-checked').textContent=(fresh?'Traffic Scotland · Checked '+checked+' UK time. ':'')+caution;
      const rows=alerts.map(gate=>({gate,near:!!nearRoute(gate)}))
        .sort((a,b)=>Number(b.near)-Number(a.near)||Number(closed(b.gate))-Number(closed(a.gate)));
      $('snow-list').replaceChildren(...rows.map(({gate,near})=>{
        const row=document.createElement('li'), status=document.createElement('strong');
        row.dataset.tone=closed(gate)?'closed':'warning';
        row.textContent=gate.road+' · '+gate.name;
        status.textContent=gate.status+(near?' · Near your route':'');
        row.append(status);
        return row;
      }));
    }
    async function refresh(force=false){
      if(document.hidden || pending)return;
      const now=Date.now();
      if(navigator.onLine===false){
        failed=true;
        render();
        return;
      }
      if(attempted && now-attempted<(force?1:failed?2:5)*minute){
        if(snapshot && !usable(snapshot,now))render();
        return;
      }
      attempted=now;
      pending=true;
      if(snapshot && !usable(snapshot,now))render();
      try{
        const res=await fetch(feed,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
          signal:AbortSignal.timeout(8000)});
        if(!res.ok)throw Error('Gate check failed');
        const data=await res.json();
        if(!usable(data,Date.now()) || data.checkedAt<(snapshot?.checkedAt||0))throw Error('Invalid gate data');
        snapshot=data;
        failed=false;
      }catch{failed=true;}
      finally{pending=false;render();}
    }
    $('snow-open').onclick=()=>{
      dialog.showModal();
      render();
      void refresh(true);
    };
    document.addEventListener('visibilitychange',()=>refresh(true));
    window.addEventListener('pageshow',()=>refresh(true));
    window.addEventListener('online',()=>{attempted=0;void refresh();});
    window.addEventListener('offline',()=>{failed=true;render();});
    setInterval(refresh,minute);
    void refresh();
  }
  return {start};
})();
