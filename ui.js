// ui.js - DOM wiring, rendering and interactions (previously part of app.js)
import { STATE, GLOBAL_POOLS, getCategoryForPlace } from './data.js';
import { $, $$, escapeHtml } from './utils.js';
import { spawnEmojis } from './emojis.js';
import { playAmbience, stopAmbience, playChime, unlockAudio } from './audio.js';
import { generateRouteForMood, renderSuggestions, renderRoutePreview, finalizeRoute, openPlaceModal, startPreviewForPlace, stopPreview, showToast as routeShowToast } from './route.js';
// analysis module removed — analysis UI and calculations were deleted as part of the refactor

// New: import profile and energy helpers moved to separate modules
import { updateProfileUI, renderFriends, renderBadges, renderGuides } from './ui_profile.js';
import { startEnergyTicker, updateEnergy } from './ui_energy.js';
import { askAI } from './ai_travel.js'; // AI Travel Partner

/* ---------- Init DOM refs ---------- */
const userNameEl = $('#userName');
const energyEl = $('#energy');
const styleEl = $('#style');
const suggestionsEl = $('#suggestions');
const friendsListEl = $('#friendsList');
const badgesPanel = $('#badgesPanel');
const energyFill = $('#energyFill');
const placeModal = $('#placeModal');
const placeTitle = $('#placeTitle');
const placeCategory = $('#placeCategory');
const placeDesc = $('#placeDesc');
const closeModalBtn = $('#closeModal');

// New: floating emoji layer + audio assets are handled in separate modules

// New profile creation refs
const profileNameInput = $('#profileName');
const profileAgeInput = $('#profileAge');
const profileStyleSelect = $('#profileStyle');
const saveProfileBtn = $('#saveProfileBtn');
const clearProfileBtn = $('#clearProfileBtn');

// filter elements removed from DOM; keep variables for safe checks (will be null)
const filterCategory = $('#filterCategory');
const filterSort = $('#filterSort');
const userMetaEl = $('#userMeta');

// Chat refs (Travel Partner)
const chatBtn = document.getElementById('chatBtn');
const chatModal = document.getElementById('chatModal');
const closeChat = document.getElementById('closeChat');
const chatInput = document.getElementById('chatInput');
const chatSend = document.getElementById('chatSend');
const chatLog = document.getElementById('chatLog');

// moodChart removed; we use interactive DOM panel instead
// small UI panels referenced earlier but not essential for refactor
let moodChart;

// New modal refs for startup profile
const startProfileModal = document.getElementById('startProfileModal');
const startNameInput = document.getElementById('startName');
const startAgeInput = document.getElementById('startAge');
const startSaveBtn = document.getElementById('startSave');
const startSkipBtn = document.getElementById('startSkip');
const startBudgetInput = document.getElementById('startBudget');
const questionModal = document.getElementById('questionModal');
const qPurpose = document.getElementById('qPurpose');
const qPrice = document.getElementById('qPrice');
const questionContinue = document.getElementById('questionContinue');
const closeQuestion = document.getElementById('closeQuestion');

// New about modal refs
// const aboutBtn = document.getElementById('aboutBtn');
// const aboutModal = document.getElementById('aboutModal');
// const closeAboutBtn = document.getElementById('closeAboutBtn');

/* ---------- Event attachments and exported boot ---------- */

