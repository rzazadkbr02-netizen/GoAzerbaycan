// app.js - bootstrap module that wires data, UI and utils together

import { STATE, GLOBAL_POOLS, getCategoryForPlace } from './data.js';
import { bootUI, refreshAll } from './ui.js';
import { playAmbience, playChime } from './audio.js'; // added to ensure ambience starts on first user gesture

// Start the app
function boot(){
  // Do not set a demo name or force a style on boot — profile modal will supply these
  STATE.user.tour = STATE.user.tour || [];
  // Boot UI layer (attaches events, renders initial state)
  bootUI();
  // Ensure full refresh (chart, suggestions, friends, etc.)
  refreshAll();

  // Ensure background ambience can start after the first user gesture (addresses autoplay restrictions)
  function startAmbienceOnFirstGesture(){
    try {
      // play calm ambience and a short chime on first user gesture
      playAmbience('calm');
      playChime();
    } catch(e){
      console.warn('Failed to start ambience on first gesture', e);
    }
  }
  // attach to pointerdown and click to increase chance of firing on different platforms; run only once
  window.addEventListener('pointerdown', startAmbienceOnFirstGesture, { once: true });
  window.addEventListener('click', startAmbienceOnFirstGesture, { once: true });
}

boot();

// expose small debug for tinkering (kept minimal)
window.EmoTur = {
  STATE,
  getCategoryForPlace
};

window.GoAzerbaycan = {
  STATE,
  getCategoryForPlace
};