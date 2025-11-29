// analysis.js - analysis calculations and rendering (moved from ui.js)

import { STATE, GLOBAL_POOLS } from './data.js';
import { escapeHtml } from './utils.js';

// re-exported helpers for small proxies in ui.js
export function colorForEmotion(k){
  return ({excited:'#ea7c26', calm:'#5aa897', thoughtful:'#6b6fcf'})[k] || '#9aa0a6';
}
export function labelForEmotion(k){
  return ({excited:'Həyəcanlı', calm:'Sakit', thoughtful:'Düşündürcü'})[k] || k;
}

export function computeOverallScore(opts = { onlyUserSelections: false }){
  const onlyUser = !!opts.onlyUserSelections;
  const h = (STATE.profile && STATE.profile.history && STATE.profile.history.length) ? STATE.profile.history : [75];
  const avg = Math.round(h.reduce((a,b)=>a+b,0)/h.length);
  // when focusing only on user selections, count planned items coming from user.tour + badges
  const plannedFromTour = onlyUser ? (STATE.user.tour ? STATE.user.tour.length : 0) : ( (STATE.badges || []).filter(b=>b.title && b.title.startsWith('Planlandı:')).length + (STATE.currentRoute ? STATE.currentRoute.length : 0) );
  const boost = Math.min(10, plannedFromTour * 2);
  return Math.max(0, Math.min(100, avg + boost));
}

export function computeEmotionDistribution(opts = { onlyUserSelections: false }){
  const onlyUser = !!opts.onlyUserSelections;
  const base = {excited:0, calm:0, thoughtful:0, romantic:0};
  const addPlaceWeights = (p, weight=1) => {
    if(!p) return;
    const cat = (p.cat||'').toLowerCase();
    if(cat.includes('həyəcan')) base.excited += weight;
    else if(cat.includes('sakit')) base.calm += weight;
    else if(cat.includes('düşündür') || cat.includes('düşündürcü')) base.thoughtful += weight;
    else if(cat.includes('romantik')) base.romantic += weight;
    else base.calm += weight*0.5;
  };

  if(onlyUser){
    // emphasize the explicit user tour selections and planned badges
    (STATE.user.tour || []).forEach(title=>{
      let found = null;
      Object.values(GLOBAL_POOLS).some(arr => { const f = arr.find(x=>x.title===title); if(f){ found=f; return true;} return false; });
      addPlaceWeights(found || { cat: '' }, 1.6);
    });
    // include planned badges as secondary signal
    (STATE.badges || []).forEach(b=>{
      const m = b.title.match(/^Planlandı:\s*(.+)$/);
      if(m){
        const title = m[1];
        let found = null;
        Object.values(GLOBAL_POOLS).some(arr => { const f = arr.find(x=>x.title===title); if(f){ found=f; return true;} return false; });
        addPlaceWeights(found || { cat: '' }, 0.9);
      }
    });
  } else {
    (STATE.suggestions || []).forEach(s=> addPlaceWeights(s, 0.8));
    (STATE.currentRoute || []).forEach(s=> addPlaceWeights(s, 2));
    (STATE.user.tour || []).forEach(title=>{
      let found = null;
      Object.values(GLOBAL_POOLS).some(arr => { const f = arr.find(x=>x.title===title); if(f){ found=f; return true;} return false; });
      addPlaceWeights(found || { cat: '' }, 1.2);
    });
    (STATE.badges || []).forEach(b=>{
      const t = b.title || '';
      if(t.toLowerCase().includes('planlandı')) base.excited += 0.5;
    });
  }

  const total = Object.values(base).reduce((a,b)=>a+b,0) || 1;
  const out = {};
  Object.keys(base).forEach(k => out[k] = Math.round((base[k]/total)*100));
  const sum = Object.values(out).reduce((a,b)=>a+b,0);
  if(sum !== 100) out.calm += (100 - sum);
  return out;
}