export function bootUI(){
  // navigation
  $$('.nav-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> {
      $$('header .nav-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      const view = btn.dataset.view;
      $$('main .view').forEach(v=>v.classList.remove('active'));
      if(view) $(`#view-${view}`).classList.add('active');
    });
  });

  // --- NEW: play a click chime for every button press and add ripple effect ---
  document.addEventListener('click', async (e) => {
    // Use closest() so nested elements inside a button still trigger sound (icons, svgs, spans, etc.)
    const interactive = (e.target && e.target.closest) ? e.target.closest('button, [role="button"], .nav-btn') : null;
    if(interactive){
      try {
        // attempt to unlock audio context first (useful on mobile/autoplay-restricted browsers)
        try { await unlockAudio(); } catch(e){}
        playChime();
      } catch(err) {}
      // small visual ripple: add class then remove after animation on the resolved interactive element
      try {
        interactive.classList.add('btn-clicked');
        setTimeout(()=> interactive.classList.remove('btn-clicked'), 260);
      } catch(e){}
    }
  }, {capture:true});

  // about modal open handler
  /*
  if(aboutBtn){
    aboutBtn.addEventListener('click', ()=>{
      if(aboutModal){
        aboutModal.classList.remove('hidden');
        aboutModal.setAttribute('aria-hidden','false');
        const card = aboutModal.querySelector('.modal-card');
        if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 420); }
      }
    });
  }
  if(closeAboutBtn){
    closeAboutBtn.addEventListener('click', ()=>{
      if(aboutModal){
        aboutModal.classList.add('hidden');
        aboutModal.setAttribute('aria-hidden','true');
      }
    });
  }
  */

  // moods
  // mood UI removed — generate default suggestions without exposing emotions
  // generate a default route set (previously calm) on boot:
  try { generateRouteForMood('calm'); } catch(e){}

  // --- NEW: start tourism ambience and ambient emojis on boot (if not already playing) ---
  try { spawnEmojis('calm'); } catch(e){}
  try { playAmbience('calm'); } catch(e){}
  // ------------------------------------------------------------------------

  // modal
  closeModalBtn.addEventListener('click', ()=> placeModal.classList.add('hidden'));

  // filters
  if(filterCategory) filterCategory.addEventListener('change', ()=> renderSuggestions());
  if(filterSort) filterSort.addEventListener('change', ()=> renderSuggestions());

  // generate route
  // generate-route button removed from UI; route generation happens when mood is set or via add-to-route buttons

  // demo share
  $('#shareStory').addEventListener('click', ()=> routeShowToast('Mini-hekayə paylaşma pəncərəsi (demo).', 'info'));

  // profile creation bindings
  // enforce numeric-only inputs for age and budget
  if(startAgeInput){
    startAgeInput.addEventListener('input', ()=> {
      // strip any non-digits
      const cleaned = (startAgeInput.value || '').replace(/\D+/g,'');
      if(cleaned === '') startAgeInput.value = '';
      else startAgeInput.value = String(Number(cleaned)); // remove leading zeros
    });
    startAgeInput.addEventListener('keypress', (e)=> {
      // allow digits, control keys
      if(!/[0-9]/.test(e.key) && !e.ctrlKey && !e.metaKey && e.key.length === 1) e.preventDefault();
    });
  }
  if(startBudgetInput){
    startBudgetInput.addEventListener('input', ()=> {
      const cleaned = (startBudgetInput.value || '').replace(/\D+/g,'');
      if(cleaned === '') startBudgetInput.value = '';
      else startBudgetInput.value = String(Number(cleaned));
    });
    startBudgetInput.addEventListener('keypress', (e)=> {
      if(!/[0-9]/.test(e.key) && !e.ctrlKey && !e.metaKey && e.key.length === 1) e.preventDefault();
    });
  }

  if(startSaveBtn){
    startSaveBtn.addEventListener('click', ()=>{
      const name = startNameInput.value && startNameInput.value.trim();
      // enforce required numeric-only fields
      const ageStr = startAgeInput && startAgeInput.value ? startAgeInput.value.trim() : '';
      const budgetStr = startBudgetInput && startBudgetInput.value ? startBudgetInput.value.trim() : '';
      const ageVal = ageStr !== '' && /^\d+$/.test(ageStr) ? parseInt(ageStr,10) : null;
      const budgetVal = budgetStr !== '' && /^\d+$/.test(budgetStr) ? parseFloat(budgetStr) : null;
      if(!name || ageVal === null || budgetVal === null){
        routeShowToast('Zəhmət olmasa bütün sahələri düzgün doldurun: Ad, Yaş (rəqəm), Büdcə (rəqəm).', 'error');
        return;
      }
      if(ageVal < 18 || ageVal > 80){
        routeShowToast('Yaş 18 ilə 80 arasında olmalıdır. Zəhmət olmasa uyğun yaş daxil edin.', 'error');
        return;
      }
      STATE.user.name = name;
      STATE.user.age = ageVal;
      STATE.user.budget = budgetVal;

      // close profile overlay and remove app lock so main UI appears
      if(startProfileModal){
        startProfileModal.classList.add('hidden');
        startProfileModal.setAttribute('aria-hidden','true');
        startProfileModal.classList.remove('blur-backdrop');
      }
      document.getElementById('app').classList.remove('locked');

      // update profile UI via refactored profile module
      try { updateProfileUI(); } catch(e){ console.error('profile update failed', e); }

      // generate initial suggestions now that profile exists (map purpose to mood with default)
      try {
        const mood = 'calm';
        generateRouteForMood(mood);
      } catch(e){ console.error(e); }

      // render other modules that depend on profile
      try { renderFriends(); renderBadges(); renderGuides(); } catch(e){}
    });
  }

  // profile editor card has been removed from DOM; inline save/clear handlers removed.
 
  // initial UI state
  // emotions removed; DO NOT auto-generate suggestions on boot — wait for questionnaire
 
  // show startup profile modal if user hasn't set a name yet
  // Show splash landing modal on first load (profile modal no longer auto-opens)
  const splashModal = document.getElementById('splashModal');
  const splashLogin = document.getElementById('splashLogin');
  if(splashModal){
    // ensure splash modal shows and lock the app UI
    splashModal.classList.remove('hidden');
    splashModal.setAttribute('aria-hidden','false');
    document.getElementById('app').classList.add('locked');
    const card = splashModal.querySelector('.modal-card');
    if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 420); }
  }
  // Login opens the profile creation modal
  if(splashLogin){
    splashLogin.addEventListener('click', ()=>{
      // keep splash visible background but show profile modal as centered overlay with blur backdrop
      if(startProfileModal){
        // hide the splash modal immediately so it doesn't block the UI
        const splashModal = document.getElementById('splashModal');
        if(splashModal){
          splashModal.classList.add('hidden');
          splashModal.setAttribute('aria-hidden','true');
        }
        // add blur-backdrop behavior by toggling a class on the modal root
        startProfileModal.classList.remove('hidden');
        startProfileModal.setAttribute('aria-hidden','false');
        startProfileModal.classList.add('blur-backdrop');
        const card = startProfileModal.querySelector('.modal-card');
        if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 420); }
      }
    });
  }

  // When the startup profile is saved, remove the lock so the app main UI becomes visible and run refresh
  if(startSaveBtn){
    startSaveBtn.addEventListener('click', ()=>{
      const name = startNameInput.value && startNameInput.value.trim();
      // enforce required numeric-only fields
      const ageStr = startAgeInput && startAgeInput.value ? startAgeInput.value.trim() : '';
      const budgetStr = startBudgetInput && startBudgetInput.value ? startBudgetInput.value.trim() : '';
      const ageVal = ageStr !== '' && /^\d+$/.test(ageStr) ? parseInt(ageStr,10) : null;
      const budgetVal = budgetStr !== '' && /^\d+$/.test(budgetStr) ? parseFloat(budgetStr) : null;
      if(!name || ageVal === null || budgetVal === null){
        routeShowToast('Zəhmət olmasa bütün sahələri düzgün doldurun: Ad, Yaş (rəqəm), Büdcə (rəqəm).', 'error');
        return;
      }
      if(ageVal < 18 || ageVal > 80){
        routeShowToast('Yaş 18 ilə 80 arasında olmalıdır. Zəhmət olmasa uyğun yaş daxil edin.', 'error');
        return;
      }
      STATE.user.name = name;
      STATE.user.age = ageVal;
      STATE.user.budget = budgetVal;

      // close profile overlay and remove app lock so main UI appears
      if(startProfileModal){
        startProfileModal.classList.add('hidden');
        startProfileModal.setAttribute('aria-hidden','true');
        startProfileModal.classList.remove('blur-backdrop');
      }
      document.getElementById('app').classList.remove('locked');

      // update profile UI via refactored profile module
      try { updateProfileUI(); } catch(e){ console.error('profile update failed', e); }

      // generate initial suggestions now that profile exists (map purpose to mood with default)
      try {
        const mood = 'calm';
        generateRouteForMood(mood);
      } catch(e){ console.error(e); }

      // render other modules that depend on profile
      try { renderFriends(); renderBadges(); renderGuides(); } catch(e){}
    });
  }

  // question modal close
  if(closeQuestion) closeQuestion.addEventListener('click', ()=> {
    if(questionModal){ questionModal.classList.add('hidden'); questionModal.setAttribute('aria-hidden','true'); }
  });

  // when questionnaire is continued, apply filters and generate suggestions then move to main screen
  if(questionContinue){
    questionContinue.addEventListener('click', ()=>{
      const purpose = qPurpose ? qPurpose.value : 'kəşfiyyat';
      const priceRange = qPrice ? qPrice.value : '50-80';
      // store preferences
      STATE.user.style = purpose === 'macəra' ? 'Macəra' : (purpose === 'istirahət' ? 'Istirahət' : (purpose === 'mədəniyyət' ? 'Mədəniyyət' : 'Kəşfiyyat'));
      // set budget approximate (pick middle of range)
      const parts = priceRange.split('-').map(Number);
      if(parts.length === 2) STATE.user.budget = Math.round((parts[0] + parts[1]) / 2);
      // update profile UI via refactored profile module
      try { updateProfileUI(); } catch(e){ console.error('profile update failed', e); }
      // generate suggestions aligned with purpose: map to mood
      const moodMap = { 'kəşfiyyat':'thoughtful', 'istirahət':'calm', 'macəra':'excited', 'mədəniyyət':'thoughtful' };
      const mood = moodMap[purpose] || 'calm';
      try { generateRouteForMood(mood); } catch(e){ console.error(e); }
      // close questionnaire
      if(questionModal){ questionModal.classList.add('hidden'); questionModal.setAttribute('aria-hidden','true'); }
      // show main dashboard (already visible) and focus search
      const search = document.getElementById('placeSearch');
      if(search){ search.focus(); }
    });
  }

  // search handlers
  // search panel removed per request — no search handlers

  // start automatic energy adjustments via refactored energy module
  try { startEnergyTicker(); } catch(e){ console.error('energy ticker failed', e); }

  // ensure friends and badges are rendered by profile module
  try { renderFriends(); renderBadges(); renderGuides(); } catch(e){}

  // ---------------- Travel Partner Chat wiring ----------------
  // open chat
  if(chatBtn){
    chatBtn.addEventListener('click', ()=>{
      if(chatModal){
        chatModal.classList.remove('hidden');
        chatModal.setAttribute('aria-hidden','false');
        const card = chatModal.querySelector('.modal-card');
        if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 320); }
        // focus input
        setTimeout(()=> { if(chatInput) chatInput.focus(); }, 80);
      }
    });
  }
  if(closeChat){
    closeChat.addEventListener('click', ()=>{
      if(chatModal){
        chatModal.classList.add('hidden');
        chatModal.setAttribute('aria-hidden','true');
      }
    });
  }

  // ---------------- Support system wiring ----------------
  const supportBtn = document.getElementById('supportBtn');
  const supportModal = document.getElementById('supportModal');
  const closeSupport = document.getElementById('closeSupport');
  const supportClose = document.getElementById('supportClose');
  const supportCall = document.getElementById('supportCall');

  if(supportBtn){
    supportBtn.addEventListener('click', ()=> {
      if(supportModal){
        supportModal.classList.remove('hidden');
        supportModal.setAttribute('aria-hidden','false');
        const card = supportModal.querySelector('.modal-card');
        if(card){ card.classList.add('pop'); setTimeout(()=> card.classList.remove('pop'), 320); }
      }
    });
  }
  if(closeSupport){
    closeSupport.addEventListener('click', ()=> {
      if(supportModal){ supportModal.classList.add('hidden'); supportModal.setAttribute('aria-hidden','true'); }
    });
  }
  if(supportClose){
    supportClose.addEventListener('click', ()=> {
      if(supportModal){ supportModal.classList.add('hidden'); supportModal.setAttribute('aria-hidden','true'); }
    });
  }
  if(supportCall){
    supportCall.addEventListener('click', ()=> {
      // try to initiate tel: link; for browsers that block, also show toast
      try {
        window.location.href = 'tel:+994105241785';
      } catch(e){}
      try { routeShowToast('Zəng üçün nömrə: +994 10 524 17 85', 'info'); } catch(e){}
    });
  }

  function appendChatMessage(who, text){
    if(!chatLog) return;
    const el = document.createElement('div');
    el.style.display = 'flex';
    el.style.gap = '8px';
    el.style.alignItems = 'flex-start';
    el.style.maxWidth = '100%';
    if(who === 'user'){
      el.innerHTML = `<div style="margin-left:auto;background:linear-gradient(90deg,#67caa3,#2fa07f);color:#072a1f;padding:8px 10px;border-radius:10px;max-width:88%">${escapeHtml(text)}</div>`;
    } else {
      el.innerHTML = `<div style="background:var(--card);border:1px solid rgba(0,0,0,0.04);padding:8px 10px;border-radius:10px;max-width:88%">${escapeHtml(text)}</div>`;
    }
    chatLog.appendChild(el);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  async function sendChatMessage(text){
    if(!text || !text.trim()) return;
    const msg = String(text).trim();
    appendChatMessage('user', msg);
    // show typing indicator
    const typing = document.createElement('div');
    typing.id = 'chat-typing';
    typing.innerHTML = `<div style="background:var(--card);padding:8px 10px;border-radius:10px;border:1px solid rgba(0,0,0,0.04);color:var(--muted)">Bot cavab verir...</div>`;
    chatLog.appendChild(typing);
    chatLog.scrollTop = chatLog.scrollHeight;
    // call AI helper
    try {
      const resp = await askAI(msg, STATE);
      // remove typing
      const el = document.getElementById('chat-typing');
      if(el && el.parentElement) el.parentElement.removeChild(el);
      // append response
      appendChatMessage('bot', resp || 'Üzr istəyirəm, cavab tapa bilmədim.');
    } catch(e){
      const el = document.getElementById('chat-typing');
      if(el && el.parentElement) el.parentElement.removeChild(el);
      appendChatMessage('bot', 'Xəta: cavab alınmadı.');
      console.error('askAI error', e);
    }
  }

  if(chatSend){
    chatSend.addEventListener('click', ()=> {
      if(!chatInput) return;
      const v = chatInput.value || '';
      chatInput.value = '';
      sendChatMessage(v);
    });
  }
  if(chatInput){
    chatInput.addEventListener('keydown', (e)=>{
      if(e.key === 'Enter' && !e.shiftKey){
        e.preventDefault();
        const v = chatInput.value || '';
        chatInput.value = '';
        sendChatMessage(v);
      }
    });
  }
  // sample quick questions
  $$('.sample-q').forEach(b=>{
    b.addEventListener('click', ()=>{
      const q = b.dataset.q;
      if(chatInput) chatInput.value = q;
      if(chatModal && chatModal.classList.contains('hidden')) {
        if(chatModal){ chatModal.classList.remove('hidden'); chatModal.setAttribute('aria-hidden','false'); }
      }
      // small delay so input clears visually then send
      setTimeout(()=> {
        if(chatInput) {
          const v = chatInput.value || '';
          chatInput.value = '';
          sendChatMessage(v);
        }
      }, 160);
    });
  });
  // ---------------- end Travel Partner Chat wiring ----------------
}

