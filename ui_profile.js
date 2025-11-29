/*
ui_profile.js - extracted profile / friends / badges rendering and light DOM helpers
This file centralizes logic previously embedded in ui.js so the main UI module stays smaller.
*/

import { STATE } from './data.js';
import { escapeHtml, $ } from './utils.js';

// Exports: updateProfileUI, renderFriends, renderBadges

export function updateProfileUI(){
  const userNameEl = $('#userName');
  const energyEl = $('#energy');
  const styleEl = $('#style');
  const badgesPanel = $('#badgesPanel');
  const energyFill = $('#energyFill');
  const profileAgeInput = $('#profileAge');
  const startBudgetInput = $('#startBudget');
  const profileNameInput = $('#profileName');
  const profileStyleSelect = $('#profileStyle');
  const userMetaEl = $('#userMeta');

  // Updated greeting population: userName span now only contains the user's name (escaped)
  if(userNameEl) userNameEl.textContent = STATE.user.name ? escapeHtml(STATE.user.name) : '';

  // show age and gender next to name if available (moved to userMeta small)
  if(userMetaEl){
    const age = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : null;
    const gender = STATE.user.gender ? STATE.user.gender : null;
    const budget = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : null;
    const pref = STATE.user.tripPref ? STATE.user.tripPref : null;
    const parts = [];
    if(age !== null) parts.push(`${age} yaş`);
    if(gender) parts.push(gender);
    if(budget !== null) parts.push(`${budget} AZN büdcə`);
    if(pref) parts.push(`Tercih: ${pref}`);
    userMetaEl.textContent = parts.length ? `· ${parts.join(' · ')}` : '';
  }
  // guard energy element updates
  if(typeof STATE.user.energy !== 'undefined' && STATE.user.energy !== null){
    if(energyEl) energyEl.textContent = `${STATE.user.energy}%`;
    if(energyFill) energyFill.style.width = `${STATE.user.energy}%`;
    // subtle color shift based on level
    if(energyFill){
      const newVal = STATE.user.energy;
      if(newVal > 66) energyFill.style.background = 'linear-gradient(90deg,#ffd166,#ef476f)';
      else if(newVal > 33) energyFill.style.background = 'linear-gradient(90deg,#ffd166,#f77f00)';
      else energyFill.style.background = 'linear-gradient(90deg,#f94144,#9d0208)';
    }
  }

  if(styleEl) styleEl.textContent = STATE.user.style;
  // show age if available in the profile area (profile input will be populated)
  if(profileAgeInput) profileAgeInput.value = STATE.user.age !== null && STATE.user.age !== undefined ? STATE.user.age : '';
  if(startBudgetInput) startBudgetInput.value = STATE.user.budget !== null && STATE.user.budget !== undefined ? STATE.user.budget : '';
  renderBadges();
  renderFriends();

  if(profileNameInput) profileNameInput.value = STATE.user.name || '';
  if(profileStyleSelect) profileStyleSelect.value = STATE.user.style || 'Kəşfiyyat';
}

export function renderFriends(){
  const friendsListEl = $('#friendsList');
  if(!friendsListEl) return;
  friendsListEl.innerHTML = '';
  STATE.friends.forEach(f=>{
    const li = document.createElement('li');
    li.innerHTML = `<div><strong>${escapeHtml(f.name)}</strong><div class="meta">Dost</div></div><div>${escapeHtml(String(f.points))} ✪</div>`;
    friendsListEl.appendChild(li);
  });
}

export function renderBadges(){
  const badgesPanel = $('#badgesPanel');
  if(!badgesPanel) return;
  badgesPanel.innerHTML = '';
  const glowSet = new Set(['Dağ Kaşifi','Şəlalə Sevdalısı','Tarix Həvəskarı','Foto Master']);
  const emojiMap = {
    'Dağ Kaşifi': '🏔️',
    'Şəlalə Sevdalısı': '💧',
    'Tarix Həvəskarı': '🏛️',
    'Foto Master': '📸'
  };
  (STATE.badges || []).slice(-6).forEach((b, idx)=>{
    const el = document.createElement('div');
    el.style.width='44px';el.style.height='44px';el.style.borderRadius='10px';
    el.style.background=b.color || '#ddd';el.style.display='flex';el.style.alignItems='center';el.style.justifyContent='center';
    el.style.fontSize='18px';el.title=b.title;el.style.transition='transform 320ms ease, box-shadow 420ms ease';
    const simpleTitle = (b.title || '').replace(/^Planlandı:\s*/,'').replace(/^Plan təsdiqləndi:\s*/,'');
    el.textContent = emojiMap[simpleTitle] || '';
    if(glowSet.has(simpleTitle)){
      el.classList.add('badge-glow');
      el.style.boxShadow = '0 12px 32px rgba(103,202,163,0.18)';
    }
    el.onmouseenter = ()=> el.style.transform='translateY(-6px)';
    el.onmouseleave = ()=> el.style.transform='';
    badgesPanel.appendChild(el);
  });
}

// NEW: render guides into Guides view list and populate confirm modal select
export function renderGuides(){
  const guidesListEl = document.getElementById('guidesList');
  if(guidesListEl){
    guidesListEl.innerHTML = '';
    (STATE.guides || []).forEach(g=>{
      const li = document.createElement('li');
      li.style.display = 'flex';
      li.style.justifyContent = 'space-between';
      li.style.alignItems = 'center';
      // show extended bio and contact in the guide entry (buttons removed)
      li.innerHTML = `<div style="max-width:72%">
          <div style="font-weight:700">${escapeHtml(g.name)}</div>
          <div style="font-size:13px;color:var(--muted)">${escapeHtml(g.specialty)} • Təcrübə: ${g.exp_years} il • Dillər: ${escapeHtml((g.languages||[]).join(', '))} • ${g.rating} ★</div>
          <div style="margin-top:6px;color:var(--muted);font-size:13px;line-height:1.35">${escapeHtml(g.bio || '')}</div>
          <div style="margin-top:8px;font-size:13px;color:var(--muted)"><strong>Əlaqə:</strong> ${escapeHtml((g.contact && g.contact.phone) || '')} ${g.contact && g.contact.email ? '• ' + escapeHtml(g.contact.email) : ''}</div>
        </div>
        <div style="text-align:right;min-width:120px">
          <div style="font-weight:800;color:#063">${g.rating} ★</div>
        </div>`;
      guidesListEl.appendChild(li);
    });
  }
  // also populate select in confirm modal for quick selection
  const guideSelect = document.getElementById('confirmGuideSelect');
  if(guideSelect){
    guideSelect.innerHTML = '<option value="">(Bələdçi seçin)</option>';
    (STATE.guides || []).forEach(g=>{
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = `${g.name} — ${g.specialty} (${g.rating}★)`;
      guideSelect.appendChild(opt);
    });
  }
}

// helper to dynamic-import a module safely (kept for other uses)
function awaitImport(p){ return import(p).catch(()=>null); }