export function computePeaksHistory(opts = { onlyUserSelections: false }){
  const onlyUser = !!opts.onlyUserSelections;
  const res = [];
  const h = STATE.profile && STATE.profile.history ? STATE.profile.history : [];
  h.forEach((v,i)=>{
    if(v >= 75) res.push({when:`Gün ${i+1}`, note:`Enerji ${v}`, emotion: v>80 ? 'excited' : 'calm'});
  });

  if(onlyUser){
    // only show peaks related to user's explicit tour selections and last planned badges
    const recentFromTour = (STATE.user.tour || []).slice(-3).map((title, idx)=>({
      when: `Sənin seçimin: ${title}`,
      note: `${title}`,
      emotion: (getEmotionFromTitle(title) || 'calm')
    }));
    recentFromTour.forEach(r=> res.push(r));
    const planned = (STATE.badges || []).slice(-3).map(b=>({
      when: `Plan: ${b.title.replace(/^Planlandı:\s*/,'')}`,
      note: `Planlanmış: ${b.title}`,
      emotion: 'excited'
    }));
    planned.forEach(p=> res.push(p));
  } else {
    const recent = (STATE.currentRoute || []).slice(-3).map((p, idx)=>({
      when: `Marşrut +${idx+1}`,
      note: `${p.title}`,
      emotion: (p.cat||'').toLowerCase().includes('həyəcan') ? 'excited' : ((p.cat||'').toLowerCase().includes('sakit') ? 'calm' : 'thoughtful')
    }));
    const planned = (STATE.badges || []).slice(-3).map(b=>({
      when: `Plan: ${b.title.replace(/^Planlandı:\\s*/,'')}`,
      note: `Planlanmış: ${b.title}`,
      emotion: 'excited'
    }));
    recent.forEach(r=> res.push(r));
    planned.forEach(p=> res.push(p));
  }

  return res;
}

export function computeMissionSuccess(opts = { onlyUserSelections: false }){
  const onlyUser = !!opts.onlyUserSelections;
  const missions = [];
  if(onlyUser){
    (STATE.badges || []).slice(-6).forEach((b, idx)=>{
      const title = b.title || `Missiya ${idx+1}`;
      const completed = title.toLowerCase().includes('tamam') || title.toLowerCase().includes('bitdi');
      missions.push({
        title,
        score: completed ? 90 : (60 + ((idx*7) % 30)),
        dominant: idx%2===0 ? 'excited' : 'calm'
      });
    });
    (STATE.user.tour || []).forEach((title, idx)=>{
      const scoreBase = Math.min(90, 45 + (STATE.user.energy || 50) * 0.5);
      missions.push({
        title: `Sənin seçimin: ${title}`,
        score: Math.round(scoreBase - (idx*3)),
        dominant: 'calm'
      });
    });
  } else {
    (STATE.badges || []).slice(-6).forEach((b, idx)=>{
      const title = b.title || `Missiya ${idx+1}`;
      const completed = title.toLowerCase().includes('tamam') || title.toLowerCase().includes('bitdi');
      missions.push({
        title,
        score: completed ? 90 : (50 + ((idx*13) % 40)),
        dominant: idx%2===0 ? 'excited' : 'calm'
      });
    });
    (STATE.currentRoute || []).forEach((p, idx)=>{
      const scoreBase = Math.min(85, 40 + (STATE.user.energy || 50) * 0.6);
      missions.push({
        title: `Planlandı: ${p.title}`,
        score: Math.round(scoreBase - (idx*4)),
        dominant: (p.cat||'').toLowerCase().includes('həyəcan') ? 'excited' : 'calm'
      });
    });
  }
  return missions;
}

// helper to guess emotion for arbitrary title (used for user tour items)
function getEmotionFromTitle(title){
  if(!title) return 'calm';
  const t = title.toLowerCase();
  if(t.includes('zip') || t.includes('karting') || t.includes('marafon') || t.includes('macəra') || t.includes('qala')) return 'excited';
  if(t.includes('bağ') || t.includes('dəniz') || t.includes('çıçə') || t.includes('kafedra')) return 'romantic';
  if(t.includes('muzey') || t.includes('memarlıq') || t.includes('qalere')) return 'thoughtful';
  if(t.includes('dağ') || t.includes('vadi') || t.includes('şəlalə')) return 'calm';
  return 'calm';
}