/* ---------- Core interactions ---------- */

// setMood removed — emotions removed from UI and runtime

/* ---------- Removed/Relocated logic tombstones ----------
   The following large pieces were moved to separate modules:
   // removed audio helpers (moved to audio.js) {}
   // removed emoji spawn functions (moved to emojis.js) {}
   // removed route generation/rendering (moved to route.js) {}
   // removed analysis computing and rendering (moved to analysis.js) {}
   // removed profile & energy functions (moved to ui_profile.js and ui_energy.js) {}
*/

/* ---------- Render functions still in ui.js ---------- */

/* Suggestions list is now rendered by route.js but we keep a small proxy for legacy calls */
function renderSuggestionsProxy(){
  // delegate to route module's renderSuggestions to keep external callers working
  renderSuggestions();
}

/* Route preview proxy (keeps older callers working) */
function renderRoutePreviewProxy(){
  renderRoutePreview();
}

/* Modal open proxy (delegates) */
function openPlaceModalProxy(place){
  openPlaceModal(place);
}

/* Friends & badges tombstones (moved to ui_profile.js) */
// function renderFriends(){ /* removed function renderFriends() {} */ }
// function renderBadges(){ /* removed function renderBadges() {} */ }

/* ---------- Analysis panel proxy ----------
   The detailed analysis rendering and helpers were removed.
*/
// analysis panel removed; no proxy needed

