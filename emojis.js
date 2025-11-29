// emojis.js - floating emoji layer and spawn logic

let _emojiLayer = null;

function ensureEmojiLayer(){
  if(_emojiLayer) return _emojiLayer;
  _emojiLayer = document.createElement('div');
  _emojiLayer.className = 'emoji-layer';
  const app = document.getElementById('app');
  app.appendChild(_emojiLayer);

  // create a canvas for subtle dust/particles
  const c = document.createElement('canvas');
  c.className = 'particle-canvas';
  c.style.position = 'absolute';
  c.style.inset = '0';
  c.style.pointerEvents = 'none';
  _emojiLayer.appendChild(c);

  // initialize simple particle loop
  startParticleLoop(c);

  return _emojiLayer;
}

export function spawnEmojis(mood){
  const layer = ensureEmojiLayer();
  layer.innerHTML = layer.innerHTML.replace(/<\/?canvas[^>]*>/g,''); // keep canvas
  // keep canvas if present
  const canvas = layer.querySelector('canvas');
  if(canvas){
    layer.appendChild(canvas);
  }
  const moodEmojis = {
    calm: ['🌲','🍃','🌿','🕊️'],
    excited: ['⚡','🎉','🚀','🏁'],
    thoughtful: ['🏛️','📚','🧭','🖋️']
  };
  const pool = moodEmojis[mood] || ['✦','⭐'];
  const count = 8;
  for(let i=0;i<count;i++){
    const e = document.createElement('div');
    e.className = 'emoji-floating holo-glow';
    e.textContent = pool[i % pool.length];
    const left = Math.random() * 85 + 5; // percent
    const size = 16 + Math.round(Math.random()*28); // px (bigger for high-fidelity)
    e.style.left = left + '%';
    e.style.bottom = -10 - Math.random()*20 + 'px';
    e.style.fontSize = size + 'px';
    const dur = 4000 + Math.round(Math.random()*4000);
    e.style.animationDuration = dur + 'ms';
    e.style.animationDelay = Math.round(Math.random()*1200) + 'ms';
    e.style.transform = `translateY(0)`;
    layer.appendChild(e);
    setTimeout(()=> {
      if(e && e.parentElement) e.parentElement.removeChild(e);
    }, dur + 1800);
  }
}

/* Subtle particle/dust system rendered on canvas */
let _particleState = null;
function startParticleLoop(canvas){
  try {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = canvas.getContext('2d');
    function resize(){
      canvas.width = Math.max(300, Math.floor(canvas.clientWidth * dpr));
      canvas.height = Math.max(200, Math.floor(canvas.clientHeight * dpr));
    }
    resize();
    window.addEventListener('resize', resize);

    // create a small pool of drifting dust particles
    const particles = [];
    for(let i=0;i<40;i++){
      particles.push({
        x: Math.random()*canvas.width,
        y: Math.random()*canvas.height,
        r: 0.6 + Math.random()*2.6,
        vx: (Math.random()-0.5)*0.07,
        vy: -0.02 - Math.random()*0.12,
        alpha: 0.02 + Math.random()*0.08,
        ttl: 400 + Math.random()*800
      });
    }

    let last = performance.now();
    function tick(now){
      const dt = Math.min(60, now - last);
      last = now;
      ctx.clearRect(0,0,canvas.width,canvas.height);
      // slight vignette/blur overlay to suggest depth (very subtle)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      particles.forEach(p=>{
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.ttl -= dt;
        if(p.ttl <= 0 || p.y < -20 || p.x < -40 || p.x > canvas.width + 40){
          p.x = Math.random()*canvas.width;
          p.y = canvas.height + Math.random()*40;
          p.r = 0.6 + Math.random()*2.6;
          p.vx = (Math.random()-0.5)*0.07;
          p.vy = -0.02 - Math.random()*0.12;
          p.alpha = 0.02 + Math.random()*0.08;
          p.ttl = 400 + Math.random()*800;
        }
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,255,255,${p.alpha})`;
        ctx.arc(p.x, p.y, p.r * dpr, 0, Math.PI*2);
        ctx.fill();
      });
      ctx.restore();
      _particleState._raf = requestAnimationFrame(tick);
    }
    _particleState = { canvas, ctx, particles, _raf: requestAnimationFrame(tick) };
  } catch(e){
    // silent fail
    console.error('Particle loop init failed', e);
  }
}