// route.js - route generation, suggestions rendering and route preview

import { STATE, GLOBAL_POOLS, getCategoryForPlace } from './data.js';
import { $, $$, escapeHtml } from './utils.js';
import { playChime } from './audio.js';

// small toast helper for in-app messages
function showToast(message, type = 'info', duration = 2800){
  try {
    let toast = document.getElementById('toast');
    if(!toast){
      toast = document.createElement('div');
      toast.id = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.remove('success','error','info','show');
    toast.classList.add(type || 'info');
    // ensure visible
    setTimeout(()=> toast.classList.add('show'), 10);
    // hide after duration
    clearTimeout(toast._hideTimeout);
    toast._hideTimeout = setTimeout(()=> {
      toast.classList.remove('show');
      // cleanup text after animation
      setTimeout(()=> { if(toast) toast.textContent = ''; }, 260);
    }, duration);
  } catch(e){ console.log('toast error', e); }
}

// Export showToast so other modules (UI) can reuse in-app notifications
export { showToast };

// helper to compute a simple cost breakdown for a place (transport, ticket, meal, total)
function computeCostBreakdown(place){
  // base estimations using place.cost as ticket/package price
  const ticket = Math.max(0, Number(place.cost || 0));

  // reduce estimates to keep per-offer totals modest (0-20 AZN)
  // transport: smaller flat estimate, scaled by ticket tier but kept very low
  let transport = 4;
  if(ticket > 120) transport = 8;
  else if(ticket > 70) transport = 6;

  // meal estimate: modest per-person meal, minimized to fit 0-20 constraint
  let meal = 6;
  if((place.cat||'').toLowerCase().includes('piknik')) meal = 5;
  if((place.cat||'').toLowerCase().includes('həyəcan') || (place.cat||'').toLowerCase().includes('həyəcan verici')) meal = 8;

  // special-case packages (package price may include lodging) — keep additional per-day extras very small
  if(place.meta && place.meta.nights) {
    const days = Math.max(1, Number(place.meta.days || place.meta.nights || 1));
    // spread a conservative per-day meal estimate and small transport add
    meal = Math.min(12, Math.round(days * 4));
    transport = Math.min(8, Math.round(ticket * 0.01));
  }

  // compute raw total and then clamp to the 0..20 AZN range to meet UI requirement
  let total = ticket + transport + meal;

  // Randomize displayed total between 10 and 15 AZN on every call so prices refresh each generation
  const displayedTotal = 10 + Math.floor(Math.random() * 6); // 10..15 inclusive

  return {
    transport: Math.round(transport),
    ticket: Math.round(ticket),
    meal: Math.round(meal),
    total: Math.round(total),
    displayedTotal
  };
}

// generateRouteForMood uses GLOBAL_POOLS and STATE
export function generateRouteForMood(mood){
  let pool = (GLOBAL_POOLS[mood] || []).slice(); // copy to avoid mutating source
  // include any special pools (e.g., excited_special) into candidate list
  if(mood === 'excited' && GLOBAL_POOLS.excited_special){
    pool = pool.concat(GLOBAL_POOLS.excited_special);
  }

  // if user has a budget, filter out places with total greater than budget (computed below)
  const userBudget = (STATE.user && (STATE.user.budget || STATE.user.budget === 0)) ? Number(STATE.user.budget) : null;

  // compute costBreakdown for each item and attach
  const withCosts = pool.map((p, idx) => {
    const copy = {...p, id: `${mood}-${Date.now()}-${idx}`};
    copy.costBreakdown = computeCostBreakdown(copy);
    // keep legacy cost field for compatibility (use ticket price)
    copy.cost = copy.cost || (copy.costBreakdown ? copy.costBreakdown.ticket : 0);
    return copy;
  });

  // budget-aware filtering: remove items with total > userBudget if budget exists
  let candidates = withCosts;
  if(userBudget !== null){
    candidates = withCosts.filter(it => (it.costBreakdown && it.costBreakdown.total) <= userBudget);
  }

  // small shuffle (Fisher-Yates) so each generation is varied
  for(let i = candidates.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const preferredCats = new Set();
  (STATE.user.tour || []).forEach(t => {
    const c = getCategoryForPlace(t);
    if(c) preferredCats.add(c);
  });

  const built = (candidates || []).map((s, idx) => ({...s, id: `${mood}-${Date.now()}-${idx}`}));

  // NEW: boost local/ecotourism and community-friendly items to align offers with project mission
  // assign a score to each candidate and sort descending by score
  built.forEach(item => {
    let score = 0;
    const title = (item.title || '').toLowerCase();
    const cat = (item.cat || '').toLowerCase();
    // boost nature, picnic and community categories (support local & eco-friendly)
    if(cat.includes('təbiət') || cat.includes('piknik') || title.includes('vadi') || title.includes('dağ') || title.includes('şəlalə')) score += 20;
    // boost small/local services via keywords in info/desc
    if((item.info || '').toLowerCase().includes('yerli') || (item.desc || '').toLowerCase().includes('kənd') || (item.desc || '').toLowerCase().includes('yerli')) score += 12;
    // keep user preference boosts
    if(preferredCats.has(item.cat)) score += 8;
    // favor items that match user's tripPref textually
    const pref = (STATE.user && STATE.user.tripPref) ? String(STATE.user.tripPref).toLowerCase() : null;
    if(pref && ((item.title||'').toLowerCase().includes(pref) || (item.desc||'').toLowerCase().includes(pref) || (item.info||'').toLowerCase().includes(pref))) score += 10;
    // penalize very expensive packages slightly when user budget is low
    if(userBudget !== null && (item.costBreakdown && item.costBreakdown.total) > userBudget) score -= 30;
    // small random jitter to preserve variety
    score += Math.random() * 6;
    item._score = score;
  });

  built.sort((a,b) => (b._score || 0) - (a._score || 0));

  // prefer items matching user's saved trip preference (e.g., "Yeni il") or matching user's categories
  const pref = (STATE.user && STATE.user.tripPref) ? String(STATE.user.tripPref).toLowerCase() : null;
  if(pref){
    // stable sort already accounts for pref via _score; keep alphabetical fallback
    built.sort((a,b)=>{
      const aPref = ((a.title||'') + ' ' + (a.desc||'') + ' ' + (a.info||'')).toLowerCase().includes(pref) ? 0 : 1;
      const bPref = ((b.title||'') + ' ' + (b.desc||'') + ' ' + (b.info||'')).toLowerCase().includes(pref) ? 0 : 1;
      if(aPref !== bPref) return aPref - bPref;
      return a.title.localeCompare(b.title);
    });
  } else {
    // if no textual pref, the _score sorting already prioritizes local/ecotourism and preferredCats
    // keep slight deterministic ordering by title when scores equal
    built.sort((a,b)=>{
      const diff = (b._score || 0) - (a._score || 0);
      return diff !== 0 ? diff : a.title.localeCompare(b.title);
    });
  }
  STATE.suggestions = built;

  // Auto-select a subset of suggestions to form a budget-aware initial route if userBudget is provided
  if(userBudget !== null){
    let remaining = Number(userBudget);
    const selected = [];
    for(const item of built){
      const cost = (item.costBreakdown && item.costBreakdown.total) ? item.costBreakdown.total : (item.cost || 0);
      if(cost <= remaining){
        selected.push(item);
        remaining -= cost;
      }
      // stop if no reasonable remaining
      if(remaining <= 5) break;
    }
    if(selected.length){
      STATE.currentRoute = selected.slice(); // prefill currentRoute with affordable items
    } else {
      // if nothing fits, ensure currentRoute empty to avoid accidental finalize
      STATE.currentRoute = STATE.currentRoute || [];
    }
  }

  renderSuggestions();
}

// NEW: region-based search generator that creates 5 offers for a given region (all rated 5/5, costs 5-20, and with varied descriptions each search)
export function generateRegionOffers(region){
  region = (region || '').trim();
  if(!region) {
    STATE.suggestions = [];
    renderSuggestions();
    return;
  }
  // sanitize region for titles
  const R = region.replace(/\s+/g,' ').replace(/[^a-zA-Z0-9\u0600-\u06FF \-]/g,'').trim();
  // if user searched Qusar (case-insensitive), try to fetch a brief summary from Wikipedia to provide accurate info
  const isQusar = R.toLowerCase().includes('qusar') || R.toLowerCase().includes('qusar');
  let wikiSummary = null;

  async function maybeFetchWiki(){
    if(!isQusar) return null;
    try {
      // Try Azerbaijani wiki first, fallback to English
      const urls = [
        `https://az.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent('Qusar')}`,
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent('Qusar')}`
      ];
      for(const u of urls){
        try {
          const res = await fetch(u);
          if(!res.ok) continue;
          const j = await res.json();
          if(j && (j.extract || j.extract_html)){
            // prefer plain extract; limit length to ~400 chars
            const txt = (j.extract || j.extract_html || '').replace(/\s+/g,' ').trim();
            wikiSummary = txt.length > 420 ? txt.slice(0,420).trim() + '…' : txt;
            break;
          }
        } catch(e){}
      }
    } catch(e){
      // ignore network failures
      wikiSummary = null;
    }
  }

  // ensure variability by using a lightweight seed from current time and region
  const seedBase = Math.abs(hashCode(R + String(Date.now())));
  function seededRandom(i){
    // simple deterministic-ish variation per call
    const v = (seedBase * (i+1) * 9301 + 49297) % 233280;
    return (v / 233280);
  }

  // templates to vary mountain descriptions and info per search
  const descTemplates = [
    (s,ht,feat) => `${s} yaxınlığında yerləşən dağ; yüksəklik: ${ht} m — ${feat}.`,
    (s,ht,feat) => `${s} regionunda təklif olunan təmiz hava və panoramik mənzərələrə malik dağ; təpə: ${ht} m; xüsusiyyət: ${feat}.`,
    (s,ht,feat) => `${s} ətrafında sakit və foto-friendly marşrut; yüksəklik ${ht} m, ${feat}.`,
    (s,ht,feat) => `Təbiətsevərlər üçün ideal: ${s} yaxınlığında yerləşən ${ht} m yüksəklikli dağ — ${feat}.`,
    (s,ht,feat) => `Yerli yürüşçilərin sevimlisi: ${s} — ${ht} m; ${feat} xüsusiyyətləri ilə tanınır.`
  ];
  const infoTemplates = [
    (r,dur,fam,price) => `Marşrut: ${dur} • Ailə üçün: ${fam} • Giriş: ${price} AZN`,
    (r,dur,fam,price) => `Yürüş: ${dur} • Uşaqlar üçün uyğun: ${fam} • Qiymət: ${price} AZN`,
    (r,dur,fam,price) => `${dur} yürüş • Ailə uyğunluğu: ${fam} • Təxmini giriş: ${price} AZN`,
    (r,dur,fam,price) => `Marşrut müddəti ${dur} • Ailə: ${fam} • Giriş haqqı: ${price} AZN`,
    (r,dur,fam,price) => `${dur} • Ailə üçün: ${fam} • Giriş təxmini: ${price} AZN`
  ];

  // Produce 3 mountain offers with varied heights, durations and family suitability
  const mountainSamples = [
    {role:'Dağ', keywords:['panorama','gəzinti','foto'], familyLikely:true},
    {role:'Qayalıq zirvə', keywords:['çətin','panoramik','macəra'], familyLikely:false},
    {role:'Sakit zirvə', keywords:['piknik','ailə','sakit'], familyLikely:true}
  ];

  (async ()=>{
    // if Qusar, attempt wiki fetch before building offers
    if(isQusar) await maybeFetchWiki();

    const out = [];
    // Produce offers (entrance price now generated in the 10..15 AZN range and varies each search)
    for(let i=0;i<3;i++){
      const sample = mountainSamples[i];
      // generate plausible height between 800..2500 m biased by seededRandom
      const ht = 800 + Math.floor(seededRandom(i+1) * 1700);
      // generate duration: 1.5h .. 6h
      const mins = 90 + Math.floor(seededRandom(i+3) * (360 - 90));
      const durLabel = mins >= 180 ? `${Math.round(mins/60)} saat` : `${Math.round(mins/60*10)/10} saat`;
      // family suitability text
      const fam = sample.familyLikely ? 'Uyğundur' : 'Yox, təcrübə tələb oluna bilər';

      // entrance price now generated in the 10..15 AZN range and varies each search
      let price = 10 + Math.floor(seededRandom(i+5) * 6); // yields 10..15

      const kw = sample.keywords[Math.floor(seededRandom(i+7) * sample.keywords.length)];
      const title = `${R} — ${sample.role} ${i+1}`;
      const descTpl = descTemplates[Math.floor(seededRandom(i + 11) * descTemplates.length)];
      const infoTpl = infoTemplates[Math.floor(seededRandom(i + 13) * infoTemplates.length)];
      let desc = descTpl(R, ht, kw);
      // If we have a fetched wiki summary for Qusar, include a short factual sentence into the description
      if(wikiSummary){
        desc = `${desc} Qusar haqqında: ${wikiSummary}`;
      }

      // compute cost breakdown using base price and ensure info price matches displayedTotal
      const cb = computeCostBreakdown({ cost: price });
      const displayPrice = cb.displayedTotal !== undefined ? cb.displayedTotal : price;

      const info = infoTpl(R, durLabel, fam, displayPrice);

      out.push({
        id: `region-${R.toLowerCase().replace(/\s+/g,'_')}-mount-${i}-${Date.now()}-${Math.floor(Math.random()*9999)}`,
        title,
        desc,
        info,
        cat: 'Dağ',
        cost: price,
        meta: { region: R, rating: 5, height: ht, duration_minutes: mins, family: sample.familyLikely, keyword: kw },
        costBreakdown: cb
      });
    }

    // sort by family-friendliness first then height (descending) to surface accessible peaks
    out.sort((a,b)=>{
      const fa = a.meta.family ? 0 : 1;
      const fb = b.meta.family ? 0 : 1;
      if(fa !== fb) return fa - fb;
      return (b.meta.height || 0) - (a.meta.height || 0);
    });

    STATE.suggestions = out;
    renderSuggestions();
  })();
}

// hook UI: bind region search input/button if present
function bindRegionSearchUI(){
  const regionInput = document.getElementById('regionSearch');
  const regionGo = document.getElementById('regionGo');
  if(regionGo && regionInput){
    regionGo.addEventListener('click', ()=> {
      const q = (regionInput.value || '').trim();
      generateRegionOffers(q);
    });
    // Enter triggers search
    regionInput.addEventListener('keydown', (e)=>{
      if(e.key === 'Enter'){
        e.preventDefault();
        const q = (regionInput.value || '').trim();
        generateRegionOffers(q);
      }
    });
  }
}
// call binding on module load so UI is interactive
setTimeout(()=> bindRegionSearchUI(), 120);

// renderSuggestions moved here from ui.js
export function renderSuggestions(){
  const suggestionsEl = document.getElementById('suggestions');
  if(!suggestionsEl) return;
  suggestionsEl.innerHTML = '';
  let list = STATE.suggestions.slice();

  const filterCategory = document.getElementById('filterCategory');
  const filterSort = document.getElementById('filterSort');
  const catFilter = filterCategory ? filterCategory.value : 'all';
  if(catFilter && catFilter !== 'all'){
    list = list.filter(s => s.cat === catFilter);
  }
  const sort = filterSort ? filterSort.value : 'relevance';
  if(sort === 'alpha'){
    list.sort((a,b)=>a.title.localeCompare(b.title));
  }

  if(list.length === 0){
    suggestionsEl.innerHTML = '<li style="color:var(--muted)">Heç bir təklif yoxdur. Bir Teklif üçün axtarış verin</li>';
    return;
  }
  list.forEach((s, idx)=>{
    const li = document.createElement('li');
    // show only total (capped) on the right; detailed breakdown removed per request
    const breakdown = s.costBreakdown || computeCostBreakdown(s);
    const totalToShow = breakdown.displayedTotal !== undefined ? breakdown.displayedTotal : Math.max(0, Math.min(50, Math.round(breakdown.total || s.cost || 0)));
    // Create a green price badge to appear before the title
    // price badge moved to the right column
    const priceBadgeRight = `<div style="display:inline-block;background:#67caa3;color:#072a1f;font-weight:700;padding:6px 10px;border-radius:10px;font-size:13px">${totalToShow} AZN</div>`;
    const hotelsHtml = s.meta && s.meta.hotels ? `<div style="font-size:13px;color:var(--muted);margin-top:6px"><strong>Otel / Paket:</strong><br>${s.meta.hotels.map(h=>escapeHtml(h)).join('<br>')}</div>` : '';
    li.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px;max-width:64%">
        <div style="display:flex;align-items:center;gap:6px">
          <div style="font-weight:700">${escapeHtml(s.title)}</div>
        </div>
        <div class="meta" style="font-size:12px;color:var(--muted)">${escapeHtml(s.cat)} • <span style="font-style:italic">${escapeHtml(s.info || '')}</span></div>
        <div style="font-size:13px;color:var(--muted);max-width:320px">${escapeHtml(s.desc)}</div>
        ${hotelsHtml}
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end;min-width:160px">
        <div style="text-align:right">
          ${priceBadgeRight}
        </div>
        <div style="display:flex;gap:6px;margin-top:8px">
          <!--<button class="secondary view-btn" data-id="${s.id}" style="min-width:88px">Detallar</button>-->
          <button class="primary add-btn" data-id="${s.id}" style="min-width:88px">Marşruta əlavə et</button>
        </div>
      </div>
    `;
    suggestionsEl.appendChild(li);
  });

  // removed view-btn binding since Detallar button no longer rendered
  $$('.add-btn', suggestionsEl).forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      const id = btn.dataset.id;
      const place = STATE.suggestions.find(p=>p.id === id);
      if(!place) return;

      // If this is a mountain ("Dağ"), ask the new mountain readiness questions first
      if((place.cat || '').toLowerCase() === 'dağ'){
        try {
          await openMountainQuestion(place);
        } catch(e){
          console.warn('Mountain question flow failed', e);
        }
        // openMountainQuestion will continue the add flow (or cancel), so return here
        return;
      }

      // use breakdown total for budget checks
      const breakdown = place.costBreakdown || computeCostBreakdown(place);
      // prefer the user-visible displayedTotal for checks and deductions so UI and accounting match
      const placeTotal = Number((breakdown && breakdown.displayedTotal) !== undefined ? breakdown.displayedTotal : (breakdown && breakdown.total ? breakdown.total : (place.cost || 0)));

      // keep each place's defined cost (no enforced minimum)
      place.cost = Number(place.cost || 0);

      if(!STATE.currentRoute) STATE.currentRoute = [];

      // check against user's remaining budget per item (so each added place must fit remaining funds)
      const userBudget = (STATE.user && (STATE.user.budget || STATE.user.budget === 0)) ? Number(STATE.user.budget) : null;
      if(userBudget !== null && placeTotal > userBudget){
        STATE.logs = STATE.logs || [];
        STATE.logs.push({ t: Date.now(), type: 'budget_block', msg: `Büdcə çatmır: ${place.title} əlavə olunmadı`, place: place.title, cost: placeTotal });
        showToast('Kifayət qədər pulunuz yoxdur — məkan əlavə olunmadı.', 'error');
        return;
      }

      // If no budget set or budget is sufficient, add normally
      if(!STATE.currentRoute.find(r=>r.title===place.title)){
        // attach computed breakdown copy to route entry so preview shows totals later
        const entry = {...place, costBreakdown: breakdown};
        STATE.currentRoute.push(entry);
        btn.textContent = 'Əlavə olundu';
        btn.disabled = true;
        STATE.logs = STATE.logs || [];
        STATE.logs.push({ t: Date.now(), type: 'route_add', msg: `Marşruta əlavə olundu: ${place.title}`, place: place.title, cost: placeTotal });
        showToast('Marşruta əlavə olundu: ' + place.title, 'success');
      }

      // deduct place total from user's budget display (but do not persist externally)
      if(userBudget !== null){
        // subtract the same displayed amount we checked above
        STATE.user.budget = Math.max(0, Number(userBudget) - placeTotal);
        const startBudgetEl = document.getElementById('startBudget');
        if(startBudgetEl) startBudgetEl.value = STATE.user.budget;
        const userMetaEl = document.getElementById('userMeta');
        if(userMetaEl){
          const age = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : null;
          const gender = STATE.user.gender ? STATE.user.gender : null;
          const budget = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : null;
          const parts = [];
          if(age !== null) parts.push(`${age} yaş`);
          if(gender) parts.push(gender);
          if(budget !== null) parts.push(`${budget} AZN büdcə`);
          userMetaEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '—';
        }
      }

      renderRoutePreview();
    });
  });

  // visually mark suggestions that already are in currentRoute (preselected by auto-budget)
  if(STATE.currentRoute && STATE.currentRoute.length){
    const ids = new Set((STATE.currentRoute || []).map(x=>x.id || x.title));
    $$('.add-btn', suggestionsEl).forEach(btn=>{
      const id = btn.dataset.id;
      const place = STATE.suggestions.find(p=>p.id === id);
      if(place && ids.has(place.id || place.title)){
        btn.textContent = 'Seçilmiş';
        btn.disabled = true;
      }
    });
  }
}