export function renderAnalysisPanel(opts = { onlyUserSelections: false }){
  const onlyUser = !!opts.onlyUserSelections;
  const panel = document.getElementById('analysisPanel');
  if(!panel) return;
  panel.innerHTML = '';
  const filterRow = document.createElement('div');
  filterRow.style.display = 'flex';
  filterRow.style.gap = '8px';
  filterRow.style.marginBottom = '10px';

  const emoSelect = document.createElement('select');
  emoSelect.innerHTML = `<option value="all">Bütün duyğular</option>
    <option value="excited">Həyəcanlı</option>
    <option value="calm">Sakit</option>
    <option value="thoughtful">Düşündürcü</option>
    <option value="romantic">Romantik</option>`;
  emoSelect.style.padding = '8px'; emoSelect.style.borderRadius = '8px';
  filterRow.appendChild(emoSelect);

  const missionSelect = document.createElement('select');
  missionSelect.innerHTML = `<option value="all">Bütün missiyalar</option>`;
  const missions = Array.from(new Set(STATE.badges.map(b=>{
    const m = b.title.match(/^Planlandı:\s*(.+)$/);
    return m ? m[1] : null;
  }).filter(Boolean)));
  missions.forEach(m=> missionSelect.appendChild(Object.assign(document.createElement('option'), { value:m, textContent:m })));
  missionSelect.style.padding = '8px'; missionSelect.style.borderRadius = '8px';
  filterRow.appendChild(missionSelect);

  // new toggle that indicates whether analysis is focusing on user's explicit tour selections
  const onlyUserToggle = document.createElement('button');
  onlyUserToggle.textContent = onlyUser ? 'Sənin Seçimlərinə görə filtr tətbiq edildi' : 'Sənin Seçimlərinə görə filtrlə';
  onlyUserToggle.style.marginLeft = '8px';
  onlyUserToggle.className = 'secondary';
  onlyUserToggle.onclick = ()=> {
    renderAnalysisPanel({ onlyUserSelections: !onlyUser });
  };
  filterRow.appendChild(onlyUserToggle);

  const legend = document.createElement('div');
  legend.style.marginLeft = 'auto'; legend.style.display='flex'; legend.style.gap='8px'; legend.style.alignItems='center';
  legend.innerHTML = `<div style="display:flex;gap:6px;align-items:center">
    <div style="width:12px;height:12px;background:#ea7c26;border-radius:3px"></div><small>Həyəcanlı</small>
    <div style="width:12px;height:12px;background:#5aa897;border-radius:3px;margin-left:6px"></div><small>Sakit</small>
  </div>`;
  filterRow.appendChild(legend);

  panel.appendChild(filterRow);

  const sections = document.createElement('div');
  sections.style.display = 'grid';
  sections.style.gridTemplateColumns = '1fr 1fr';
  sections.style.gap = '10px';

  const overall = document.createElement('div');
  overall.style.padding = '8px'; overall.style.borderRadius='10px'; overall.style.background='linear-gradient(0deg, rgba(255,255,255,0.6), transparent)';
  overall.innerHTML = `<div style="font-weight:600">Ümumi emosional bal ${onlyUser ? '(Sənin seçimlərinə əsasən)' : ''}</div><div id="overallScore" style="font-size:22px;margin-top:8px">${computeOverallScore({ onlyUserSelections: onlyUser })} / 100</div>`;
  sections.appendChild(overall);

  const dist = document.createElement('div');
  dist.style.padding='8px'; dist.style.borderRadius='10px';
  dist.innerHTML = `<div style="font-weight:600">Duyğu paylanması ${onlyUser ? '(Sənin seçimlərinə əsasən)' : ''}</div>`;
  const distList = document.createElement('div');
  distList.style.marginTop='8px';
  const distribution = computeEmotionDistribution({ onlyUserSelections: onlyUser });
  Object.entries(distribution).forEach(([k,v])=>{
    const row = document.createElement('div');
    row.style.display='flex'; row.style.alignItems='center'; row.style.justifyContent='space-between'; row.style.marginBottom='6px';
    row.innerHTML = `<div style="display:flex;gap:8px;align-items:center"><div style="width:10px;height:10px;border-radius:2px;background:${colorForEmotion(k)}"></div><div>${labelForEmotion(k)}</div></div><div style="min-width:90px"><div style="background:rgba(0,0,0,0.06);height:10px;border-radius:6px;overflow:hidden"><div style="width:${v}%;height:10px;background:${colorForEmotion(k)}"></div></div><div style="font-size:12px;color:var(--muted);text-align:right">${v}%</div></div>`;
    distList.appendChild(row);
  });
  dist.appendChild(distList);
  sections.appendChild(dist);

  const peaks = document.createElement('div');
  peaks.style.padding='8px'; peaks.style.borderRadius='10px';
  peaks.innerHTML = `<div style="font-weight:600">Maraqlı anların tarixçəsi ${onlyUser ? '(Sənin seçimlərinə əsasən)' : ''}</div>`;
  const peakList = document.createElement('ul');
  peakList.style.marginTop='8px'; peakList.style.paddingLeft='16px';
  const hist = computePeaksHistory({ onlyUserSelections: onlyUser });
  if(hist.length === 0) peakList.innerHTML = '<li style="color:var(--muted)">Zirvə məlumatı yoxdur.</li>';
  else hist.forEach(h=> {
    const li = document.createElement('li');
    li.style.marginBottom='6px';
    li.innerHTML = `<strong>${escapeHtml(h.when)}</strong> — ${escapeHtml(h.note)} <span style="color:${colorForEmotion(h.emotion)};margin-left:6px">●</span>`;
    peakList.appendChild(li);
  });
  peaks.appendChild(peakList);
  sections.appendChild(peaks);

  const missionsDiv = document.createElement('div');
  missionsDiv.style.padding='8px'; missionsDiv.style.borderRadius='10px';
  missionsDiv.innerHTML = `<div style="font-weight:600">Missiya uğur dərəcəsi ${onlyUser ? '(Sənin seçimlərinə əsasən)' : ''}</div>`;
  const missionList = document.createElement('div'); missionList.style.marginTop='8px';
  const missionStats = computeMissionSuccess({ onlyUserSelections: onlyUser });
  if(missionStats.length === 0) missionList.innerHTML = '<div style="color:var(--muted)">Heç bir missiya məlumatı mövcud deyil.</div>';
  else missionStats.forEach(m=>{
    const mrow = document.createElement('div'); mrow.style.marginBottom='8px';
    mrow.innerHTML = `<div style="display:flex;justify-content:space-between"><div>${escapeHtml(m.title)}</div><div style="font-size:12px;color:var(--muted)">${m.score}%</div></div><div style="height:8px;background:rgba(0,0,0,0.06);border-radius:6px;overflow:hidden;margin-top:6px"><div style="width:${m.score}%;height:8px;background:${colorForEmotion(m.dominant||'calm')}"></div></div>`;
    missionList.appendChild(mrow);
  });
  missionsDiv.appendChild(missionList);
  sections.appendChild(missionsDiv);

  panel.appendChild(sections);

  function applyFilters(){
    const emo = emoSelect.value;
    const mission = missionSelect.value;
    Array.from(missionList.children).forEach((row, idx)=>{
      if(mission === 'all') row.style.display = '';
      else {
        const text = row.textContent || '';
        row.style.display = text.includes(mission) ? '' : 'none';
      }
    });
    Array.from(peakList.children).forEach(li=>{
      if(emo === 'all') li.style.display = '';
      else {
        const dot = li.querySelector('span');
        if(!dot) return;
        const matches = (dot.style.color || '').toLowerCase().includes(colorForEmotion(emo).slice(1)) || li.textContent.toLowerCase().includes(emo);
        li.style.display = matches ? '' : 'none';
      }
    });
  }
  emoSelect.addEventListener('change', applyFilters);
  missionSelect.addEventListener('change', applyFilters);
}