/* ---------- Energy utilities (dynamic) tombstones ----------
   updateEnergy and startEnergyTicker implementations moved to ui_energy.js
*/
// function updateEnergy(deltaOrAbsolute){ /* removed function updateEnergy() {} */ }
// function startEnergyTicker(){ /* removed function startEnergyTicker() {} */ }

/* ---------- computeAnalysis: small summary used by refreshAll() */
// analysis summary removed (analysis view and summary fields no longer exist)

/* Public refresh */
export function refreshAll(){
  // delegate profile update & friends/badges rendering to profile module
  try { updateProfileUI(); } catch(e){ console.error('profile update failed', e); }
  // delegate suggestion rendering to route module
  renderSuggestions();
  // ensure friends & badges are rendered
  try { renderFriends(); renderBadges(); } catch(e){}
  // ensure history panel is updated if profile/history rendering exists
  try {
    const up = awaitImport('./ui_profile.js');
    // history UI removed — no renderHistory call
  } catch(e){ /* non-fatal */ }
}

// Simulated Google-like search: returns 4-5 AZ-specific hotels/places based on query
// (Local search helpers and UI removed as search UI was deleted)

function performLocalSearch(q){
  q = (q||'').toLowerCase().trim();
  if(!q) return [];
  // static simulated results (Azerbaijan focused)
  const pool = [
    {title:'Bakı Marriott Hotel', type:'Hotel', info:'Bakı, 5* hotel — mərkəzə yaxın', price: 110},
    {title:'Fairmont Baku', type:'Hotel', info:'Dəniz kənarı və tarixi sahə yaxınlığı', price: 120},
    {title:'Hotel Boulevard Baku', type:'Hotel', info:'Şəhər mərkəzində rahat qalma', price: 90},
    {title:'Qobustan Tarixi Qoruğu', type:'Attraktion', info:'Qaya rəsmləri və təbiət', price: 60},
    {title:'Şəki Xan Sarayı', type:'Attraktion', info:'Tarixi memarlıq və muzey', price: 75},
    {title:'Naftalan SPA', type:'Wellness', info:'Unikal müalicə və istirahət', price: 100}
  ];
  // filter by any matching word in title/type/info
  const res = pool.filter(p=> (p.title + ' ' + p.type + ' ' + p.info).toLowerCase().includes(q));
  // if nothing matches, fall back to top 4
  return res.length ? res.slice(0,5) : pool.slice(0,5);
}

