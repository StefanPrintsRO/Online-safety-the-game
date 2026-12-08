(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const hud = document.getElementById('hud');
  const hudLevel = document.getElementById('hudLevel');
  const hudScore = document.getElementById('hudScore');
  const hudHealth = document.getElementById('hudHealth');
  const hudObjective = document.getElementById('hudObjective');
  const msgEl = document.getElementById('message');
  const levelPills = document.getElementById('levelPills');

  const W = canvas.width, H = canvas.height;
  const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
  const rand = (a,b)=>Math.random()*(b-a)+a;
  const pick = arr => arr[Math.floor(Math.random()*arr.length)];
  const shuffle = arr => arr.map(v=>[Math.random(),v]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);

  const state = {
    screen: 'menu',
    levelIndex: 0,
    score: 0,
    health: 100,
    maxHealth: 100,
    keys: {},
    mouse: {x:W/2,y:H/2,down:false},
    time: 0,
    level: null,
    particles: [],
    floatingTexts: [],
    messageTimer: 0,
    camX: 0,
    worldW: 3000,
    player: {x:120,y:0,w:40,h:52,vx:0,vy:0,onGround:false,face:1},
    platforms: [],
    items: [],
    hazards: [],
    enemies: [],
    gates: [],
    decor: [],
    exit: null,
    boss: null,
    hooks: [],
    shots: [],
    spawnTimer: 0,
    collected: 0,
    needed: 0,
    ammo: 0,
    invuln: 0,
    pendingTimeouts: [],
    quizGate: null,
    stars: [],
    bgOffset: 0,
    checkpoint: null,
  };

  // ---------- DOM PARALLAX (parallax.js) ----------
  function setupDOMParallax() {
    const starsEl = document.getElementById('dom-stars');
    if (starsEl) {
      starsEl.innerHTML = '';
      for (let i = 0; i < 90; i++) {
        const s = document.createElement('span');
        s.className = 'star';
        const size = rand(1,3.2);
        s.style.left = rand(0,100) + '%';
        s.style.top = rand(0,100) + '%';
        s.style.width = size + 'px';
        s.style.height = size + 'px';
        s.style.animationDelay = rand(0,3) + 's';
        s.style.animationDuration = rand(2,5) + 's';
        starsEl.appendChild(s);
      }
    }
    function makeBuildings(containerId, count, minH, maxH, colorA, colorB) {
      const el = document.getElementById(containerId);
      if (!el) return;
      el.innerHTML = '';
      let x = -20;
      for (let i=0;i<count;i++){
        const b = document.createElement('div');
        b.className='building';
        const w = rand(40, 110);
        const h = rand(minH, maxH);
        b.style.left = x + 'px';
        b.style.width = w + 'px';
        b.style.height = h + 'px';
        b.style.background = `linear-gradient(180deg, ${colorA}, ${colorB})`;
        b.style.opacity = rand(0.6,1);
        el.appendChild(b);
        x += w + rand(6, 26);
      }
    }
    makeBuildings('city-far', 24, 60, 190, '#1b3f60', '#09192a');
    makeBuildings('city-mid', 20, 40, 150, '#163653', '#081522');

    const scene = document.getElementById('parallax-scene');
    if (scene && window.Parallax) {
      state.parallax = new Parallax(scene, {
        relativeInput: true,
        hoverOnly: false,
        pointerEvents: false,
        frictionX: 0.08,
        frictionY: 0.08,
        scalarX: 10,
        scalarY: 6,
      });
    }
  }

  function syncLevelPills(){
    levelPills.innerHTML = '';
    for(let i=0;i<LEVELS.length;i++){
      const d=document.createElement('span');
      d.className='lp' + (i<state.levelIndex ? ' done':'') + (i===state.levelIndex && state.screen!=='menu' && state.screen!=='win' ? ' current':'');
      d.textContent = (i+1);
      levelPills.appendChild(d);
    }
  }

  function clearPending(){ state.pendingTimeouts.forEach(clearTimeout); state.pendingTimeouts=[]; }
  function later(fn,ms){ const id=setTimeout(fn,ms); state.pendingTimeouts.push(id); return id; }
  function showMessage(text, ms=2200){ msgEl.textContent=text; msgEl.classList.add('show'); state.messageTimer=ms; }
  function hideMessage(){ msgEl.classList.remove('show'); }
  function addScore(n){ state.score=Math.max(0,state.score+n); syncHud(); }
  function damage(n){ if(state.invuln>0 || state.screen!=='playing') return; state.health=clamp(state.health-n,0,state.maxHealth); state.invuln=1.0; syncHud(); if(state.health<=0) gameOver(); }
  function heal(n){ state.health=clamp(state.health+n,0,state.maxHealth); syncHud(); }
  function syncHud(){
    hudLevel.textContent=(state.levelIndex+1)+'/10';
    hudScore.textContent=state.score;
    hudHealth.style.width=state.health+'%';
    hudHealth.parentElement.classList.toggle('danger', state.health < 35);
    hudObjective.textContent = state.level ? state.level.objective : '';
    syncLevelPills();
  }
  function spawnParticles(x,y,color,count=10,spread=2.4,size=3){
    for(let i=0;i<count;i++){
      const life=rand(0.35,1.0);
      state.particles.push({x,y,vx:rand(-spread,spread),vy:rand(-spread-0.8,spread*0.5),life,max:life,color,size:rand(size*0.5,size*1.8)});
    }
  }
  function floatText(x,y,text,color='#fff'){ state.floatingTexts.push({x,y,text,color,life:1.2,vy:-28}); }
  function rectsOverlap(a,b){ return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y; }
  function setScreen(name){ state.screen=name; syncLevelPills(); }
  function showOverlay(html){ overlay.innerHTML = html; overlay.style.display='flex'; }
  function hideOverlay(){ overlay.innerHTML=''; overlay.style.display='none'; }
  function dist(x1,y1,x2,y2){ return Math.hypot(x1-x2,y1-y2); }

  // ---------- SCREENS ----------
  function startMenu(){
    clearPending();
    setScreen('menu');
    hud.style.display='none';
    hideMessage();
    showOverlay(`
      <div class="card">
        <div class="title-badge">2D side-scroller educațional • 10 nivele • parallax</div>
        <div class="eyebrow">Siguranță Online în Era Digitală</div>
        <h1>Cyber Shield: Misiunea Siguranței Online</h1>
        <p>Parcurge o aventură 2D side-scroller în 10 nivele. Sare pe platforme, colectează scuturi, evită capcane și învață reguli reale de siguranță online. La final te așteaptă <strong>Robotul Phisher</strong> care aruncă <strong>cârlige de pescuit cu scrisori-capcană</strong>!</p>
        <div class="stats">
          <div class="stat"><div class="v">10</div><div class="k">niveluri side-scroller</div></div>
          <div class="stat"><div class="v">62%</div><div class="k">din breșe implică eroarea umană</div></div>
          <div class="stat"><div class="v">1 boss</div><div class="k">Robot Phisher cu cârlige de phishing</div></div>
        </div>
        <div class="lesson">
          <strong>Vei învăța:</strong> phishing, quishing (QR), parole unice, 2FA, actualizări, backup, protocolul de verificare (4 pași) și siguranța pe mobil.
        </div>
        <p class="small">Controale: <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span> mișcare, <span class="kbd">W</span>/<span class="kbd">↑</span>/<span class="kbd">Space</span> săritură, <span class="kbd">Space</span> pentru scut la boss, <span class="kbd">E</span> pentru interacțiune.</p>
        <div class="btnrow">
          <button class="primary" id="btnStart">Start joc</button>
          <button class="secondary" id="btnHow">Cum se joacă</button>
        </div>
        <div class="footer-note">Bazat pe ghidul „Siguranța Online în Era Digitală" (Verizon DBIR, APWG, IBM, DNSC). Fundal cu parallax.js.</div>
      </div>
    `);
    document.getElementById('btnStart').onclick = () => startLevel(0, true);
    document.getElementById('btnHow').onclick = showHow;
  }

  function showHow(){
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Instrucțiuni</div>
        <h2>Cum se joacă (2D Side-Scroller)</h2>
        <div class="two-col">
          <div>
            <ul class="list">
              <li><strong>Mișcare:</strong> <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span></li>
              <li><strong>Săritură:</strong> <span class="kbd">Space</span>, <span class="kbd">W</span> sau <span class="kbd">↑</span></li>
              <li><strong>Interacțiune / răspuns:</strong> <span class="kbd">E</span> sau click pe butoane</li>
              <li><strong>Scop:</strong> ajungi la ușa de final a fiecărui nivel, învățând regulile de siguranță.</li>
            </ul>
            <p class="small" style="margin-top:10px">Colectează obiectele verzi/albastre, evită capcanele roșii și citește panourile educaționale.</p>
          </div>
          <div class="mini-card">
            <div class="eyebrow">Boss final</div>
            <p class="small">Robotul Phisher aruncă <strong>cârlige de pescuit</strong> cu plicuri de phishing. Evită-le, colectează energie și apasă <span class="kbd">Space</span> sau click pentru a lansa scuturi.</p>
          </div>
        </div>
        <div class="lesson"><strong>Sfat:</strong> în online, nu te grăbi. Oprește-te și verifică.</div>
        <div class="btnrow"><button class="primary" id="btnBack">Înapoi</button></div>
      </div>
    `);
    document.getElementById('btnBack').onclick = startMenu;
  }

  function startLevel(index, fresh=false){
    clearPending();
    state.levelIndex = index;
    state.level = LEVELS[index];
    if (fresh) { state.score = 0; state.health = 100; }
    state.items=[]; state.hazards=[]; state.hooks=[]; state.shots=[]; state.particles=[]; state.floatingTexts=[];
    state.platforms=[]; state.gates=[]; state.decor=[]; state.enemies=[];
    state.spawnTimer=0; state.collected=0; state.needed=0; state.boss=null; state.quizGate=null;
    state.camX=0; state.ammo=0; state.invuln=0; state.checkpoint=null;
    resetPlayer();
    syncHud();
    hud.style.display='flex';
    showLevelIntro();
  }

  function resetPlayer(){ state.player.x=120; state.player.y=H-180; state.player.w=40; state.player.h=52; state.player.vx=0; state.player.vy=0; state.player.onGround=false; state.player.face=1; }

  function showLevelIntro(){
    setScreen('intro');
    const L = state.level;
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Nivelul ${state.levelIndex+1} din 10 • Side-Scroller</div>
        <h2>${L.title}</h2>
        <p>${L.intro}</p>
        <div class="lesson">${L.lesson}</div>
        <p><strong>Obiectiv:</strong> ${L.objective}</p>
        <p class="small">${L.how}</p>
        <div class="btnrow">
          <button class="primary" id="btnPlay">Începe nivelul</button>
          <button class="secondary" id="btnMenu">Meniu</button>
        </div>
      </div>
    `);
    document.getElementById('btnPlay').onclick = () => beginLevel();
    document.getElementById('btnMenu').onclick = startMenu;
  }

  function beginLevel(){
    hideOverlay();
    setScreen('playing');
    if (state.level.setup) state.level.setup();
    syncHud();
  }

  function winLevel(){
    if (state.screen !== 'playing' && state.screen !== 'quiz') return;
    clearPending();
    setScreen('between');
    const L = state.level;
    addScore(250);
    heal(5);
    const next = state.levelIndex + 1;
    const isLast = next >= LEVELS.length;
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Nivel complet!</div>
        <h2>${isLast ? 'Ai ajuns la final!' : 'Felicitări! Ai trecut nivelul ' + (state.levelIndex+1)}</h2>
        <p>${L.winText}</p>
        <div class="lesson good"><strong>Reține:</strong> ${L.takeaway}</div>
        <div class="stats">
          <div class="stat"><div class="v">${state.score}</div><div class="k">scor total</div></div>
          <div class="stat"><div class="v">${Math.round(state.health)}%</div><div class="k">viață digitală</div></div>
        </div>
        <div class="btnrow">
          <button class="primary" id="btnNext">${isLast ? 'Vezi victoria' : 'Următorul nivel'}</button>
          <button class="secondary" id="btnMenu">Meniu</button>
        </div>
      </div>
    `);
    document.getElementById('btnNext').onclick = () => { if (isLast) showWin(); else startLevel(next, false); };
    document.getElementById('btnMenu').onclick = startMenu;
  }

  function gameOver(){
    if (state.screen === 'gameover' || state.screen === 'win') return;
    clearPending();
    setScreen('gameover');
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Ai fost păcălit online</div>
        <h2>Game Over — dar ai învățat ceva important!</h2>
        <p>Atacatorii cibernetici profită de grabă, frică și neatenție. Încearcă din nou.</p>
        <div class="lesson warn"><strong>Sfat rapid:</strong> Oprește-te, verifică sursa, nu da click pe linkuri suspecte și activează 2FA.</div>
        <div class="stats">
          <div class="stat"><div class="v">${state.score}</div><div class="k">scor</div></div>
          <div class="stat"><div class="v">${state.levelIndex+1}/10</div><div class="k">nivel atins</div></div>
        </div>
        <div class="btnrow">
          <button class="primary" id="btnRetry">Reîncearcă nivelul</button>
          <button class="secondary" id="btnMenu2">Meniu</button>
        </div>
      </div>
    `);
    document.getElementById('btnRetry').onclick = () => { state.health = 65; syncHud(); startLevel(state.levelIndex, false); };
    document.getElementById('btnMenu2').onclick = startMenu;
  }

  function showWin(){
    clearPending();
    setScreen('win');
    hud.style.display='none';
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Misiune îndeplinită</div>
        <h1>🏆 Ești un Cyber Shield!</h1>
        <p>Ai parcurs toate cele 10 niveluri side-scroller și ai învins Robotul Phisher.</p>
        <div class="lesson good">
          <strong>Regulile de aur:</strong>
          <ul class="list">
            <li>Gândește înainte de a da click — 62% din breșe implică eroarea umană.</li>
            <li>Verifică expeditorul, linkul și urgența falsă (phishing).</li>
            <li>Nu scana orbește coduri QR (quishing).</li>
            <li>Folosește parole unice, lungi și un manager de parole.</li>
            <li>Activează 2FA/passkeys.</li>
            <li>Instalează actualizările rapid.</li>
            <li>Fă backup constant (offline/criptat).</li>
            <li>Pe mobil: atenție la SMS/apeluri, evită Wi-Fi public fără VPN, instalează doar din magazine oficiale.</li>
          </ul>
        </div>
        <div class="stats">
          <div class="stat"><div class="v">${state.score}</div><div class="k">scor final</div></div>
          <div class="stat"><div class="v">${Math.round(state.health)}%</div><div class="k">viață digitală rămasă</div></div>
        </div>
        <p class="small">Surse: Verizon DBIR 2026, APWG 2026, IBM Security 2026, Microsoft Digital Defense, DNSC România.</p>
        <div class="btnrow">
          <button class="primary" id="btnReplay">Joacă din nou</button>
          <button class="secondary" id="btnMenu">Meniu</button>
        </div>
      </div>
    `);
    document.getElementById('btnReplay').onclick = () => startLevel(0, true);
    document.getElementById('btnMenu').onclick = startMenu;
  }

  // ---------- SIDE SCROLLER ENGINE ----------
  const GRAV = 1800;
  const JUMP = 760;
  const MOVE = 320;
  const FRICTION = 0.82;

  function makePlatform(x,y,w,h,type='solid'){ return {x,y,w,h,type}; }
  function makeItem(x,y,kind,label){ return {x,y,w:34,h:34,kind,label,dead:false,bob:rand(0,Math.PI*2)}; }
  function makeHazard(x,y,w,h,kind,label){ return {x,y,w,h,kind,label,dead:false,phase:rand(0,Math.PI*2)}; }
  function makeGate(x,y,question){ return {x,y,w:54,h:120,question,opened:false,active:false}; }
  function makeSign(x,y,text){ return {x,y,text}; }
  function makeExit(x,y){ return {x,y,w:60,h:90}; }

  function resetWorld(worldW){
    state.worldW = worldW;
    state.platforms=[]; state.items=[]; state.hazards=[]; state.gates=[]; state.decor=[]; state.enemies=[];
    state.hooks=[]; state.shots=[]; state.boss=null; state.exit=null; state.collected=0; state.needed=0; state.quizGate=null;
    state.camX=0; state.spawnTimer=0; state.ammo=0;
    resetPlayer();
  }

  function groundSegments(worldW){
    // base ground with gaps can be added by levels
    state.platforms.push(makePlatform(0, H-70, worldW, 90, 'ground'));
  }

  function addFloatingPlatforms(list){
    for(const p of list) state.platforms.push(makePlatform(p[0],p[1],p[2],p[3],p[4]||'solid'));
  }

  function applyPhysics(dt){
    const p = state.player;
    // horizontal
    let dx = 0;
    if (key('arrowleft')||key('a')) dx -= 1;
    if (key('arrowright')||key('d')) dx += 1;
    p.vx = dx * MOVE;
    if (dx !== 0) p.face = dx;
    // jump
    const jumpPressed = (key('arrowup')||key('w')||(!state._bossMode && key(' ')));
    if (jumpPressed && p.onGround) {
      p.vy = -JUMP;
      p.onGround = false;
      spawnParticles(p.x+p.w/2, p.y+p.h, '#9fe7ff', 6, 1.5, 2);
    }
    // gravity
    p.vy += GRAV * dt;
    if (p.vy > 900) p.vy = 900;

    // move X
    p.x += p.vx * dt;
    resolveCollisions('x');
    // move Y
    p.y += p.vy * dt;
    p.onGround = false;
    resolveCollisions('y');

    // bounds
    if (p.x < 0) p.x = 0;
    if (p.x + p.w > state.worldW) p.x = state.worldW - p.w;
    if (p.y > H + 300) { damage(25); respawnPlayer(); }

    // camera
    const targetCam = p.x - W*0.35;
    state.camX += (targetCam - state.camX) * Math.min(1, dt*6);
    state.camX = clamp(state.camX, 0, Math.max(0, state.worldW - W));
  }

  function respawnPlayer(){
    if (state.health <= 0) return;
    const cp = state.checkpoint || {x:120,y:H-180};
    state.player.x = cp.x; state.player.y = cp.y; state.player.vx=0; state.player.vy=0; state.player.onGround=false;
    state.invuln = 1.2;
    showMessage('Ai căzut într-o capcană. Reia de la checkpoint!', 1400);
  }

  function resolveCollisions(axis){
    const p = state.player;
    for(const pl of state.platforms){
      if (pl.type === 'decor') continue;
      if (!rectsOverlap(p,pl)) continue;
      if (axis === 'x'){
        if (p.vx > 0) p.x = pl.x - p.w;
        else if (p.vx < 0) p.x = pl.x + pl.w;
        p.vx = 0;
      } else {
        if (p.vy > 0) { p.y = pl.y - p.h; p.vy = 0; p.onGround = true; }
        else if (p.vy < 0) { p.y = pl.y + pl.h; p.vy = 0; }
      }
    }
  }

  function key(k){ return !!state.keys[k]; }

  function playerRect(){ return state.player; }

  function updateCommon(dt){
    applyPhysics(dt);
    // bob items
    for(const it of state.items){ it.bob += dt*3; }
    // collect items
    for(const it of state.items){
      if (it.dead) continue;
      if (rectsOverlap(playerRect(), {x:it.x,y:it.y+Math.sin(it.bob)*4,w:it.w,h:it.h})){
        it.dead = true;
        onCollect(it);
      }
    }
    // hazards
    for(const hz of state.hazards){
      if (hz.dead) continue;
      hz.phase += dt;
      const r = hazardRect(hz);
      if (rectsOverlap(playerRect(), r)){
        onHazard(hz);
      }
    }
    // gates interaction
    state.nearGate = null;
    for(const g of state.gates){
      if (g.opened) continue;
      const near = Math.abs((state.player.x+state.player.w/2) - (g.x+g.w/2)) < 70 && Math.abs((state.player.y+state.player.h/2)-(g.y+g.h/2)) < 100;
      if (near) { state.nearGate = g; if (!g.active && !g._hinted){ g._hinted=true; showMessage('Apasă E pentru a răspunde și a deschide poarta.', 1200);} }
    }
    if (state.nearGate && (key('e') || key('enter')) && !state.quizGate){
      openGateQuiz(state.nearGate);
    }
    // exit
    if (state.exit && rectsOverlap(playerRect(), state.exit)){
      if (!state.level.exitNeeds || state.collected >= state.needed) {
        winLevel();
      } else {
        showMessage(`Mai ai nevoie: ${state.collected}/${state.needed}. Explorează nivelul!`, 1200);
        state.player.x = state.exit.x - 60;
      }
    }
  }

  function onCollect(it){
    const good = ['shield','qr-good','2fa','patch','file','safe','energy','key','checkpoint'];
    if (good.includes(it.kind)){
      state.collected++; addScore(100); heal(2);
      spawnParticles(it.x+17,it.y+17, '#4ade80', 10);
      floatText(it.x+10, it.y, '+'+ (it.label||'bun'), '#7ff0b0');
      showMessage(collectMessage(it.kind), 900);
      if (it.kind === 'checkpoint') { state.checkpoint = {x: it.x, y: H-180}; state.collected--; /* don't count as objective */ addScore(-100); heal(3); showMessage('Checkpoint salvat!', 900); }
    } else {
      damage(14); addScore(-15);
      spawnParticles(it.x+17,it.y+17, '#fb7185', 12);
      floatText(it.x+10, it.y, 'Capcană!', '#fb7185');
      showMessage(collectMessage(it.kind), 1300);
    }
  }

  function collectMessage(kind){
    const map = {
      shield:'Bine! Atenția ta te protejează (factorul uman).',
      'qr-good':'QR verificat! Verifică sursa înainte de a scana.',
      '2fa':'2FA activat! Un strat suplimentar de protecție.',
      patch:'Patch instalat! Actualizările închid vulnerabilități.',
      file:'Backup salvat! Datele tale sunt în siguranță.',
      safe:'Alegere sigură pe mobil!',
      energy:'+Energie pentru scut!',
      key:'Cheie digitală obținută!',
      trap:'Capcană! Graba și neatenția ajută atacatorii.',
      'qr-bad':'Quishing! Cod QR suspect.',
      leak:'Parolă expusă / fără 2FA!',
      delay:'Amânarea update-urilor lasă sistemul vulnerabil.',
      ransom:'Ransomware! Fără backup, datele sunt în pericol.',
      mobilebad:'Smishing/Wi-Fi nesigur/aplicație dubioasă!',
      checkpoint:'Checkpoint!'
    };
    return map[kind] || 'Continuă!';
  }

  function onHazard(hz){
    if (hz._cooldown && state.time < hz._cooldown) return;
    hz._cooldown = state.time + 0.8;
    damage(hz.kind==='pit' ? 18 : 12);
    spawnParticles(state.player.x+20, state.player.y+20, '#fb7185', 10);
    floatText(state.player.x, state.player.y-10, 'Pericol!', '#fb7185');
    showMessage(hz.label || 'Ai lovit o capcană digitală!', 1200);
  }

  function hazardRect(hz){
    if (hz.kind === 'moving') {
      const ox = Math.sin(hz.phase*2)* (hz.range||60);
      return {x:hz.x+ox, y:hz.y, w:hz.w, h:hz.h};
    }
    return {x:hz.x,y:hz.y,w:hz.w,h:hz.h};
  }

  // ---------- GATE QUIZ ----------
  function openGateQuiz(gate){
    state.quizGate = gate;
    gate.active = true;
    const q = gate.question;
    setScreen('quiz');
    const choicesHtml = q.choices.map((c,i)=>`
      <button class="choice" data-i="${i}">
        <div class="tag">${c.tag||'Opțiune'}</div>
        <div>${c.text}</div>
      </button>`).join('');
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Poartă de securitate • Nivelul ${state.levelIndex+1}</div>
        <h2>${q.prompt}</h2>
        ${q.context ? `<p class="muted">${q.context}</p>` : ''}
        <div class="choices" id="choices">${choicesHtml}</div>
        <div id="qFeedback" style="margin-top:14px;min-height:24px"></div>
      </div>
    `);
    overlay.querySelectorAll('.choice').forEach(btn=>{
      btn.onclick = () => answerGate(parseInt(btn.dataset.i,10), btn);
    });
  }

  function answerGate(index, btn){
    if (!state.quizGate) return;
    const gate = state.quizGate;
    const q = gate.question;
    const choice = q.choices[index];
    const buttons = Array.from(overlay.querySelectorAll('.choice'));
    buttons.forEach((b,i)=>{ b.disabled=true; if(q.choices[i].correct) b.classList.add('correct'); });
    const feedback = document.getElementById('qFeedback');
    if (choice.correct){
      addScore(120); heal(2);
      feedback.innerHTML = `<div class="lesson good"><strong>Corect!</strong> ${q.explain}</div>`;
      const row = document.createElement('div'); row.className='btnrow'; row.innerHTML=`<button class="primary" id="qCont">Continuă</button>`; feedback.appendChild(row);
      document.getElementById('qCont').onclick = () => {
        gate.opened = true; gate.active=false; state.quizGate=null; hideOverlay(); setScreen('playing');
        spawnParticles(gate.x+gate.w/2, gate.y+gate.h/2, '#4ade80', 18, 3, 4);
        showMessage('Poarta a fost deblocată! Continuă.', 1200);
      };
    } else {
      btn.classList.add('wrong'); damage(10); addScore(-10);
      feedback.innerHTML = `<div class="lesson warn"><strong>Nu chiar.</strong> ${q.explain}</div>`;
      const row = document.createElement('div'); row.className='btnrow'; row.innerHTML=`<button class="primary" id="qRetry">Încearcă din nou</button>`; feedback.appendChild(row);
      document.getElementById('qRetry').onclick = () => {
        gate.active=false; state.quizGate=null; // allow retry
        hideOverlay(); setScreen('playing');
        state.player.x -= 50; // push back a bit
        showMessage('Încearcă din nou. Citește cu atenție.', 1200);
      };
    }
  }

  // ---------- LEVELS (2D SIDE SCROLLER) ----------
  const LEVELS = [
    {
      id:1, title:'Nivelul 1: Factorul Uman',
      intro:'Alergi prin lumea digitală. Greșelile umane sunt principalele capcane.',
      lesson:'<strong>Statistică:</strong> 62% dintre breșele de securitate implică eroarea umană sau ingineria socială (Verizon DBIR 2026).',
      objective:'Colectează 5 scuturi și ajungi la ușa de ieșire.',
      how:'Mișcă-te cu <span class="kbd">A</span>/<span class="kbd">D</span>, sari cu <span class="kbd">Space</span>/<span class="kbd">W</span>/<span class="kbd">↑</span>.',
      winText:'Ai trecut primul nivel folosind atenția, nu graba.',
      takeaway:'Înainte de a da click, oprește-te o secundă. Atenția e prima apărare.',
      exitNeeds:true,
      setup(){
        resetWorld(3200); groundSegments(3200); state.needed=5;
        addFloatingPlatforms([[450,430,180,24],[760,360,160,24],[1050,300,160,24],[1500,420,180,24],[1850,340,160,24],[2200,280,180,24],[2550,380,160,24]]);
        state.decor.push(makeSign(180,H-160,'62% din breșe = eroare umană. Fii atent!'));
        state.decor.push(makeSign(1500,H-160,'Gândește înainte de a da click.'));
        const goods = [[520,390,'shield','Gândire'],[820,320,'shield','Verificare'],[1120,260,'shield','Atenție'],[1580,380,'shield','Prudență'],[2280,240,'shield','Backup']];
        for(const g of goods) state.items.push(makeItem(g[0],g[1],g[2],g[3]));
        const bads = [[980,H-104,40,34,'trap','Grabă!'],[1700,H-104,40,34,'trap','Click orb!'],[2050,H-104,40,34,'trap','Link dubios!'],[2700,H-104,40,34,'trap','Parolă slabă!']];
        for(const b of bads) state.hazards.push(makeHazard(b[0],b[1],b[2],b[3],b[4],b[5]));
        state.items.push(makeItem(1200,H-120,'checkpoint','CP'));
        state.exit = makeExit(3000,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Factorul uman: atenția te protejează'); }
    },
    {
      id:2, title:'Nivelul 2: Phishing Avansat',
      intro:'Mesajele false încearcă să te păcălească. Recunoaște-le înainte să treci mai departe.',
      lesson:'<strong>Phishing avansat:</strong> mesaje false generate cu AI, care imită bănci, curieri sau colegi. Urgența falsă este un semn de alarmă.',
      objective:'Răspunde corect la porțile de securitate și ajungi la ieșire.',
      how:'Mergi la poartă și apasă <span class="kbd">E</span> pentru a răspunde. Apoi continuă spre dreapta.',
      winText:'Ai recunoscut capcanele de phishing și ai ajuns la final.',
      takeaway:'Dacă un mesaj te presează, cere date sau are un link ciudat: oprește-te și verifică pe canalul oficial.',
      exitNeeds:false,
      setup(){
        resetWorld(3400); groundSegments(3400); state.needed=0;
        addFloatingPlatforms([[700,420,160,24],[1200,360,140,24],[2000,420,160,24],[2600,360,140,24]]);
        state.decor.push(makeSign(180,H-160,'Phishing: urgența falsă + link ciudat = STOP.'));
        state.gates.push(makeGate(800,H-190,{prompt:'Primești: „Contul tău va fi blocat în 10 minute. Click aici!” Ce faci?',context:'Mesaj nesolicitat cu urgență.',choices:[
          {tag:'Sigur',text:'Nu dau click. Verific separat pe site-ul/aplicația oficială.',correct:true},
          {tag:'Risc',text:'Dau click rapid să nu pierd contul.',correct:false},
          {tag:'Risc',text:'Trimit parola în răspuns.',correct:false},
          {tag:'Risc',text:'Deschid linkul „doar să văd”.',correct:false},
        ],explain:'Urgența falsă și cererea de acțiune rapidă sunt semne clasice de phishing.'}));
        state.gates.push(makeGate(1700,H-190,{prompt:'Care este un semn de phishing?',context:'Alege semnul clar.',choices:[
          {tag:'Semn',text:'Cerere neașteptată + urgență + link/atașament suspect.',correct:true},
          {tag:'Greșit',text:'Mesajul are punct la final.',correct:false},
          {tag:'Greșit',text:'A fost trimis dimineața.',correct:false},
          {tag:'Greșit',text:'Are logo, deci e mereu real.',correct:false},
        ],explain:'Atacatorii folosesc urgența și încrederea. Verifică mereu sursa.'}));
        state.gates.push(makeGate(2600,H-190,{prompt:'După ce vezi un mesaj suspect, ce faci?',context:'Protocol bun.',choices:[
          {tag:'Corect',text:'Nu interacționez, confirm pe canal oficial și raportez.',correct:true},
          {tag:'Greșit',text:'Îl forwardez tuturor.',correct:false},
          {tag:'Greșit',text:'Răspund atacatorului.',correct:false},
          {tag:'Greșit',text:'Dau click ca să testez.',correct:false},
        ],explain:'Raportarea și confirmarea pe canal oficial protejează și pe alții.'}));
        state.items.push(makeItem(1250,320,'shield','Verifică'));
        state.items.push(makeItem(2100,380,'shield','Nu te grăbi'));
        state.exit = makeExit(3220,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Phishing: nu mușca momeala!'); }
    },
    {
      id:3, title:'Nivelul 3: Quishing (Coduri QR)',
      intro:'Nu toate codurile QR sunt sigure. Unele duc la site-uri malițioase.',
      lesson:'<strong>Quishing:</strong> atac prin cod QR. Peste <strong>145M+ atacuri</strong> au fost detectate anual. Un QR fals poate duce la furt de date.',
      objective:'Colectează 5 QR-uri sigure și evită QR-urile suspecte până la ieșire.',
      how:'Sari pe platforme și colectează doar obiectele sigure.',
      winText:'Ai învățat să tratezi codurile QR cu prudență.',
      takeaway:'Înainte de a scana un QR: cine l-a pus acolo? unde duce? Dacă pare suspect, nu-l scana.',
      exitNeeds:true,
      setup(){
        resetWorld(3400); groundSegments(3400); state.needed=5;
        addFloatingPlatforms([[350,450,150,24],[620,370,150,24],[900,300,150,24],[1250,390,170,24],[1600,320,150,24],[1950,420,150,24],[2300,340,160,24],[2650,280,160,24]]);
        state.decor.push(makeSign(180,H-160,'Quishing = phishing prin cod QR. Verifică sursa!'));
        [[420,410,'qr-good','QR oficial'],[960,260,'qr-good','Afiș verificat'],[1320,350,'qr-good','Sursă sigură'],[2010,380,'qr-good','QR legit'],[2710,240,'qr-good','Verificat']].forEach(x=>state.items.push(makeItem(x[0],x[1],x[2],x[3])));
        [[760,H-104,40,34,'qr-bad','QR lipit peste altul!'],[1500,H-104,40,34,'qr-bad','„Scanează acum!”'],[2200,H-104,40,34,'qr-bad','Premiu fals!'],[2900,H-104,40,34,'qr-bad','QR necunoscut!']].forEach(x=>state.hazards.push(makeHazard(x[0],x[1],x[2],x[3],x[4],x[5])));
        state.exit = makeExit(3220,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Scanează cu mintea înainte de a scana cu telefonul'); }
    },
    {
      id:4, title:'Nivelul 4: Parole Puternice',
      intro:'Parolele slabe sunt uși de ghicit. Parolele unice te protejează.',
      lesson:'<strong>Igienă digitală:</strong> folosește parole unice, lungi și greu de ghicit. Un manager de parole te ajută.',
      objective:'Treci porțile despre parole și ajungi la ieșire.',
      how:'Răspunde la întrebările de la porți (apasă <span class="kbd">E</span>).',
      winText:'Ai învățat regulile pentru parole puternice.',
      takeaway:'Parolă bună = lungă, unică, greu de ghicit. Manager de parole + 2FA cresc siguranța.',
      exitNeeds:false,
      setup(){
        resetWorld(3300); groundSegments(3300);
        addFloatingPlatforms([[600,420,150,24],[1500,420,150,24],[2400,420,150,24]]);
        state.decor.push(makeSign(180,H-160,'Parole unice + manager de parole = scut puternic.'));
        state.gates.push(makeGate(850,H-190,{prompt:'Care parolă este cea mai puternică?',context:'Gândește-te la lungime și complexitate.',choices:[
          {tag:'Puternică',text:'V7!mN2#pL9@qR4',correct:true},
          {tag:'Slabă',text:'123456',correct:false},
          {tag:'Slabă',text:'parola',correct:false},
          {tag:'Slabă',text:'numeleMeu2008',correct:false},
        ],explain:'Parolele lungi, cu litere mari/mici, cifre și simboluri sunt mai greu de spart.'}));
        state.gates.push(makeGate(1750,H-190,{prompt:'Este OK să folosești aceeași parolă la email, jocuri și bancă?',context:'Gândește la efectul de domino.',choices:[
          {tag:'Corect',text:'Nu. Dacă una e spartă, celelalte conturi devin vulnerabile.',correct:true},
          {tag:'Greșit',text:'Da, e mai ușor de ținut minte.',correct:false},
          {tag:'Greșit',text:'Da, dacă e „destul de bună”.',correct:false},
          {tag:'Greșit',text:'Da, doar schimb parola la bancă.',correct:false},
        ],explain:'Reutilizarea parolei creează efect de domino.'}));
        state.gates.push(makeGate(2650,H-190,{prompt:'Ce combinație e cea mai bună?',context:'Alege protecția completă.',choices:[
          {tag:'Best',text:'Parolă unică + manager de parole + 2FA.',correct:true},
          {tag:'Slab',text:'O parolă scurtă, dar ușor de ținut minte.',correct:false},
          {tag:'Slab',text:'Aceeași parolă peste tot.',correct:false},
          {tag:'Slab',text:'Doar numele animalului preferat.',correct:false},
        ],explain:'Mai multe straturi de securitate reduc riscul.'}));
        state.items.push(makeItem(1200,H-120,'shield','Manager parole'));
        state.exit = makeExit(3120,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Parole unice, lungi și protejate'); }
    },
    {
      id:5, title:'Nivelul 5: Autentificare 2FA',
      intro:'Parola nu e suficientă. 2FA adaugă a doua încuietoare.',
      lesson:'<strong>2FA (autentificare în doi pași):</strong> adaugă un al doilea pas de verificare. Activeaz-o peste tot unde poți.',
      objective:'Colectează 5 token-uri 2FA și ajungi la ieșire.',
      how:'Sari și colectează token-urile aurii. Evită „parola scursă”.',
      winText:'Ai securizat conturile cu 2FA.',
      takeaway:'Activează verificarea în doi pași pe email, social media și conturi importante.',
      exitNeeds:true,
      setup(){
        resetWorld(3300); groundSegments(3300); state.needed=5;
        addFloatingPlatforms([[420,440,150,24],[700,360,150,24],[980,290,150,24],[1400,400,160,24],[1750,330,150,24],[2100,260,150,24],[2450,360,160,24],[2800,300,150,24]]);
        state.decor.push(makeSign(180,H-160,'2FA = a doua încuietoare pentru contul tău.'));
        [[480,400,'2fa','Cod 2FA'],[1040,250,'2fa','Aplicație 2FA'],[1810,290,'2fa','Cheie sigură'],[2510,320,'2fa','Passkey'],[2860,260,'2fa','Confirmare']].forEach(x=>state.items.push(makeItem(x[0],x[1],x[2],x[3])));
        [[1200,H-104,40,34,'leak','Parolă scursă!'],[2000,H-104,40,34,'leak','Fără 2FA!'],[2600,H-104,40,34,'leak','Cod împărtășit!']].forEach(x=>state.hazards.push(makeHazard(x[0],x[1],x[2],x[3],x[4],x[5])));
        state.exit = makeExit(3120,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('2FA: a doua încuietoare contează'); }
    },
    {
      id:6, title:'Nivelul 6: Actualizări Rapide',
      intro:'Patch-urile închid ușile pe care atacatorii le caută.',
      lesson:'<strong>Actualizări rapide:</strong> instalează imediat patch-urile de securitate. Sistemele neactualizate sunt ținte ușoare.',
      objective:'Colectează 5 patch-uri și evită capcana „Mai târziu”.',
      how:'Sari pe platforme, colectează patch-urile albastre.',
      winText:'Sistemul tău e la zi. Vulnerabilitățile au fost închise.',
      takeaway:'Când vezi update de securitate: instalează-l cât mai repede.',
      exitNeeds:true,
      setup(){
        resetWorld(3300); groundSegments(3300); state.needed=5;
        addFloatingPlatforms([[400,440,160,24],[750,360,160,24],[1100,290,160,24],[1500,390,160,24],[1900,320,160,24],[2300,420,160,24],[2650,340,160,24]]);
        state.decor.push(makeSign(180,H-160,'Nu amâna update-urile de securitate.'));
        [[460,400,'patch','Patch OS'],[1160,250,'patch','Update browser'],[1560,350,'patch','Fix securitate'],[1960,280,'patch','Update app'],[2710,300,'patch','Patch critic']].forEach(x=>state.items.push(makeItem(x[0],x[1],x[2],x[3])));
        [[900,H-104,50,34,'delay','Amână la infinit!'],[1750,H-104,50,34,'delay','Nu acum!'],[2450,H-104,50,34,'delay','Mai târziu!']].forEach(x=>state.hazards.push(makeHazard(x[0],x[1],x[2],x[3],x[4],x[5])));
        state.exit = makeExit(3120,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Patch-urile rapide = vulnerabilități închise'); }
    },
    {
      id:7, title:'Nivelul 7: Backup Constant',
      intro:'Dacă apare un atac sau o defecțiune, backup-ul te salvează.',
      lesson:'<strong>Backup constant:</strong> salvează datele critice offline sau criptat. O copie de rezervă te ajută să recuperezi rapid.',
      objective:'Colectează 5 fișiere importante și ajungi la seiful de backup (ieșire).',
      how:'Colectează fișierele verzi și evită ransomware-ul.',
      winText:'Ai făcut backup la datele importante.',
      takeaway:'Regula bună: copii de rezervă regulate, într-un loc sigur (offline sau criptat).',
      exitNeeds:true,
      setup(){
        resetWorld(3300); groundSegments(3300); state.needed=5;
        addFloatingPlatforms([[500,430,160,24],[850,350,160,24],[1250,280,160,24],[1650,380,160,24],[2050,310,160,24],[2450,420,160,24],[2800,340,160,24]]);
        state.decor.push(makeSign(180,H-160,'Backup-ul te salvează când ceva merge prost.'));
        [[560,390,'file','Foto'],[1310,240,'file','Temă'],[1710,340,'file','Proiect'],[2110,270,'file','Document'],[2860,300,'file','Contacte']].forEach(x=>state.items.push(makeItem(x[0],x[1],x[2],x[3])));
        [[1000,H-104,50,34,'ransom','Ransomware!'],[1900,H-104,50,34,'ransom','Virus!'],[2600,H-104,50,34,'ransom','Ștergere!']].forEach(x=>state.hazards.push(makeHazard(x[0],x[1],x[2],x[3],x[4],x[5])));
        state.exit = makeExit(3120,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Salvează datele importante înainte de atac'); }
    },
    {
      id:8, title:'Nivelul 8: Protocol de Verificare',
      intro:'Un protocol clar te ajută să nu cazi în capcane.',
      lesson:'<strong>4 pași:</strong> 1) Oprește-te. 2) Verifică domeniul. 3) Confirmă separat pe canal oficial. 4) Raportează tentativa (DNSC/IT).',
      objective:'Treci cele 4 porți ale protocolului și ajungi la ieșire.',
      how:'La fiecare poartă, apasă <span class="kbd">E</span> și alege răspunsul corect.',
      winText:'Ai aplicat protocolul complet de verificare.',
      takeaway:'Oprește-te. Verifică domeniul. Confirmă separat. Raportează.',
      exitNeeds:false,
      setup(){
        resetWorld(3600); groundSegments(3600);
        addFloatingPlatforms([[650,420,140,24],[1450,420,140,24],[2250,420,140,24],[3050,420,140,24]]);
        state.decor.push(makeSign(180,H-160,'Protocol: Oprește-te → Verifică domeniul → Confirmă separat → Raportează.'));
        state.gates.push(makeGate(700,H-190,{prompt:'Pasul 1: Primești un SMS cu „Plătește acum!” Ce faci?',context:'Protocol de verificare.',choices:[
          {tag:'Pasul 1',text:'Mă opresc și nu reacționez la urgența falsă.',correct:true},
          {tag:'Greșit',text:'Plătesc imediat.',correct:false},
          {tag:'Greșit',text:'Dau click pe link.',correct:false},
          {tag:'Greșit',text:'Trimit datele cardului.',correct:false},
        ],explain:'Primul pas este să te oprești. Urgența artificială e o tactică de manipulare.'}));
        state.gates.push(makeGate(1500,H-190,{prompt:'Pasul 2: Linkul este micros0ft-support.xyz. Ce observi?',context:'Verifică domeniul.',choices:[
          {tag:'Pasul 2',text:'Domeniul e suspect și imită un brand real.',correct:true},
          {tag:'Greșit',text:'Pare oficial, deci e sigur.',correct:false},
          {tag:'Greșit',text:'Dacă are „support” e legitim.',correct:false},
          {tag:'Greșit',text:'Contează doar designul site-ului.',correct:false},
        ],explain:'Verifică domeniul cu atenție. Greșelile subtile sunt semn de fraudă.'}));
        state.gates.push(makeGate(2300,H-190,{prompt:'Pasul 3: Ai primit un „email de la bancă”. Cum confirmi?',context:'Confirmă separat.',choices:[
          {tag:'Pasul 3',text:'Contactez banca pe canalul oficial, nu din mesaj.',correct:true},
          {tag:'Greșit',text:'Răspund la emailul primit.',correct:false},
          {tag:'Greșit',text:'Sun la numărul din SMS-ul suspect.',correct:false},
          {tag:'Greșit',text:'Dau click pe linkul din mesaj.',correct:false},
        ],explain:'Confirmarea separată pe canal oficial rupe capcana.'}));
        state.gates.push(makeGate(3100,H-190,{prompt:'Pasul 4: Ai identificat un phishing. Ce faci?',context:'Raportează.',choices:[
          {tag:'Pasul 4',text:'Raportez tentativa către IT/DNSC/persoana responsabilă.',correct:true},
          {tag:'Greșit',text:'Șterg și nu spun nimănui.',correct:false},
          {tag:'Greșit',text:'Postez parola ca avertisment.',correct:false},
          {tag:'Greșit',text:'Trimit linkul altora.',correct:false},
        ],explain:'Raportarea ajută la protejarea altor persoane.'}));
        state.exit = makeExit(3420,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('4 pași: Oprește-te • Verifică • Confirmă • Raportează'); }
    },
    {
      id:9, title:'Nivelul 9: Siguranță pe Mobil',
      intro:'Telefonul are nevoie de aceleași reguli de siguranță.',
      lesson:'<strong>Securitate mobilă:</strong> smishing-ul a crescut cu 40%. Evită Wi-Fi public fără VPN și descarcă aplicații doar din magazine oficiale.',
      objective:'Colectează 5 alegeri sigure pe mobil și ajungi la ieșire.',
      how:'Evită SMS-urile false, Wi-Fi nesigur și APK-uri dubioase.',
      winText:'Ai făcut alegeri sigure pe mobil.',
      takeaway:'Pe mobil: nu da click pe SMS-uri suspecte, evită Wi-Fi public fără VPN, instalează doar din magazine oficiale.',
      exitNeeds:true,
      setup(){
        resetWorld(3400); groundSegments(3400); state.needed=5;
        addFloatingPlatforms([[450,430,150,24],[800,350,150,24],[1150,280,150,24],[1550,390,160,24],[1950,320,160,24],[2350,420,160,24],[2750,340,160,24]]);
        state.decor.push(makeSign(180,H-160,'Smishing + Wi-Fi nesigur = risc. Alege varianta sigură.'));
        [[510,390,'safe','App oficială'],[1210,240,'safe','VPN activ'],[1610,350,'safe','Blochează spam'],[2010,280,'safe','Ignor SMS fals'],[2810,300,'safe','Update telefon']].forEach(x=>state.items.push(makeItem(x[0],x[1],x[2],x[3])));
        [[950,H-104,50,34,'mobilebad','SMS „premiu”!'],[1800,H-104,50,34,'mobilebad','Wi-Fi public liber!'],[2550,H-104,50,34,'mobilebad','APK necunoscut!']].forEach(x=>state.hazards.push(makeHazard(x[0],x[1],x[2],x[3],x[4],x[5])));
        state.exit = makeExit(3220,H-160);
      },
      update(dt){ updateCommon(dt); },
      draw(){ drawWorld('Telefonul tău merită aceleași scuturi'); }
    },
  ];

  // Add boss level
  LEVELS.push({
    id:10, title:'Nivelul 10: Robotul Phisher (Boss Final)',
    intro:'Ultima provocare: un robot malefic aruncă cârlige de phishing cu scrisori-capcană.',
    lesson:'<strong>Boss:</strong> Robotul Phisher aruncă <strong>cârlige de pescuit</strong> cu plicuri-capcană (phishing). Evită cârligele, adună energia verde și lovește-l cu scuturi (<span class="kbd">Space</span> sau click).',
    objective:'Învinge Robotul Phisher (10 lovituri) fără să muști momeala.',
    how:'Mișcare: <span class="kbd">A</span>/<span class="kbd">D</span>. Săritură: <span class="kbd">W</span>/<span class="kbd">↑</span>/<span class="kbd">Space</span>. Atacă cu <span class="kbd">Space</span> sau click când ai energie. Colectează ⚡ pentru energie.',
    winText:'Ai învins Robotul Phisher! Ai respins cârligele de phishing.',
    takeaway:'Phishingul arată ca o momeală. Dacă nu muști cârligul și verifici mesajul, câștigi.',
    exitNeeds:false,
    setup(){
      resetWorld(2200); groundSegments(2200); state.needed=10; state.collected=0; state.ammo=3;
      // arena platforms
      addFloatingPlatforms([[250,440,180,22],[650,380,160,22],[1000,320,160,22],[1350,380,160,22],[1700,440,180,22],[900,470,140,22]]);
      // walls (invisible bounds by world edges)
      state.boss = {x:1500,y:160,w:180,h:140,hp:10,maxHp:10,dir:-1,speed:130,throwTimer:1.2,hitFlash:0};
      state.exit = null; // no exit, win by defeating boss
      state.decor.push(makeSign(180,H-160,'Evită cârligele cu scrisori! Colectează ⚡ și atacă cu Space/click.'));
      showMessage('Boss: Robotul Phisher! Evită cârligele cu plicuri-capcană.', 2600);
    },
    update(dt){
      // player physics
      applyPhysics(dt);
      // keep in arena
      state.player.x = clamp(state.player.x, 20, state.worldW-60);

      const b = state.boss;
      if(!b) return;
      b.x += b.dir * b.speed * dt;
      if (b.x < 220) { b.x=220; b.dir=1; }
      if (b.x > state.worldW-220) { b.x=state.worldW-220; b.dir=-1; }
      b.hitFlash = Math.max(0, b.hitFlash-dt);
      b.throwTimer -= dt;
      const rage = 1 + (1 - b.hp/b.maxHp)*0.8;
      if (b.throwTimer <= 0){
        b.throwTimer = rand(0.7,1.2)/rage;
        throwHook(b.x + rand(-40,40), b.y + 55);
        if (Math.random() < 0.35) throwHook(b.x + rand(-100,100), b.y + 55);
      }

      // spawn energy
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0){
        state.spawnTimer = rand(1.6,2.6);
        state.items.push(makeItem(rand(120, state.worldW-120), rand(260, 420), 'energy', 'energie'));
        if (state.items.length > 6) state.items.shift();
      }

      // collect energy
      for(const it of state.items){
        if(it.dead) continue;
        it.bob += dt*3;
        if(rectsOverlap(playerRect(), {x:it.x,y:it.y+Math.sin(it.bob)*4,w:it.w,h:it.h})){
          it.dead=true;
          if(it.kind==='energy'){ state.ammo = Math.min(6, state.ammo+2); heal(4); addScore(40); spawnParticles(it.x+17,it.y+17,'#4ade80',10); floatText(it.x,it.y,'+Energie','#4ade80'); }
        }
      }

      // shoot with space (edge-triggered)
      if ((key(' ') || mouseJustPressed()) && state.ammo > 0 && !state.player._shotLock){
        state.player._shotLock = true;
        fireShield();
      }
      if (!key(' ') && !state.mouse.down) state.player._shotLock = false;

      // update shots
      for(const s of state.shots){ s.x += s.vx*dt; s.y += s.vy*dt; s.life -= dt; }
      state.shots = state.shots.filter(s=>s.life>0 && !s.dead);
      for(const s of state.shots){
        if (s.x > b.x-b.w/2 && s.x < b.x+b.w/2 && s.y > b.y-b.h/2 && s.y < b.y+b.h/2){
          s.dead=true; b.hp--; b.hitFlash=0.15; state.collected = b.maxHp-b.hp;
          addScore(180); spawnParticles(s.x,s.y,'#7dd3fc',16,3,4); floatText(b.x,b.y-20,'Lovitură!','#7dd3fc');
          showMessage(pick(['Ai respins un atac de phishing!','Bun! Verificarea te protejează.','Nu mușca momeala!','Scutul digital funcționează!']), 900);
          if (b.hp <= 0){ winLevel(); return; }
        }
      }

      // hooks
      for(const h of state.hooks){
        h.vy += h.gravity*dt;
        h.x += h.vx*dt;
        h.y += h.vy*dt;
        h.swing += dt*2.5;
        const dx = (state.player.x+20) - h.x;
        h.vx += clamp(dx*0.02, -18, 18) * dt * 60;
        h.vx *= 0.995;
      }
      state.hooks = state.hooks.filter(h=>h.y < H+140 && h.x>-200 && h.x<state.worldW+200 && !h.dead);
      for(const h of state.hooks){
        if (dist(h.x,h.y,state.player.x+state.player.w/2,state.player.y+state.player.h/2) < 34){
          h.dead=true;
          damage(16);
          spawnParticles(h.x,h.y,'#fb7185',16,3,4);
          floatText(state.player.x,state.player.y-10,'Phishing!','#fb7185');
          showMessage('Ai fost prins de cârlig! ' + pick(['Nu da click pe linkuri suspecte.','Verifică expeditorul.','Urgența falsă e o capcană.','Confirmă pe canal oficial.']), 1500);
        }
      }
      // keep camera on player but allow boss visibility
      // (applyPhysics already set camera)
    },
    draw(){
      drawWorld('Boss Final: evită cârligele de phishing și lovește cu Space/click!');
      ctx.save();
      ctx.translate(-Math.round(state.camX), 0);
      drawHooks();
      drawBoss();
      ctx.restore();
      drawBossHud();
    }
  });

  function mouseJustPressed(){ return state.mouse._pressed; }
  function fireShield(){
    if (state.ammo <= 0) return;
    state.ammo--;
    const p = state.player;
    const b = state.boss;
    let dir = p.face || 1;
    if (b) dir = (b.x > p.x) ? 1 : -1;
    state.shots.push({x:p.x+p.w/2, y:p.y+10, vx:dir*520, vy:-60, r:10, life:2.2});
    spawnParticles(p.x+p.w/2,p.y+10,'#60a5fa',6);
  }

  function throwHook(x,y){
    const msgs = ['URGENT: Cont blocat!','Ai câștigat un premiu!','Click aici ACUM!','Verifică parola ta!','Factură neplătită!','Pachet reținut!','Confirmă datele!','Ofertă 1 minut!'];
    state.hooks.push({x,y,vx:rand(-80,80),vy:rand(-40,40),gravity:260,r:18,swing:rand(0,Math.PI*2),dead:false,text:pick(msgs)});
  }

  // ---------- DRAWING ----------
  function roundRect(x,y,w,h,r,fill,stroke){
    ctx.beginPath();
    ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath(); if(fill) ctx.fill(); if(stroke) ctx.stroke();
  }

  function drawBackground(){
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#0a2340'); g.addColorStop(0.5,'#081a2d'); g.addColorStop(1,'#050f19');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);

    // parallax stars
    for(const s of state.stars){
      const px = ((s.x - state.camX*0.1) % (W+40) + (W+40)) % (W+40) - 20;
      ctx.globalAlpha = 0.25 + (Math.sin(state.time*1.5 + s.x)*0.15+0.15);
      ctx.fillStyle = '#d9f4ff'; ctx.beginPath(); ctx.arc(px,s.y,s.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // far mountains
    ctx.fillStyle = '#0d2238';
    for(let i=-1;i<12;i++){
      const x = i*220 - ((state.camX*0.2) % 220);
      ctx.beginPath(); ctx.moveTo(x,H-120); ctx.lineTo(x+60,H-250-(i%3)*35); ctx.lineTo(x+140,H-170); ctx.lineTo(x+220,H-260-((i+1)%3)*20); ctx.lineTo(x+260,H-120); ctx.closePath(); ctx.fill();
    }
    // mid buildings
    for(let i=-1;i<16;i++){
      const x = i*140 - ((state.camX*0.45) % 140);
      const bh = 70 + (i%4)*40;
      ctx.fillStyle = i%2===0 ? '#102a42' : '#132f49';
      ctx.fillRect(x, H-120-bh, 90, bh);
      ctx.fillStyle = 'rgba(255,233,150,0.16)';
      for(let wy=H-120-bh+12; wy<H-130; wy+=18){ for(let wx=x+10; wx<x+80; wx+=16){ if(((wx+wy+i*7)%5)!==0) ctx.fillRect(wx,wy,6,8);} }
    }

    // ground glow grid
    const gridOffset = ((state.camX*0.8) % 60);
    ctx.strokeStyle = 'rgba(45,212,191,0.08)'; ctx.lineWidth=1;
    for(let x=-60-gridOffset; x<W+60; x+=60){ ctx.beginPath(); ctx.moveTo(x,H-120); ctx.lineTo(x-40,H); ctx.stroke(); }
    for(let y=H-120; y<=H; y+=20){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  }

  function drawWorld(subtitle){
    drawBackground();
    ctx.save();
    ctx.translate(-Math.round(state.camX), 0);

    // decor signs
    for(const s of state.decor){
      ctx.save();
      ctx.fillStyle='rgba(11,31,51,0.88)'; ctx.strokeStyle='rgba(96,165,250,0.45)'; ctx.lineWidth=1.5;
      roundRect(s.x-10, s.y-10, 320, 44, 10, true, true);
      ctx.fillStyle='#dff3ff'; ctx.font='14px Segoe UI'; ctx.textAlign='left'; ctx.textBaseline='middle';
      ctx.fillText(s.text, s.x+6, s.y+12);
      // pole
      ctx.strokeStyle='#7aa7c7'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(s.x+10,s.y+34); ctx.lineTo(s.x+10,H-70); ctx.stroke();
      ctx.restore();
    }

    // platforms
    for(const pl of state.platforms){
      if (pl.y > H+200) continue;
      if (pl.type === 'ground'){
        const gg = ctx.createLinearGradient(0,pl.y,0,pl.y+pl.h);
        gg.addColorStop(0,'#1a3f5a'); gg.addColorStop(1,'#091723');
        ctx.fillStyle=gg; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.fillStyle='#2dd4bf'; ctx.fillRect(pl.x, pl.y, pl.w, 4);
        // top texture
        ctx.strokeStyle='rgba(96,165,250,0.15)';
        for(let x=pl.x; x<pl.x+pl.w; x+=40){ ctx.beginPath(); ctx.moveTo(x,pl.y+4); ctx.lineTo(x-20,pl.y+pl.h); ctx.stroke(); }
      } else {
        const gg = ctx.createLinearGradient(0,pl.y,0,pl.y+pl.h);
        gg.addColorStop(0,'#24506f'); gg.addColorStop(1,'#14344d');
        ctx.fillStyle=gg; roundRect(pl.x, pl.y, pl.w, pl.h, 8, true, false);
        ctx.strokeStyle='rgba(125,211,252,0.35)'; ctx.stroke();
        ctx.fillStyle='rgba(45,212,191,0.7)'; ctx.fillRect(pl.x+8, pl.y, pl.w-16, 3);
      }
    }

    // exit
    if (state.exit){
      const e = state.exit;
      ctx.save();
      ctx.fillStyle='#123a2a'; ctx.strokeStyle='#4ade80'; ctx.lineWidth=2;
      roundRect(e.x, e.y, e.w, e.h, 10, true, true);
      ctx.fillStyle='#0a1f17'; roundRect(e.x+10,e.y+18,e.w-20,e.h-18,6,true,false);
      ctx.fillStyle='#7ff0b0'; ctx.font='bold 12px Segoe UI'; ctx.textAlign='center';
      ctx.fillText('EXIT', e.x+e.w/2, e.y+14);
      ctx.font='22px Segoe UI'; ctx.fillText('🚪', e.x+e.w/2, e.y+52);
      ctx.restore();
    }

    // gates
    for(const g of state.gates){
      ctx.save();
      const open = g.opened;
      ctx.fillStyle = open ? 'rgba(20,70,50,0.5)' : 'rgba(40,25,60,0.75)';
      ctx.strokeStyle = open ? '#4ade80' : '#a78bfa';
      ctx.lineWidth=2;
      roundRect(g.x, g.y, g.w, g.h, 10, true, true);
      ctx.fillStyle = open ? '#86efac' : '#ddd6fe';
      ctx.font='bold 11px Segoe UI'; ctx.textAlign='center';
      ctx.fillText(open?'OK':'QUIZ', g.x+g.w/2, g.y+18);
      ctx.font='26px Segoe UI';
      ctx.fillText(open?'✅':'🔐', g.x+g.w/2, g.y+58);
      if(!open){
        ctx.fillStyle='#e9ddff'; ctx.font='10px Segoe UI';
        ctx.fillText('Apasă E', g.x+g.w/2, g.y+g.h-10);
      }
      // barrier beam
      if(!open){
        ctx.strokeStyle='rgba(167,139,250,0.7)'; ctx.lineWidth=4;
        ctx.beginPath(); ctx.moveTo(g.x+g.w/2,g.y-10); ctx.lineTo(g.x+g.w/2,g.y+g.h+10); ctx.stroke();
        ctx.strokeStyle='rgba(167,139,250,0.25)'; ctx.lineWidth=12;
        ctx.beginPath(); ctx.moveTo(g.x+g.w/2,g.y-10); ctx.lineTo(g.x+g.w/2,g.y+g.h+10); ctx.stroke();
      }
      ctx.restore();
    }

    // hazards
    for(const hz of state.hazards){
      if(hz.dead) continue;
      const r = hazardRect(hz);
      ctx.save();
      if (hz.kind === 'trap' || hz.kind==='qr-bad' || hz.kind==='leak' || hz.kind==='delay' || hz.kind==='ransom' || hz.kind==='mobilebad'){
        ctx.fillStyle='rgba(70,20,30,0.85)'; ctx.strokeStyle='#fb7185'; ctx.lineWidth=2;
        roundRect(r.x,r.y,r.w,r.h,8,true,true);
        ctx.font='20px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
        const icon = hz.kind==='qr-bad'?'🔳': hz.kind==='leak'?'💥': hz.kind==='delay'?'⏰': hz.kind==='ransom'?'☠️': hz.kind==='mobilebad'?'📵':'⚠️';
        ctx.fillText(icon, r.x+r.w/2, r.y+r.h/2-2);
        ctx.fillStyle='#ffd7de'; ctx.font='bold 10px Segoe UI';
        ctx.fillText(hz.label.slice(0,14), r.x+r.w/2, r.y-8);
      } else {
        ctx.fillStyle='#fb7185'; ctx.fillRect(r.x,r.y,r.w,r.h);
      }
      ctx.restore();
    }

    // items
    for(const it of state.items){
      if(it.dead) continue;
      const bob = Math.sin(it.bob)*4;
      const x=it.x, y=it.y+bob, r=18;
      ctx.save();
      let bg='#17324a', border='#7fb7e8', icon='?';
      if(it.kind==='shield'){ bg='#123a2c'; border='#4ade80'; icon='🛡️'; }
      if(it.kind==='qr-good'){ bg='#12324a'; border='#60a5fa'; icon='🔳'; }
      if(it.kind==='2fa'){ bg='#3a3012'; border='#fbbf24'; icon='🔑'; }
      if(it.kind==='patch'){ bg='#122f4a'; border='#60a5fa'; icon='🩹'; }
      if(it.kind==='file'){ bg='#13362a'; border='#4ade80'; icon='📄'; }
      if(it.kind==='safe'){ bg='#13362a'; border='#4ade80'; icon='📱'; }
      if(it.kind==='energy'){ bg='#163d2f'; border='#4ade80'; icon='⚡'; }
      if(it.kind==='checkpoint'){ bg='#1f2f45'; border='#93c5fd'; icon='🏁'; }
      ctx.shadowColor=border; ctx.shadowBlur=12;
      ctx.fillStyle=bg; ctx.strokeStyle=border; ctx.lineWidth=2;
      roundRect(x,y,34,34,8,true,true);
      ctx.shadowBlur=0;
      ctx.font='18px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(icon, x+17, y+16);
      ctx.fillStyle='#eaf6ff'; ctx.font='bold 10px Segoe UI';
      ctx.fillText((it.label||'').slice(0,14), x+17, y+46);
      ctx.restore();
    }

    // shots
    for(const s of state.shots){
      ctx.save();
      ctx.shadowColor='#7dd3fc'; ctx.shadowBlur=14;
      ctx.fillStyle='#7dd3fc'; ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2); ctx.fill();
      ctx.shadowBlur=0; ctx.strokeStyle='#d9f4ff'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(s.x,s.y,s.r+4,0,Math.PI*2); ctx.stroke();
      ctx.restore();
    }

    // player
    drawPlayer();

    ctx.restore(); // camera

    // HUD subtitle / objective
    ctx.save();
    ctx.fillStyle='rgba(180,225,255,0.9)'; ctx.font='16px Segoe UI'; ctx.textAlign='center';
    ctx.fillText(subtitle, W/2, 44);
    // progress
    if (state.level && state.level.exitNeeds) {
      ctx.fillStyle='rgba(11,31,51,0.85)'; roundRect(W/2-140, H-52, 280, 38, 10, true, false);
      ctx.strokeStyle='rgba(110,231,215,0.4)'; ctx.stroke();
      ctx.fillStyle='#e9f7ff'; ctx.font='bold 16px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(`Colectate: ${state.collected} / ${state.needed}`, W/2, H-33);
    } else if (state.boss) {
      ctx.fillStyle='rgba(11,31,51,0.85)'; roundRect(W/2-160, H-52, 320, 38, 10, true, false);
      ctx.strokeStyle='rgba(110,231,215,0.4)'; ctx.stroke();
      ctx.fillStyle='#e9f7ff'; ctx.font='bold 15px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(`Lovituri boss: ${state.collected}/${state.needed}  •  Energie: ${state.ammo}`, W/2, H-33);
    } else {
      ctx.fillStyle='rgba(11,31,51,0.85)'; roundRect(W/2-170, H-52, 340, 38, 10, true, false);
      ctx.strokeStyle='rgba(110,231,215,0.4)'; ctx.stroke();
      ctx.fillStyle='#e9f7ff'; ctx.font='bold 15px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText('Mergi spre ușa EXIT →', W/2, H-33);
    }
    ctx.restore();

    drawParticlesAndFloaters();
  }

  function drawPlayer(){
    const p = state.player;
    ctx.save();
    if (state.invuln > 0 && Math.floor(state.time*20)%2===0) ctx.globalAlpha = 0.45;
    // shadow
    ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(p.x+p.w/2, p.y+p.h+4, 24, 7, 0,0,Math.PI*2); ctx.fill();
    // body
    ctx.shadowColor='#2dd4bf'; ctx.shadowBlur=14;
    ctx.fillStyle='#163a52'; ctx.strokeStyle='#67e8d8'; ctx.lineWidth=2;
    roundRect(p.x, p.y+6, p.w, p.h-6, 10, true, true);
    ctx.shadowBlur=0;
    // head
    ctx.fillStyle='#1a4460'; ctx.strokeStyle='#7ee6d8'; ctx.lineWidth=2;
    roundRect(p.x+4, p.y, p.w-8, 26, 8, true, true);
    // eyes
    ctx.fillStyle='#7ef2d8';
    const ex = p.face >= 0 ? 4 : -2;
    ctx.fillRect(p.x+12+ex, p.y+9, 5, 5);
    ctx.fillRect(p.x+24+ex, p.y+9, 5, 5);
    // backpack/shield emblem
    ctx.fillStyle='#2dd4bf'; ctx.font='bold 14px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('🛡', p.x+p.w/2, p.y+36);
    // legs
    ctx.strokeStyle='#8cc7f0'; ctx.lineWidth=3;
    const step = Math.sin(state.time*10*(Math.abs(p.vx)>10?1:0))*4;
    ctx.beginPath(); ctx.moveTo(p.x+12,p.y+p.h); ctx.lineTo(p.x+10-step,p.y+p.h+8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x+28,p.y+p.h); ctx.lineTo(p.x+30+step,p.y+p.h+8); ctx.stroke();
    // name
    ctx.fillStyle='#dff7ff'; ctx.font='bold 10px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('TU', p.x+p.w/2, p.y-8);
    ctx.restore();
  }

  function drawHooks(){
    for(const h of state.hooks){
      ctx.save();
      // line
      ctx.strokeStyle='#b7d7ea'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(h.x, h.y-90); ctx.quadraticCurveTo(h.x + Math.sin(h.swing)*12, h.y-45, h.x, h.y-18); ctx.stroke();
      // hook metal
      ctx.strokeStyle='#d6e6f2'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(h.x, h.y-6, 10, Math.PI*0.1, Math.PI*1.2); ctx.lineTo(h.x-8, h.y-18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(h.x+9, h.y-4); ctx.lineTo(h.x+14, h.y-10); ctx.lineTo(h.x+13, h.y+1); ctx.stroke();
      // letter/envelope
      ctx.shadowColor='#fb7185'; ctx.shadowBlur=12;
      ctx.fillStyle='#fff3d6'; ctx.strokeStyle='#fb7185'; ctx.lineWidth=2;
      roundRect(h.x-22, h.y+2, 44, 30, 4, true, true);
      ctx.shadowBlur=0;
      ctx.beginPath(); ctx.moveTo(h.x-22, h.y+2); ctx.lineTo(h.x, h.y+20); ctx.lineTo(h.x+22, h.y+2);
      ctx.strokeStyle='#e89a4a'; ctx.lineWidth=1.5; ctx.stroke();
      ctx.fillStyle='#b91c1c'; ctx.font='bold 7px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
      const t = h.text; ctx.fillText(t.length>16 ? t.slice(0,16) : t, h.x, h.y+23);
      if (t.length>16) ctx.fillText(t.slice(16,32), h.x, h.y+30);
      // exclamation badge
      ctx.fillStyle='#ef4444'; ctx.beginPath(); ctx.arc(h.x+20, h.y+2, 8, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle='#fff'; ctx.font='bold 11px Segoe UI'; ctx.fillText('!', h.x+20, h.y+3);
      ctx.restore();
    }
  }

  function drawBoss(){
    const b = state.boss; if(!b) return;
    ctx.save();
    const flash = b.hitFlash > 0;
    ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(b.x, b.y+90, 90, 16, 0,0,Math.PI*2); ctx.fill();
    ctx.shadowColor = flash ? '#fff' : '#fb7185'; ctx.shadowBlur = flash ? 30 : 18;
    ctx.fillStyle = flash ? '#7a2a3a' : '#3a1a2a'; ctx.strokeStyle = flash ? '#fecaca' : '#fb7185'; ctx.lineWidth=3;
    roundRect(b.x-90, b.y-70, 180, 130, 18, true, true);
    ctx.shadowBlur=0;
    // panel
    ctx.fillStyle='#1a0f18'; ctx.strokeStyle='#fda4af'; ctx.lineWidth=1.5; roundRect(b.x-55,b.y-10,110,50,8,true,true);
    ctx.fillStyle='#ffb4c0'; ctx.font='bold 14px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('ROBOT PHISHER', b.x, b.y+8);
    ctx.fillStyle='#fb7185'; ctx.font='11px Segoe UI'; ctx.fillText('⚠ MALWARE / PHISHING ⚠', b.x, b.y+28);
    // head
    ctx.fillStyle='#23111b'; ctx.strokeStyle='#fb7185'; ctx.lineWidth=2; roundRect(b.x-55,b.y-58,110,44,10,true,true);
    ctx.fillStyle= flash ? '#fff' : '#ff6b81'; ctx.shadowColor='#ff6b81'; ctx.shadowBlur=12;
    ctx.fillRect(b.x-32,b.y-44,20,10); ctx.fillRect(b.x+12,b.y-44,20,10); ctx.shadowBlur=0;
    ctx.strokeStyle='#ff8fa0'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(b.x-36,b.y-52); ctx.lineTo(b.x-10,b.y-46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+36,b.y-52); ctx.lineTo(b.x+10,b.y-46); ctx.stroke();
    // antenna
    ctx.strokeStyle='#fda4af'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(b.x,b.y-70); ctx.lineTo(b.x,b.y-92); ctx.stroke();
    ctx.fillStyle='#fb7185'; ctx.beginPath(); ctx.arc(b.x,b.y-95,5,0,Math.PI*2); ctx.fill();
    // arms + rods
    ctx.strokeStyle='#d9a0ad'; ctx.lineWidth=8; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(b.x-90,b.y-10); ctx.lineTo(b.x-130,b.y+25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+90,b.y-10); ctx.lineTo(b.x+130,b.y+25); ctx.stroke();
    ctx.lineWidth=3; ctx.strokeStyle='#cbd5e1';
    ctx.beginPath(); ctx.moveTo(b.x-130,b.y+20); ctx.lineTo(b.x-160,b.y-60); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+130,b.y+20); ctx.lineTo(b.x+160,b.y-60); ctx.stroke();
    ctx.strokeStyle='rgba(220,235,245,0.7)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(b.x-160,b.y-60); ctx.quadraticCurveTo(b.x-120,b.y-20,b.x-40,b.y+60); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+160,b.y-60); ctx.quadraticCurveTo(b.x+120,b.y-20,b.x+40,b.y+60); ctx.stroke();
    ctx.fillStyle='#ffd7de'; ctx.font='bold 12px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('Trimite cârlige de phishing!', b.x, b.y-112);
    ctx.restore();
  }

  function drawBossHud(){
    const b = state.boss; if(!b) return;
    ctx.save();
    const barW = 360, barH = 18, x = W/2-barW/2, y = 58;
    ctx.fillStyle='rgba(20,10,16,0.8)'; roundRect(x-4,y-4,barW+8,barH+8,10,true,false);
    ctx.fillStyle='#3a121a'; roundRect(x,y,barW,barH,8,true,false);
    const pct = clamp(b.hp/b.maxHp,0,1);
    ctx.fillStyle = pct>0.5 ? '#fb7185' : pct>0.25 ? '#f97316' : '#ef4444';
    roundRect(x,y,barW*pct,barH,8,true,false);
    ctx.strokeStyle='#fecaca88'; roundRect(x,y,barW,barH,8,false,true);
    ctx.fillStyle='#fff'; ctx.font='bold 12px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(`Robot Phisher HP: ${b.hp}/${b.maxHp}`, W/2, y+barH/2);
    ctx.restore();
  }

  function drawParticlesAndFloaters(){
    for(const p of state.particles){
      ctx.globalAlpha = clamp(p.life/p.max,0,1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - state.camX, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for(const f of state.floatingTexts){
      ctx.globalAlpha = clamp(f.life,0,1);
      ctx.fillStyle = f.color;
      ctx.font='bold 16px Segoe UI'; ctx.textAlign='center';
      ctx.fillText(f.text, f.x - state.camX, f.y);
    }
    ctx.globalAlpha = 1;
  }


  // ---------- INPUT ----------
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    state.keys[k] = true;
    if (['arrowleft','arrowright','arrowup','arrowdown',' ','w','a','s','d','e','enter'].includes(k) || k==='spacebar') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { state.keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    state.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    state.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  canvas.addEventListener('mousedown', () => {
    state.mouse.down = true;
    state.mouse._pressed = true;
    // boss shoot on click
    if (state.screen === 'playing' && state.level && state.level.id === 10 && state.ammo > 0 && state.boss && state.boss.hp > 0) {
      fireShield();
    }
  });
  window.addEventListener('mouseup', () => { state.mouse.down = false; });

  // ---------- LOOP ----------
  let last = 0;
  function loop(ts){
    const dt = Math.min(0.033, (ts-last)/1000 || 0.016);
    last = ts; state.time += dt;

    if (state.messageTimer > 0){ state.messageTimer -= dt*1000; if (state.messageTimer <= 0) hideMessage(); }
    if (state.invuln > 0) state.invuln -= dt;

    // update particles/floaters
    for(const p of state.particles){ p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.life -= dt; }
    state.particles = state.particles.filter(p=>p.life>0);
    for(const f of state.floatingTexts){ f.y += f.vy*dt; f.life -= dt; }
    state.floatingTexts = state.floatingTexts.filter(f=>f.life>0);

    ctx.clearRect(0,0,W,H);
    if (state.screen === 'playing' && state.level && state.level.update){
      // boss: adjust jump key so space is mainly attack; allow W/Up for jump
      if (state.level.id === 10) {
        // temporarily reinterpret jump for boss: only W/ArrowUp
        const spaceWas = state.keys[' '];
        // applyPhysics will see space as jump; we'll patch via flag
        state._bossMode = true;
      } else {
        state._bossMode = false;
      }
      state.level.update(dt);
    } else {
      drawBackground();
      ctx.save();
      ctx.fillStyle='rgba(160,220,255,0.75)'; ctx.font='18px Segoe UI'; ctx.textAlign='center';
      ctx.fillText('Cyber Shield: 2D Side-Scroller educațional', W/2, 52);
      ctx.restore();
      drawParticlesAndFloaters();
    }

    state.mouse._pressed = false;
    requestAnimationFrame(loop);
  }

  // ---------- INIT ----------
  function initCanvasDecor(){
    state.stars = Array.from({length:90},()=>({x:rand(0,W),y:rand(0,H-140),r:rand(0.6,2.2),s:rand(10,35),a:rand(0.2,0.9)}));
  }
  initCanvasDecor();
  setupDOMParallax();
  syncHud();
  startMenu();
  requestAnimationFrame(loop);

})();