/* Route preview */
export function renderRoutePreview(){
  const suggestionsEl = document.getElementById('suggestions');
  let preview = document.getElementById('routePreview');
  if(!preview){
    preview = document.createElement('div');
    preview.id = 'routePreview';
    preview.style.marginTop = '10px';
    preview.style.padding = '10px';
    preview.style.borderRadius = '10px';
    preview.style.background = 'linear-gradient(0deg, rgba(255,255,255,0.6), transparent)';
    suggestionsEl.parentElement.appendChild(preview);
  }
  if(!STATE.currentRoute || STATE.currentRoute.length===0){
    preview.innerHTML = '<div style="color:var(--muted)">Marşruta əlavə olunmuş məkan yoxdur.</div>';
    return;
  }
  // use unordered list to avoid numeric "1 2 3" markers
  preview.innerHTML = `<div style="font-weight:600;margin-bottom:6px">Hazırki Marşrut</div>
    <ul style="padding-left:18px;margin:0">${STATE.currentRoute.map(p=>`<li style="margin-bottom:6px;list-style: none; display:flex; align-items:center;"><div style="background:#67caa3;color:#072a1f;font-weight:700;padding:6px 10px;border-radius:8px;margin-right:8px;font-size:13px">${escapeHtml(String((p.costBreakdown && p.costBreakdown.displayedTotal)!==undefined ? p.costBreakdown.displayedTotal : (p.cost||0)))} AZN</div><div>${escapeHtml(p.title)} <span style="color:var(--muted);font-size:12px">(${escapeHtml(p.cat)})</span></div></li>`).join('')}</ul>
    <div style="margin-top:8px;display:flex;gap:8px">
      <button id="confirmRoute" class="primary">Marşrutu təsdiqlə</button>
      <button id="clearRoute" class="secondary">Sıfırla</button>
    </div>`;
  document.getElementById('confirmRoute').onclick = ()=> finalizeRoute();
  document.getElementById('clearRoute').onclick = ()=> {
    // refund any displayed totals back to user's budget
    if(STATE.currentRoute && STATE.currentRoute.length){
      let refund = 0;
      STATE.currentRoute.forEach(p=>{
        const cb = p.costBreakdown || computeCostBreakdown(p);
        const amt = Number((cb && cb.displayedTotal) !== undefined ? cb.displayedTotal : (cb && cb.total ? cb.total : (p.cost || 0)));
        if(!Number.isNaN(amt)) refund += amt;
      });
      if(refund > 0){
        STATE.user.budget = Math.round((Number(STATE.user.budget || 0) + refund) * 100) / 100;
      }
    }
    // clear route and update UI
    STATE.currentRoute = [];
    renderRoutePreview();
    $$('.add-btn', document.getElementById('suggestions')).forEach(b=>{ b.disabled=false; b.textContent='Marşruta əlavə et'; });
    // small recovery when clearing route
    STATE.user.energy = Math.min(100, (STATE.user.energy || 50) + 3);
    const energyFill = document.getElementById('energyFill');
    if(energyFill) energyFill.style.width = `${STATE.user.energy}%`;
    // update budget input and meta area
    const startBudgetEl = document.getElementById('startBudget');
    if(startBudgetEl) startBudgetEl.value = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : '';
    const userMetaEl = document.getElementById('userMeta');
    if(userMetaEl){
      const age = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : null;
      const gender = STATE.user.gender ? STATE.user.gender : null;
      const budget = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : null;
      const parts = [];
      if(age !== null) parts.push(`${age} yaş`);
      if(gender) parts.push(gender);
      if(budget !== null) parts.push(`${budget} AZN büdcə`);
      userMetaEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '—';
    }
    // log and notify user of refund
    STATE.logs = STATE.logs || [];
    STATE.logs.push({ t: Date.now(), type: 'route_cleared_refund', msg: `Marşrut sıfırlandı və büdcə geri qaytarıldı: ${refund} AZN`, refund });
    showToast(refund > 0 ? `Marşrut sıfırlandı — ${refund} AZN büdcənizə geri qaytarıldı.` : 'Marşrut sıfırlandı.', 'info');
  };
}

