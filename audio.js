// audio.js - audio helpers isolated from ui.js

// simple audio players cache
const _audioPlayers = {};
// Ensure paths point to local root assets so Audio elements load correctly from the page.
const SOUNDS = {
  calm: './calm_ambience.mp3',
  excited: './excited_ambience.mp3',
  thoughtful: './thoughtful_ambience.mp3',
  romantic: './romantic_ambience.mp3',
  chime: './travel_chime.mp3'
};

let _currentAmbience = null;

// Web Audio API context for spatial and fine-grained control
let _audioCtx = null;
let _masterGain = null;
let _mediaNodeMap = {}; // map name -> {element, sourceNode, panner, gain}

// Try to resume/create AudioContext on first user gesture to work around autoplay restrictions
let _userGestureBound = false;
function tryBindUserGestureResume(){
  if(_userGestureBound) return;
  function resumeHandler(){
    try {
      ensureAudioContext();
      if(_audioCtx && _audioCtx.state === 'suspended' && typeof _audioCtx.resume === 'function'){
        _audioCtx.resume().catch(()=>{});
      }
      // also attempt to play a very short silent chime to unlock audio on iOS/Chrome
      const a = new Audio(SOUNDS.chime);
      a.volume = 0;
      a.play().catch(()=>{});
    } catch(e){}
    // remove handler after first invocation
    window.removeEventListener('pointerdown', resumeHandler);
    window.removeEventListener('click', resumeHandler);
    _userGestureBound = false;
  }
  // bind to both pointerdown and click to increase chance of being triggered
  window.addEventListener('pointerdown', resumeHandler, { once: true });
  window.addEventListener('click', resumeHandler, { once: true });
  _userGestureBound = true;
}

function ensureAudioContext(){
  if(_audioCtx) return _audioCtx;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    _audioCtx = new Ctx();
    _masterGain = _audioCtx.createGain();
    _masterGain.gain.value = 0.9;
    _masterGain.connect(_audioCtx.destination);
  } catch(e){
    _audioCtx = null;
  }
  return _audioCtx;
}

function ensureAudio(name, src, loop=false, volume=0.45){
  // If AudioContext available, wire element to it for spatial control
  if(_audioPlayers[name]) return _audioPlayers[name];
  const a = new Audio(src);
  a.loop = !!loop;
  a.volume = volume;
  a.preload = 'auto';
  _audioPlayers[name] = a;

  // try wiring into WebAudio for panning/fades
  try {
    const ctx = ensureAudioContext();
    if(ctx){
      const elemSource = ctx.createMediaElementSource(a);
      const gain = ctx.createGain(); gain.gain.value = volume;
      const panner = ctx.createStereoPanner();
      panner.pan.value = 0;
      elemSource.connect(gain);
      gain.connect(panner);
      panner.connect(_masterGain);
      _mediaNodeMap[name] = { element: a, source: elemSource, panner, gain };
    }
  } catch(e){
    // ignore if cross-origin or other issues
  }
  return a;
}

export function playAmbience(mood){
  // bind a user-gesture resume attempt so audio can start after an interaction
  tryBindUserGestureResume();

  if(_currentAmbience && _audioPlayers[_currentAmbience]){
    try { _audioPlayers[_currentAmbience].pause(); _audioPlayers[_currentAmbience].currentTime = 0; } catch(e){}
  }
  const file = SOUNDS[mood] || SOUNDS.calm;
  const player = ensureAudio(mood, file, true, 0.25);
  // fade in gently if using WebAudio
  try {
    const n = _mediaNodeMap[mood];
    if(n && n.gain){
      n.gain.gain.cancelScheduledValues(ensureAudioContext().currentTime);
      n.gain.gain.setValueAtTime(0.0001, ensureAudioContext().currentTime);
      n.gain.gain.exponentialRampToValueAtTime(0.25, ensureAudioContext().currentTime + 1.2);
    }
  } catch(e){}
  player.play().catch(()=>{ /* autoplay may be blocked; ignore */ });
  _currentAmbience = mood;
}

export function stopAmbience(){
  if(_currentAmbience && _audioPlayers[_currentAmbience]){
    try {
      const name = _currentAmbience;
      const player = _audioPlayers[name];
      // fade out if possible
      const n = _mediaNodeMap[name];
      if(n && n.gain){
        const now = ensureAudioContext().currentTime;
        n.gain.gain.cancelScheduledValues(now);
        n.gain.gain.setValueAtTime(n.gain.gain.value, now);
        n.gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        setTimeout(()=> { try { player.pause(); player.currentTime = 0; } catch(e){} }, 1100);
      } else {
        player.pause(); player.currentTime = 0;
      }
    } catch(e){
      try { _audioPlayers[_currentAmbience].pause(); _audioPlayers[_currentAmbience].currentTime = 0;}catch(e){}
    }
  }
  _currentAmbience = null;
}

// new helper: play a short spatialized sound with optional pan (-1..1) and quick fade
export function playSpatialChime(opts = { pan:0, volume:0.9 }){
  const pan = Math.max(-1, Math.min(1, opts.pan || 0));
  const vol = typeof opts.volume === 'number' ? opts.volume : 0.9;
  try {
    const ctx = ensureAudioContext();
    if(!ctx){
      // fallback to basic element
      const p = ensureAudio('chime', SOUNDS.chime, false, vol);
      try { p.currentTime = 0; p.play(); } catch(e){}
      return;
    }
    // create ephemeral element so multiple chimes can overlap with different pans
    const a = new Audio(SOUNDS.chime);
    a.preload = 'auto'; a.volume = 1.0;
    const source = ctx.createMediaElementSource(a);
    const gain = ctx.createGain(); gain.gain.value = 0.0001;
    const panner = ctx.createStereoPanner(); panner.pan.value = pan;
    source.connect(gain); gain.connect(panner); panner.connect(_masterGain);
    a.play().catch(()=>{});
    // quick fade in/out
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    setTimeout(()=> { try { a.pause(); a.src = ''; source.disconnect(); } catch(e){} }, 1200);
    return;
  } catch(e){
    // hard fallback
    const p = ensureAudio('chime', SOUNDS.chime, false, vol);
    try { p.currentTime = 0; p.play(); } catch(e){}
  }
}

export function playChime(){
  // random subtle pan for micro-location effect
  const pan = (Math.random()*2)-1;
  playSpatialChime({ pan, volume: 0.9 });
}

// NEW: explicit unlock method to resume AudioContext and attempt a silent/unmuted trigger so clicks reliably produce sound
export async function unlockAudio(){
  try {
    // Ensure context exists and try to resume it immediately
    const ctx = ensureAudioContext();
    if(ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function'){
      await ctx.resume().catch(()=>{});
    }
    // Also try a micro chime to prime autoplay unlocks on some mobile browsers
    try {
      // Use very short, quiet spatial chime to ensure audible feedback when allowed
      playSpatialChime({ pan: 0, volume: 0.9 });
    } catch(e){
      // fallback to basic element chime
      const p = ensureAudio('chime', SOUNDS.chime, false, 0.9);
      try { p.currentTime = 0; p.play().catch(()=>{}); } catch(e){}
    }
  } catch(e){
    // silent fail
    // console.warn('unlockAudio failed', e);
  }
}