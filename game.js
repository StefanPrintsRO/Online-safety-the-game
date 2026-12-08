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
    mouse: {x:W/2,y:H/2,down:false,clicked:false},
    time: 0,
    level: null,
    particles: [],
    floatingTexts: [],
    messageTimer: 0,
    player: {x:W/2,y:H-95,w:46,h:46,speed:340},
    items: [],
    hazards: [],
    hooks: [],
    shots: [],
    platforms: [],
    spawnTimer: 0,
    levelTimer: 0,
    collected: 0,
    needed: 0,
    boss: null,
    quiz: null,
    questionQueue: [],
    currentQuestion: null,
    answered: 0,
    correct: 0,
    lockInput: false,
    invuln: 0,
    stars: [],
    clouds: [],
    bgOffset: 0,
    pendingTimeouts: [],
    ammo: 0,
    shieldPulse: 0,
  };

  // ---------- DOM PARALLAX (parallax.js) ----------
  function setupDOMParallax() {
    // stars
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
    // buildings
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
        scalarX: 8,
        scalarY: 5,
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

  function resetPlayer(){ state.player.x=W/2; state.player.y=H-95; state.player.w=46; state.player.h=46; state.invuln=0; state.ammo=0; state.shieldPulse=0; }
  function showMessage(text, ms=2200){ msgEl.textContent=text; msgEl.classList.add('show'); state.messageTimer=ms; }
  function hideMessage(){ msgEl.classList.remove('show'); }
  function addScore(n){ state.score=Math.max(0,state.score+n); syncHud(); }
  function damage(n){ if(state.invuln>0 || state.screen!=='playing') return; state.health=clamp(state.health-n,0,state.maxHealth); state.invuln=0.9; syncHud(); if(state.health<=0) gameOver(); }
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
  function clearPending(){ state.pendingTimeouts.forEach(clearTimeout); state.pendingTimeouts=[]; }
  function later(fn,ms){ const id=setTimeout(fn,ms); state.pendingTimeouts.push(id); return id; }
  function rectHit(a,b){ return Math.abs(a.x-b.x) < (a.w/2+b.w/2) && Math.abs(a.y-b.y) < (a.h/2+b.h/2); }
  function circleHitRect(circle, rect){
    const cx = clamp(circle.x, rect.x-rect.w/2, rect.x+rect.w/2);
    const cy = clamp(circle.y, rect.y-rect.h/2, rect.y+rect.h/2);
    const dx = circle.x-cx, dy=circle.y-cy;
    return dx*dx+dy*dy < (circle.r*circle.r);
  }

  function setScreen(name){ state.screen=name; syncLevelPills(); }
  function showOverlay(html){ overlay.innerHTML = html; overlay.style.display='flex'; }
  function hideOverlay(){ overlay.innerHTML=''; overlay.style.display='none'; }

  // ---------- SCREENS ----------
  function startMenu(){
    clearPending();
    setScreen('menu');
    hud.style.display='none';
    hideMessage();
    showOverlay(`
      <div class="card">
        <div class="title-badge">Joc educațional pentru desktop • 10 nivele • cu parallax</div>
        <div class="eyebrow">Siguranță Online în Era Digitală</div>
        <h1>Cyber Shield: Misiunea Siguranței Online</h1>
        <p>Învață să te protejezi în lumea digitală printr-o aventură cu 10 nivele. La final te așteaptă un <strong>Robot Phisher</strong> care aruncă <strong>cârlige de phishing</strong> cu scrisori-capcană. Tu trebuie să le eviți și să îl învingi cu scuturi de securitate!</p>
        <div class="stats">
          <div class="stat"><div class="v">10</div><div class="k">niveluri educaționale</div></div>
          <div class="stat"><div class="v">62%</div><div class="k">din breșe implică eroarea umană</div></div>
          <div class="stat"><div class="v">4 pași</div><div class="k">pentru verificarea linkurilor</div></div>
        </div>
        <div class="lesson">
          <strong>Ce vei învăța:</strong> phishing, coduri QR false (quishing), parole puternice, 2FA, actualizări, backup, verificarea linkurilor suspecte și siguranța pe mobil.
          <div style="margin-top:8px">
            <span class="pill">Verizon DBIR 2026</span><span class="pill">APWG</span><span class="pill">IBM Security</span><span class="pill">DNSC România</span>
          </div>
        </div>
        <p class="small">Controale: <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span> pentru mișcare, <span class="kbd">Space</span> pentru acțiune/scut, mouse pentru alegeri.</p>
        <div class="btnrow">
          <button class="primary" id="btnStart">Start joc</button>
          <button class="secondary" id="btnHow">Cum se joacă</button>
        </div>
        <div class="footer-note">Bazat pe ghidul „Siguranța Online în Era Digitală". Fundal cu efect parallax (parallax.js).</div>
      </div>
    `);
    document.getElementById('btnStart').onclick = () => startLevel(0, true);
    document.getElementById('btnHow').onclick = showHow;
  }

  function showHow(){
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Instrucțiuni</div>
        <h2>Cum se joacă</h2>
        <div class="two-col">
          <div>
            <p>Parcurgi 10 niveluri. Fiecare nivel are o lecție scurtă și un obiectiv. Greșelile scad „viața digitală". Alegerile corecte îți dau puncte.</p>
            <ul class="list">
              <li><strong>Mișcare:</strong> <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span></li>
              <li><strong>Sus/Jos (unele niveluri):</strong> <span class="kbd">W</span>/<span class="kbd">S</span> sau <span class="kbd">↑</span>/<span class="kbd">↓</span></li>
              <li><strong>Acțiune / scut:</strong> <span class="kbd">Space</span> sau click</li>
              <li><strong>Alege răspunsuri:</strong> click pe opțiuni</li>
            </ul>
          </div>
          <div class="mini-card">
            <div class="eyebrow">Boss final</div>
            <p class="small">Robotul Phisher aruncă <strong>cârlige de pescuit</strong> cu plicuri de phishing. Evită cârligele, adună energie de securitate și apasă <span class="kbd">Space</span> ca să lansezi scuturi.</p>
            <p class="small" style="color:#ffd6a6">Dacă te prinde un cârlig, pierzi viață digitală — exact cum un click pe phishing te poate păcăli.</p>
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
    state.spawnTimer=0; state.levelTimer=0; state.collected=0; state.needed=0; state.boss=null; state.quiz=null;
    state.questionQueue=[]; state.currentQuestion=null; state.answered=0; state.correct=0; state.lockInput=false;
    resetPlayer();
    syncHud();
    hud.style.display='flex';
    showLevelIntro();
  }

  function showLevelIntro(){
    setScreen('intro');
    const L = state.level;
    showOverlay(`
      <div class="card">
        <div class="eyebrow">Nivelul ${state.levelIndex+1} din 10</div>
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
    const L = state.level;
    if (L.setup) L.setup();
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
        <p>Atacatorii cibernetici profită de grabă, frică și neatenție. Vestea bună: poți încerca din nou și deveni mai pregătit.</p>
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
        <p>Ai parcurs toate cele 10 niveluri și ai învins Robotul Phisher. Acum știi cum să recunoști capcanele online și cum să îți protejezi datele.</p>
        <div class="lesson good">
          <strong>Regulile de aur ale siguranței online:</strong>
          <ul class="list">
            <li>Gândește înainte de a da click — 62% din breșe implică eroarea umană.</li>
            <li>Verifică expeditorul, linkul și urgența falsă din mesaje (phishing).</li>
            <li>Nu scana orbește coduri QR (quishing) — verifică sursa.</li>
            <li>Folosește parole unice, lungi, și un manager de parole.</li>
            <li>Activează 2FA/passkeys oriunde poți.</li>
            <li>Instalează actualizările rapid.</li>
            <li>Fă backup constant (offline sau criptat).</li>
            <li>Pe mobil: atenție la SMS/apeluri, evită Wi-Fi public fără VPN, instalează doar din magazine oficiale.</li>
          </ul>
        </div>
        <div class="stats">
          <div class="stat"><div class="v">${state.score}</div><div class="k">scor final</div></div>
          <div class="stat"><div class="v">${Math.round(state.health)}%</div><div class="k">viață digitală rămasă</div></div>
        </div>
        <p class="small">Surse educaționale: Verizon DBIR 2026, APWG 2026, IBM Security 2026, Microsoft Digital Defense, DNSC România.</p>
        <div class="btnrow">
          <button class="primary" id="btnReplay">Joacă din nou</button>
          <button class="secondary" id="btnMenu">Meniu</button>
        </div>
      </div>
    `);
    document.getElementById('btnReplay').onclick = () => startLevel(0, true);
    document.getElementById('btnMenu').onclick = startMenu;
  }
`
  // ---------- QUIZ ENGINE ----------
  function startQuiz(questions, onDoneTitle, onDoneText) {
    state.questionQueue = shuffle(questions.slice());
    state.answered = 0;
    state.correct = 0;
    state.quiz = {onDoneTitle, onDoneText};
    setScreen('quiz');
    showNextQuestion();
  }

  function showNextQuestion(){
    if (state.questionQueue.length === 0) {
      // done
      const passed = state.correct >= Math.ceil(state.quiz.totalNeeded || (state.answered * 0.6));
      // we handle per-level
      return;
    }
    const q = state.questionQueue.shift();
    state.currentQuestion = q;
    const total = state.quiz.total;
    const num = state.answered + 1;
    const choicesHtml = q.choices.map((c, i) => `
      <button class="choice" data-i="${i}">
        <div class="tag">${c.tag || 'Opțiune'}</div>
        <div>${c.text}</div>
      </button>
    `).join('');
    showOverlay(`
      <div class="card">
        <div class="eyebrow">${state.level.title} • Întrebarea ${num}/${total}</div>
        <h2>${q.prompt}</h2>
        ${q.context ? `<p class="muted">${q.context}</p>` : ''}
        <div class="qmeta"><span>Scor: ${state.score}</span><span>Corecte: ${state.correct}</span></div>
        <div class="choices" id="choices">${choicesHtml}</div>
        <div id="qFeedback" style="margin-top:14px;min-height:24px"></div>
      </div>
    `);
    overlay.querySelectorAll('.choice').forEach(btn => {
      btn.onclick = () => answerQuestion(parseInt(btn.dataset.i,10), btn);
    });
  }

  function answerQuestion(index, btn){
    if (state.lockInput) return;
    state.lockInput = true;
    const q = state.currentQuestion;
    const choice = q.choices[index];
    const buttons = Array.from(overlay.querySelectorAll('.choice'));
    buttons.forEach((b,i)=>{ b.disabled = true; if (q.choices[i].correct) b.classList.add('correct'); });
    const feedback = document.getElementById('qFeedback');
    if (choice.correct) {
      state.correct++; state.answered++; addScore(120); heal(2);
      feedback.innerHTML = `<div class="lesson good"><strong>Corect!</strong> ${q.explain}</div>`;
    } else {
      btn.classList.add('wrong');
      state.answered++; addScore(-10); damage(10);
      feedback.innerHTML = `<div class="lesson warn"><strong>Nu chiar.</strong> ${q.explain}</div>`;
    }
    syncHud();
    const done = state.answered >= state.quiz.total;
    const need = state.quiz.pass;
    const canStillPass = (state.correct + (state.quiz.total - state.answered)) >= need;
    const nextBtn = document.createElement('div');
    nextBtn.className = 'btnrow';
    nextBtn.innerHTML = `<button class="primary" id="qNext">${done ? 'Vezi rezultatul' : 'Continuă'}</button>`;
    feedback.appendChild(nextBtn);
    document.getElementById('qNext').onclick = () => {
      state.lockInput = false;
      if (done) {
        if (state.correct >= need) {
          winLevel();
        } else {
          // fail quiz level
          showOverlay(`
            <div class="card">
              <div class="eyebrow">Rezultat nivel</div>
              <h2>Ai nevoie de puțin antrenament în plus</h2>
              <p>Ai răspuns corect la <strong>${state.correct}</strong> din <strong>${state.quiz.total}</strong>. Pentru a trece nivelul ai nevoie de cel puțin ${need} răspunsuri corecte.</p>
              <div class="lesson warn">${state.quiz.retryTip || 'Reține lecția și încearcă din nou.'}</div>
              <div class="btnrow">
                <button class="primary" id="retryQuiz">Reîncearcă nivelul</button>
                <button class="secondary" id="menuQ">Meniu</button>
              </div>
            </div>`);
          document.getElementById('retryQuiz').onclick = () => { state.health = Math.max(state.health, 55); syncHud(); startLevel(state.levelIndex,false); };
          document.getElementById('menuQ').onclick = startMenu;
        }
      } else {
        showNextQuestion();
      }
    };
  }

  // ---------- LEVEL DEFINITIONS ----------
  const LEVELS = [
    {
      id:1, type:'collect', title:'Nivelul 1: Factorul Uman',
      intro:'Primul pas în securitatea online este să înțelegi că oamenii sunt ținta principală a atacatorilor.',
      lesson:'<strong>Statistică:</strong> 62% dintre breșele de securitate implică eroarea umană sau ingineria socială (Verizon DBIR 2026). Nu e vorba de rușine — e vorba de atenție.',
      objective:'Colectează 8 scuturi digitale și evită capcanele de neatenție.',
      how:'Folosește <span class="kbd">←</span><span class="kbd">→</span> sau <span class="kbd">A</span><span class="kbd">D</span>. Prinde scuturile verzi, evită capcanele roșii.',
      winText:'Ai demonstrat că atenția ta este un scut real. Majoritatea atacurilor reușesc când cineva acționează pe grabă.',
      takeaway:'Înainte de a da click, oprește-te o secundă. Factorul uman poate fi vulnerabilitatea principală — dar și apărarea principală.',
      setup(){
        resetPlayer(); state.items=[]; state.collected=0; state.needed=8; state.spawnTimer=0; state.levelTimer=0; state.player.y=H-95;
      },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0){
          state.spawnTimer = rand(0.55,0.9);
          const good = Math.random() < 0.62;
          state.items.push({
            x:rand(40,W-40), y:-20, vy:rand(110,170), r:22,
            kind: good ? 'shield':'trap',
            label: good ? pick(['Parolă tare','2FA','Gândire','Verificare','Backup','Update']) : pick(['Grabă!','Click orb','Parolă 1234','Link dubios','Ignor avertisment'])
          });
        }
        for (const it of state.items){ it.y += it.vy*dt; }
        state.items = state.items.filter(it => it.y < H+40 && !it.dead);
        for (const it of state.items){
          if (circleHitRect(it, state.player)){
            it.dead = true;
            if (it.kind==='shield'){
              state.collected++; addScore(100); heal(2); spawnParticles(it.x,it.y,'#4ade80',10); floatText(it.x,it.y,'+Scut','#4ade80');
              showMessage('Bine! Atenția ta te protejează online.', 900);
              if (state.collected >= state.needed) winLevel();
            } else {
              damage(12); addScore(-20); spawnParticles(it.x,it.y,'#fb7185',12); floatText(it.x,it.y,'Eroare umană!','#fb7185');
              showMessage('Capcană! 62% din breșe pornesc de la erori umane.', 1300);
            }
          }
        }
      },
      draw(){
        drawPlayfield('Nu te grăbi: verifică înainte să dai click');
        for (const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected, state.needed, 'Scuturi');
      }
    },
    {
      id:2, type:'quiz', title:'Nivelul 2: Phishing Avansat',
      intro:'Atacatorii trimit mesaje false care par reale. Unele sunt chiar generate cu AI.',
      lesson:'<strong>Phishing avansat:</strong> mesaje false generate cu AI, care imită bănci, curieri sau colegi. Urgența falsă („ACUM!”, „contul tău va fi blocat”) este un semn de alarmă.',
      objective:'Răspunde corect la cel puțin 4 din 5 întrebări despre phishing.',
      how:'Citește fiecare situație și alege răspunsul sigur. Nu te grăbi.',
      winText:'Ai învățat să recunoști semnele de phishing. Mesajele false vor să te facă să reacționezi fără să gândești.',
      takeaway:'Dacă un mesaj te presează, cere date sau are un link ciudat: oprește-te și verifică pe canalul oficial.',
      setup(){
        startQuiz([
          {prompt:'Primești: „Contul tău bancar va fi blocat în 10 minute. Click aici: b4nca-romania-secure-login.com". Ce faci?', context:'Mesaj nesolicitat, cu urgență.',
            choices:[
              {tag:'Sigur', text:'Nu dau click. Verific separat pe site-ul/aplicația oficială a băncii.', correct:true},
              {tag:'Risc', text:'Dau click rapid ca să nu îmi fie blocat contul.', correct:false},
              {tag:'Risc', text:'Trimit parola ca să confirm că sunt eu.', correct:false},
              {tag:'Risc', text:'Răspund la mesaj cu datele mele personale.', correct:false},
            ], explain:'Urgența falsă și domeniul ciudat sunt semne clasice de phishing. Banca nu îți cere parola prin link trimis pe mesaj.'},
          {prompt:'Ce este phishing-ul?', context:'Alege definiția corectă.',
            choices:[
              {tag:'Definiție', text:'O metodă de a păcăli oameni să ofere date, parole sau bani prin mesaje false.', correct:true},
              {tag:'Greșit', text:'Un tip de antivirus.', correct:false},
              {tag:'Greșit', text:'O actualizare de Windows.', correct:false},
              {tag:'Greșit', text:'Un joc online.', correct:false},
            ], explain:'Phishingul folosește înșelăciunea (email/SMS/site fals) pentru a fura informații sau acces.'},
          {prompt:'Un email pare de la un coleg, dar tonul e ciudat și cere un fișier urgent. Ce semn poate indica phishing cu AI?', context:'Atacurile moderne pot fi foarte bine scrise.',
            choices:[
              {tag:'Semn', text:'Cererea neașteptată + urgență + acțiune riscantă (link/fișier/date).', correct:true},
              {tag:'Greșit', text:'Faptul că are punct la final.', correct:false},
              {tag:'Greșit', text:'Faptul că e trimis dimineața.', correct:false},
              {tag:'Greșit', text:'Dacă mesajul e scurt, e mereu sigur.', correct:false},
            ], explain:'Chiar dacă textul arată bine, contează contextul: cerere neașteptată, urgență, link/atașament sau cerere de date.'},
          {prompt:'Care link pare cel mai suspect?', context:'Uitǎ-te atent la domeniu.',
            choices:[
              {tag:'Suspect', text:'https://contul-meu.paypaI.com-login.secure-example.xyz', correct:true},
              {tag:'OK', text:'https://www.dnsc.ro', correct:false},
              {tag:'OK', text:'https://edu.ro', correct:false},
              {tag:'OK', text:'https://www.microsoft.com/security', correct:false},
            ], explain:'Atacatorii folosesc domenii care seamănă cu branduri reale. Verifică domeniul principal, nu doar cuvintele din link.'},
          {prompt:'Ce faci după ce primești un mesaj suspect la școală/job?', context:'Protocol bun.',
            choices:[
              {tag:'Corect', text:'Nu interacționez, verific pe canal oficial și raportez la IT/DNSC sau persoanei responsabile.', correct:true},
              {tag:'Greșit', text:'Îl forwardez tuturor colegilor să vadă.', correct:false},
              {tag:'Greșit', text:'Dau click doar ca să „verific”.', correct:false},
              {tag:'Greșit', text:'Îl ignor complet chiar dacă alții pot cădea în capcană.', correct:false},
            ], explain:'Raportarea ajută și pe alții. Nu interacționa cu linkuri/atașamente suspecte.'},
        ], 'Phishing', '');
        state.quiz.total = 5; state.quiz.pass = 4; state.quiz.retryTip='Phishingul se bazează pe încredere și urgență. Verifică expeditorul, domeniul și cere confirmare pe canal oficial.';
      },
      update(){},
      draw(){ drawQuizBackground('Phishing: nu mușca din momeală!'); }
    },
    {
      id:3, type:'collect', title:'Nivelul 3: Quishing (Coduri QR)',
      intro:'Codurile QR pot fi utile, dar pot ascunde și linkuri periculoase.',
      lesson:'<strong>Quishing:</strong> atac prin cod QR. Peste <strong>145M+ atacuri</strong> au fost detectate anual. Un cod QR fals poate duce la un site de furt de date.',
      objective:'Colectează 7 coduri QR sigure și evită codurile QR suspecte.',
      how:'Mișcă-te cu <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span>. Prinde QR-urile cu bifă verde, evită pe cele cu semn de întrebare roșu.',
      winText:'Ai învățat că niciun QR nu trebuie scanat orbește. Contează sursa și contextul.',
      takeaway:'Înainte de a scana un QR: cine l-a pus acolo? unde duce? Dacă pare suspect, nu-l scana.',
      setup(){
        resetPlayer(); state.items=[]; state.collected=0; state.needed=7; state.spawnTimer=0; state.player.y=H-95;
      },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0){
          state.spawnTimer = rand(0.6,1.0);
          const good = Math.random() < 0.58;
          state.items.push({
            x:rand(45,W-45), y:-30, vy:rand(95,150), r:24,
            kind: good ? 'qr-good':'qr-bad',
            label: good ? pick(['QR oficial','Meniu restaurant','Afiș verificat','Site cunoscut']) : pick(['QR lipit peste altul','„Scanează acum!”','Premiu fals','QR în parcare dubioasă'])
          });
        }
        for(const it of state.items) it.y += it.vy*dt;
        state.items = state.items.filter(it=>it.y<H+50 && !it.dead);
        for(const it of state.items){
          if(circleHitRect(it,state.player)){
            it.dead=true;
            if(it.kind==='qr-good'){
              state.collected++; addScore(100); heal(2); spawnParticles(it.x,it.y,'#60a5fa',10);
              floatText(it.x,it.y,'QR verificat!','#60a5fa');
              showMessage('Bun! Verifici sursa înainte de a scana.', 900);
              if(state.collected>=state.needed) winLevel();
            } else {
              damage(14); spawnParticles(it.x,it.y,'#fb7185',12); floatText(it.x,it.y,'Quishing!','#fb7185');
              showMessage('QR suspect! Quishing = phishing prin cod QR.', 1400);
            }
          }
        }
      },
      draw(){
        drawPlayfield('Scanează cu mintea înainte de a scana cu telefonul');
        for(const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected,state.needed,'QR sigure');
      }
    },
    {
      id:4, type:'quiz', title:'Nivelul 4: Parole Puternice',
      intro:'Parolele slabe sau refolosite sunt ca o ușă lăsată descuiată.',
      lesson:'<strong>Igienă digitală:</strong> folosește parole unice, lungi și greu de ghicit. Un manager de parole te ajută să le ții în siguranță.',
      objective:'Răspunde corect la cel puțin 4 din 5 întrebări despre parole.',
      how:'Alege varianta cea mai sigură.',
      winText:'Ai înțeles cum arată o parolă bună și de ce nu trebuie refolosită.',
      takeaway:'Parolă bună = lungă, unică, greu de ghicit. Managerul de parole + 2FA cresc mult siguranța.',
      setup(){
        startQuiz([
          {prompt:'Care parolă este cea mai puternică?', context:'Gândește-te la lungime și complexitate.',
            choices:[
              {tag:'Puternică', text:'V7!mN2#pL9@qR4', correct:true},
              {tag:'Slabă', text:'123456', correct:false},
              {tag:'Slabă', text:'parola', correct:false},
              {tag:'Slabă', text:'Stefan2008', correct:false},
            ], explain:'Parolele lungi, cu litere mari/mici, cifre și simboluri sunt mult mai greu de spart.'},
          {prompt:'Este OK să folosești aceeași parolă la jocuri, email și bancă?', context:'Un site este spart și parola ta ajunge la atacatori.',
            choices:[
              {tag:'Corect', text:'Nu. Dacă una e spartă, celelalte conturi devin vulnerabile.', correct:true},
              {tag:'Greșit', text:'Da, e mai ușor de ținut minte.', correct:false},
              {tag:'Greșit', text:'Da, dacă parola e „destul de bună”.', correct:false},
              {tag:'Greșit', text:'Da, doar la conturile importante o schimb.', correct:false},
            ], explain:'Reutilizarea parolei creează efect de domino: o breșă poate deschide mai multe conturi.'},
          {prompt:'Ce rol are un manager de parole?', context:'Instrument de igienă digitală.',
            choices:[
              {tag:'Util', text:'Stochează parole unice și complexe în siguranță, ca să nu le refolosești.', correct:true},
              {tag:'Greșit', text:'Trimite parolele prietenilor.', correct:false},
              {tag:'Greșit', text:'Face parolele publice.', correct:false},
              {tag:'Greșit', text:'Înlocuiește complet bunele practici de securitate.', correct:false},
            ], explain:'Managerul de parole te ajută să folosești parole diferite și puternice fără să le memorezi pe toate.'},
          {prompt:'Care este un semn rău pentru un site unde îți faci cont?', context:'Furt de identitate.',
            choices:[
              {tag:'Risc', text:'Site necunoscut, fără reputație, care cere prea multe date personale.', correct:true},
              {tag:'OK', text:'Folosește HTTPS și are politică clară de confidențialitate.', correct:false},
              {tag:'OK', text:'Este site-ul oficial al unei instituții cunoscute.', correct:false},
              {tag:'OK', text:'Îți oferă autentificare în doi pași.', correct:false},
            ], explain:'Site-urile nesigure pot fura parole și date personale. Limitează ce date oferi.'},
          {prompt:'Ce combinație este cea mai bună pentru protejarea contului?', context:'Alege varianta completă.',
            choices:[
              {tag:'Best', text:'Parolă unică + manager de parole + 2FA.', correct:true},
              {tag:'Slab', text:'Parolă scurtă, dar ușor de ținut minte.', correct:false},
              {tag:'Slab', text:'Aceeași parolă peste tot + fără 2FA.', correct:false},
              {tag:'Slab', text:'Doar numele animalului preferat.', correct:false},
            ], explain:'Straturile multiple de securitate reduc mult riscul de compromitere a contului.'},
        ], 'Parole', '');
        state.quiz.total = 5; state.quiz.pass = 4; state.quiz.retryTip='Parolele trebuie să fie unice și puternice. Nu le reutiliza.';
      },
      update(){},
      draw(){ drawQuizBackground('Parolele unice te protejează'); }
    },
    {
      id:5, type:'collect', title:'Nivelul 5: Autentificare 2FA',
      intro:'Chiar dacă cineva îți află parola, 2FA poate opri accesul neautorizat.',
      lesson:'<strong>2FA (autentificare în doi pași):</strong> adaugă un al doilea pas de verificare (cod, aplicație, cheie). Activeaz-o peste tot unde poți.',
      objective:'Colectează 6 token-uri 2FA pentru a-ți securiza conturile.',
      how:'Mișcă-te stânga-dreapta și prinde token-urile aurii. Evită „parola scursă”.',
      winText:'Conturile tale sunt mai sigure acum. 2FA este ca o a doua încuietoare.',
      takeaway:'Activează verificarea în doi pași pe email, social media și conturi importante.',
      setup(){
        resetPlayer(); state.items=[]; state.collected=0; state.needed=6; state.spawnTimer=0;
      },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer -= dt;
        if(state.spawnTimer<=0){
          state.spawnTimer = rand(0.65,1.0);
          const good = Math.random() < 0.6;
          state.items.push({x:rand(40,W-40),y:-25,vy:rand(100,160),r:22,kind:good?'2fa':'leak',label:good?pick(['Cod 2FA','Cheie sigură','Confirmare app','Passkey']):pick(['Parolă scursă','Fără 2FA','Cod împărtășit'])});
        }
        for(const it of state.items) it.y+=it.vy*dt;
        state.items=state.items.filter(it=>it.y<H+40 && !it.dead);
        for(const it of state.items){
          if(circleHitRect(it,state.player)){
            it.dead=true;
            if(it.kind==='2fa'){ state.collected++; addScore(110); heal(2); spawnParticles(it.x,it.y,'#fbbf24',10); floatText(it.x,it.y,'2FA activ!','#fbbf24'); showMessage('Perfect! 2FA adaugă un strat suplimentar de protecție.', 1000); if(state.collected>=state.needed) winLevel(); }
            else { damage(13); spawnParticles(it.x,it.y,'#fb7185',10); floatText(it.x,it.y,'Cont expus!','#fb7185'); showMessage('Fără 2FA, o parolă furată poate fi suficientă.', 1300); }
          }
        }
      },
      draw(){
        drawPlayfield('Activează 2FA: a doua încuietoare contează');
        for(const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected,state.needed,'Token-uri 2FA');
      }
    },
    {
      id:6, type:'collect', title:'Nivelul 6: Actualizări Rapide',
      intro:'Actualizările nu sunt enervante — ele repară vulnerabilități.',
      lesson:'<strong>Actualizări rapide:</strong> instalează imediat patch-urile de securitate. Sistemele neactualizate sunt ținte ușoare.',
      objective:'Prinde 8 patch-uri de securitate și evită butoanele „Amintește-mi mai târziu”.',
      how:'Mișcă-te cu <span class="kbd">A</span>/<span class="kbd">D</span>. Colectează patch-urile albastre.',
      winText:'Ai ținut sistemul la zi. Actualizările închid uși pe care atacatorii le caută.',
      takeaway:'Când vezi update de securitate: instalează-l cât mai repede.',
      setup(){ resetPlayer(); state.items=[]; state.collected=0; state.needed=8; state.spawnTimer=0; },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer-=dt;
        if(state.spawnTimer<=0){
          state.spawnTimer=rand(0.5,0.9);
          const good=Math.random()<0.6;
          state.items.push({x:rand(40,W-40),y:-25,vy:rand(115,175),r:22,kind:good?'patch':'delay',label:good?pick(['Patch OS','Update browser','Fix securitate','Update app']):pick(['Mai târziu','Ignoră','Amână la infinit','Nu acum'])});
        }
        for(const it of state.items) it.y+=it.vy*dt;
        state.items=state.items.filter(it=>it.y<H+40 && !it.dead);
        for(const it of state.items){
          if(circleHitRect(it,state.player)){
            it.dead=true;
            if(it.kind==='patch'){ state.collected++; addScore(100); heal(1); spawnParticles(it.x,it.y,'#60a5fa',10); floatText(it.x,it.y,'Patch instalat!','#60a5fa'); showMessage('Actualizarea rapidă închide vulnerabilități.', 900); if(state.collected>=state.needed) winLevel(); }
            else { damage(11); spawnParticles(it.x,it.y,'#f97316',10); floatText(it.x,it.y,'Vulnerabil!','#f97316'); showMessage('Amânarea actualizărilor lasă sistemul expus.', 1300); }
          }
        }
      },
      draw(){
        drawPlayfield('Patch-urile rapide = vulnerabilități închise');
        for(const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected,state.needed,'Patch-uri');
      }
    },
    {
      id:7, type:'collect', title:'Nivelul 7: Backup Constant',
      intro:'Dacă apar probleme (virus, ransomware, defectare), backup-ul îți salvează datele.',
      lesson:'<strong>Backup constant:</strong> salvează datele critice offline sau criptat. O copie de rezervă te ajută să recuperezi rapid.',
      objective:'Salvează 7 fișiere importante în zona de backup înainte să le piardă valul de risc.',
      how:'Mișcă-te cu <span class="kbd">A</span>/<span class="kbd">D</span>. Prinde fișierele verzi și du-le în siguranță (le prinzi). Evită pictogramele de ransomware.',
      winText:'Ai făcut backup! Chiar dacă apare o problemă, datele tale pot fi recuperate.',
      takeaway:'Regula bună: copii de rezervă regulate, într-un loc sigur (offline sau criptat).',
      setup(){ resetPlayer(); state.items=[]; state.collected=0; state.needed=7; state.spawnTimer=0; },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer-=dt;
        if(state.spawnTimer<=0){
          state.spawnTimer=rand(0.55,0.95);
          const good=Math.random()<0.62;
          state.items.push({x:rand(40,W-40),y:-25,vy:rand(100,165),r:22,kind:good?'file':'ransom',label:good?pick(['Foto','Temă','Proiect','Document','Contacte']):pick(['Ransomware','Ștergere','Virus','Corupt'])});
        }
        for(const it of state.items) it.y+=it.vy*dt;
        state.items=state.items.filter(it=>it.y<H+40 && !it.dead);
        for(const it of state.items){
          if(circleHitRect(it,state.player)){
            it.dead=true;
            if(it.kind==='file'){ state.collected++; addScore(100); heal(2); spawnParticles(it.x,it.y,'#4ade80',10); floatText(it.x,it.y,'Backup salvat!','#4ade80'); showMessage('Fișier salvat! Backup-ul te protejează de pierderi.', 900); if(state.collected>=state.needed) winLevel(); }
            else { damage(15); spawnParticles(it.x,it.y,'#fb7185',14); floatText(it.x,it.y,'Ransomware!','#fb7185'); showMessage('Fără backup, ransomware-ul poate bloca datele.', 1400); }
          }
        }
      },
      draw(){
        drawPlayfield('Salvează datele importante înainte de atac');
        for(const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected,state.needed,'Fișiere salvate');
      }
    },
    {
      id:8, type:'quiz', title:'Nivelul 8: Protocol de Verificare',
      intro:'Când primești un link suspect, ai nevoie de un protocol clar.',
      lesson:'<strong>4 pași:</strong> 1) Oprește-te. 2) Verifică domeniul. 3) Confirmă separat pe canal oficial. 4) Raportează tentativa (DNSC/IT).',
      objective:'Răspunde corect la cel puțin 4 din 5 situații despre verificarea linkurilor.',
      how:'Alege acțiunea corectă în fiecare scenariu.',
      winText:'Ai aplicat protocolul de verificare. Asta oprește multe atacuri de phishing.',
      takeaway:'Oprește-te. Verifică domeniul. Confirmă separat. Raportează.',
      setup(){
        startQuiz([
          {prompt:'Primești un SMS: „Coletul tău e blocat. Plătește taxa aici acum.” Ce faci mai întâi?', context:'Pasul 1 din protocol.',
            choices:[
              {tag:'Pasul 1', text:'Mă opresc și nu reacționez la urgența falsă.', correct:true},
              {tag:'Greșit', text:'Plătesc imediat ca să nu pierd coletul.', correct:false},
              {tag:'Greșit', text:'Dau click și introduc datele cardului.', correct:false},
              {tag:'Greșit', text:'Trimit SMS-ul mai departe la toți.', correct:false},
            ], explain:'Primul pas: oprește-te. Urgența artificială este o tactică de manipulare.'},
          {prompt:'Linkul primit este „https://micros0ft-support-login.xyz”. Ce observi?', context:'Pasul 2: verifică domeniul.',
            choices:[
              {tag:'Pasul 2', text:'Domeniul este suspect și încearcă să imite un brand real.', correct:true},
              {tag:'Greșit', text:'Pare perfect oficial, deci e sigur.', correct:false},
              {tag:'Greșit', text:'Dacă are „support” în nume, e mereu legitim.', correct:false},
              {tag:'Greșit', text:'Nu contează domeniul, contează doar designul.', correct:false},
            ], explain:'Verifică domeniul cu atenție. Greșeli subtile (0 în loc de o) sunt semne de fraudă.'},
          {prompt:'Ai primit un email „de la bancă”. Care e varianta sigură de confirmare?', context:'Pasul 3: confirmă separat.',
            choices:[
              {tag:'Pasul 3', text:'Contactez banca pe canalul oficial (site/aplicație/telefon oficial), nu din mesaj.', correct:true},
              {tag:'Greșit', text:'Răspund direct emailului suspect.', correct:false},
              {tag:'Greșit', text:'Sun la numărul din SMS-ul suspect.', correct:false},
              {tag:'Greșit', text:'Dau click pe link „doar să văd”.', correct:false},
            ], explain:'Confirmarea separată pe canal oficial rupe capcana atacatorului.'},
          {prompt:'Ce faci după ce identifici o tentativă de phishing?', context:'Pasul 4: raportează.',
            choices:[
              {tag:'Pasul 4', text:'Raportez tentativa către IT/DNSC/persoana responsabilă.', correct:true},
              {tag:'Greșit', text:'Șterg și nu spun nimănui, chiar dacă e un atac în serie.', correct:false},
              {tag:'Greșit', text:'Postez parola ca să avertizez lumea.', correct:false},
              {tag:'Greșit', text:'Încerc să păcălesc atacatorul trimițându-i date false.', correct:false},
            ], explain:'Raportarea ajută la protejarea altor persoane și la blocarea atacului.'},
          {prompt:'Un prieten îți trimite pe chat un link ciudat cu „Uite poza ta!!!”. Ce e cel mai sigur?', context:'Conturi compromise.',
            choices:[
              {tag:'Sigur', text:'Nu deschid. Îl întreb pe prieten pe alt canal dacă a trimis el linkul.', correct:true},
              {tag:'Greșit', text:'Deschid imediat, sunt curios.', correct:false},
              {tag:'Greșit', text:'Mă loghez pe pagina deschisă ca să verific.', correct:false},
              {tag:'Greșit', text:'Trimit linkul mai departe.', correct:false},
            ], explain:'Conturile prietenilor pot fi compromise. Confirmă separat înainte de a da click.'},
        ], 'Verificare', '');
        state.quiz.total=5; state.quiz.pass=4; state.quiz.retryTip='Ține minte cele 4 etape: Oprește-te, Verifică domeniul, Confirmă separat, Raportează.';
      },
      update(){},
      draw(){ drawQuizBackground('4 pași care te salvează de linkuri false'); }
    },
    {
      id:9, type:'collect', title:'Nivelul 9: Siguranță pe Mobil',
      intro:'Telefonul tău este o țintă: SMS-uri false, apeluri suspecte și Wi-Fi nesigur.',
      lesson:'<strong>Securitate mobilă:</strong> atacurile prin SMS (smishing) au crescut cu 40%. Evită Wi-Fi public fără VPN și descarcă aplicații doar din magazine oficiale.',
      objective:'Colectează 8 alegeri sigure pe mobil și evită capcanele.',
      how:'Mișcă-te cu <span class="kbd">←</span><span class="kbd">→</span>. Prinde alegerile sigure, evită smishing/Wi-Fi nesigur/aplicații dubioase.',
      winText:'Ești mai sigur pe mobil! Telefonul are nevoie de aceleași reguli bune ca și calculatorul.',
      takeaway:'Pe mobil: nu da click pe SMS-uri suspecte, evită Wi-Fi public fără VPN, instalează doar din magazine oficiale.',
      setup(){ resetPlayer(); state.items=[]; state.collected=0; state.needed=8; state.spawnTimer=0; },
      update(dt){
        movePlayerHorizontal(dt);
        state.spawnTimer-=dt;
        if(state.spawnTimer<=0){
          state.spawnTimer=rand(0.55,0.95);
          const good=Math.random()<0.6;
          state.items.push({x:rand(40,W-40),y:-25,vy:rand(110,170),r:23,kind:good?'safe':'mobilebad',label:good?pick(['App oficială','VPN activ','Ignor SMS suspect','Blochează apel spam']):pick(['SMS „premiu”','Wi-Fi public liber','APK necunoscut','Apel fals „bancă”'])});
        }
        for(const it of state.items) it.y+=it.vy*dt;
        state.items=state.items.filter(it=>it.y<H+40 && !it.dead);
        for(const it of state.items){
          if(circleHitRect(it,state.player)){
            it.dead=true;
            if(it.kind==='safe'){ state.collected++; addScore(100); heal(2); spawnParticles(it.x,it.y,'#34d399',10); floatText(it.x,it.y,'Alegere sigură!','#34d399'); showMessage('Corect! Pe mobil contează sursa și rețeaua folosită.', 900); if(state.collected>=state.needed) winLevel(); }
            else { damage(13); spawnParticles(it.x,it.y,'#fb7185',10); floatText(it.x,it.y,'Risc mobil!','#fb7185'); showMessage('Smishing/Wi-Fi nesigur/aplicații dubioase = risc mare.', 1300); }
          }
        }
      },
      draw(){
        drawPlayfield('Telefonul tău merită aceleași scuturi');
        for(const it of state.items) drawToken(it);
        drawPlayer();
        drawProgressCounter(state.collected,state.needed,'Alegeri sigure');
      }
    },
    {
      id:10, type:'boss', title:'Nivelul 10: Robotul Phisher (Boss Final)',
      intro:'Ultima provocare: un robot malefic încearcă să te păcălească cu atacuri de phishing.',
      lesson:'<strong>Boss:</strong> Robotul Phisher aruncă <strong>cârlige de pescuit</strong> cu plicuri-capcană (phishing). Evită cârligele, adună energia de securitate și trimite scuturi cu <span class="kbd">Space</span>.',
      objective:'Învinge Robotul Phisher: evită cârligele cu scrisori și lovește-l de 10 ori cu scuturi.',
      how:'Mișcă-te cu <span class="kbd">A</span>/<span class="kbd">D</span> sau <span class="kbd">←</span>/<span class="kbd">→</span>, sari/urcă puțin cu <span class="kbd">W</span>/<span class="kbd">↑</span> sau stai jos. Apasă <span class="kbd">Space</span> pentru a lansa un scut (consumă energie). Colectează orburile verzi pentru energie/viață.',
      winText:'Ai învins Robotul Phisher! Ai respins cârligele de phishing și ai folosit ce ai învățat.',
      takeaway:'Phishingul arată ca o momeală. Dacă nu muști cârligul și verifici mesajul, câștigi.',
      setup(){
        resetPlayer();
        state.player.y = H-110;
        state.player.x = W/2;
        state.boss = {x:W/2,y:150,w:180,h:140,hp:10,maxHp:10,dir:1,speed:120,throwTimer:1.2,rage:0,hitFlash:0};
        state.hooks=[]; state.shots=[]; state.items=[]; state.spawnTimer=0; state.ammo=3; state.collected=0; state.needed=10;
        showMessage('Evită cârligele de phishing! Space = scut.', 2600);
      },
      update(dt){
        movePlayerHorizontal(dt);
        // small vertical movement
        if (state.keys['arrowup'] || state.keys['w']) state.player.y -= 180*dt;
        if (state.keys['arrowdown'] || state.keys['s']) state.player.y += 180*dt;
        state.player.y = clamp(state.player.y, H-220, H-70);

        const b = state.boss;
        b.x += b.dir * b.speed * dt;
        if (b.x < 140) { b.x=140; b.dir=1; }
        if (b.x > W-140) { b.x=W-140; b.dir=-1; }
        b.hitFlash = Math.max(0, b.hitFlash-dt);
        b.throwTimer -= dt;
        const rage = 1 + (1 - b.hp/b.maxHp)*0.8;
        if (b.throwTimer <= 0){
          b.throwTimer = rand(0.7,1.25)/rage;
          throwHook(b.x + rand(-50,50), b.y + 55);
          if (Math.random() < 0.25) throwHook(b.x + rand(-100,100), b.y + 55); // extra hook
        }

        // spawn energy orbs
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0){
          state.spawnTimer = rand(1.4,2.2);
          state.items.push({x:rand(60,W-60), y:H-120, vy:rand(-10,10), r:16, kind:'energy', label:'energie', life:6});
        }

        // shoot
        if ((state.keys[' '] || state.keys['space']) && !state.player._shotLock && state.ammo > 0){
          state.player._shotLock = true;
          state.ammo--;
          state.shots.push({x:state.player.x, y:state.player.y-30, vy:-420, r:10});
          spawnParticles(state.player.x,state.player.y-20,'#60a5fa',6);
        }
        if (!(state.keys[' '] || state.keys['space'])) state.player._shotLock = false;

        // shots
        for(const s of state.shots){ s.y += s.vy*dt; }
        state.shots = state.shots.filter(s=>s.y>-40 && !s.dead);
        for(const s of state.shots){
          if (s.x > b.x-b.w/2 && s.x < b.x+b.w/2 && s.y > b.y-b.h/2 && s.y < b.y+b.h/2+20){
            s.dead=true;
            b.hp--; b.hitFlash=0.15; state.collected = b.maxHp-b.hp;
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
          // slight homing
          const dx = state.player.x - h.x;
          h.vx += clamp(dx*0.02, -18, 18) * dt * 60;
          h.vx *= 0.995;
        }
        state.hooks = state.hooks.filter(h=>h.y < H+120 && !h.dead);
        for(const h of state.hooks){
          if (dist(h.x,h.y,state.player.x,state.player.y) < 34){
            h.dead=true;
            damage(16);
            spawnParticles(h.x,h.y,'#fb7185',16,3,4);
            floatText(state.player.x,state.player.y-20,'Phishing!','#fb7185');
            showMessage('Ai fost prins de cârlig! ' + pick(['Nu da click pe linkuri suspecte.','Verifică expeditorul.','Urgența falsă e o capcană.','Confirmă pe canal oficial.']), 1500);
          }
        }

        // energy orbs
        for(const it of state.items){
          it.life -= dt;
          it.y += Math.sin(state.time*2 + it.x)*0.2;
        }
        state.items = state.items.filter(it=>it.life>0 && !it.dead);
        for(const it of state.items){
          if (dist(it.x,it.y,state.player.x,state.player.y) < 34){
            it.dead=true;
            state.ammo = Math.min(6, state.ammo+2);
            heal(5); addScore(40);
            spawnParticles(it.x,it.y,'#4ade80',10);
            floatText(it.x,it.y,'+Energie scut','#4ade80');
          }
        }

        // passive hint
        if (state.ammo === 0 && Math.random() < 0.004) showMessage('Colectează energia verde ca să tragi scuturi!', 1200);
      },
      draw(){
        drawBossArena();
        // energy orbs
        for(const it of state.items){
          ctx.save();
          ctx.beginPath(); ctx.arc(it.x,it.y,it.r,0,Math.PI*2);
          ctx.fillStyle='#163d2f'; ctx.fill(); ctx.strokeStyle='#4ade80'; ctx.lineWidth=2; ctx.stroke();
          ctx.fillStyle='#bfffe0'; ctx.font='bold 11px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
          ctx.fillText('⚡energie', it.x, it.y+1);
          ctx.restore();
        }
        // shots
        for(const s of state.shots){
          ctx.save();
          ctx.beginPath(); ctx.arc(s.x,s.y,s.r,0,Math.PI*2);
          ctx.fillStyle='#7dd3fc'; ctx.shadowColor='#7dd3fc'; ctx.shadowBlur=18; ctx.fill();
          ctx.restore();
          ctx.save(); ctx.strokeStyle='#d9f4ff'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(s.x,s.y,s.r+4,0,Math.PI*2); ctx.stroke(); ctx.restore();
        }
        drawHooks();
        drawBoss();
        drawPlayer(true);
        drawBossHud();
      }
    }
  ];
`
  // ---------- HELPERS / DRAWING ----------
  function dist(x1,y1,x2,y2){ return Math.hypot(x1-x2,y1-y2); }

  function movePlayerHorizontal(dt){
    let dx = 0;
    if (state.keys['arrowleft'] || state.keys['a']) dx -= 1;
    if (state.keys['arrowright'] || state.keys['d']) dx += 1;
    state.player.x += dx * state.player.speed * dt;
    state.player.x = clamp(state.player.x, 40, W-40);
  }

  function drawBackground(theme='default'){
    // sky
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#0a2340');
    g.addColorStop(0.5,'#081a2d');
    g.addColorStop(1,'#050f19');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,W,H);

    // parallax stars (canvas layer for depth)
    state.bgOffset += 0.2;
    for(const s of state.stars){
      const px = (s.x + state.bgOffset * (s.s*0.02)) % (W+20) - 10;
      const py = s.y;
      ctx.globalAlpha = 0.25 + (Math.sin(state.time*1.5 + s.x)*0.15+0.15);
      ctx.fillStyle = '#d9f4ff';
      ctx.beginPath(); ctx.arc(px,py,s.r,0,Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // distant parallax mountains/city in canvas
    const p1 = (state.time*12) % 200;
    ctx.fillStyle = '#0d2238';
    for(let i=-1;i<8;i++){
      const x = i*180 - (state.bgOffset*0.3 % 180);
      ctx.beginPath();
      ctx.moveTo(x, H-120);
      ctx.lineTo(x+50, H-240 - (i%3)*30);
      ctx.lineTo(x+120, H-170);
      ctx.lineTo(x+180, H-260 - ((i+1)%3)*20);
      ctx.lineTo(x+220, H-120);
      ctx.closePath(); ctx.fill();
    }
    // mid buildings
    for(let i=-1;i<12;i++){
      const x = i*120 - (state.bgOffset*0.7 % 120);
      const bh = 70 + (i%4)*35;
      ctx.fillStyle = i%2===0 ? '#102a42' : '#132f49';
      ctx.fillRect(x, H-120-bh, 80, bh);
      ctx.fillStyle = 'rgba(255,233,150,0.18)';
      for(let wy=H-120-bh+12; wy<H-130; wy+=18){
        for(let wx=x+10; wx<x+70; wx+=16){ if(((wx+wy+i*7)%5)!==0) ctx.fillRect(wx,wy,6,8); }
      }
    }

    // ground grid with parallax
    const gridOffset = (state.bgOffset*1.2) % 60;
    ctx.strokeStyle = 'rgba(45,212,191,0.10)';
    ctx.lineWidth = 1;
    for(let x=-60+gridOffset; x<W+60; x+=60){ ctx.beginPath(); ctx.moveTo(x,H-120); ctx.lineTo(x-40,H); ctx.stroke(); }
    for(let y=H-120; y<=H; y+=20){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }

    // ground
    const gg = ctx.createLinearGradient(0,H-120,0,H);
    gg.addColorStop(0,'#132f45');
    gg.addColorStop(1,'#091723');
    ctx.fillStyle = gg;
    ctx.fillRect(0,H-120,W,120);
    ctx.strokeStyle = 'rgba(96,165,250,0.35)';
    ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,H-120); ctx.lineTo(W,H-120); ctx.stroke();

    // ambient glow
    ctx.save();
    ctx.globalAlpha = 0.12;
    const glow = ctx.createRadialGradient(W*0.2,120,20,W*0.2,120,260);
    glow.addColorStop(0,'#2dd4bf'); glow.addColorStop(1,'transparent');
    ctx.fillStyle = glow; ctx.fillRect(0,0,W,H);
    const glow2 = ctx.createRadialGradient(W*0.8,100,20,W*0.8,100,260);
    glow2.addColorStop(0,'#60a5fa'); glow2.addColorStop(1,'transparent');
    ctx.fillStyle = glow2; ctx.fillRect(0,0,W,H);
    ctx.restore();
  }

  function drawPlayfield(subtitle){
    drawBackground();
    // top info line
    ctx.save();
    ctx.fillStyle='rgba(180,225,255,0.8)';
    ctx.font='16px Segoe UI';
    ctx.textAlign='center';
    ctx.fillText(subtitle, W/2, 44);
    ctx.restore();
  }

  function drawQuizBackground(subtitle){
    drawBackground();
    ctx.save();
    ctx.fillStyle='rgba(11,31,51,0.55)';
    ctx.fillRect(60,90,W-120,H-210);
    ctx.strokeStyle='rgba(96,165,250,0.25)';
    ctx.strokeRect(60,90,W-120,H-210);
    ctx.fillStyle='#dff3ff'; ctx.font='bold 28px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('Alege răspunsul corect', W/2, 170);
    ctx.fillStyle='rgba(180,225,255,0.85)'; ctx.font='18px Segoe UI';
    ctx.fillText(subtitle, W/2, 205);
    // decorative icons
    ctx.font='42px Segoe UI'; ctx.globalAlpha=0.25;
    ctx.fillText('🔎  🔐  📧  🛡️  📱', W/2, H-170);
    ctx.globalAlpha=1;
    ctx.restore();
  }

  function roundRect(x,y,w,h,r,fill,stroke){
    ctx.beginPath();
    ctx.moveTo(x+r,y);
    ctx.arcTo(x+w,y,x+w,y+h,r);
    ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r);
    ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath();
    if(fill) ctx.fill();
    if(stroke) ctx.stroke();
  }

  function drawToken(it){
    ctx.save();
    const x=it.x,y=it.y,r=it.r;
    let bg='#17324a', border='#7fb7e8', icon='?';
    if(it.kind==='shield'){ bg='#123a2c'; border='#4ade80'; icon='🛡️'; }
    if(it.kind==='trap'){ bg='#3a1822'; border='#fb7185'; icon='⚠️'; }
    if(it.kind==='qr-good'){ bg='#12324a'; border='#60a5fa'; icon='🔳'; }
    if(it.kind==='qr-bad'){ bg='#3a1d18'; border='#fb7185'; icon='🔳'; }
    if(it.kind==='2fa'){ bg='#3a3012'; border='#fbbf24'; icon='🔑'; }
    if(it.kind==='leak'){ bg='#3a1822'; border='#fb7185'; icon='💥'; }
    if(it.kind==='patch'){ bg='#122f4a'; border='#60a5fa'; icon='🩹'; }
    if(it.kind==='delay'){ bg='#3a2712'; border='#fb923c'; icon='⏰'; }
    if(it.kind==='file'){ bg='#13362a'; border='#4ade80'; icon='📄'; }
    if(it.kind==='ransom'){ bg='#3a121a'; border='#fb7185'; icon='☠️'; }
    if(it.kind==='safe'){ bg='#13362a'; border='#4ade80'; icon='📱'; }
    if(it.kind==='mobilebad'){ bg='#3a1822'; border='#fb7185'; icon='📵'; }

    // glow
    ctx.shadowColor = border; ctx.shadowBlur = 14;
    ctx.fillStyle = bg; ctx.strokeStyle = border; ctx.lineWidth=2;
    roundRect(x-r, y-r, r*2, r*2, 10, true, true);
    ctx.shadowBlur = 0;
    ctx.font='20px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(icon, x, y-2);

    // label
    ctx.font='bold 10px Segoe UI'; ctx.fillStyle='#eaf6ff';
    const label = it.label.length > 16 ? it.label.slice(0,15)+'…' : it.label;
    ctx.fillText(label, x, y+r+14);

    // QR marks
    if(it.kind==='qr-good' || it.kind==='qr-bad'){
      ctx.fillStyle = it.kind==='qr-good' ? '#4ade80' : '#fb7185';
      ctx.font='bold 16px Segoe UI';
      ctx.fillText(it.kind==='qr-good' ? '✓' : '!', x+14, y-14);
    }
    ctx.restore();
  }

  function drawPlayer(isBoss){
    const p = state.player;
    ctx.save();
    // shadow
    ctx.fillStyle='rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(p.x, H-78, 28, 8, 0, 0, Math.PI*2); ctx.fill();

    // invuln flicker
    if (state.invuln > 0 && Math.floor(state.time*20)%2===0) ctx.globalAlpha = 0.45;

    // body/shield
    ctx.shadowColor='#2dd4bf'; ctx.shadowBlur=18;
    ctx.fillStyle='#163a52'; ctx.strokeStyle='#67e8d8'; ctx.lineWidth=2;
    roundRect(p.x-24, p.y-26, 48, 52, 12, true, true);
    ctx.shadowBlur=0;

    // screen face
    ctx.fillStyle='#0a1c2d';
    roundRect(p.x-18, p.y-18, 36, 22, 6, true, false);
    ctx.fillStyle='#7ef2d8';
    ctx.fillRect(p.x-10, p.y-10, 6, 6);
    ctx.fillRect(p.x+4, p.y-10, 6, 6);
    ctx.fillStyle='#7ef2d8';
    ctx.fillRect(p.x-8, p.y+4, 16, 3);

    // antenna
    ctx.strokeStyle='#93c5fd'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y-26); ctx.lineTo(p.x, p.y-38); ctx.stroke();
    ctx.fillStyle='#60a5fa'; ctx.beginPath(); ctx.arc(p.x,p.y-40,3,0,Math.PI*2); ctx.fill();

    // legs
    ctx.strokeStyle='#8cc7f0'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(p.x-8,p.y+26); ctx.lineTo(p.x-12,p.y+38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x+8,p.y+26); ctx.lineTo(p.x+12,p.y+38); ctx.stroke();

    // label
    ctx.fillStyle='#dff7ff'; ctx.font='bold 10px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('TU', p.x, p.y+52);

    if (isBoss) {
      // ammo indicator
      ctx.fillStyle='#bfe8ff'; ctx.font='bold 12px Segoe UI';
      ctx.fillText('Scuturi: ' + state.ammo + '  (Space)', p.x, p.y-52);
    }
    ctx.restore();
  }

  function drawProgressCounter(collected, needed, label){
    ctx.save();
    ctx.fillStyle='rgba(11,31,51,0.85)';
    roundRect(W/2-140, H-52, 280, 38, 10, true, false);
    ctx.strokeStyle='rgba(110,231,215,0.4)'; ctx.stroke();
    ctx.fillStyle='#e9f7ff'; ctx.font='bold 16px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(`${label}: ${collected} / ${needed}`, W/2, H-33);
    ctx.restore();
  }

  function throwHook(x,y){
    const msgs = [
      'URGENT: Cont blocat!',
      'Ai câștigat un premiu!',
      'Click aici ACUM!',
      'Verifică parola ta!',
      'Factură neplătită!',
      'Pachet reținut!',
      'Confirmă datele!',
      'Ofertă 1 minut!'
    ];
    state.hooks.push({
      x, y, vx:rand(-60,60), vy:rand(40,90), gravity: 220,
      r:18, swing:rand(0,Math.PI*2), dead:false,
      text: pick(msgs)
    });
  }

  function drawHooks(){
    for(const h of state.hooks){
      ctx.save();
      // fishing line
      ctx.strokeStyle='#b7d7ea';
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(h.x, h.y-90);
      // wavy line
      const midY = h.y-45;
      ctx.quadraticCurveTo(h.x + Math.sin(h.swing)*12, midY, h.x, h.y-18);
      ctx.stroke();

      // hook
      ctx.strokeStyle='#d6e6f2';
      ctx.lineWidth=3;
      ctx.beginPath();
      ctx.arc(h.x, h.y-6, 10, Math.PI*0.1, Math.PI*1.2);
      ctx.lineTo(h.x-8, h.y-18);
      ctx.stroke();
      // barb
      ctx.beginPath();
      ctx.moveTo(h.x+9, h.y-4);
      ctx.lineTo(h.x+14, h.y-10);
      ctx.lineTo(h.x+13, h.y+1);
      ctx.stroke();

      // envelope/letter attached to hook (phishing lure)
      ctx.shadowColor='#fb7185'; ctx.shadowBlur=12;
      ctx.fillStyle='#fff3d6';
      ctx.strokeStyle='#fb7185';
      ctx.lineWidth=2;
      roundRect(h.x-22, h.y+2, 44, 30, 4, true, true);
      ctx.shadowBlur=0;
      // envelope flap
      ctx.beginPath();
      ctx.moveTo(h.x-22, h.y+2);
      ctx.lineTo(h.x, h.y+20);
      ctx.lineTo(h.x+22, h.y+2);
      ctx.strokeStyle='#e89a4a'; ctx.lineWidth=1.5; ctx.stroke();
      // phishing text on letter
      ctx.fillStyle='#b91c1c';
      ctx.font='bold 7px Segoe UI';
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      // wrap small
      const t = h.text;
      ctx.fillText(t.length>16 ? t.slice(0,16) : t, h.x, h.y+23);
      if (t.length>16) ctx.fillText(t.slice(16,32), h.x, h.y+30);

      // red exclamation badge
      ctx.fillStyle='#ef4444';
      ctx.beginPath(); ctx.arc(h.x+20, h.y+2, 8, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle='#fff'; ctx.font='bold 11px Segoe UI'; ctx.fillText('!', h.x+20, h.y+3);

      ctx.restore();
    }
  }

  function drawBoss(){
    const b = state.boss;
    if (!b) return;
    ctx.save();
    const flash = b.hitFlash > 0;
    // hover shadow
    ctx.fillStyle='rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(b.x, b.y+90, 90, 16, 0, 0, Math.PI*2); ctx.fill();

    // body
    ctx.shadowColor = flash ? '#fff' : '#fb7185';
    ctx.shadowBlur = flash ? 30 : 18;
    ctx.fillStyle = flash ? '#7a2a3a' : '#3a1a2a';
    ctx.strokeStyle = flash ? '#fecaca' : '#fb7185';
    ctx.lineWidth=3;
    roundRect(b.x-90, b.y-70, 180, 130, 18, true, true);
    ctx.shadowBlur=0;

    // chest panel
    ctx.fillStyle='#1a0f18'; ctx.strokeStyle='#fda4af'; ctx.lineWidth=1.5;
    roundRect(b.x-55, b.y-10, 110, 50, 8, true, true);
    ctx.fillStyle='#ffb4c0'; ctx.font='bold 14px Segoe UI'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('ROBOT PHISHER', b.x, b.y+8);
    ctx.fillStyle='#fb7185'; ctx.font='11px Segoe UI';
    ctx.fillText('⚠ MALWARE / PHISHING ⚠', b.x, b.y+28);

    // head / visor
    ctx.fillStyle='#23111b'; ctx.strokeStyle='#fb7185'; ctx.lineWidth=2;
    roundRect(b.x-55, b.y-58, 110, 44, 10, true, true);
    // eyes
    ctx.fillStyle= flash ? '#fff' : '#ff6b81';
    ctx.shadowColor='#ff6b81'; ctx.shadowBlur=12;
    ctx.fillRect(b.x-32, b.y-44, 20, 10);
    ctx.fillRect(b.x+12, b.y-44, 20, 10);
    ctx.shadowBlur=0;
    // angry brows
    ctx.strokeStyle='#ff8fa0'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(b.x-36,b.y-52); ctx.lineTo(b.x-10,b.y-46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+36,b.y-52); ctx.lineTo(b.x+10,b.y-46); ctx.stroke();

    // antenna
    ctx.strokeStyle='#fda4af'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(b.x,b.y-70); ctx.lineTo(b.x,b.y-92); ctx.stroke();
    ctx.fillStyle='#fb7185'; ctx.beginPath(); ctx.arc(b.x,b.y-95,5,0,Math.PI*2); ctx.fill();
    // signal waves
    ctx.strokeStyle='rgba(251,113,133,0.5)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.arc(b.x,b.y-95,12,Math.PI*1.2,Math.PI*1.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(b.x,b.y-95,20,Math.PI*1.2,Math.PI*1.8); ctx.stroke();

    // arms
    ctx.strokeStyle='#d9a0ad'; ctx.lineWidth=8; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(b.x-90,b.y-10); ctx.lineTo(b.x-130,b.y+25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+90,b.y-10); ctx.lineTo(b.x+130,b.y+25); ctx.stroke();
    // claw hands holding fishing rods
    ctx.lineWidth=3; ctx.strokeStyle='#cbd5e1';
    // left rod
    ctx.beginPath(); ctx.moveTo(b.x-130,b.y+20); ctx.lineTo(b.x-160,b.y-60); ctx.stroke();
    // right rod
    ctx.beginPath(); ctx.moveTo(b.x+130,b.y+20); ctx.lineTo(b.x+160,b.y-60); ctx.stroke();

    // fishing line from rods to top area
    ctx.strokeStyle='rgba(220,235,245,0.7)'; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.moveTo(b.x-160,b.y-60); ctx.quadraticCurveTo(b.x-120,b.y-20,b.x-40,b.y+60); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x+160,b.y-60); ctx.quadraticCurveTo(b.x+120,b.y-20,b.x+40,b.y+60); ctx.stroke();

    // label
    ctx.fillStyle='#ffd7de'; ctx.font='bold 12px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('Trimite cârlige de phishing!', b.x, b.y-112);

    ctx.restore();
  }

  function drawBossArena(){
    drawBackground();
    // darker arena mood
    ctx.save();
    ctx.fillStyle='rgba(30,8,16,0.22)';
    ctx.fillRect(0,0,W,H);
    // warning stripes top
    for(let i=0;i<W;i+=40){
      ctx.fillStyle = (Math.floor(i/40)%2===0) ? 'rgba(251,113,133,0.10)' : 'rgba(251,191,36,0.06)';
      ctx.fillRect(i,0,40,10);
    }
    ctx.fillStyle='rgba(255,210,220,0.85)';
    ctx.font='16px Segoe UI'; ctx.textAlign='center';
    ctx.fillText('Boss Final: evită cârligele de phishing și lovește cu Space!', W/2, 44);
    ctx.restore();
  }

  function drawBossHud(){
    const b = state.boss;
    if(!b) return;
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

  function drawParticlesAndFloaters(dt){
    for(const p of state.particles){
      p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.life -= dt;
      ctx.globalAlpha = clamp(p.life/p.max,0,1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    state.particles = state.particles.filter(p=>p.life>0);
    for(const f of state.floatingTexts){
      f.y += f.vy*dt; f.life -= dt;
      ctx.globalAlpha = clamp(f.life,0,1);
      ctx.fillStyle = f.color;
      ctx.font='bold 16px Segoe UI'; ctx.textAlign='center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    state.floatingTexts = state.floatingTexts.filter(f=>f.life>0);
  }

  // ---------- INPUT ----------
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    state.keys[k] = true;
    if (['arrowleft','arrowright','arrowup','arrowdown',' ','w','a','s','d'].includes(k) || k==='spacebar') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    state.keys[k] = false;
  });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    state.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    state.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    state.mouse.down = true;
    if (state.screen === 'playing' && state.level && state.level.type === 'boss' && state.ammo > 0 && state.boss && state.boss.hp > 0) {
      state.ammo--;
      state.shots.push({x:state.player.x, y:state.player.y-30, vy:-420, r:10});
      spawnParticles(state.player.x,state.player.y-20,'#60a5fa',6);
    }
  });
  window.addEventListener('mouseup', () => { state.mouse.down = false; });

  // ---------- MAIN LOOP ----------
  let last = 0;
  function loop(ts){
    const dt = Math.min(0.033, (ts-last)/1000 || 0.016);
    last = ts;
    state.time += dt;

    // parallax DOM subtle drift via mouse
    // (parallax.js handles pointer; we keep it active)

    if (state.messageTimer > 0){
      state.messageTimer -= dt*1000;
      if (state.messageTimer <= 0) hideMessage();
    }

    if (state.invuln > 0) state.invuln -= dt;

    if (state.screen === 'playing' && state.level && state.level.update){
      state.level.update(dt);
    } else if (state.screen === 'menu' || state.screen === 'intro' || state.screen === 'between' || state.screen === 'gameover' || state.screen === 'win' || state.screen === 'quiz') {
      // draw idle background behind overlay
      drawBackground();
      if (state.level && state.level.draw) {
        // faint level-specific backdrop
      } else {
        // menu preview
        ctx.save();
        ctx.fillStyle='rgba(160,220,255,0.75)';
        ctx.font='18px Segoe UI'; ctx.textAlign='center';
        ctx.fillText('Cyber Shield: învață să te aperi online', W/2, 52);
        ctx.restore();
      }
    }

    if (state.screen === 'playing' && state.level && state.level.draw){
      ctx.clearRect(0,0,W,H);
      state.level.draw();
      drawParticlesAndFloaters(dt);
    } else {
      // draw background + particles for non-playing screens too
      // (already drawn above for menu states)
      if (state.screen === 'playing') { /* handled */ }
      else {
        drawParticlesAndFloaters(dt);
      }
    }

    requestAnimationFrame(loop);
  }

  function initCanvasDecor(){
    state.stars = Array.from({length:90},()=>({x:rand(0,W),y:rand(0,H-140),r:rand(0.6,2.2),s:rand(10,35),a:rand(0.2,0.9)}));
  }

  // ---------- INIT ----------
  initCanvasDecor();
  setupDOMParallax();
  syncHud();
  startMenu();
  requestAnimationFrame(loop);

})();