/* Finalize route */
export function finalizeRoute(){
  if(!STATE.currentRoute || STATE.currentRoute.length===0){
    STATE.logs = STATE.logs || [];
    STATE.logs.push({ t: Date.now(), type: 'finalize_empty', msg: 'Marşruta heç bir məkan əlavə edilməyib.' });
    console.log('STATE.logs:', STATE.logs[STATE.logs.length-1]);
    showToast('Marşruta heç bir məkan əlavə edilməyib.', 'info');
    return;
  }

  // Instead of immediately finalizing, open confirmation modal to collect date/people/notes
  const confirmModal = document.getElementById('confirmRouteModal');
  if(!confirmModal){
    // fallback to old behavior if modal missing
    proceedFinalizeWithMeta({});
    return;
  }
  confirmModal.classList.remove('hidden');
  confirmModal.setAttribute('aria-hidden','false');
  const card = confirmModal.querySelector('.modal-card');
  if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 320); }

  // prefill fields with sensible defaults
  const dateEl = document.getElementById('confirmStartDate');
  const endDateEl = document.getElementById('confirmEndDate');
  const peopleEl = document.getElementById('confirmPeople');
  const notesEl = document.getElementById('confirmNotes');
  const familyEl = document.getElementById('confirmIsFamily');
  const mealsEl = document.getElementById('confirmMeals');
  const budgetEl = document.getElementById('confirmBudget');
  if(dateEl) dateEl.value = '';
  if(endDateEl) endDateEl.value = '';
  if(peopleEl) peopleEl.value = '1';
  if(notesEl) notesEl.value = '';
  if(familyEl) familyEl.checked = false;
  if(mealsEl) mealsEl.value = '3';
  if(budgetEl) budgetEl.value = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : '';

  const closeBtn = document.getElementById('closeConfirmRoute');
  const cancelBtn = document.getElementById('confirmRouteCancel');
  const submitBtn = document.getElementById('confirmRouteSubmit');

  function cleanupHandlers(){
    if(closeBtn) closeBtn.onclick = null;
    if(cancelBtn) cancelBtn.onclick = null;
    if(submitBtn) submitBtn.onclick = null;
  }

  if(closeBtn) closeBtn.onclick = ()=> {
    confirmModal.classList.add('hidden');
    confirmModal.setAttribute('aria-hidden','true');
    cleanupHandlers();
  };
  if(cancelBtn) cancelBtn.onclick = ()=> {
    // On cancel of confirmation, refund any reserved amounts for the currentRoute back to user's budget
    if(STATE.currentRoute && STATE.currentRoute.length){
      let refund = 0;
      STATE.currentRoute.forEach(p=>{
        const cb = p.costBreakdown || computeCostBreakdown(p);
        const amt = Number((cb && cb.displayedTotal) !== undefined ? cb.displayedTotal : (cb && cb.total ? cb.total : (p.cost || 0)));
        if(!Number.isNaN(amt)) refund += amt;
      });
      if(refund > 0){
        STATE.user.budget = Math.round((Number(STATE.user.budget || 0) + refund) * 100) / 100;
      }
      // clear current tentative route on cancel
      STATE.currentRoute = [];
      // re-enable add buttons
      try { $$('.add-btn', document.getElementById('suggestions')).forEach(b=>{ b.disabled=false; b.textContent='Marşruta əlavə et'; }); } catch(e){}
      // update budget input and meta
      const startBudgetEl = document.getElementById('startBudget');
      if(startBudgetEl) startBudgetEl.value = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : '';
      const userMetaEl = document.getElementById('userMeta');
      if(userMetaEl){
        const age = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : null;
        const gender = STATE.user.gender ? STATE.user.gender : null;
        const budget = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : null;
        const parts = [];
        if(age !== null) parts.push(`${age} yaş`);
        if(gender) parts.push(gender);
        if(budget !== null) parts.push(`${budget} AZN büdcə`);
        userMetaEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '—';
      }
      STATE.logs = STATE.logs || [];
      STATE.logs.push({ t: Date.now(), type: 'confirm_cancel_refund', msg: `Marşrut təsdiqi ləğv edildi — ${refund} AZN geri qaytarıldı`, refund });
      showToast(refund > 0 ? `Təsdiq ləğv edildi — ${refund} AZN büdcənizə geri qaytarıldı.` : 'Marşrut təsdiqi ləğv edildi.', 'info');
    } else {
      showToast('Marşrut təsdiqi ləğv edildi.', 'info');
    }
    confirmModal.classList.add('hidden');
    confirmModal.setAttribute('aria-hidden','true');
    cleanupHandlers();
  };

  if(submitBtn) submitBtn.onclick = ()=> {
    // gather meta
    const meta = {
      startDate: dateEl && dateEl.value ? dateEl.value : null,
      endDate: endDateEl && endDateEl.value ? endDateEl.value : null,
      people: peopleEl && peopleEl.value ? Number(peopleEl.value) : null,
      isFamily: familyEl ? Boolean(familyEl.checked) : false,
      mealsPerDay: mealsEl && mealsEl.value ? Number(mealsEl.value) : null,
      budget: budgetEl && budgetEl.value ? Number(budgetEl.value) : null,
      notes: notesEl && notesEl.value ? notesEl.value.trim() : '',
      // NEW: guide fields
      guideWanted: document.getElementById('confirmGuideWanted') ? Boolean(document.getElementById('confirmGuideWanted').checked) : false,
      guideId: document.getElementById('confirmGuideSelect') ? (document.getElementById('confirmGuideSelect').value || null) : null
    };

    // --- Validation: ensure dates are valid ISO (YYYY-MM-DD) and sensible ---
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    if(meta.startDate && !isoDateRe.test(meta.startDate)){
      showToast('Gediş tarixi düzgün formatda olmalıdır: YYYY-MM-DD.', 'error');
      return;
    }
    if(meta.endDate && !isoDateRe.test(meta.endDate)){
      showToast('Gəliş tarixi düzgün formatda olmalıdır: YYYY-MM-DD.', 'error');
      return;
    }
    // parse and check for invalid dates (like 0000-00-00 or huge numbers)
    function isValidDateString(s){
      if(!s) return false;
      if(!isoDateRe.test(s)) return false;
      const d = new Date(s + 'T00:00:00');
      return !isNaN(d.getTime()) && d.getFullYear() >= 1900 && d.getFullYear() <= 2100;
    }
    if(meta.startDate && !isValidDateString(meta.startDate)){
      showToast('Gediş tarixi etibarlı deyil.', 'error');
      return;
    }
    if(meta.endDate && !isValidDateString(meta.endDate)){
      showToast('Gəliş tarixi etibarlı deyil.', 'error');
      return;
    }
    if(meta.startDate && meta.endDate){
      const s = new Date(meta.startDate + 'T00:00:00').getTime();
      const e = new Date(meta.endDate + 'T00:00:00').getTime();
      if(e < s){
        showToast('Gəliş tarixi gediş tarixindən əvvəl ola bilməz.', 'error');
        return;
      }
      // prevent absurd multi-century ranges
      const dayDiff = Math.round((e - s) / (1000*60*60*24));
      if(dayDiff > 3650){
        showToast('Tarix aralığı çox böyükdür.', 'error');
        return;
      }
    }

    // NEW: require notes to be provided before confirmation
    if(!meta.notes || meta.notes.length < 3){
      showToast('Zəhmət olmasa "Əlavə qeydlər" sahəsini doldurun (qısa izah kifayətdir).', 'error');
      return;
    }

    // sanitize numeric fields to reasonable bounds
    if(meta.people !== null){
      if(!Number.isInteger(meta.people) || meta.people < 1 || meta.people > 50){
        showToast('Neçə nəfər olacaqsınız sahəsi 1 ilə 50 arasında tam ədəd olmalıdır.', 'error');
        return;
      }
    }
    if(meta.mealsPerDay !== null){
      if(!Number.isInteger(meta.mealsPerDay) || meta.mealsPerDay < 0 || meta.mealsPerDay > 10){
        showToast('Gündəki yemək sayı 0 ilə 10 arasında tam ədəd olmalıdır.', 'error');
        return;
      }
    }
    if(meta.budget !== null){
      if(Number.isNaN(meta.budget) || meta.budget < 0 || meta.budget > 100000){
        showToast('Büdcə dəyəri düzgün deyil.', 'error');
        return;
      }
    }

    // NEW: if guide selected but none chosen, ensure selection when checkbox on
    if(meta.guideWanted && !meta.guideId){
      showToast('Bələdçi seçdiniz — zəhmət olmasa bələdçi seçin siyahıdan.', 'error');
      return;
    }

    // end validation

    confirmModal.classList.add('hidden');
    confirmModal.setAttribute('aria-hidden','true');
    cleanupHandlers();
    // proceed with actual finalize using meta
    proceedFinalizeWithMeta(meta);
  };
}

