/*
ui_energy.js - extracted energy ticker and update utilities
This was split from ui.js to keep dynamic behaviors isolated.
*/

import { STATE } from './data.js';
import { $ } from './utils.js';

// Exports: startEnergyTicker, updateEnergy

export function updateEnergy(deltaOrAbsolute){
  let newVal = STATE.user.energy || 0;
  if(typeof deltaOrAbsolute === 'object' && deltaOrAbsolute !== null && deltaOrAbsolute.set !== undefined){
    newVal = Number(deltaOrAbsolute.set);
  } else {
    newVal = Number(newVal) + Number(deltaOrAbsolute || 0);
  }
  if(Number.isNaN(newVal)) newVal = 0;
  newVal = Math.max(0, Math.min(100, Math.round(newVal)));
  STATE.user.energy = newVal;
  // reflect in UI
  const energyEl = $('#energy');
  const energyFill = $('#energyFill');
  if(energyEl) energyEl.textContent = `${newVal}%`;
  if(energyFill) energyFill.style.width = `${newVal}%`;
  // subtle color shift based on level
  if(energyFill){
    if(newVal > 66) energyFill.style.background = 'linear-gradient(90deg,#ffd166,#ef476f)';
    else if(newVal > 33) energyFill.style.background = 'linear-gradient(90deg,#ffd166,#f77f00)';
    else energyFill.style.background = 'linear-gradient(90deg,#f94144,#9d0208)';
  }
}

/* startEnergyTicker: gently fluctuates energy over time */
let _energyTickerId = null;
export function startEnergyTicker(){
  if(_energyTickerId) return;
  // tick every 8 seconds
  _energyTickerId = setInterval(()=>{
    // small natural drift: -1..+1 (biased slightly down)
    const r = Math.random();
    let delta = (r < 0.44) ? -1 : (r < 0.72 ? 0 : 1);
    // small chance for a rest/regain if energy low
    if(STATE.user.energy < 25 && Math.random() < 0.15) delta = +2;
    updateEnergy(delta);
  }, 8000);
}