function renderSearchResults(results){
  const container = document.getElementById('searchResults');
  if(!container) return;
  container.innerHTML = '';
  if(!results || results.length===0){
    container.innerHTML = '<div style="color:var(--muted)">Nəticə yoxdur.</div>';
    return;
  }
  const list = document.createElement('div');
  list.style.display='grid'; list.style.gap='8px';
  results.forEach(r=>{
    const el = document.createElement('div');
    el.style.padding='10px'; el.style.borderRadius='10px'; el.style.background='var(--card)'; el.style.display='flex'; el.style.justifyContent='space-between'; el.style.alignItems='center';
    el.innerHTML = `<div><div style="font-weight:700">${escapeHtml(r.title)}</div><div style="font-size:13px;color:var(--muted)">${escapeHtml(r.type)} • ${escapeHtml(r.info)}</div></div><div style="text-align:right"><div style="font-weight:700;color:#063">${r.price} AZN</div><div style="margin-top:6px"><button class="primary small-add" data-title="${escapeHtml(r.title)}" style="min-width:92px">Marşruta əlavə et</button></div></div>`;
    list.appendChild(el);
  });
  container.appendChild(list);
  // bind add buttons to push into STATE.currentRoute (reuse route add logic)
  container.querySelectorAll('.small-add').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const title = btn.dataset.title;
      // try to find in STATE.suggestions first, else create minimal place
      let found = (STATE.suggestions || []).find(s=>s.title === title);
      if(!found){
        // lightweight place object
        found = { title, cat: 'Axtarış', desc:'Axtarışdan əlavə olundu', info:'Axtarış təklifi', cost: 80, id: `search-${Date.now()}` };
      }
      // delegate to route add workflow by pushing and updating render
      if(!STATE.currentRoute) STATE.currentRoute = [];
      if(!STATE.currentRoute.find(r=>r.title===found.title)){
        STATE.currentRoute.push(found);
        showToast('Marşruta əlavə olundu: ' + found.title, 'success');
        renderRoutePreview();
      }
    });
  });
}