// extracted actual finalize workflow that accepts meta info from confirmation modal
function proceedFinalizeWithMeta(meta){
  try {
    // consume energy cost and create badges for planned places
    STATE.user.energy = Math.max(0, (STATE.user.energy || 0) - 10);
    (STATE.currentRoute || []).forEach(p => {
      STATE.badges.push({title:`Planlandı: ${p.title}`, color:'#ffd166'});
    });
    // snapshot route
    const routeSnapshot = (STATE.currentRoute || []).map(p=>({...p}));
    // compute total estimated cost
    const totalEstimated = routeSnapshot.reduce((s,p)=> s + (p.costBreakdown && p.costBreakdown.total ? Number(p.costBreakdown.total) : Number(p.cost || 0)), 0);

    // NEW: apply guide selection cost if chosen
    let guideObj = null;
    let guideExtra = 0;
    if(meta && meta.guideWanted){
      guideExtra = 100;
      // try to find guide details from STATE.guides
      try {
        const found = (STATE.guides || []).find(g=> g.id === meta.guideId) || null;
        guideObj = found;
      } catch(e){ guideObj = null; }
    }

    const totalWithGuide = Math.round(((meta && meta.budget) ? meta.budget : totalEstimated) + guideExtra);

    // Build record to store in profile history (include new meta fields)
    const displayTitle = routeSnapshot.map(p=>p.title).slice(0,3).join(', ') + (routeSnapshot.length>3 ? ` +${routeSnapshot.length-3}` : '');
    const displayDate = meta && meta.startDate ? (meta.startDate) : (new Date()).toISOString().slice(0,10);

    // --- NEW: generate unique access code and include in record ---
    const firstPlace = routeSnapshot[0] || {};
    const suffixHint = (firstPlace.cat || firstPlace.title || 'PLS').toString().split(' ')[0];
    const accessCode = generateAccessCode('QS', suffixHint);

    const record = {
      id: `hist-${Date.now()}-${Math.floor(Math.random()*9999)}`,
      title: displayTitle,
      date: displayDate,
      startDate: meta && meta.startDate ? meta.startDate : null,
      endDate: meta && meta.endDate ? meta.endDate : null,
      people: meta && meta.people ? meta.people : 1,
      isFamily: meta && meta.isFamily ? true : false,
      mealsPerDay: meta && meta.mealsPerDay ? meta.mealsPerDay : null,
      notes: meta && meta.notes ? meta.notes : '',
      places: routeSnapshot,
      // NEW: price includes guideExtra if guide chosen; prefer explicit meta.budget if provided else computed total
      total: totalWithGuide,
      created_at: new Date().toISOString(),
      access_code: accessCode, // attach the generated access code
      guide: guideObj ? { id: guideObj.id, name: guideObj.name, specialty: guideObj.specialty, languages: guideObj.languages, rating: guideObj.rating } : null,
      guide_fee: guideExtra
    };

    // Persist into in-memory profile history (STATE.profile.historyRecords)
    STATE.profile = STATE.profile || {};
    STATE.profile.historyRecords = STATE.profile.historyRecords || [];
    // push new record to the end (older records stay)
    STATE.profile.historyRecords.push(record);

    // --- NEW: also persist a full snapshot of user's profile, badges and logs into a single history entry ---
    const fullSnapshot = {
      id: `snapshot-${Date.now()}-${Math.floor(Math.random()*9999)}`,
      created_at: new Date().toISOString(),
      user: { name: STATE.user.name || '', age: STATE.user.age || null, budget: STATE.user.budget || null, energy: STATE.user.energy || null, style: STATE.user.style || null },
      badges: (STATE.badges || []).slice(),
      logs: (STATE.logs || []).slice(),
      routeRecord: record
    };
    STATE.profile.historySnapshots = STATE.profile.historySnapshots || [];
    STATE.profile.historySnapshots.push(fullSnapshot);

    // Clear current route and update UI
    STATE.currentRoute = [];
    renderRoutePreview();
    $$('.add-btn', document.getElementById('suggestions')).forEach(b=>{ b.disabled=false; b.textContent='Marşruta əlavə et'; });

    // reward & badges and energy tweak
    STATE.user.energy = Math.min(100, (STATE.user.energy || 50) + 5);
    STATE.badges.push({ title: `Plan təsdiqləndi: ${record.title}`, color:'#67caa3' });

    // award category badges as before (unchanged)
    function addUniqueBadge(title, color){
      STATE.badges = STATE.badges || [];
      const exists = STATE.badges.some(b => (b.title || '').toLowerCase() === (title||'').toLowerCase());
      if(!exists){
        STATE.badges.push({ title, color: color || '#ffd166' });
      }
    }
    routeSnapshot.forEach(p=>{
      const cat = (p.cat || '').toLowerCase();
      const title = (p.title || '').toLowerCase();
      if(cat.includes('təbiət') || cat.includes('dağ') || title.includes('dağ') || title.includes('vadi')){
        addUniqueBadge('Dağ Kaşifi', '#67caa3');
      }
      if(title.includes('şəlalə') || title.includes('water') || (p.desc||'').toLowerCase().includes('şəlalə')){
        addUniqueBadge('Şəlalə Sevdalısı', '#5aa897');
      }
      if(cat.includes('düşündürcü') || title.includes('muzey') || title.includes('tarix') || title.includes('qala') || (p.desc||'').toLowerCase().includes('tarix')){
        addUniqueBadge('Tarix Həvəskarı', '#6b6fcf');
      }
      if((p.meta && p.meta.photos && p.meta.photos.length) || (p.info||'').toLowerCase().includes('panoramic') || (p.desc||'').toLowerCase().includes('foto')){
        addUniqueBadge('Foto Master', '#ffd166');
      }
    });

    // update UI modules that expose badges/history
    try {
      const up = awaitImport('./ui_profile.js');
      if(up && up.renderBadges) up.renderBadges();
      if(up && up.renderGuides) up.renderGuides();
    } catch(e){ console.warn('render updates after finalize failed', e); }

    // record internal logs
    STATE.logs = STATE.logs || [];
    STATE.logs.push({ t: Date.now(), type: 'finalize_success', msg: `Marşrut təsdiqləndi: ${record.title}`, route: record, snapshotId: fullSnapshot.id });
    console.log('STATE.logs:', STATE.logs[STATE.logs.length-1]);

    // --- NEW: inform the user of their access code and show modal ---
    try {
      showAccessCodeModal(accessCode);
      showToast('Marşrut təsdiqləndi — giriş kodu yaradıldı: ' + accessCode, 'success', 6000);
    } catch(e){
      showToast('Marşrut təsdiqləndi', 'success');
    }
  } catch(err){
    console.error('Error finalizing route with meta:', err);
    STATE.logs = STATE.logs || [];
    STATE.logs.push({ t: Date.now(), type: 'finalize_error', msg: 'Marşrut təsdiqləndi, bəzi UI yeniləmələri uğursuz oldu.', err: String(err) });
    showToast('Marşrut təsdiqləndi, amma bəzi yeniləmələr alınmadı.', 'info');
  }
}

