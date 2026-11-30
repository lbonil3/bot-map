// Shared loader: fetches sanitized status.json every 60s. Renders only names, roles, times, generic labels.
(function(){
  const STALE_MIN = 45;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let TZ = 'America/Chicago', ABBR = 'CT';
  const dayKey = d => d.toLocaleDateString('en-US',{timeZone:TZ});
  function fmtTime(iso){ if(!iso) return 'no activity yet';
    const d = new Date(iso); if (isNaN(d)) return '—';
    return d.toLocaleString('en-US',{timeZone:TZ,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' '+ABBR; }
  function fmtShort(iso){ const d=new Date(iso); if(isNaN(d)) return '—';
    const t=d.toLocaleTimeString('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'});
    return (dayKey(d)===dayKey(new Date()) ? t : d.toLocaleDateString('en-US',{timeZone:TZ,month:'short',day:'numeric'})+', '+t)+' '+ABBR; }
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
    if (m){ m.textContent = d ? 'Updated '+fmtShort(d.generatedAt)+' · '+ago(d.generatedAt) : 'Feed unavailable'; if(d) m.title = 'Updated '+fmtTime(d.generatedAt); }
  }
  // search toggle (compact on phones)
  function wireSearch(){
    const btn=document.getElementById('qbtn'), q=document.getElementById('q'), h=document.querySelector('header');
    if(!btn||!q) return;
    btn.addEventListener('click',()=>{ const open=!h.classList.contains('qopen'); h.classList.toggle('qopen',open); btn.setAttribute('aria-expanded',open);
      if(open) q.focus(); else { q.value=''; q.dispatchEvent(new Event('input')); } });
    q.addEventListener('keydown',e=>{ if(e.key==='Escape'){ q.value=''; q.dispatchEvent(new Event('input')); h.classList.remove('qopen'); q.blur(); } });
  }
  // bottom sheet
  let sheet=null, onClose=null;
  function ensureSheet(){
    if(sheet) return sheet;
    sheet=document.createElement('div'); sheet.className='sheet'; sheet.setAttribute('role','dialog'); sheet.setAttribute('aria-label','Bot details');
    sheet.innerHTML='<div class="grab"></div><button class="x" aria-label="Close">×</button><div class="body"></div>';
    document.body.appendChild(sheet);
    sheet.querySelector('.x').addEventListener('click',()=>BotMap.closeSheet());
    let y0=null; sheet.addEventListener('pointerdown',e=>{ if(e.target.closest('button')) return; y0=e.clientY; sheet.style.transition='none'; sheet.setPointerCapture(e.pointerId); });
    sheet.addEventListener('pointermove',e=>{ if(y0==null) return; const dy=Math.max(0,e.clientY-y0); sheet.style.transform=`translateY(${dy}px)`; });
    const end=e=>{ if(y0==null) return; const dy=e.clientY-y0; y0=null; sheet.style.transition=''; sheet.style.transform=''; if(dy>60) BotMap.closeSheet(); };
    sheet.addEventListener('pointerup',end); sheet.addEventListener('pointercancel',end);
    document.addEventListener('keydown',e=>{ if(e.key==='Escape') BotMap.closeSheet(); });
    return sheet;
  }
  window.BotMap = {
    esc, fmtTime, fmtShort, ago, LABEL,
    openSheet(b, c, actions, closeCb){
      const s=ensureSheet();
      s.querySelector('.body').innerHTML = `<div class="n">${esc(b.name)}</div><div class="g" style="--c:${c.color}"><i></i>${esc(c.name)}</div>
        <div class="row"><span>Status</span><span class="st ${b.status}">${LABEL[b.status]}</span></div>
        <div class="row"><span>Last active</span><span>${esc(fmtTime(b.lastActiveAt))}${b.lastActiveAt?' · '+esc(ago(b.lastActiveAt)):''}</span></div>
        <div class="row"><span>Messages, last 24 h</span><span>${b.msgs24h}</span></div>` +
        (actions||[]).map((a,i)=>`<button class="act" data-i="${i}">${esc(a.label)}</button>`).join('');
      s.querySelectorAll('.act').forEach(btn=>btn.addEventListener('click',()=>actions[+btn.dataset.i].fn()));
      if(onClose && onClose!==closeCb) onClose(); onClose=closeCb||null;
      requestAnimationFrame(()=>s.classList.add('open'));
    },
    closeSheet(){ if(sheet && sheet.classList.contains('open')){ sheet.classList.remove('open'); const f=onClose; onClose=null; f&&f(); } },
    sheetOpen(){ return !!(sheet && sheet.classList.contains('open')); },
    start(render){
      let last = null; wireSearch();
      async function tick(){
        try{
          const r = await fetch('status.json?t='+Date.now(), {cache:'no-store'});
          if(!r.ok) throw new Error(r.status);
          const d = validate(await r.json()); TZ = d.tz || TZ; ABBR = d.tzAbbr || ABBR;
          last = d; render(d);
        }catch(e){ if(!last){ const s=document.getElementById('stage')||document.body; if(!s.querySelector('.err')) s.insertAdjacentHTML('afterbegin','<div class="err">Could not load the feed. It will retry every minute.</div>'); } }
        setBadge(last);
      }
      tick(); setInterval(tick, 60000); setInterval(()=>setBadge(last), 30000);
      const q = document.getElementById('q'); if(q) q.addEventListener('input', ()=> last && render(last));
    },
    query(){ const q=document.getElementById('q'); return q ? q.value.trim().toLowerCase() : ''; },
    // legend = scrollable chip row; onChip(clusterId) optional
    legend(d, onChip, active){ const l=document.getElementById('legend'); if(!l) return;
      const used = new Set(d.bots.map(b=>b.cluster));
      l.innerHTML = d.clusters.filter(c=>used.has(c.id)).map(c=>`<button class="chip${active===c.id?' on':''}" data-c="${esc(c.id)}" style="--c:${c.color}">${esc(c.name)} <small>${d.bots.filter(b=>b.cluster===c.id).length}</small></button>`).join('') +
        '<span class="key">pulsing = busy · glowing = active today · faded = idle</span>';
      l.querySelectorAll('.chip').forEach(ch=>ch.addEventListener('click',()=>onChip && onChip(ch.dataset.c)));
    },
    ticker(d){ const t=document.getElementById('track'); if(!t) return;
      const names = Object.fromEntries(d.bots.map(b=>[b.id,b.name]));
      const items = d.events.filter(e=>names[e.bot]).slice(0,25).map(e=>`<span class="item"><b>${esc(names[e.bot])}</b> ${esc(e.label)} · ${esc(fmtShort(e.t))}</span>`);
      const html = items.length ? items.join('') : '<span class="item">No bot activity in the last 24 hours</span>';
      if (t.dataset.h !== html){ t.innerHTML = html; t.dataset.h = html;
        // constant reading speed (~55 px/s) regardless of screen width
        requestAnimationFrame(()=>{ t.style.animationDuration = Math.max(20,(t.scrollWidth)/55)+'s'; }); } }
  };
})();
