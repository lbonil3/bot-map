// Shared loader: fetches sanitized status.json every 60s. Renders only names, roles, times, generic labels.
(function(){
  const STALE_MIN = 45;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let TZ = 'America/Chicago', ABBR = 'CT';
  function fmtTime(iso){ if(!iso) return 'no activity yet';
    const d = new Date(iso); if (isNaN(d)) return '—';
    return d.toLocaleString('en-US',{timeZone:TZ,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' '+ABBR; }
  function ago(iso){ if(!iso) return ''; const s=(Date.now()-new Date(iso))/1000;
    if(s<90) return 'just now'; if(s<3600) return Math.round(s/60)+' min ago'; if(s<86400) return Math.round(s/3600)+' h ago'; return Math.round(s/86400)+' d ago'; }
  const LABEL = {busy:'Busy', recent:'Active today', idle:'Idle'};
  function validate(d){
    if(!d || !Array.isArray(d.bots) || !Array.isArray(d.clusters)) throw new Error('bad feed');
    const cids = new Set(d.clusters.map(c=>c.id));
    d.clusters = d.clusters.map(c=>({id:String(c.id), name:String(c.name).slice(0,40), color:/^#[0-9a-f]{6}$/i.test(c.color)?c.color:'#94a3b8'}));
    d.bots = d.bots.map(b=>({id:String(b.id).slice(0,8), name:String(b.name).slice(0,40), cluster:cids.has(b.cluster)?b.cluster:'other',
      status:['busy','recent','idle'].includes(b.status)?b.status:'idle', lastActiveAt:b.lastActiveAt||null, msgs24h:+b.msgs24h||0}));
    d.events = (d.events||[]).map(e=>({bot:String(e.bot).slice(0,8), t:e.t, label:'was active'}));
    return d;
  }
  function setBadge(d){
    const el = document.getElementById('badge'), m = document.getElementById('updated');
    const age = d ? (Date.now()-new Date(d.generatedAt))/60000 : Infinity;
    if (d && age < STALE_MIN){ el.className='badge live'; el.textContent='LIVE'; }
    else { el.className='badge stale'; el.textContent='STALE'; }
    if (m) m.textContent = d ? 'Updated '+fmtTime(d.generatedAt)+' ('+ago(d.generatedAt)+')' : 'Feed unavailable';
  }
  window.BotMap = {
    esc, fmtTime, ago, LABEL,
    start(render){
      let last = null;
      async function tick(){
        try{
          const r = await fetch('status.json?t='+Date.now(), {cache:'no-store'});
          if(!r.ok) throw new Error(r.status);
          const d = validate(await r.json()); TZ = d.tz || TZ; ABBR = d.tzAbbr || ABBR;
          last = d; render(d);
        }catch(e){ if(!last){ const s=document.getElementById('stage')||document.body; s.insertAdjacentHTML('afterbegin','<div class="err">Could not load the feed. It will retry every minute.</div>'); } }
        setBadge(last);
      }
      tick(); setInterval(tick, 60000); setInterval(()=>setBadge(last), 30000);
      const q = document.getElementById('q'); if(q) q.addEventListener('input', ()=> last && render(last));
    },
    query(){ const q=document.getElementById('q'); return q ? q.value.trim().toLowerCase() : ''; },
    legend(d){ const l=document.getElementById('legend'); if(!l) return;
      const used = new Set(d.bots.map(b=>b.cluster));
      l.innerHTML = d.clusters.filter(c=>used.has(c.id)).map(c=>`<span style="--c:${c.color}">${esc(c.name)} (${d.bots.filter(b=>b.cluster===c.id).length})</span>`).join('') +
        '<span style="--c:#e5e9f5">pulsing = busy · glowing = active today · faded = idle</span>'; },
    ticker(d){ const t=document.getElementById('track'); if(!t) return;
      const names = Object.fromEntries(d.bots.map(b=>[b.id,b.name]));
      const items = d.events.filter(e=>names[e.bot]).slice(0,25).map(e=>`<span class="item"><b>${esc(names[e.bot])}</b> ${esc(e.label)} · ${esc(fmtTime(e.t))}</span>`);
      const html = items.length ? items.join('') : '<span class="item">No bot activity in the last 24 hours</span>';
      if (t.dataset.h !== html){ t.innerHTML = html; t.dataset.h = html; } }
  };
})();