/* ---------- Trail Challenge mini-game (lightweight) ---------- */

function openTrailGameModal(routeSnapshot){
  const modal = document.getElementById('gameModal');
  if(!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
  const card = modal.querySelector('.modal-card');
  if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 420); }

  // reset UI
  const intro = document.getElementById('gameIntro');
  const area = document.getElementById('gameArea');
  const result = document.getElementById('gameResult');
  const targetsWrap = document.getElementById('gameTargets');
  const timerEl = document.getElementById('gameTimer');
  const scoreEl = document.getElementById('gameScore');
  const startBtn = document.getElementById('startGameBtn');

  if(intro) intro.style.display = '';
  if(area) area.style.display = 'none';
  if(result) result.style.display = 'none';
  if(startBtn) startBtn.disabled = false;

  // attach handlers
  if(closeBtn) closeBtn.onclick = ()=> { closeTrailGameModal(); };
  if(skipBtn) skipBtn.onclick = ()=> { closeTrailGameModal(); showToast('Oyun keçildi. Uğurlu yürüş!', 'info'); };

  if(startBtn){
    startBtn.onclick = ()=> startTrailGame(routeSnapshot);
  }
}

function closeTrailGameModal(){
  const modal = document.getElementById('gameModal');
  if(!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden','true');
  // cleanup targets
  const targets = document.getElementById('gameTargets');
  if(targets) targets.innerHTML = '';
  // ensure any running timer cleared
  clearTrailGameState();
}

let _trailState = { running:false, timeLeft:0, score:0, timerId:null };

function clearTrailGameState(){
  _trailState.running = false;
  _trailState.timeLeft = 0;
  _trailState.score = 0;
  if(_trailState.timerId) { clearInterval(_trailState.timerId); _trailState.timerId = null; }
  const timerEl = document.getElementById('gameTimer');
  const scoreEl = document.getElementById('gameScore');
  if(timerEl) timerEl.textContent = '0';
  if(scoreEl) scoreEl.textContent = 'Toplanmış: 0';
}

function startTrailGame(routeSnapshot){
  const area = document.getElementById('gameArea');
  const intro = document.getElementById('gameIntro');
  const result = document.getElementById('gameResult');
  const targetsWrap = document.getElementById('gameTargets');
  const timerEl = document.getElementById('gameTimer');
  const scoreEl = document.getElementById('gameScore');
  const startBtn = document.getElementById('startGameBtn');

  if(!area || !targetsWrap || !timerEl || !scoreEl || !startBtn) return;

  // prepare state
  _trailState.running = true;
  _trailState.timeLeft = 10; // 10 seconds quick mini-game
  _trailState.score = 0;
  if(intro) intro.style.display = 'none';
  area.style.display = 'flex';
  result.style.display = 'none';
  startBtn.disabled = true;
  targetsWrap.innerHTML = '';

  // create small clickable targets (6)
  const count = 6;
  for(let i=0;i<count;i++){
    const t = document.createElement('button');
    t.className = 'secondary';
    t.style.minWidth = '56px';
    t.style.minHeight = '56px';
    t.style.borderRadius = '10px';
    t.style.fontSize = '20px';
    t.textContent = '⛰️';
    t.dataset.value = String(5 + Math.floor(Math.random()*6)); // points 5..10
    t.onclick = (ev)=>{
      if(!_trailState.running) return;
      const val = Number(t.dataset.value || 0);
      _trailState.score += val;
      scoreEl.textContent = `Toplanmış: ${_trailState.score}`;
      // quick visual feedback and disable this target
      t.disabled = true;
      t.style.opacity = '0.45';
      try { playChime(); } catch(e){}
    };
    targetsWrap.appendChild(t);
  }

  // timer loop
  timerEl.textContent = String(_trailState.timeLeft);
  scoreEl.textContent = `Toplanmış: ${_trailState.score}`;
  _trailState.timerId = setInterval(()=>{
    _trailState.timeLeft -= 1;
    if(timerEl) timerEl.textContent = String(_trailState.timeLeft);
    if(_trailState.timeLeft <= 0){
      // end game
      clearInterval(_trailState.timerId);
      _trailState.timerId = null;
      _trailState.running = false;
      endTrailGame(routeSnapshot);
    }
  }, 1000);
}

function endTrailGame(routeSnapshot){
  // award small energy based on score and add a unique badge
  const gained = Math.min(20, Math.round(_trailState.score / 3) + 3);
  STATE.user.energy = Math.min(100, (STATE.user.energy || 0) + gained);
  STATE.badges = STATE.badges || [];
  const badgeTitle = `Trail Challenger (${_trailState.score})`;
  const exists = STATE.badges.some(b => (b.title||'') === badgeTitle);
  if(!exists) STATE.badges.push({ title: badgeTitle, color: '#ffb703' });

  // update UI elements that may exist
  const energyFill = document.getElementById('energyFill');
  const energyEl = document.getElementById('energy');
  if(energyFill) energyFill.style.width = `${STATE.user.energy}%`;
  if(energyEl) energyEl.textContent = `${STATE.user.energy}%`;
  // show result in modal
  const result = document.getElementById('gameResult');
  const area = document.getElementById('gameArea');
  if(area) area.style.display = 'none';
  if(result){
    result.style.display = '';
    result.innerHTML = `<div style="font-weight:700">Oyun bitdi — Toplam: ${_trailState.score}</div>
      <div style="margin-top:8px;color:var(--muted)">Enerji +${gained}% verildi və yeni badge qazandınız.</div>
      <div style="margin-top:10px;display:flex;gap:8px;justify-content:flex-end">
        <button class="primary" id="closeGameOk">Qəbul et</button>
      </div>`;
    const ok = document.getElementById('closeGameOk');
    if(ok) ok.onclick = ()=> {
      // refresh badges rendering via global attempt: try to call ui_profile renderBadges if available
      try { const up = awaitImport('./ui_profile.js'); if(up && up.renderBadges) up.renderBadges(); } catch(e){/*ignore*/ }
      closeTrailGameModal();
      showToast('Təbriklər! Badge qazandınız.', 'success');
    };
  }
  // log
  STATE.logs = STATE.logs || [];
  STATE.logs.push({ t: Date.now(), type: 'trail_game', score: _trailState.score, energy_gained: gained });
  // clear local state
  _trailState = { running:false, timeLeft:0, score:0, timerId:null };
}

// helper to dynamic-import a module safely
function awaitImport(p){ return import(p).catch(()=>null); }

/* Modal open */
export function openPlaceModal(place){
  const placeModal = document.getElementById('placeModal');
  const placeTitle = document.getElementById('placeTitle');
  const placeCategory = document.getElementById('placeCategory');
  const placeDesc = document.getElementById('placeDesc');
  const placeMeta = document.getElementById('placeMeta');

  placeTitle.textContent = place.title;
  placeCategory.textContent = place.cat;
  const shortInfo = place.info ? `<div style="font-size:14px;margin-top:6px"><strong>Qısa məlumat:</strong> ${escapeHtml(place.info)}</div>` : '';
  placeDesc.innerHTML = `<div style="font-weight:600;margin-bottom:6px">${escapeHtml(place.desc)}</div>${shortInfo}`;

  // --- Weather & crowd mock (simple, deterministic-ish) ---
  const weatherSamples = ['☀️','🌧️','❄️','⛅'];
  const temps = [14,7,3,21,11,18];
  const crowd = ['Az dolu','Orta sıxlıq','Çox dolu'];
  const seed = Math.abs(hashCode(place.title || '') % temps.length);
  const temp = temps[seed];
  const w = weatherSamples[seed % weatherSamples.length];
  const c = crowd[seed % crowd.length];
  if(placeMeta) placeMeta.textContent = `${place.title} — ${temp}°C ${w} — ${c}`;

  placeModal.classList.remove('hidden');
  placeModal.setAttribute('aria-hidden','false');
  const card = placeModal.querySelector('.modal-card');
  if(card){
    card.classList.add('pop');
    setTimeout(()=> card.classList.remove('pop'), 420);
  }
  try { playChime(); } catch(e){}
}

// helper hash for deterministic sample
function hashCode(str){
  let h=0;
  for(let i=0;i<str.length;i++){ h = (h<<5)-h + str.charCodeAt(i); h |= 0; }
  return h;
}

// --- New: export preview helpers used by ui.js for virtual slideshow ---
let _previewState = { imgs: [], idx:0, timer: null };

export function startPreviewForPlace(place){
  // prepare images: if place.meta && place.meta.photos exist use them else create 5 placeholder Unsplash queries
  const imgs = (place.meta && place.meta.photos && place.meta.photos.length) ? place.meta.photos.slice(0,8) : [
    `https://source.unsplash.com/collection/190727/800x600?sig=${Math.abs(hashCode(place.title)+1)}`,
    `https://source.unsplash.com/collection/190727/800x600?sig=${Math.abs(hashCode(place.title)+2)}`,
    `https://source.unsplash.com/collection/190727/800x600?sig=${Math.abs(hashCode(place.title)+3)}`,
    `https://source.unsplash.com/collection/190727/800x600?sig=${Math.abs(hashCode(place.title)+4)}`,
    `https://source.unsplash.com/collection/190727/800x600?sig=${Math.abs(hashCode(place.title)+5)}`
  ];
  _previewState.imgs = imgs;
  _previewState.idx = 0;
  // show preview modal
  const previewModal = document.getElementById('previewModal');
  const previewImage = document.getElementById('previewImage');
  const previewTitle = document.getElementById('previewTitle');
  const previewInfo = document.getElementById('previewInfo');
  if(previewTitle) previewTitle.textContent = place.title;
  if(previewInfo) previewInfo.textContent = `${place.cat} • Təxmini qiymət: ${(place.cost||0)} AZN`;
  if(previewImage) previewImage.src = imgs[0];
  if(previewModal){
    previewModal.classList.remove('hidden');
    previewModal.setAttribute('aria-hidden','false');
  }
  // start ambient preview sound (use thoughtful ambience softly)
  try { playAmbience('thoughtful'); } catch(e){}
  // start slideshow timer (3s)
  clearInterval(_previewState.timer);
  _previewState.timer = setInterval(()=>{
    _previewState.idx = (_previewState.idx + 1) % _previewState.imgs.length;
    if(previewImage) previewImage.src = _previewState.imgs[_previewState.idx];
  }, 3000);
}

export function stopPreview(){
  clearInterval(_previewState.timer);
  _previewState.timer = null;
  try { stopAmbience(); } catch(e){}
  const previewModal = document.getElementById('previewModal');
  if(previewModal){ previewModal.classList.add('hidden'); previewModal.setAttribute('aria-hidden','true'); }
}

/* ---------- New: Mountain readiness questionnaire flow ---------- */

// show a modal asking mountain-specific quick questions; returns a Promise that resolves when user submits (with answers attached) or rejects on cancel
function openMountainQuestion(place){
  return new Promise((resolve, reject) => {
    try {
      const modal = document.getElementById('mountainQuestionModal');
      if(!modal) {
        // if modal missing, add place normally
        resolve();
        return;
      }
      // prefilling some fields with sensible defaults if user profile exists
      const fitness = document.getElementById('mq_fitness');
      const hours = document.getElementById('mq_hours');
      const speed = document.getElementById('mq_speed');
      const fears = document.getElementById('mq_fears');
      const gear = document.getElementById('mq_gear');
      const mbudget = document.getElementById('mq_budget');
      const cancel = document.getElementById('mq_cancel');
      const submit = document.getElementById('mq_submit');
      const close = document.getElementById('closeMountainQuestion');

      // reset values
      if(fitness) fitness.value = '';
      if(hours) hours.value = '';
      if(speed) speed.value = '';
      if(fears) fears.value = '';
      if(gear) gear.value = '';
      if(mbudget) mbudget.value = STATE.user && STATE.user.budget ? STATE.user.budget : '';

      function cleanup(){
        if(cancel) cancel.onclick = null;
        if(submit) submit.onclick = null;
        if(close) close.onclick = null;
      }

      cancel.onclick = ()=> {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden','true');
        cleanup();
        showToast('Dağ sualları ləğv edildi.', 'info');
        reject(new Error('cancel'));
      };

      close.onclick = ()=> {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden','true');
        cleanup();
        reject(new Error('close'));
      };

      submit.onclick = ()=> {
        // basic validation
        const fitVal = (fitness && fitness.value) ? fitness.value : '';
        const hoursVal = (hours && hours.value) ? Number(hours.value) : null;
        const speedVal = (speed && speed.value) ? Number(speed.value) : null;
        const fearsVal = (fears && fears.value) ? fears.value.trim() : '';
        const gearVal = (gear && gear.value) ? gear.value : '';
        const budVal = (mbudget && mbudget.value) ? Number(mbudget.value) : null;

        if(!fitVal){
          showToast('Zəhmət olmasa fiziki səviyyəni seçin.', 'error');
          return;
        }
        if(hoursVal === null || Number.isNaN(hoursVal) || hoursVal <= 0){
          showToast('Zəhmət olmasa neçə saat gəzə biləcəyinizi düzgün daxil edin.', 'error');
          return;
        }
        if(speedVal === null || Number.isNaN(speedVal) || speedVal <= 0){
          showToast('Zəhmət olmasa piyada sürətinizi düzgün daxil edin.', 'error');
          return;
        }

        // attach answers to place.meta.mount_prepared (non-persistent in-memory)
        place.meta = place.meta || {};
        place.meta.mount_prepared = {
          fitness: fitVal,
          hours: hoursVal,
          speed_kmh: speedVal,
          fears: fearsVal,
          gear: gearVal,
          declared_budget: budVal
        };

        // close modal UI
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden','true');
        cleanup();

        // continue with normal add flow: reuse existing budget-check & add logic by simulating a button click handler path
        // We'll attempt to add the place now by performing same checks as in add-btn; this avoids duplicating UI updates too much.
        // compute breakdown and check
        const breakdown = place.costBreakdown || computeCostBreakdown(place);
        const placeTotal = Number((breakdown && breakdown.displayedTotal) !== undefined ? breakdown.displayedTotal : (breakdown && breakdown.total ? breakdown.total : (place.cost || 0)));
        const userBudget = (STATE.user && (STATE.user.budget || STATE.user.budget === 0)) ? Number(STATE.user.budget) : null;
        if(userBudget !== null && placeTotal > userBudget){
          STATE.logs = STATE.logs || [];
          STATE.logs.push({ t: Date.now(), type: 'budget_block', msg: `Büdcə çatmır (after mountain Q): ${place.title}`, place: place.title, cost: placeTotal });
          showToast('Dağ üçün büdcəniz çatmır — əlavə olunmadı.', 'error');
          return;
        }

        // attach breakdown and add to route
        if(!STATE.currentRoute) STATE.currentRoute = [];
        if(!STATE.currentRoute.find(r=>r.title===place.title)){
          const entry = {...place, costBreakdown: breakdown};
          STATE.currentRoute.push(entry);
          // update suggestion button state if present
          const suggestionsEl = document.getElementById('suggestions');
          if(suggestionsEl){
            const matchingBtn = suggestionsEl.querySelector(`.add-btn[data-id="${place.id}"]`);
            if(matchingBtn){ matchingBtn.textContent = 'Əlavə olundu'; matchingBtn.disabled = true; }
          }
          STATE.logs = STATE.logs || [];
          STATE.logs.push({ t: Date.now(), type: 'route_add_mountain', msg: `Dağ üçün əlavə olundu: ${place.title}`, place: place.title, meta: place.meta });
          showToast('Dağ üçün suallar qeydə alındı və məkan marşruta əlavə olundu.', 'success');
        }

        // deduct place total from user's budget
        if(userBudget !== null){
          STATE.user.budget = Math.max(0, Number(userBudget) - placeTotal);
          const startBudgetEl = document.getElementById('startBudget');
          if(startBudgetEl) startBudgetEl.value = STATE.user.budget;
          const userMetaEl = document.getElementById('userMeta');
          if(userMetaEl){
            const age = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : null;
            const gender = STATE.user.gender ? STATE.user.gender : null;
            const budget = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : null;
            const parts = [];
            if(age !== null) parts.push(`${age} yaş`);
            if(gender) parts.push(gender);
            if(budget !== null) parts.push(`${budget} AZN büdcə`);
            userMetaEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '—';
          }
        }

        // finalize by re-rendering preview
        try { renderRoutePreview(); } catch(e){}

        resolve(place.meta);
      };

      // show modal
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden','false');
      const card = modal.querySelector('.modal-card');
      if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 320); }
    } catch(e){
      reject(e);
    }
  });
}