// place modal preview wiring
const openPreviewBtn = document.getElementById('openPreviewBtn');
const closePreview = document.getElementById('closePreview');
const previewPrev = document.getElementById('previewPrev');
const previewNext = document.getElementById('previewNext');
const previewStop = document.getElementById('previewStop');

if(openPreviewBtn){
  openPreviewBtn.addEventListener('click', ()=>{
    // find currently displayed place from title
    const title = (document.getElementById('placeTitle') || {}).textContent;
    const place = STATE.suggestions.concat(STATE.currentRoute || []).find(p=>p.title === title);
    if(place){
      startPreviewForPlace(place);
    } else {
      // fallback: create a minimal place object
      startPreviewForPlace({ title, cat: 'Məkan', cost: 0 });
    }
  });
}
if(closePreview) closePreview.addEventListener('click', ()=> stopPreview());
if(previewStop) previewStop.addEventListener('click', ()=> stopPreview());
if(previewPrev) previewPrev.addEventListener('click', ()=>{
  const imgEl = document.getElementById('previewImage');
  if(!imgEl) return;
  // step back one in route._previewState if accessible via route module (simple hack: rotate src)
  // emulate by reversing last automatic change
  try { const routeMod = awaitImport('./route.js'); routeMod && routeMod._previewState && (routeMod._previewState.idx = (routeMod._previewState.idx - 1 + (routeMod._previewState.imgs.length||1)) % routeMod._previewState.imgs.length); } catch(e){}
});
if(previewNext) previewNext.addEventListener('click', ()=>{
  const imgEl = document.getElementById('previewImage');
  if(!imgEl) return;
  try { const routeMod = awaitImport('./route.js'); routeMod && routeMod._previewState && (routeMod._previewState.idx = (routeMod._previewState.idx + 1) % (routeMod._previewState.imgs.length||1)); } catch(e){}
});

// small helper to dynamic-import a module safely
function awaitImport(p){ return import(p).catch(()=>null); }

// ---------------- AI chat wiring ----------------
// AI Travel Partner removed: chat widget and handlers cleaned up