// helper to produce a readable access code like: QS-4521-DAĞ
function generateAccessCode(prefix = 'QS', suffixHint = 'DAĞ'){
  // 4-digit random number
  const num = Math.floor(1000 + Math.random() * 9000);
  // normalize suffix: keep A-Z, digits and remove diacritics/simple replacements
  const normalized = (suffixHint || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,6) || 'PLS';
  return `${prefix}-${num}-${normalized}`;
}

// show access code modal and populate values
function showAccessCodeModal(code){
  try {
    let modal = document.getElementById('accessCodeModal');
    if(!modal) return;
    const valEl = document.getElementById('accessCodeValue');
    const qrEl = document.getElementById('accessCodeQR');
    if(valEl) valEl.textContent = code;
    if(qrEl){
      // placeholder visual: show a stylized short representation (could later be replaced by actual QR)
      qrEl.textContent = code.split('-').join('\n');
    }
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden','false');
    const card = modal.querySelector('.modal-card');
    if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 320); }
    // wire close handlers
    const closeBtns = [document.getElementById('accessCodeCloseBtn'), document.getElementById('closeAccessCode')];
    closeBtns.forEach(b=>{
      if(b) b.onclick = ()=> {
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden','true');
      };
    });

    // NEW: Download / copy button
    const downloadBtn = document.getElementById('accessCodeDownload');
    if(downloadBtn){
      downloadBtn.onclick = async ()=> {
        try {
          // copy to clipboard (best-effort)
          if(navigator.clipboard && navigator.clipboard.writeText){
            try { await navigator.clipboard.writeText(code); } catch(e){}
          }
          // create a small text file and trigger download
          const blob = new Blob([`Marşrut Giriş Kodu: ${code}\nTarix: ${new Date().toISOString()}`], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const safeFileName = `access-code-${code.replace(/[^A-Za-z0-9\-]/g,'')}.txt`;
          a.download = safeFileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(()=> URL.revokeObjectURL(url), 3000);
          // show toast confirmation
          try { showToast('Kopiya edildi və fayl endirildi: ' + safeFileName, 'success', 3600); } catch(e){}
        } catch(err){
          try { showToast('Kodu endirmək mümkün olmadı, lakin mətni clipboarda kopyalandı.', 'info', 3000); } catch(e){}
        }
      };
    }

  } catch(e){ console.error('access code modal show failed', e); }
}