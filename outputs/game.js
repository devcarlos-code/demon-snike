    const cv = document.getElementById('c'), ctx = cv.getContext('2d'), $ = id => document.getElementById(id);
    const TAU = Math.PI * 2,ECLIPSE_DURATION=6, wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI, rnd = (a, b) => a + Math.random() * (b - a), dst = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const mobileMQ=matchMedia('(pointer: coarse)');
    const hasTouchInput=()=>mobileMQ.matches||navigator.maxTouchPoints>0||('ontouchstart' in window);
    const autoLowEnd=(navigator.deviceMemory&&navigator.deviceMemory<=6)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=6);
    const isPlainRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
    const safeNonNegative=value=>{const number=Number(value);return Number.isFinite(number)?Math.max(0,number):0};
    let mobile=hasTouchInput();
    // ---- Ajustes del jugador (perfil ▸ ajustes) ----
    const SETTINGS_KEY='demon_snike_settings_v1';
    const GFX_PRESETS={low:{enemies:10,shots:70,parts:28},mid:{enemies:mobile?13:16,shots:mobile?90:110,parts:mobile?44:58},high:{enemies:mobile?16:22,shots:mobile?115:150,parts:mobile?62:84}};
    const SETTINGS_DEFAULTS={quality:'auto',resolution:100,particles:true,shake:true,reduceMotion:false,contrast:false,sound:true,musicVolume:66,sfxVolume:80,minimap:true,fps:false};
    let settings={...SETTINGS_DEFAULTS};
    try{const stored=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'null');if(isPlainRecord(stored))settings={...SETTINGS_DEFAULTS,...stored}}catch(error){console.warn('No se pudieron leer los ajustes guardados',error)}
    if(!['auto','low','mid','high'].includes(settings.quality))settings.quality='auto';
    {const value=Number(settings.resolution);settings.resolution=Number.isFinite(value)?Math.max(50,Math.min(100,Math.round(value/10)*10)):SETTINGS_DEFAULTS.resolution}
    for(const key of ['particles','shake','reduceMotion','contrast','sound','minimap','fps'])if(typeof settings[key]!=='boolean')settings[key]=SETTINGS_DEFAULTS[key];
    for(const key of ['musicVolume','sfxVolume']){const value=Number(settings[key]);settings[key]=Number.isFinite(value)?Math.max(0,Math.min(100,value)):SETTINGS_DEFAULTS[key]}
    let lowEndDevice=autoLowEnd;
    let MAX_ACTIVE_ENEMIES=10,MAX_ACTIVE_SHOTS=70,FX_PART_LIMIT=28;
    function gfxLevel(){return settings.quality!=='auto'?settings.quality:(autoLowEnd?'low':(mobile?'mid':'high'))}
    function refreshGraphicsLimits(){const preset=GFX_PRESETS[gfxLevel()];lowEndDevice=gfxLevel()==='low';MAX_ACTIVE_ENEMIES=preset.enemies;MAX_ACTIVE_SHOTS=preset.shots;FX_PART_LIMIT=preset.parts}
    function saveSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));return true}catch(error){toast('NO SE PUDIERON GUARDAR LOS AJUSTES');return false}}
    let gameMode='survival';
    let campaignStartLevel=1;
    let campaignUnlocked=1,campaignCompleted=false,campaignResults={};let campaignLevelTime=0,campaignLevelKills=0,campaignResultShown=false;
    let growthStacks=0,cobra={phase:0,t:0,target:null,angle:0,hit:false,requested:false},cameraZoom=1,titan={active:0,cooldown:0,pulse:0,baseScale:0};
    const MAX_ACTIVE_POOLS=14,MAX_FLOATING_TEXT=64,MAX_GRASS_TRACKS=180;
    const grassTracks=[],lastGrassPointBySnake=new Map();
    let W,H,WORLD_W=0,WORLD_H=0,sc=1,dpr=1,bgc=null,groundPattern=null,ambientOverlay=null,eclipseLensCanvas=null,eclipseLensCtx=null,eclipseLensLastAt=-Infinity,resizeTimer=0,_ps='title',_ls='',camX=0,camY=0,currentMapTheme=0;
    function targetDpr(){const level=gfxLevel(),maxDpr=level==='low'?.75:level==='mid'?(mobile?.9:1):1.15;return Math.min(devicePixelRatio||1,maxDpr)*settings.resolution/100}
    function resize() {
      const nextDpr = targetDpr();
      const r = cv.getBoundingClientRect();
      if(r.width===W&&r.height===H&&nextDpr===dpr)return false;
      const oldWorldW=WORLD_W,oldWorldH=WORLD_H;
      dpr=nextDpr;W=r.width;H=r.height;
      const nextWorldW=W*4.2,nextWorldH=H*4.2;
      if(oldWorldW>0&&oldWorldH>0&&pl&&Array.isArray(pl.P)&&pl.P.length){
        const sx=nextWorldW/oldWorldW,sy=nextWorldH/oldWorldH;
        const scalePositions=entity=>{
          if(!entity||!Array.isArray(entity.P))return;
          entity.P.forEach(p=>{p.x=Math.max(20,Math.min(nextWorldW-20,p.x*sx));p.y=Math.max(20,Math.min(nextWorldH-20,p.y*sy))});
        };
        scalePositions(pl);en.forEach(scalePositions);
        fields.forEach(field=>{field.x=Math.max(20,Math.min(nextWorldW-20,field.x*sx));field.y=Math.max(20,Math.min(nextWorldH-20,field.y*sy))});
        meteors.forEach(m=>{m.x*=sx;m.y*=sy;m.tx*=sx;m.ty*=sy});
        shots.forEach(s=>{s.x*=sx;s.y*=sy});
        // Recalibrar la cámara junto con el mundo al cambiar el tamaño/orientación.
        camX*=sx;camY*=sy;cameraReady=false;
      }
      WORLD_W=nextWorldW;WORLD_H=nextWorldH;
      cv.width=Math.max(1,W*dpr);cv.height=Math.max(1,H*dpr);
      sc=Math.max(.65,Math.min(1.15,Math.min(W,H)/640));
      eclipseLensCanvas=null;eclipseLensCtx=null;eclipseLensLastAt=-Infinity;
      buildBG(currentMapTheme);
      return true;
    }
    function scheduleResize(){clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,120)}
    addEventListener('resize',scheduleResize);mobileMQ.addEventListener?.('change',()=>{mobile=hasTouchInput();scheduleResize()});resize();
    const ptr={x:W/2,y:H/2},joy={active:false,id:null,dx:0,dy:0},moveKeys=new Set();
    const BOSS_ARCHETYPES=[
      {name:'EL REY CARMESÍ',color:'#ff625e',glow:'#ff3d36',style:'fan',intro:'Un cazador brutal que concentra ráfagas directas'},
      {name:'LA MATRIARCA DE CENIZA',color:'#ffad62',glow:'#ff873b',style:'ring',intro:'Lanza anillos de fuego que cierran rutas de escape'},
      {name:'EL COLOSO DE HUESO',color:'#d7d5c8',glow:'#c8c0a8',style:'burst',intro:'Invoca guardianes y dispara salvas desde todas direcciones'},
      {name:'EL ABISMO VIVIENTE',color:'#ad83ff',glow:'#824cff',style:'spiral',intro:'Teje espirales de energía que cubren la arena'},
      {name:'EL SOBERANO ECLIPSADO',color:'#ff6fba',glow:'#ff3f9f',style:'mixed',intro:'Combina todas sus técnicas en una última prueba'}
    ];
    const CF = {
      basic: { hp: 72, v: 128, col: '#e8e8f2', n: 20 }, spitter: { hp: 62, v: 108, col: '#7dffa0', n: 20 }, dasher: { hp: 84, v: 120, col: '#ffd36b', n: 22 },
      armor: { hp: 285, v: 76, col: '#8fb4ff', n: 24, s: 1.15 }, split: { hp: 112, v: 124, col: '#d98bff', n: 22, s: 1.1 }, mini: { hp: 32, v: 182, col: '#d98bff', n: 12, s: .6 }, boss: { hp: 800, v: 96, col: '#ff6a5a', n: 34, s: 2 }
    };

    class Snake {
      constructor(x, y, o, k) {
        Object.assign(this, { k, sc: (o.s || 1) * sc, n: o.n, hp: o.hp, max: o.hp, v: o.v, col: o.col, bossType:o.bossType??0,bossName:o.bossName||'',bossGlow:o.bossGlow||o.col, bioSeed:Math.random()*TAU, R: [], SP: [], P: [], A: [], ph: 0, stun: 0, burn: 0, vuln: 0, chill: 0, flash: 0, cd: rnd(1, 2.5), st: 0, stT: 0, tel: 0, vx: 0, vy: 0, bc: 0, h: Math.random() * TAU, dead: false, lock: 0, boss: k === 'boss', pp: 1, ang: 0 });
        const silhouette=this.k==='boss'?.19:this.k==='armor'?.17:this.k==='dasher'?.13:.11;
        for (let i = 0; i < this.n; i++)this.R[i] = i ? (2 + 6.5 * Math.pow(1 - i / this.n, .9) + (i > 1 && i < 8 ? 1.4 * Math.sin((i - 2) / 6 * Math.PI) : 0)) * (1 + silhouette * Math.sin(i * 1.73 + this.bioSeed) + silhouette * .4 * Math.sin(i * .61 + this.bioSeed * 1.7)) : 12;
        for (let i = 1; i < this.n; i++)this.SP[i] = (this.R[i] + this.R[i - 1]) * .41;
        let px = x, py = y; for (let i = 0; i < this.n; i++) { if (i) { px -= Math.cos(this.h) * this.SP[i] * this.sc; py -= Math.sin(this.h) * this.SP[i] * this.sc } this.P.push({ x: px, y: py }); this.A.push(this.h) }
        const a = Math.round(this.n * .18), b = Math.round(this.n * .45);
        this.legs = [[a, -1, 0], [a, 1, 1], [b, 1, 0], [b, -1, 1]].map(([i, s, g]) => ({ i, s, g, f: null, a: null, b: null, t: 1 }));
      }
      want(l, lead) { const a = this.A[l.i], g = a + l.s * Math.PI / 2, fw = (l.i < this.n * .3 ? 10 : -4) * this.sc + lead, p = this.P[l.i]; return { x: p.x + Math.cos(a) * fw + Math.cos(g) * 27 * this.sc, y: p.y + Math.sin(a) * fw + Math.sin(g) * 27 * this.sc } }
      move(tx, ty, spd, turn, dt) {
        const hd = this.P[0], P = this.P;
        if(this.k==='p'&&(cobra.phase===1||cobra.phase===2||cobra.phase===4||cobra.phase===5)){
          if(cobra.phase===2&&cobra.target&&!cobra.target.dead){const prey=cobra.target.P[0],desired=Math.atan2(prey.y-hd.y,prey.x-hd.x),turnRate=10;cobra.angle=wrap(cobra.angle+Math.max(-turnRate*dt,Math.min(turnRate*dt,wrap(desired-cobra.angle))))}
          const a=cobra.angle,ax=Math.cos(a),ay=Math.sin(a),cx=cobra.anchorX,cy=cobra.anchorY,s=this.sc,pz=cobraPose();
          const reach=(34+pz.ext*44)*s,coilR=12*s,seg=Math.max(4*s,(Math.max(coilR+6*s,reach)-coilR)/6);
          this.h=a;this.A[0]=a;hd.x=cx+ax*reach;hd.y=cy+ay*reach;
          for(let i=1;i<this.n;i++){
            if(i<=6){
              const k=i/6,flick=cobra.phase===5?Math.cos(cobra.t*16):Math.sin(performance.now()*.007);
              const und=(Math.sin(k*Math.PI*1.4+cobra.t*2.2)+Math.sin(k*Math.PI*2.3-cobra.t*1.4)*.24)*(1.1+pz.neck*1.3)*s*(1-k*.4)*flick;
              P[i].x=hd.x-ax*seg*i-ay*und;P[i].y=hd.y-ay*seg*i+ax*und;this.A[i]=a+und*.05/s;
            }else{const j=i-6,theta=a+Math.PI+j*.6+Math.sin(j*.72+cobra.t*2)*.08,rad=coilR+j*.55*s+Math.sin(j*.53+cobra.t)*.8*s;P[i].x=cx+Math.cos(theta)*rad;P[i].y=cy+Math.sin(theta)*rad;this.A[i]=theta+Math.PI/2}
          }
          this.legs.forEach(l=>{if(l.f){l.f.x=P[l.i].x;l.f.y=P[l.i].y}});
          return;
        }
        const df = wrap(Math.atan2(ty - hd.y, tx - hd.x) - this.h);
        this.h += Math.max(-turn * dt, Math.min(turn * dt, df)); this.ph += spd * dt * .045;
        const A0 = this.h + Math.sin(this.ph * 2 + this.bioSeed) * .4 * Math.min(1, spd / 150) + Math.sin(this.ph * .71 + this.bioSeed * 1.9) * .055 * Math.min(1,spd/90), dc = Math.pow(.02, dt); this.vx *= dc; this.vy *= dc;
        hd.x = Math.max(20, Math.min(WORLD_W-20,hd.x+ (Math.cos(A0) * spd + this.vx) * dt)); hd.y = Math.max(20, Math.min(WORLD_H-20,hd.y+ (Math.sin(A0) * spd + this.vy) * dt));
        this.A[0] = A0;
        for (let i = 1; i < this.n; i++) { const an = Math.atan2(P[i - 1].y - P[i].y, P[i - 1].x - P[i].x), df2 = Math.max(-.3, Math.min(.3, wrap(an - this.A[i - 1]))); this.A[i] = this.A[i - 1] + df2; P[i].x = P[i - 1].x - Math.cos(this.A[i]) * this.SP[i] * this.sc; P[i].y = P[i - 1].y - Math.sin(this.A[i]) * this.SP[i] * this.sc }
        this.legs.forEach(l => {
          const w = this.want(l, spd / 60 * 5); if (!l.f) { l.f = { ...w }; l.a = { ...w }; l.b = { ...w } }
          if (l.t >= 1) { const d = Math.hypot(w.x - l.f.x, w.y - l.f.y); let busy=false; for(let j=0;j<this.legs.length;j++){const o=this.legs[j];if(o!==l&&o.g!==l.g&&o.t<1){busy=true;break}} if (d > 20 * this.sc && (!busy || d > 42 * this.sc)) { l.a = { ...l.f }; l.b = { x: w.x, y: w.y }; l.t = 0 } }
          else { l.t = Math.min(1, l.t + dt / (.13 / (1 + spd / 60 * .06))); const q = l.t * l.t * (3 - 2 * l.t); l.f.x = l.a.x + (l.b.x - l.a.x) * q; l.f.y = l.a.y + (l.b.y - l.a.y) * q }
        });
      }
      ik(l) {
        const g = this.A[l.i] + l.s * Math.PI / 2, nx = Math.cos(g), ny = Math.sin(g), s = this.sc, p = this.P[l.i], sx = p.x + nx * this.R[l.i] * s * .6, sy = p.y + ny * this.R[l.i] * s * .6, l1 = 20 * s, l2 = 23 * s;
        const fx = l.f.x - sx, fy = l.f.y - sy, d = Math.hypot(fx, fy) || 1, dm = Math.min(d, l1 + l2 - .5), ux = fx / d, uy = fy / d, aa = (l1 * l1 - l2 * l2 + dm * dm) / (2 * dm), hh = Math.sqrt(Math.max(0, l1 * l1 - aa * aa));
        let px = -uy, py = ux; if (px * nx + py * ny < 0) { px = -px; py = -py }
        return [sx, sy, sx + ux * aa + px * hh, sy + uy * aa + py * hh, sx + ux * dm, sy + uy * dm];
      }
      drawBone(targetCtx) {
        const c = targetCtx || ctx;
        const s = this.sc, hd = this.P[0], devour = this.devourScale == null ? 1 : Math.max(.08,Math.min(1,this.devourScale)), devourSpin = this.devourSpin || 0; c.lineJoin = 'round'; c.lineCap = 'round';
        c.strokeStyle = this.flash > 0 ? '#fff' : this.col; c.lineWidth = 1.3 * Math.max(1, s * .8); c.fillStyle = '#0a0710';
        if(this.boss){const pulse=1+Math.sin(performance.now()/150)*.1;c.save();c.globalCompositeOperation='lighter';c.globalAlpha=.5;c.strokeStyle=this.bossGlow;c.shadowColor=this.bossGlow;c.shadowBlur=lowEndDevice?8:26;for(let j=0,bossRings=lowEndDevice?3:5;j<bossRings;j++){c.lineWidth=(3.2-j*.42)*s;c.beginPath();c.ellipse(hd.x,hd.y,(34+j*15)*s*pulse,(23+j*11)*s*pulse,0,0,TAU);c.stroke()}c.fillStyle=this.bossGlow;c.shadowBlur=lowEndDevice?5:18;for(let horn=-1;horn<=1;horn++){const type=this.bossType||0,tipY=type===1?-30:type===2?-43:type===3?-34:type===4?-46:-38,tipX=horn*(type===3?24:type===2?15:18)+(type===4?horn*5:0);c.beginPath();c.moveTo(hd.x+(horn*10-5)*s,hd.y-14*s);if(type===1){c.quadraticCurveTo(hd.x+horn*25*s,hd.y-28*s,hd.x+tipX*s,hd.y+tipY*s)}else{c.lineTo(hd.x+tipX*s,hd.y+tipY*s)}c.lineTo(hd.x+(horn*10+5)*s,hd.y-14*s);c.closePath();c.fill()}if(this.bossType===2||this.bossType===4){c.globalAlpha=.72;c.strokeStyle=this.bossType===2?'#eee6cf':'#ffd0ef';c.lineWidth=lowEndDevice?1.2:2;c.beginPath();c.moveTo(hd.x-13*s,hd.y-2*s);c.lineTo(hd.x,hd.y+5*s);c.lineTo(hd.x+13*s,hd.y-2*s);c.stroke()}for(let i=4;i<this.n-3;i+=lowEndDevice?6:4){const q=this.P[i],r=this.R[i]*s*2.1;c.globalAlpha=.17;c.beginPath();c.arc(q.x,q.y,r,0,TAU);c.stroke()}c.restore()}
        if (this.st === 1 && (this.k === 'dasher' || this.boss)) { c.save(); c.strokeStyle = 'rgba(255,60,40,.45)'; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(hd.x, hd.y); c.lineTo(hd.x + Math.cos(this.lock) * 420, hd.y + Math.sin(this.lock) * 420); c.stroke(); c.restore() }
        if(devour>.94)this.legs.forEach(l => { if (!l.f) return; const q = this.ik(l); c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); c.lineTo(q[4], q[5]); c.stroke(); c.beginPath(); c.arc(q[4], q[5], 1.8 * s, 0, TAU); c.fill(); c.stroke() });
        for (let i = this.n - 1; i >= 0; i--) {
          const src=this.P[i],r=this.R[i]*s*devour*(1+.1*Math.sin(devourSpin*2+i*.8)*(1-devour)),dx=src.x-hd.x,dy=src.y-hd.y,da=this.devourAngle==null?devourSpin*.12:this.devourAngle,ca=Math.cos(da),sa=Math.sin(da),along=dx*ca+dy*sa,across=-dx*sa+dy*ca,compress=.12+.88*devour,sideCompress=.38+.62*Math.sqrt(devour),px=hd.x+ca*along*compress-sa*across*sideCompress,py=hd.y+sa*along*compress+ca*across*sideCompress;c.beginPath();c.ellipse(px,py,Math.max(.3,r*(.72+.28*devour)),Math.max(.3,r*(1.15-.15*devour)),da,0,TAU);c.fill();c.stroke();
          if (this.k === 'armor' && i > 1 && i < this.n - 3) { c.beginPath(); c.arc(src.x, src.y, r * .6, this.A[i] - 1.2, this.A[i] + 1.2); c.lineWidth = 2.6; c.stroke(); c.lineWidth = 1.3 }
          if(devour>.94&&i>2&&i<this.n-3&&i%(lowEndDevice?5:3)===0){
            const seed=this.bioSeed||0,side=Math.sin(i*1.73+seed)>0?1:-1,a=this.A[i],nx=Math.cos(a+side*Math.PI/2),ny=Math.sin(a+side*Math.PI/2),length=1.55+.45*Math.sin(i*2.1+seed),bx=px+nx*r*.48,by=py+ny*r*.48,tx=px+nx*r*length-Math.cos(a)*r*.55,ty=py+ny*r*length-Math.sin(a)*r*.55,ex=px+nx*r*.72-Math.cos(a)*r*.72,ey=py+ny*r*.72-Math.sin(a)*r*.72;
            c.save();c.globalAlpha=.92;c.beginPath();c.moveTo(bx-Math.cos(a)*r*.28,by-Math.sin(a)*r*.28);c.quadraticCurveTo(bx+nx*r*.24,by+ny*r*.24,tx,ty);c.lineTo(ex,ey);c.closePath();c.fillStyle=this.flash>0?'#fff':this.col;c.strokeStyle='#14070b';c.lineWidth=Math.max(.8,s);c.fill();c.stroke();c.restore()
          }
        }
        c.save(); c.translate(hd.x, hd.y); c.rotate(this.devourAngle==null?this.A[0]+devourSpin*.12:this.devourAngle); c.scale(s*devour*(1+(this.devourWobble||0)),s*devour*(1-(this.devourWobble||0)*.55));
        if (this.boss) {c.save();c.globalAlpha=.22+Math.sin(performance.now()*.006)*.08;c.strokeStyle=this.bossGlow;c.lineWidth=3*sc;c.shadowColor=this.bossGlow;c.shadowBlur=26*sc;c.beginPath();c.arc(hd.x,hd.y,(34+Math.sin(performance.now()*.004)*4)*this.sc,0,TAU);c.stroke();c.restore();[-1, 1].forEach(sd => { c.beginPath(); c.moveTo(-2, sd * 9); c.lineTo(-14, sd * 18); c.moveTo(4, sd * 10); c.lineTo(0, sd * 20); c.stroke() });}
        else{
          const longSide=Math.cos(this.bioSeed||0)>0?1:-1;
          c.save();c.globalAlpha=.96;c.lineJoin='round';c.fillStyle='#19070b';c.strokeStyle=this.col;c.lineWidth=1.15;
          c.beginPath();c.moveTo(-5,longSide*3);c.quadraticCurveTo(-15,longSide*10,-24,longSide*25);c.quadraticCurveTo(-15,longSide*20,-8,longSide*8);c.closePath();c.fill();c.stroke();
          c.beginPath();c.moveTo(-7,-longSide*4);c.quadraticCurveTo(-13,-longSide*9,-17,-longSide*17);c.lineTo(-10,-longSide*12);c.lineTo(-6,-longSide*7);c.closePath();c.fill();c.stroke();
          c.fillStyle='#f0dfc3';c.strokeStyle='#251017';c.lineWidth=.6;
          c.beginPath();c.moveTo(8,-3);c.lineTo(15,-1);c.lineTo(10,3);c.closePath();c.fill();c.stroke();
          c.beginPath();c.moveTo(8,4);c.lineTo(13,3);c.lineTo(11,7);c.closePath();c.fill();c.stroke();c.restore()
        }
        const tl = this.tel > 0,attackPulse=Math.max(0,Math.min(1,(this.attackT||0)/.22)); this.attackT=Math.max(0,(this.attackT||0)-1/60); c.shadowColor = tl ? this.boss?(this.bossGlow||'#ff2a1a'):'#ff2a1a' : this.col; c.shadowBlur = lowEndDevice?(tl?2:0):(tl?14:6); c.fillStyle = tl ? (this.bossGlow||'#ff2a1a') : this.col; if(this.boss&&attackPulse>.05){c.save();c.globalAlpha=attackPulse*.55;c.strokeStyle=this.bossGlow;c.lineWidth=lowEndDevice?1.5:2.5;c.beginPath();c.arc(0,0,(22+attackPulse*12),-.7,.7);c.stroke();c.restore()}
        [-1, 1].forEach((sd,index) => { const eyeBias=Math.sin(this.bioSeed+index*2.7);c.beginPath();c.ellipse(3.5+eyeBias*1.4,sd*6.2*(index?.9:1.13),tl?3.2:1.8,tl?2.2:1.35,eyeBias*.12,0,TAU);c.fill() });
        c.restore();
        if (this.hp < this.max && !this.boss) { const w = 34 * s; c.fillStyle = '#200'; c.fillRect(hd.x - w / 2, hd.y - 24 * s, w, 3); c.fillStyle = this.col; c.fillRect(hd.x - w / 2, hd.y - 24 * s, w * Math.max(0, this.hp / this.max), 3) }
      }
    }

    let pl, en = [], shots = [], parts = [], tents = [], spawnQ = [], bossDue=false, bossSpawned=false, lvl = 0, score=0,best=lsGet(),state='title', fury = 0, hp = 100, inv = 0, guard = 0, guardFlash = 0, shake = 0, wf = 0, rf = 0, dash = 0, breath = 0, pm = 0, nova = null, clearT = 0, dashHit = new Set(), pops = [], streak = 0, streakT = 0, slow = 1, overAt = 0;
    const SLOT_KEYS=['a','s','d','f'],STARTER_LOADOUT=['dash','breath','shadows'];
    const SKILL_CATALOG=[
      {id:'dash',name:'Embestida',icon:'⚡',tier:'INICIAL',price:0,cooldown:.7,effect:'dash',description:'Carga hacia delante y atraviesa enemigos.'},
      {id:'breath',name:'Aliento',icon:'🔥',tier:'INICIAL',price:0,cooldown:2.8,effect:'breath',description:'Quema a los enemigos que tengas delante.'},
      {id:'shadows',name:'Sombras',icon:'👁',tier:'INICIAL',price:0,cooldown:3.8,effect:'shadows',description:'Golpea y aturde a varios enemigos cercanos.'},
      {id:'nova',name:'Nova',icon:'✦',tier:'ÉPICA',price:3800,cooldown:0,furyCost:100,effect:'nova',description:'Libera una nova estelar: una onda expansiva de energía cósmica que repele y daña a los enemigos.'},
      {id:'soul_lance',name:'Lanza espectral',icon:'☄',tier:'COMÚN',price:450,cooldown:3.4,effect:'soul_lance',description:'Lanza energía espectral contra hasta tres enemigos cercanos y los deja aturdidos.'},
      {id:'iron_ward',name:'Égida de hierro',icon:'🛡',tier:'COMÚN',price:550,cooldown:9,effect:'iron_ward',description:'Un escudo temporal absorbe el siguiente golpe.'},
      {id:'ember_ring',name:'Anillo de brasas',icon:'🌋',tier:'ÉPICA',price:850,cooldown:7.5,effect:'ember_ring',description:'Deja un anillo de brasas ardientes que se expande, empuja y quema a los enemigos que lo cruzan.'},
      {id:'void_chain',name:'Cadena abisal',icon:'⛓',tier:'RARA',price:1200,cooldown:6.8,effect:'void_chain',description:'Conecta a varios enemigos con cadenas abisales, les inflige daño y los inmoviliza.'},
      {id:'void_rift',name:'Falla del vacío',icon:'🌀',tier:'LEGENDARIA',price:1900,cooldown:13,effect:'void_rift',description:'Abre un vórtice que atrae enemigos, los daña mientras los succiona y estalla al cerrarse.'},
      {id:'cataclysm',name:'Cataclismo',icon:'☄️',tier:'LEGENDARIA',price:2100,cooldown:14,effect:'cataclysm',description:'Invoca un meteorito sobre el enemigo más cercano o el punto al que apuntas.'},
      {id:'frost_bloom',name:'Floración glacial',icon:'❄️',tier:'ÉPICA',price:900,cooldown:10,effect:'frost_bloom',description:'Brotan escarchas que ralentizan, congelan y dejan vulnerables a los enemigos cercanos.'},
      {id:'venom_storm',name:'Tormenta tóxica',icon:'☣️',tier:'ÉPICA',price:1450,cooldown:12,effect:'venom_storm',description:'Desata una nube venenosa persistente que envenena, quema y ralentiza a los enemigos que la respiran.'},
      {id:'blood_siphon',name:'Pacto sanguíneo',icon:'🩸',tier:'RARA',price:1350,cooldown:15,effect:'blood_siphon',description:'Drena la fuerza de los enemigos y restaura tu vida.'},
      {id:'gravity_well',name:'Pozo gravitatorio',icon:'🪐',tier:'LEGENDARIA',price:2300,cooldown:16,effect:'gravity_well',description:'Abre un pozo que atrae a los enemigos hacia su centro, los aplasta y los deja vulnerables.'},
      {id:'meteor_swarm',name:'Lluvia de meteoros',icon:'☄️',tier:'LEGENDARIA',price:2600,cooldown:18,effect:'meteor_swarm',description:'Invoca una cadena de impactos explosivos en la arena.'},
      {id:'mirror_skin',name:'Piel de espejo',icon:'🔮',tier:'LEGENDARIA',price:2900,cooldown:22,effect:'mirror_skin',description:'Refuerza tu cuerpo, bloquea impactos y te vuelve invulnerable durante unos instantes.'},
      {id:'soul_reaper',name:'Segador de almas',icon:'💀',tier:'MÍTICA',price:3400,cooldown:20,effect:'soul_reaper',description:'Siega en un arco frontal: ejecuta al instante a los enemigos debilitados y desgarra a los jefes.'},
      {id:'eclipse',name:'Eclipse absoluto',icon:'🌑',tier:'MÍTICA',price:3900,cooldown:75,effect:'eclipse',description:'Invoca una singularidad global que atrae y daña a la horda; se desvanece en 6 segundos.'},
      {id:'dragon_beam',name:'Rayo del dragón',icon:'🐉',tier:'ÉPICA',price:1550,cooldown:9.5,effect:'dragon_beam',description:'Concentra energía y dispara un rayo frontal que atraviesa a los enemigos, los quema y los empuja.'},
      {id:'rune_prison',name:'Prisión rúnica',icon:'🔷',tier:'ÉPICA',price:1750,cooldown:13,effect:'rune_prison',description:'Marca hasta tres enemigos cercanos con sellos rúnicos, los encierra y los inmoviliza mientras reciben daño.'}
    ];
    const skillById=id=>SKILL_CATALOG.find(x=>x.id===id)||null;
    const cd = { a: 0, s: 0, d: 0, f: 0 }, MAXCD = { a: .7, s: 2.8, d: 3.8, f: 0 };
    const U0={dA:1,dS:1,dD:1,cd:1,spd:1,def:1,fury:1,life:0,combo:1,tn:4};
    const SAVE_KEY='arena_serpientes_save_v2', SURVIVAL_BACKUP_KEY='arena_serpientes_survival_backup_v1', PROFILE_BACKUP_KEY='arena_serpientes_profile_backup_v1';
    const MAX_SAVED_SESSIONS=10;
    function validProfileSave(value){return isPlainRecord(value)&&value.version===2}
    function loadSave(){
      let data={},primary=null,profileBackup=null;
      try{const raw=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(validProfileSave(raw))primary=raw}catch(error){console.warn('El guardado principal no se pudo leer; se comprobará el respaldo de perfil',error)}
      try{const raw=JSON.parse(localStorage.getItem(PROFILE_BACKUP_KEY)||'null');if(isPlainRecord(raw)&&raw.version===1&&raw.kind==='profile'&&Number.isFinite(Number(raw.savedAt))&&Number(raw.savedAt)>0&&validProfileSave(raw.profile)&&Number(raw.savedAt)===Number(raw.profile.savedAt))profileBackup=raw.profile}catch(error){console.warn('El respaldo del perfil no se pudo leer',error)}
      if(primary&&profileBackup)data=Number(profileBackup.savedAt)>Number(primary.savedAt)?profileBackup:primary;
      else data=primary||profileBackup||{};
      try{
        const backup=JSON.parse(localStorage.getItem(SURVIVAL_BACKUP_KEY)||'null');
        if(isPlainRecord(backup)&&backup.version===1&&backup.mode==='survival'&&isPlainRecord(backup.checkpoint)&&backup.checkpoint.mode==='survival'){
          const list=Array.isArray(data.sessions)?data.sessions.filter(isPlainRecord):[];
          const backupId=typeof backup.sessionId==='string'&&backup.sessionId?backup.sessionId:'survival-recovered';
          const index=list.findIndex(item=>item.id===backupId);
          const current=index>=0?list[index]:null;
          if(!current||(!current.ended&&(!current.checkpoint||(Number(backup.savedAt)||0)>(Number(current.updatedAt)||0)))){
            const recovered={id:backupId,name:'Supervivencia',mode:'survival',createdAt:backup.createdAt||backup.savedAt||Date.now(),updatedAt:backup.savedAt||Date.now(),level:backup.checkpoint.level||1,score:backup.checkpoint.score||0,checkpoint:backup.checkpoint,ended:false};
            if(index>=0)list[index]=recovered;else list.unshift(recovered);
            data.sessions=list;data.activeSessionId=recovered.id;
            console.warn('Se recuperó el progreso de Supervivencia desde el respaldo');
          }
        }
      }catch(error){console.warn('El respaldo de Supervivencia no se pudo leer',error)}
      return data;
    }
    let touchSkillSelection='';
    let saveData=loadSave();campaignUnlocked=Math.max(1,Math.min(100,Number(saveData.campaignUnlocked)||1));campaignCompleted=!!saveData.campaignCompleted;campaignResults=isPlainRecord(saveData.campaignResults)?Object.fromEntries(Object.entries(saveData.campaignResults).filter(([,value])=>isPlainRecord(value))):{};
    let skillFragments=safeNonNegative(saveData.skillFragments),skillMasteries=isPlainRecord(saveData.skillMasteries)?saveData.skillMasteries:{};for(const [id,value] of Object.entries(skillMasteries))skillMasteries[id]=Math.max(0,Math.min(5,safeNonNegative(value)));best=safeNonNegative(saveData.best);let coins=safeNonNegative(saveData.coins),legacyNova=Array.isArray(saveData.skillLoadout)&&saveData.skillLoadout.includes('nova')?['nova']:[],ownedSkills=[...new Set([...STARTER_LOADOUT,...legacyNova,...(Array.isArray(saveData.ownedSkills)?saveData.ownedSkills.filter(id=>typeof id==='string'&&skillById(id)):[])])],skillLoadout=Array.isArray(saveData.skillLoadout)?SLOT_KEYS.map((_,i)=>{const id=saveData.skillLoadout[i];return ownedSkills.includes(id)&&skillById(id)?id:''}):[...STARTER_LOADOUT];for(let i=0;i<skillLoadout.length;i++)if(skillLoadout[i]&&skillLoadout.indexOf(skillLoadout[i])!==i)skillLoadout[i]='';let shopBonusClaimed=!!(saveData.shopBonusClaimed||saveData.secretCodeUsed);
    const defaultStats={runs:0,kills:0,bosses:0,totalScore:0,bestLevel:1,upgrades:0,bestCombo:1};
    let stats={...defaultStats,...(isPlainRecord(saveData.stats)?saveData.stats:{})};
    for(const key of Object.keys(defaultStats)){const value=Number(stats[key]);stats[key]=Number.isFinite(value)?Math.max(key==='bestCombo'?1:0,value):defaultStats[key]}
    // Logros: desafíos persistentes con recompensa en monedas o fragmentos.
    let achievementsUnlocked=new Set(Array.isArray(saveData.achievements)?saveData.achievements.filter(id=>typeof id==='string'):[]);
    const ACHIEVEMENTS=[
      {id:'first_blood',icon:'🗡',name:'PRIMERA SANGRE',desc:'Derrota a tu primer enemigo.',test:()=>stats.kills>=1,reward:{coins:50}},
      {id:'hunter',icon:'🏹',name:'CAZADOR',desc:'Derrota 500 enemigos.',test:()=>stats.kills>=500,reward:{coins:300}},
      {id:'slayer',icon:'☠',name:'VERDUGO',desc:'Derrota 2500 enemigos.',test:()=>stats.kills>=2500,reward:{fragments:20}},
      {id:'boss1',icon:'♛',name:'CAZAJEFES',desc:'Derrota a tu primer jefe.',test:()=>stats.bosses>=1,reward:{coins:200}},
      {id:'boss5',icon:'🐲',name:'MATADRAGONES',desc:'Derrota 5 jefes.',test:()=>stats.bosses>=5,reward:{fragments:15}},
      {id:'lvl10',icon:'🎖',name:'VETERANO',desc:'Alcanza el nivel 10.',test:()=>stats.bestLevel>=10,reward:{coins:150}},
      {id:'lvl25',icon:'👑',name:'LEYENDA',desc:'Alcanza el nivel 25.',test:()=>stats.bestLevel>=25,reward:{fragments:25}},
      {id:'combo',icon:'⚡',name:'IMPARABLE',desc:'Alcanza una racha ×3.',test:()=>(stats.bestCombo||1)>=3,reward:{coins:250}},
      {id:'rich',icon:'◈',name:'ACADALADO',desc:'Reúne 5.000 monedas.',test:()=>coins>=5000,reward:{fragments:10}},
      {id:'runs10',icon:'♻',name:'INCANSABLE',desc:'Disputa 10 partidas.',test:()=>stats.runs>=10,reward:{coins:100}}
    ];
    function achvRewardText(a){return a.reward?((a.reward.coins?'+'+a.reward.coins+' ◈ ':'')+(a.reward.fragments?'+'+a.reward.fragments+' ◆':'')):''}
    function renderAchievements(){
      const list=$('achvList'),count=$('achvCount');if(!list)return;
      let done=0;
      list.innerHTML=ACHIEVEMENTS.map(a=>{
        const on=achievementsUnlocked.has(a.id);if(on)done++;
        const rw=achvRewardText(a).trim();
        return '<article class="achv-card'+(on?' is-on':'')+'"><i aria-hidden="true">'+a.icon+'</i><div class="achv-body"><b>'+a.name+'</b><small>'+a.desc+'</small><em>'+(on?'COMPLETADO':'RECOMPENSA '+rw)+'</em></div></article>'
      }).join('');
      if(count)count.textContent=done+'/'+ACHIEVEMENTS.length;
    }
    function checkAchievements(){
      let unlocked=false;
      for(const a of ACHIEVEMENTS){
        if(achievementsUnlocked.has(a.id))continue;
        let ok=false;try{ok=!!a.test()}catch(err){ok=false}
        if(!ok)continue;
        achievementsUnlocked.add(a.id);unlocked=true;
        if(a.reward&&a.reward.coins)coins+=a.reward.coins;
        if(a.reward&&a.reward.fragments)skillFragments+=a.reward.fragments;
        const rw=achvRewardText(a).trim();
        toast('LOGRO · '+a.name+(rw?' · '+rw:''));
        banner('LOGRO DESBLOQUEADO',a.name+(rw?' · '+rw:''));
        SFX.up();
      }
      if(unlocked){persist(false);renderAchievements();try{refreshHome()}catch(homeErr){}}
      return unlocked
    }
    const PLAYER_SKINS=[{id:'ember',name:'Carmesí',color:'#ff665e',price:0,icon:'🔥'},{id:'frost',name:'Escarcha',color:'#75dcff',price:12000,icon:'❄️'},{id:'venom',name:'Veneno',color:'#8cff8c',price:15000,icon:'☣️'},{id:'amethyst',name:'Amatista',color:'#c28bff',price:700,icon:'🔮'},{id:'gold',name:'Oro solar',color:'#ffd36b',price:950,icon:'☀️'},{id:'ocean',name:'Abismo',color:'#6f5cff',price:18000,icon:'🌊'},{id:'rose',name:'Rosa espectral',color:'#ff83bd',price:1500,icon:'🌸'},{id:'void',name:'Vacío',color:'#b8a1ff',price:22000,icon:'🌑'},{id:'toxic',name:'Toxina radiante',color:'#c5ff42',price:2600,icon:'🧪'},{id:'inferno',name:'Infierno',color:'#ff3d22',price:3000,icon:'🌋'},{id:'glacier',name:'Glaciar',color:'#a8f3ff',price:3400,icon:'🧊'},{id:'storm',name:'Tormenta',color:'#788cff',price:3800,icon:'🌩️'},{id:'bloodmoon',name:'Luna sangrienta',color:'#c51e55',price:28000,icon:'🌘'},{id:'celestial',name:'Celestial',color:'#fff0a8',price:5000,icon:'🌟'},{id:'neon',name:'Neón',color:'#ff4df0',price:5800,icon:'💠'},{id:'ancient',name:'Reliquia antigua',color:'#c49a63',price:6800,icon:'🏺'},{id:'fallen',name:'Caído',color:'#9b75e8',price:25000,icon:'✦'}];
    let ownedSkins=['ember'],selectedSkin='ember';
    try{const savedSkins=JSON.parse(localStorage.getItem('demon_snike_skins')||'{}');if(isPlainRecord(savedSkins)&&Array.isArray(savedSkins.owned))ownedSkins=[...new Set(['ember',...savedSkins.owned.filter(id=>PLAYER_SKINS.some(s=>s.id===id))])];if(isPlainRecord(savedSkins)&&PLAYER_SKINS.some(s=>s.id===savedSkins.selected)&&ownedSkins.includes(savedSkins.selected))selectedSkin=savedSkins.selected}catch(error){console.warn('No se pudieron cargar las pieles guardadas',error)}
    const activeSkin=()=>PLAYER_SKINS.find(s=>s.id===selectedSkin)||PLAYER_SKINS[0];
    function saveSkins(){try{localStorage.setItem('demon_snike_skins',JSON.stringify({owned:ownedSkins,selected:selectedSkin}));return true}catch(error){toast('NO SE PUDO GUARDAR LA PIEL');return false}}
    function skinPreviewSvg(){return '<canvas id="skinPreviewCanvas" width="640" height="380" role="img" aria-label="Vista previa del mismo modelo de serpiente que aparece durante la partida"></canvas>'}let skinPreviewSnake=null,skinPreviewSkinId=null,skinPreviewRaf=0;
    function buildSkinPreviewSnake(skin){let source=pl,previewSnake;if(source&&Array.isArray(source.P)&&source.P.length){previewSnake=Object.assign(Object.create(Object.getPrototypeOf(source)),source,{col:skin.color,P:source.P.map(p=>({...p})),A:source.A.slice(),R:source.R.slice(),SP:source.SP.slice(),legs:source.legs.map(l=>({...l,f:l.f?{...l.f}:null,a:l.a?{...l.a}:null,b:l.b?{...l.b}:null}))})}else{previewSnake=new Snake(WORLD_W/2,WORLD_H/2,{n:30,hp:1,v:0,col:skin.color,s:1.2},'p');previewSnake.h=-Math.PI/2;for(let frame=0;frame<150;frame++){const angle=-Math.PI/2+frame*.025;previewSnake.move(WORLD_W/2+Math.cos(angle)*90,WORLD_H/2+Math.sin(angle)*90,112,3.2,1/60)}}previewSnake.col=skin.color;previewSnake.previewSkin=true;previewSnake.previewSkinColor=skin.color;previewSnake.previewSpeciesId=skin.id;return previewSnake}
    function paintSnakeOn(canvas, snake){const g=canvas.getContext('2d');if(!g)return;g.clearRect(0,0,canvas.width,canvas.height);let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of snake.P){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y)}const pad=44,bw=Math.max(1,maxX-minX+pad*2),bh=Math.max(1,maxY-minY+pad*2),scale=Math.min(canvas.width/bw,canvas.height/bh,3);g.save();g.translate((canvas.width-(minX+maxX)*scale)/2,(canvas.height-(minY+maxY)*scale)/2);g.scale(scale,scale);drawDemon(performance.now(),g,snake);g.restore()}function paintSkinThumbs(grid){grid.querySelectorAll('.skin-preview[data-skin-preview]').forEach(el=>{const skin=PLAYER_SKINS.find(x=>x.id===el.dataset.skinPreview),old=el.querySelector('svg.skin-sample');if(!skin||!old)return;const cv=document.createElement('canvas');cv.className='skin-sample';cv.width=360;cv.height=200;cv.setAttribute('aria-hidden','true');old.replaceWith(cv);const ic=el.querySelector('span');if(ic)ic.style.display='none';try{paintSnakeOn(cv,buildSkinPreviewSnake(skin))}catch(error){}})}function drawSkinPreview(skin){const canvas=$('skinPreviewCanvas');if(!canvas)return;const previewCtx=canvas.getContext('2d');if(!previewCtx)return;if(!skinPreviewSnake||skinPreviewSkinId!==skin.id){skinPreviewSnake=buildSkinPreviewSnake(skin);skinPreviewSkinId=skin.id}const previewSnake=skinPreviewSnake;previewCtx.clearRect(0,0,canvas.width,canvas.height);const pts=previewSnake.P;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const p of pts){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y)}const pad=44,bw=Math.max(1,maxX-minX+pad*2),bh=Math.max(1,maxY-minY+pad*2),scale=Math.min(canvas.width/bw,canvas.height/bh,3);previewCtx.save();previewCtx.translate((canvas.width-(minX+maxX)*scale)/2,(canvas.height-(minY+maxY)*scale)/2);previewCtx.scale(scale,scale);drawDemon(performance.now(),previewCtx,previewSnake);previewCtx.restore()}
    function animateSkinPreview(){const modal=$('skinPreviewModal');if(!modal||modal.hidden){skinPreviewRaf=0;return}const skin=PLAYER_SKINS.find(s=>s.id===skinPreviewSkinId);if(skin)drawSkinPreview(skin);skinPreviewRaf=requestAnimationFrame(animateSkinPreview)}
    function openSkinPreview(id){const skin=PLAYER_SKINS.find(s=>s.id===id);if(!skin)return;const modal=$('skinPreviewModal'),stage=$('skinPreviewStage'),title=$('skinPreviewTitle'),desc=$('skinPreviewDescription'),action=$('skinPreviewAction');if(!modal||!stage||!title||!action)return;stage.style.setProperty('--skin-color',skin.color);stage.innerHTML=skinPreviewSvg();title.textContent=skin.name;desc.textContent=ownedSkins.includes(id)?(selectedSkin===id?'Esta es tu piel equipada.':'Ya la tienes desbloqueada. Puedes equiparla cuando quieras.'):'Vista previa de la apariencia. No se descuentan monedas.';action.textContent=ownedSkins.includes(id)?(selectedSkin===id?'EQUIPADA':'EQUIPAR'):'DESBLOQUEAR · ◈ '+skin.price.toLocaleString('es');action.disabled=selectedSkin===id;action.dataset.skinAction=id;skinPreviewSkinId=id;skinPreviewSnake=buildSkinPreviewSnake(skin);modal.hidden=false;drawSkinPreview(skin);if(skinPreviewRaf)cancelAnimationFrame(skinPreviewRaf);skinPreviewRaf=RM?0:requestAnimationFrame(animateSkinPreview)}function closeSkinPreview(){const modal=$('skinPreviewModal');if(modal)modal.hidden=true;if(skinPreviewRaf)cancelAnimationFrame(skinPreviewRaf);skinPreviewRaf=0;skinPreviewSnake=null;skinPreviewSkinId=null}
    function renderSkins(){const grid=$('skinGrid');if(!grid)return;grid.innerHTML=PLAYER_SKINS.map(s=>{const owned=ownedSkins.includes(s.id),active=selectedSkin===s.id;return '<article class="skin-card '+(active?'is-selected':'')+'"><div class="skin-preview" role="button" tabindex="0" data-skin-preview="'+s.id+'" aria-label="Ver vista previa de '+s.name+'" style="--skin-color:'+s.color+'"><span>'+s.icon+'</span><svg class="skin-sample" viewBox="0 0 180 100" aria-hidden="true"><path d="M35 68 C18 46 42 23 66 38 S110 78 137 53 S143 25 123 25"/><circle cx="35" cy="68" r="9"/><circle cx="53" cy="34" r="9"/><circle cx="76" cy="43" r="9"/><circle cx="98" cy="62" r="9"/><circle cx="121" cy="67" r="9"/><circle cx="143" cy="48" r="9"/><circle cx="136" cy="24" r="10"/><circle class="eye" cx="139" cy="21" r="2"/><circle class="eye" cx="132" cy="23" r="2"/></svg></div><b>'+s.name+'</b><small>'+(owned?(active?'EQUIPADA':'DESBLOQUEADA'):'◈ '+s.price.toLocaleString('es'))+'</small><button type="button" class="skin-preview-btn" data-skin-preview="'+s.id+'">VER CRIATURA</button><button type="button" data-skin-action="'+s.id+'" '+(!owned&&coins<s.price?'disabled':'')+'>'+(active?'EQUIPADA':owned?'EQUIPAR':'DESBLOQUEAR')+'</button></article>'}).join('');paintSkinThumbs(grid);const balance=$('skinBalance');if(balance)balance.textContent=coins.toLocaleString('es')}
    function chooseSkin(id){const skin=PLAYER_SKINS.find(s=>s.id===id);if(!skin)return;const wasOwned=ownedSkins.includes(id),previousCoins=coins,previousSkin=selectedSkin;if(!wasOwned){if(coins<skin.price){toast('NO TIENES SUFICIENTES MONEDAS');return}coins-=skin.price;ownedSkins.push(id)}selectedSkin=id;if(!saveSkins()){coins=previousCoins;selectedSkin=previousSkin;if(!wasOwned)ownedSkins=ownedSkins.filter(x=>x!==id);renderSkins();return}if(!wasOwned&&!persist(false)){coins=previousCoins;selectedSkin=previousSkin;ownedSkins=ownedSkins.filter(x=>x!==id);saveSkins();renderSkins();toast('NO SE PUDO GUARDAR LA COMPRA · NO SE DESCONTARON MONEDAS');return}renderSkins();renderShop();renderProfile();if(pl){pl.col=skin.color;pl.speciesId=skin.id}toast('CRIATURA EQUIPADA · '+skin.name)}
    let sessions=(Array.isArray(saveData.sessions)?saveData.sessions:[]).filter(isPlainRecord).filter(x=>typeof x.id==='string'&&x.id).map(x=>({...x,checkpoint:isPlainRecord(x.checkpoint)?x.checkpoint:null})),activeSessionId=typeof saveData.activeSessionId==='string'?saveData.activeSessionId:null;
    // Una sola ranura local de supervivencia. La campaña solo guarda progreso y resultados.
    sessions=sessions.filter(x=>(x.mode||x.checkpoint?.mode||'survival')==='survival').sort((a,b)=>(Number(b.updatedAt)||Number(b.createdAt)||0)-(Number(a.updatedAt)||Number(a.createdAt)||0));const protectedSession=sessions.find(x=>x.id===activeSessionId);sessions=sessions.slice(0,MAX_SAVED_SESSIONS);if(protectedSession&&!sessions.some(x=>x.id===protectedSession.id)){sessions[sessions.length-1]=protectedSession;sessions.sort((a,b)=>(Number(b.updatedAt)||Number(b.createdAt)||0)-(Number(a.updatedAt)||Number(a.createdAt)||0))}
    if(isPlainRecord(saveData.checkpoint)&&saveData.checkpoint.mode!=='campaign'&&!sessions.length){activeSessionId='legacy-'+Date.now().toString(36);sessions.push({id:activeSessionId,name:'Supervivencia',mode:'survival',createdAt:Date.now(),updatedAt:Date.now(),checkpoint:saveData.checkpoint,ended:false})}
    if(!sessions.some(x=>x.id===activeSessionId))activeSessionId=sessions[0]?.id||null;
    function trimSessionHistory(){while(sessions.length>MAX_SAVED_SESSIONS){const removable=sessions.filter(x=>x.id!==activeSessionId&&x.ended).sort((a,b)=>(Number(a.updatedAt)||Number(a.createdAt)||0)-(Number(b.updatedAt)||Number(b.createdAt)||0))[0];if(!removable)break;sessions=sessions.filter(x=>x.id!==removable.id)}}
    trimSessionHistory();
        function writeSurvivalBackup(checkpoint){
      if(!isPlainRecord(checkpoint)||checkpoint.mode!=='survival'||!activeSessionId)return false;
      try{
        const session=sessions.find(item=>item.id===activeSessionId);
        const payload={version:1,mode:'survival',sessionId:activeSessionId,createdAt:session?.createdAt||Date.now(),savedAt:Date.now(),checkpoint};
        localStorage.setItem(SURVIVAL_BACKUP_KEY,JSON.stringify(payload));
        const verified=JSON.parse(localStorage.getItem(SURVIVAL_BACKUP_KEY)||'null');
        return !!(verified&&verified.version===1&&verified.mode==='survival'&&verified.sessionId===activeSessionId&&verified.checkpoint&&verified.checkpoint.mode==='survival'&&verified.savedAt===payload.savedAt);
      }catch(error){console.warn('No se pudo verificar el respaldo de Supervivencia',error);return false}
    }
    function writeProfileBackup(snapshot){
      if(!validProfileSave(snapshot))return false;
      try{
        const profile={...snapshot,checkpoint:null,sessions:Array.isArray(snapshot.sessions)?snapshot.sessions.filter(isPlainRecord).map(session=>({...session,checkpoint:null})):[]};
        const payload={version:1,kind:'profile',savedAt:Number(profile.savedAt),profile};
        localStorage.setItem(PROFILE_BACKUP_KEY,JSON.stringify(payload));
        const verified=JSON.parse(localStorage.getItem(PROFILE_BACKUP_KEY)||'null');
        return !!(verified&&verified.version===1&&verified.kind==='profile'&&verified.savedAt===payload.savedAt&&validProfileSave(verified.profile)&&verified.profile.savedAt===profile.savedAt&&verified.profile.coins===profile.coins&&verified.profile.best===profile.best&&verified.profile.campaignUnlocked===profile.campaignUnlocked&&Array.isArray(verified.profile.ownedSkills)&&Array.isArray(verified.profile.skillLoadout)&&Array.isArray(verified.profile.sessions));
      }catch(error){console.warn('No se pudo verificar el respaldo independiente del perfil',error);return false}
    }
    function runSnapshot(){return {U:{...U},growthStacks, maxHp,mode:gameMode,level:Math.max(1,lvl),score,hp,fury,guard,loadout:[...skillLoadout],enemies:en.map(e=>({...e,P:e.P.map(q=>({...q})),A:[...e.A],R:[...e.R],SP:[...e.SP],legs:e.legs.map(l=>({...l,f:l.f&&{...l.f},a:l.a&&{...l.a},b:l.b&&{...l.b}}))})),spawnQ:spawnQ.map(q=>({...q,pos:q.pos&&{...q.pos}})),player:pl&&({...pl,P:pl.P.map(q=>({...q})),A:[...pl.A],R:[...pl.R],SP:[...pl.SP],legs:pl.legs.map(l=>({...l,f:l.f&&{...l.f},a:l.a&&{...l.a},b:l.b&&{...l.b}}))}),cooldowns:{...cd},titan:{...titan}}}
    function persist(checkpoint=true){
       try{
         if(gameMode==='campaign'){sessions=sessions.filter(x=>(x.mode||x.checkpoint?.mode||'survival')==='survival');activeSessionId=null;saveData.checkpoint=null;checkpoint=false}
         const cp=checkpoint&&['play','pause','upg'].includes(state)&&gameMode!=='campaign'?runSnapshot():null;
         if(cp&&activeSessionId){const session=sessions.find(x=>x.id===activeSessionId);if(session){session.checkpoint=cp;session.mode=cp.mode;session.level=cp.level;session.score=cp.score;session.updatedAt=Date.now()}}
         const checkpointStoredInSession=!!(cp&&activeSessionId&&sessions.some(x=>x.id===activeSessionId&&x.checkpoint===cp));
         trimSessionHistory();const buildSave=()=>({version:2,best,coins,campaignUnlocked,ownedSkills:[...ownedSkills],skillLoadout:[...skillLoadout],shopBonusClaimed,stats:{...stats},sessions:sessions.filter(x=>(x.mode||x.checkpoint?.mode||'survival')==='survival'),activeSessionId,campaignCompleted,campaignResults,skillFragments,skillMasteries,achievements:[...achievementsUnlocked],checkpoint:checkpointStoredInSession?null:cp,savedAt:Date.now()});
         saveData=buildSave();
         try{localStorage.setItem(SAVE_KEY,JSON.stringify(saveData))}
         catch(storageError){
           let saved=false;
           const ended=sessions.filter(x=>x.ended&&x.id!==activeSessionId).sort((a,b)=>(a.updatedAt||a.createdAt||0)-(b.updatedAt||b.createdAt||0));
           while(ended.length&&!saved){
             const remove=ended.shift();sessions=sessions.filter(x=>x.id!==remove.id);saveData=buildSave();
             try{localStorage.setItem(SAVE_KEY,JSON.stringify(saveData));saved=true}catch(retryError){}
           }
           if(!saved){
             // Si la instantánea de la partida supera la cuota de localStorage,
             // conserva primero las mejoras y el estado del jugador en un checkpoint compacto.
             const compact=cp||saveData.checkpoint||(activeSessionId&&sessions.find(x=>x.id===activeSessionId)?.checkpoint)||null;
             if(compact){
               if(Array.isArray(compact.enemies))compact.enemies=compact.enemies.filter(e=>!e.dead).slice(0,14);
               if(Array.isArray(compact.spawnQ))compact.spawnQ=compact.spawnQ.slice(0,48);
               if(Array.isArray(compact.parts))compact.parts=[];
               if(Array.isArray(compact.tents))compact.tents=compact.tents.slice(0,12);
               if(activeSessionId){const session=sessions.find(x=>x.id===activeSessionId);if(session){session.checkpoint=compact;session.level=compact.level||session.level;session.score=compact.score||session.score;session.updatedAt=Date.now()}}
               saveData=buildSave();
               try{localStorage.setItem(SAVE_KEY,JSON.stringify(saveData));saved=true}catch(compactError){}
             }
             if(!saved)return false;
             toast('PARTIDA GUARDADA · DATOS OPTIMIZADOS');
           }else toast('GUARDADO OPTIMIZADO · SE LIBERÓ ESPACIO');
         }
         let mainVerified=false;
         try{const verified=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');mainVerified=validProfileSave(verified)&&verified.savedAt===saveData.savedAt&&verified.coins===saveData.coins&&verified.best===saveData.best&&Array.isArray(verified.sessions)}catch(verifyError){mainVerified=false}
         if(!mainVerified){toast('NO SE PUDO VERIFICAR EL GUARDADO PRINCIPAL');return false}
         const profileBackupVerified=writeProfileBackup(saveData);
         if(gameMode==='survival'&&cp&&!writeSurvivalBackup(cp)){toast('PERFIL GUARDADO · RESPALDO DE PARTIDA NO VERIFICADO');return false}
         if(!profileBackupVerified)toast('PERFIL GUARDADO · RESPALDO INDEPENDIENTE NO ACTUALIZADO');
         try{localStorage.setItem('arena_serpientes_best',String(best))}catch(secondarySaveError){}
         try{refreshHome()}catch(homeRefreshError){}
         return true
       }catch(e){return false}
     }
     function renderProfile(){const put=(id,value)=>{const el=$(id);if(el)el.textContent=String(value)};put('profileBest',Math.max(best,score).toLocaleString('es'));put('profileBosses',Number(stats.bosses||0).toLocaleString('es'));put('profileCoins',coins.toLocaleString('es'));put('profileFragments',skillFragments.toLocaleString('es'));renderAchievements()}
     // Ajustes: aplica los valores al motor y refleja el estado en los controles.
     function applyAudioSettings(){
       muted=!settings.sound;
       if(master)master.gain.value=muted?0:1;
       if(musicGain)musicGain.gain.value=muted?0:(settings.musicVolume/100)*.5;
       if(sfxGain)sfxGain.gain.value=muted?0:(settings.sfxVolume/100)*.8;
       const mb=$('mute');
       if(mb){mb.textContent=muted?'🔇':'🔊';const lbl=muted?'Activar sonido':'Silenciar sonido';mb.setAttribute('aria-label',lbl);mb.title=lbl}
     }
     function applySettings(){
       const wasLowEnd=lowEndDevice;
       refreshGraphicsLimits();
       document.body.classList.toggle('reduce-motion',settings.reduceMotion);
       document.body.classList.toggle('hi-contrast',settings.contrast);
       RM=RM_MQ.matches||settings.reduceMotion;
       applyAudioSettings();
       const r=$('radar');if(r){r.style.display=settings.minimap?'':'none';const size=lowEndDevice?144:200;if(r.width!==size||r.height!==size){r.width=size;r.height=size;radarLastDraw=0}}
       const fm=$('fpsMeter');if(fm)fm.style.display=settings.fps?'block':'none';
       const resized=resize();
       if(!resized&&wasLowEnd!==lowEndDevice)buildBG(currentMapTheme);
     }
     function renderSettings(){
       document.querySelectorAll('[data-setting]').forEach(b=>{const on=String(settings[b.dataset.setting])===b.dataset.value;b.classList.toggle('is-on',on);b.setAttribute('aria-checked',on?'true':'false')});
       document.querySelectorAll('[data-toggle]').forEach(b=>{const on=!!settings[b.dataset.toggle];b.classList.toggle('is-on',on);b.setAttribute('aria-checked',on?'true':'false');const lbl=b.querySelector('span');if(lbl)lbl.textContent=on?'ACTIVADO':'DESACTIVADO'});
       document.querySelectorAll('[data-range]').forEach(r=>{const key=r.dataset.range,v=Number(settings[key]);r.value=v;r.disabled=key!=='resolution'&&!settings.sound;const o=r.parentElement.querySelector('output');if(o)o.textContent=key==='resolution'?v+'%':String(v)});
     }
function renderCampaign(){
      const grid=$('campaignGrid');if(!grid)return;
      const cleared=campaignCompleted?100:campaignUnlocked-1;
      $('campaignProgress').textContent=String(cleared).padStart(2,'0')+'/100';
      $('campaignNextLevel').textContent=campaignCompleted?'COMPLETA':String(campaignUnlocked).padStart(2,'0');
      $('campaignCleared').textContent=String(cleared).padStart(2,'0')+' / 100';
      const columns=window.matchMedia('(max-width:480px)').matches?4:5;
      grid.replaceChildren();
      grid.className='campaign-grid campaign-rows';
      grid.style.cssText='display:block!important;width:100%!important;min-width:0!important;box-sizing:border-box!important';
      for(let firstLevel=1;firstLevel<=100;firstLevel+=columns){
       const row=document.createElement('div');
       row.className='campaign-row';
       row.style.cssText='display:grid!important;grid-template-columns:repeat('+columns+',minmax(0,1fr))!important;gap:'+(columns===4?6:8)+'px!important;width:100%!important;min-width:0!important;margin:0 0 8px!important;box-sizing:border-box!important';
       for(let col=0;col<columns&&firstLevel+col<=100;col++){
        const n=firstLevel+col;
        const done=campaignCompleted||n<campaignUnlocked;
        const open=!campaignCompleted&&n===campaignUnlocked;
        const boss=n%5===0;
        const result=campaignResults[n];
        const stars=result?.stars||0;
        const button=document.createElement('button');
        button.type='button';
        button.className='campaign-node '+(done?'is-done ':open?'is-open ':'is-locked ')+(boss?'is-boss':'');
        button.dataset.campaignLevel=String(n);
        button.disabled=n>campaignUnlocked;
        button.setAttribute('aria-label','Nivel '+n+(done?', completado':open?', disponible':', bloqueado'));
        button.style.cssText='display:flex!important;grid-column:auto!important;grid-row:auto!important;width:100%!important;min-width:0!important;max-width:none!important;aspect-ratio:1/1!important;height:auto!important;margin:0!important;box-sizing:border-box!important';
        const label=document.createElement('span');
        label.textContent=done?'✓':boss?'♛':String(n).padStart(2,'0');
        const status=document.createElement('small');
        status.textContent=done?'LISTO':boss?'JEFE':open?'JUGAR':'CERRADO';
        button.append(label,status);
        if(result){
         const starNode=document.createElement('em');
         starNode.className='campaign-node-stars';
         starNode.setAttribute('aria-label',stars+' de 3 estrellas');
         starNode.textContent='★'.repeat(stars);
         for(let i=stars;i<3;i++){const empty=document.createElement('i');starNode.append(empty);}
         button.append(starNode);
        }
        row.append(button);
       }
       grid.append(row);
      }
      $('campaignHint').textContent=campaignCompleted?'¡Campaña conquistada! Puedes repetir cualquiera de los 100 niveles.':campaignUnlocked===1?'Completa el nivel 1 para abrir el camino.':'Has llegado al nivel '+campaignUnlocked+'. Supera el desafío para desbloquear el siguiente.';
     }
    let campaignRenderedColumns=window.matchMedia('(max-width:480px)').matches?4:5;
     window.addEventListener('resize',()=>{const nextColumns=window.matchMedia('(max-width:480px)').matches?4:5;if(nextColumns!==campaignRenderedColumns){campaignRenderedColumns=nextColumns;renderCampaign();}});
     function campaignStarRating(level,seconds){const limit=90+level*5;return seconds<=limit?3:seconds<=limit*1.25?2:seconds<=limit*1.6?1:0}
    function formatCampaignTime(seconds){const total=Math.max(0,Math.floor(seconds)),m=Math.floor(total/60),ss=total%60;return String(m).padStart(2,'0')+':'+String(ss).padStart(2,'0')}
    function showCampaignResult(){if(campaignResultShown)return;campaignResultShown=true;const elapsed=campaignLevelTime,stars=campaignStarRating(lvl,elapsed),previous=campaignResults[lvl],firstClear=!previous;const coinReward=firstClear?(260+lvl*42+(lvl%8===0?1200:0)+stars*90):0,fragmentReward=firstClear?(2+Math.floor(lvl/4)+(lvl%8===0?5:0)+stars):0;coins+=coinReward;skillFragments+=fragmentReward;campaignResults[lvl]={stars:Math.max(stars,previous?.stars||0),time:Math.min(elapsed,previous?.time??Infinity),kills:Math.max(campaignLevelKills,previous?.kills||0),rewarded:true};if(lvl>=100){campaignCompleted=true;campaignUnlocked=100}state='campaignResult';overAt=performance.now();$('campaignResultTitle').textContent=lvl>=100?'¡CAMPAÑA CONQUISTADA!':'NIVEL '+String(lvl).padStart(2,'0')+' SUPERADO';$('campaignResultSub').textContent=stars===3?'EJECUCIÓN PERFECTA · RANGO S':stars===2?'EXCELENTE RENDIMIENTO · RANGO A':stars===1?'MISIÓN COMPLETADA · RANGO B':'MISIÓN COMPLETADA · SIGUE MEJORANDO';$('campaignResultKills').textContent=String(campaignLevelKills);$('campaignResultTime').textContent=formatCampaignTime(elapsed);const rewardBox=$('campaignReward');if(rewardBox)rewardBox.innerHTML='<b>RECOMPENSA '+(firstClear?'OBTENIDA':'YA RECLAMADA')+'</b><span>◈ '+coinReward.toLocaleString('es')+' monedas</span><span>◆ '+fragmentReward+' fragmentos de habilidad</span>';$('campaignResultStars').innerHTML=Array.from({length:3},(_,i)=>'<span class="'+(i<stars?'':'empty')+'">'+(i<stars?'★':'☆')+'</span>').join('');$('campaignNextBtn').textContent=lvl>=100?'VOLVER A LA CAMPAÑA':'SIGUIENTE NIVEL ↗';$('campaignResult').style.display='flex';persist(false);SFX.up()}
    function closeCampaignResult(toMap){$('campaignResult').style.display='none';if(toMap||lvl>=100){state='title';$('title').style.display='grid';$('over').style.display='none';$('pz').style.display='none';showHomePage('campaignPage');refreshHome();return}$('title').style.display='none';showUpgrades()}
    function refreshHome(){
      renderSkins();const statsNode=$('homeStats'),list=$('sessionList'),count=$('homeSessionCount');const wallet=$('homeCoins');if(wallet)wallet.textContent=coins.toLocaleString('es');
      if(statsNode)statsNode.innerHTML='<span class="home-stat"><b>'+best+'</b><small>RÉCORD</small></span><span class="home-stat"><b>'+stats.bestLevel+'</b><small>NIVEL MÁX.</small></span><span class="home-stat"><b>'+stats.kills+'</b><small>DERROTADAS</small></span><span class="home-stat"><b>'+stats.upgrades+'</b><small>MEJORAS</small></span>';
      const ordered=[...sessions].sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
      if(count)count.textContent=String(ordered.length).padStart(2,'0');
      const contBtn=$('homeContinue');
      if(contBtn){const resume=ordered.find(x=>x.checkpoint);if(resume){contBtn.hidden=false;contBtn.dataset.sessionId=resume.id;const sm=contBtn.querySelector('small');if(sm)sm.textContent='SUPERVIVENCIA · NIVEL '+(resume.checkpoint.level||resume.level||1)}else{contBtn.hidden=true;contBtn.removeAttribute('data-session-id')}}
      if(list)list.innerHTML=ordered.length?ordered.map(x=>{const c=x.checkpoint;return '<article class="session-card"><div class="session-info"><b>'+x.name+'</b><small>'+(c?(x.mode==='campaign'?'CAMPAÑA ':'SUPERVIVENCIA · NIVEL ')+c.level+' · '+c.score+' PTS · GUARDADA '+new Date(x.updatedAt||x.createdAt).toLocaleString() :((x.mode==='campaign'?'CAMPAÑA COMPLETADA':'SUPERVIVENCIA')+' · NIVEL '+(x.level||1)+' · '+(x.score||0)+' PTS'))+'</small></div><div class="session-actions"><button type="button" class="session-resume" data-session-id="'+x.id+'">'+(c?'CONTINUAR':'REPETIR CAZA')+'</button><button type="button" class="session-delete" data-delete-session="'+x.id+'" aria-label="Eliminar '+x.name+'">ELIMINAR</button></div></article>'}).join(''):'<div class="sessions-empty"><span aria-hidden="true">☠</span><b>Tu historia empieza aquí</b><small>Juega tu primera partida y tus sesiones aparecerán en esta lista.</small></div>';
      const t=$('tbest');if(t)t.textContent=best?'MEJOR PUNTUACIÓN · '+best:'';
      renderLoadout();renderShop();renderMasteries();renderCampaign();renderProfile();renderSettings();refreshSkillButtons();refreshComboUI();
    }
    function skillForSlot(k){const i=SLOT_KEYS.indexOf(k);return i<0?null:skillById(skillLoadout[i])}
    function cooldownFor(k){const skill=skillForSlot(k);if(!skill)return MAXCD[k]||0;const mastery=Math.max(0,Math.min(5,Number(skillMasteries[skill.id])||0));return skill.cooldown*Math.pow(.96,mastery)}
    function refreshSkillButtons(){document.querySelectorAll('.k').forEach(b=>{const skill=skillForSlot(b.dataset.k),icon=b.querySelector('b'),label=b.querySelector('span'),key=b.dataset.k.toUpperCase();if(icon)icon.textContent=skill?skill.icon:'＋';if(label)label.textContent=skill?skill.name:'Vacía';b.dataset.tier=skill?skill.tier:'EMPTY';b.setAttribute('aria-label',skill?skill.name+', tecla '+key:'Espacio vacío, tecla '+key);b.title=skill?skill.name+' ('+key+')':'Espacio vacío ('+key+')';b.classList.toggle('empty',!skill)})}
    function refreshComboUI(){document.querySelectorAll('#combos [data-pair]').forEach(el=>{const pair=el.dataset.pair,a=skillForSlot(pair[0]),b=skillForSlot(pair[1]);el.textContent=pair.toUpperCase()+' · '+(a&&b?(a.name.slice(0,9)+' + '+b.name.slice(0,9)):'—');el.title=a&&b?(COMBOS[pair]+' · '+a.name+' + '+b.name):'Equipa dos habilidades para activar este combo';el.style.display=a&&b?'':'none'})}
    function renderLoadout(){
      const grid=$('loadoutGrid'),count=$('equippedCount');if(!grid)return;
      const used=skillLoadout.filter(Boolean).length;if(count)count.textContent=String(used).padStart(2,'0')+'/04';
      const slots=SLOT_KEYS.map((key,i)=>{
        const id=skillLoadout[i],skill=skillById(id);
        return '<div class="loadout-slot '+(skill?'is-filled':'is-empty')+'" data-tier="'+(skill?skill.tier:'VACÍO')+'" data-slot="'+i+'" data-key="'+key+'" tabindex="0" aria-label="Espacio '+key.toUpperCase()+', arrastra una habilidad aquí">'+
          '<div class="loadout-slot-head"><span class="slot-key">'+key.toUpperCase()+'</span><small>TECLA '+key.toUpperCase()+'</small></div>'+
          (skill?'<div class="loadout-equipped" data-skill-drag="'+skill.id+'" draggable="true"><span class="loadout-equipped-icon">'+skill.icon+'</span><span><b>'+skill.name+'</b><small>'+skill.tier+'</small></span><button type="button" class="loadout-remove" data-remove-slot="'+i+'" aria-label="Quitar '+skill.name+'">×</button></div>':'<div class="loadout-drop"><b>+</b><span>SUELTA AQUÍ</span></div>')+
          '</div>';
      }).join('');
      const availableIds=ownedSkills.filter(id=>!skillLoadout.includes(id));
      const available=availableIds.map(id=>{
        const skill=skillById(id);if(!skill)return '';
        const quick=touchSkillSelection===skill.id?'<span class="skill-touch-actions"><button type="button" data-touch-equip="'+skill.id+'" data-touch-slot="0">A</button><button type="button" data-touch-equip="'+skill.id+'" data-touch-slot="1">S</button><button type="button" data-touch-equip="'+skill.id+'" data-touch-slot="2">D</button><button type="button" data-touch-equip="'+skill.id+'" data-touch-slot="3">F</button></span>':'';
        return '<div class="skill-pool-item-wrap" data-tier="'+skill.tier+'"><button type="button" class="skill-pool-item" data-skill-drag="'+skill.id+'" draggable="true"><span class="skill-pool-icon">'+skill.icon+'</span><span><b>'+skill.name+'</b><small>'+skill.tier+'</small></span><i>TOCA PARA EQUIPAR</i></button>'+quick+'</div>';
      }).join('');
      grid.innerHTML='<div class="loadout-slots">'+slots+'</div><div class="skill-pool"><div class="skill-pool-heading"><b>HABILIDADES DESBLOQUEADAS</b><small>'+availableIds.length+' disponibles para equipar</small></div><div class="skill-pool-list">'+(available||'<p class="skill-pool-empty">Desbloquea habilidades en la tienda para ampliar tu arsenal.</p>')+'</div></div><div class="loadout-actions"><button id="resetLoadout" type="button">RESTABLECER INICIALES</button><small>'+used+' de 4 espacios ocupados</small></div>';
    }
    function renderMasteries(){
      const list=$('masteryList'),balance=$('fragmentBalance'),owned=$('ownedSkillList');
      if(balance)balance.textContent=skillFragments.toLocaleString('es');
      if(owned)owned.innerHTML='<span>DESBLOQUEADAS</span> '+ownedSkills.map(id=>{const skill=skillById(id);return skill?'<b>'+skill.icon+' '+skill.name+'</b>':''}).join('');
      if(!list)return;
      list.innerHTML=ownedSkills.map(id=>{const skill=skillById(id);if(!skill)return '';const level=Math.max(0,Math.min(5,Number(skillMasteries[id])||0)),cost=5+level*4;return '<article class="mastery-card"><div class="mastery-icon">'+skill.icon+'</div><div class="mastery-copy"><b>'+skill.name+'</b><small>MAESTRÍA '+level+'/5 · '+(level>=5?'NIVEL MÁXIMO':'RECARGA '+Math.round((1-Math.pow(.96,level))*100)+'% MÁS RÁPIDA')+'</small></div><button type="button" data-upgrade-skill="'+id+'" '+(level>=5||skillFragments<cost?'disabled':'')+'>'+(level>=5?'MÁXIMO':'MEJORAR · ◆ '+cost)+'</button></article>'}).join('')||'<p class="mastery-empty">Desbloquea habilidades para comenzar a forjarlas.</p>';
    }
    function upgradeSkill(id){
      const skill=skillById(id),level=Math.max(0,Math.min(5,Number(skillMasteries[id])||0)),cost=5+level*4;
      if(!skill||!ownedSkills.includes(id)||level>=5||skillFragments<cost){toast('NECESITAS '+cost+' FRAGMENTOS');return false}
      const before=skillFragments;skillFragments-=cost;skillMasteries[id]=level+1;
      if(!persist(false)){skillFragments=before;skillMasteries[id]=level;toast('NO SE PUDO GUARDAR LA MEJORA');return false}
      renderMasteries();refreshSkillButtons();renderShop();toast(skill.name.toUpperCase()+' · MAESTRÍA '+(level+1));SFX.up();return true
    }
    let shopSearchTerm='',shopTierFilter='all';
    function renderShop(){
      const list=$('shopList'),balance=$('shopBalance');if(balance)balance.textContent=coins.toLocaleString('es');if(!list)return;
      const search=shopSearchTerm.toLocaleLowerCase('es'),filtered=SKILL_CATALOG.filter(skill=>(shopTierFilter==='all'||skill.tier===shopTierFilter)&&(!search||skill.name.toLocaleLowerCase('es').includes(search)||skill.description.toLocaleLowerCase('es').includes(search)));
      const resultCount=$('shopResultCount');if(resultCount)resultCount.textContent=filtered.length+' de '+SKILL_CATALOG.length+' habilidades';
      list.innerHTML=filtered.map(skill=>{
        const owned=ownedSkills.includes(skill.id),equipped=skillLoadout.includes(skill.id),short=coins<skill.price?skill.price-coins:0;
        const label=owned?(equipped?'EQUIPADA':'ADQUIRIDA'):(short?'FALTAN '+short.toLocaleString('es')+' ◈':'DESBLOQUEAR');
        const mLevel=owned?Math.max(0,Math.min(5,Number(skillMasteries[skill.id])||0)):0;
        const mastery=owned?'<div class="shop-mastery" title="Maestría '+mLevel+'/5"><span>MAESTRÍA '+mLevel+'/5</span><i><b style="width:'+(mLevel*20)+'%"></b></i></div>':'';
        return '<article class="shop-card" data-tier="'+skill.tier+'"><div class="shop-skill-icon">'+skill.icon+'</div><div class="shop-skill-info"><div class="shop-skill-title"><b>'+skill.name+'</b><span>'+skill.tier+'</span></div><p>'+skill.description+'</p><div class="shop-skill-meta"><small>RECARGA · '+skill.cooldown.toFixed(1)+' S</small><strong class="shop-price">'+(skill.price?('◈ '+skill.price.toLocaleString('es')):'GRATUITA')+'</strong></div>'+mastery+'</div><button type="button" data-buy-skill="'+skill.id+'"'+(owned||short?' disabled':'')+'>'+label+'</button></article>'
      }).join('')||'<div class="shop-empty-state"><b>NO HAY HABILIDADES</b><small>Prueba con otro rango o término de búsqueda.</small></div>';
    }
    const buyingSkills=new Set();
    function buySkill(id){if(buyingSkills.has(id))return false;const skill=skillById(id);if(!skill||!Number.isSafeInteger(skill.price)||skill.price<=0||ownedSkills.includes(id))return false;if(!Number.isFinite(coins)||coins<skill.price){toast('MONEDAS INSUFICIENTES · FALTAN '+Math.max(0,skill.price-coins).toLocaleString('es')+' ◈');renderShop();return false}buyingSkills.add(id);const previousCoins=coins;try{coins-=skill.price;ownedSkills.push(id);if(!persist(false)){coins=previousCoins;ownedSkills=ownedSkills.filter(x=>x!==id);toast('NO SE PUDO GUARDAR LA COMPRA · INTÉNTALO DE NUEVO');renderShop();return false}renderShop();renderLoadout();toast(skill.name.toUpperCase()+' · COMPRA GUARDADA');SFX.up();return true}catch(err){coins=previousCoins;ownedSkills=ownedSkills.filter(x=>x!==id);toast('ERROR AL COMPRAR · NO SE DESCONTARON MONEDAS');renderShop();return false}finally{buyingSkills.delete(id)}}
    function equipSkill(slot,id){if(!Number.isInteger(slot)||slot<0||slot>=SLOT_KEYS.length)return;if(id&&!ownedSkills.includes(id)){toast('HABILIDAD AÚN NO DESBLOQUEADA');return}if(id&&skillLoadout.some((other,i)=>i!==slot&&other===id)){toast('ESA HABILIDAD YA OCUPA OTRO ESPACIO');renderLoadout();return}skillLoadout[slot]=id;refreshSkillButtons();refreshComboUI();persist(true);toast(id?'HABILIDAD EQUIPADA':'ESPACIO LIBERADO')}
    function resetLoadout(){skillLoadout=[...STARTER_LOADOUT];refreshSkillButtons();refreshComboUI();persist(true);toast('ARSENAL INICIAL RESTABLECIDO')}
    let U={...U0},maxHp=100, saveTick=0, comet = 0, poolT = 0, bh = null, pools = [], lastK = null, lastT = 0, upgCur = [];
    const cdset = (k, m = 1) => { cd[k] = cooldownFor(k) * U.cd * m };
    const mk = (k, x, y) => { const c=CF[k],boss=k==='boss',type=boss?Math.max(0,Math.floor(lvl/8)-1)%BOSS_ARCHETYPES.length:0,arch=BOSS_ARCHETYPES[type],lv=Math.max(1,lvl),scale=1+lv*.055+Math.pow(lv,1.28)*.006,bossHpScale=1.15+lv*.035+Math.pow(lv,1.12)*.0015;return new Snake(x,y,{...c,col:boss?arch.color:c.col,bossType:type,bossName:boss?arch.name:'',bossGlow:boss?arch.glow:c.col,v:c.v*(boss?1.16:1.06+Math.min(.42,lv*.0035)),hp:boss?c.hp*bossHpScale:c.hp*1.12*scale},k)};
    const part = (x, y, vx, vy, l, r, col, add) => { if(!settings.particles) return; if(parts.length>=FX_PART_LIMIT) return; parts.push({ x, y, vx, vy, l, m: l, r, col, add }); };
    function growPlayer(amount=4,scaleUp=.035){if(!pl)return;const old=pl.n,tail=pl.P[old-1],ang=pl.A[old-1]||pl.h;for(let j=0;j<amount;j++){const i=pl.n,rad=Math.max(2.5,2+6.5*Math.pow(1-i/(old+amount),.9));pl.R.push(rad);pl.SP.push((rad+pl.R[i-1])*.41);pl.P.push({x:tail.x-Math.cos(ang)*pl.SP[i]*pl.sc*(j+1),y:tail.y-Math.sin(ang)*pl.SP[i]*pl.sc*(j+1)});pl.A.push(ang);pl.n++}pl.sc=Math.min(1.75,pl.sc+scaleUp);toast('EVOLUCIÓN · SERPIENTE MÁS GRANDE')}
    const pop=(x,y,s,c,big)=>{if(pops.length>=MAX_FLOATING_TEXT)pops.shift();pops.push({x:Math.max(40,Math.min(WORLD_W-40,x+rnd(-14,14))),y,s,c,big,t:.9,m:.9})};
    const mult = () => 1 + Math.min(4, Math.floor(streak / 4));
    function banner(t, s) { const b = $('ban'); b.innerHTML = t + '<small>' + s + '</small>'; b.style.opacity = 1; clearTimeout(banner.h); banner.h = setTimeout(() => b.style.opacity = 0, 2900) }
    function compose(n){
      const a=[],add=(k,c)=>{for(let i=0;i<c;i++)a.push(k)};
      const base=Math.min(lowEndDevice?180:260,28+Math.floor(n*(lowEndDevice?2.35:2.95))+Math.floor(Math.pow(n,1.12)*.7));
      add('basic',Math.max(7,Math.ceil(base*(n<2?.88:n<3?.72:.58))));
      if(n>=2)add('spitter',Math.min(18,Math.ceil(base*.28)));
      if(n>=3)add('dasher',Math.min(16,Math.ceil(base*.24)));
      if(n>=4)add('armor',Math.min(14,Math.ceil(base*.2)));
      if(n>=6)add('split',Math.min(14,Math.ceil(base*.18)));
      let regular=a.filter(k=>k!=='boss').length;while(regular<base){a.push('basic');regular++}
      for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a
    }
    const LN = { 1: ['DESPERTAR', 'Ratón o joystick para moverte · habilidades en botones · combos con dos toques'], 2: ['VENENO', 'Las serpientes verdes escupen veneno'], 3: ['EMBESTIDA', 'Las amarillas cargan en línea recta'], 4: ['CORAZA', 'Las azules resisten las mordidas: usa fuego'], 5: ['LA HORDA SE INTENSIFICA', 'Más enemigos antes de que despierte el guardián'], 6: ['DIVISIÓN', 'Las moradas se parten al morir'] };
    const mapObstacles=[];
    const MAP_THEMES=[
      {name:'LLANURA CARMESÍ',ground:'#1d7035',accent:'#82d95d',rock:'#7a5a3f'},
      {name:'CATACUMBAS DE CENIZA',ground:'#5f4b43',accent:'#d1a07b',rock:'#2b2423'},
      {name:'PÁRAMO DE HUESO',ground:'#787b58',accent:'#d9d2a4',rock:'#a9a184'},
      {name:'TEMPLO ABISMAL',ground:'#213f49',accent:'#79b5b7',rock:'#183036'},
      {name:'TRONO DEL REY',ground:'#3e2b3c',accent:'#c08bc2',rock:'#251427'}
    ];
    function buildMapObstacles(level,rebuildBg=true){
      mapObstacles.length=0;
      const act=Math.min(5,Math.max(1,Math.floor((level-1)/20)+1));
      const count=3+((level+act)%3);
      for(let i=0;i<count;i++){
        const angle=(i*TAU/count)+level*.071;
        const rx=.18+(.09*((i*7+level)%5)/4),ry=.12+(.11*((i*5+level)%4)/3);
        const x=WORLD_W*.5+Math.cos(angle)*WORLD_W*rx;
        const y=WORLD_H*.5+Math.sin(angle)*WORLD_H*ry;
        if(Math.hypot(x-WORLD_W*.5,y-WORLD_H*.5)<140*sc)continue;
        const r=34*sc*(.82+((i+level)%4)*.13);
        if(i%4===1){
          const w=r*(1.55+((i+level)%2)*.35),h=r*(.72+((i+level)%3)*.18);
          mapObstacles.push({shape:'rect',x:x-w/2,y:y-h/2,w,h,r,type:'ruins',theme:act-1,angle:((i+level)%2-.5)*.18})
        }else if(i%4===3){
          mapObstacles.push({shape:'circle',x,y,r:r*.72,type:'pillar',theme:act-1})
        }else{
          mapObstacles.push({shape:'circle',x,y,r,type:i%4===0?'rock':'rock',theme:act-1})
        }
      }
      if(rebuildBg)buildBG(act-1);
    }
    function pointBlockedByObstacle(x,y,radius=0){
      for(let i=0;i<mapObstacles.length;i++){
        const o=mapObstacles[i];
        if(o.shape==='circle'){
          const dx=x-o.x,dy=y-o.y,d=Math.hypot(dx,dy),min=o.r+radius;
          const nx=d>0?dx/d:1,ny=d>0?dy/d:0;
          if(d<min){
            x=o.x+nx*min;y=o.y+ny*min;
            if(arguments.length>2)return {x,y,blocked:true};
          }
        }else if(o.shape==='rect'){
          const cos=Math.cos(o.angle||0),sin=Math.sin(o.angle||0);
          const dx=x-o.x-o.w/2,dy=y-o.y-o.h/2;
          const lx=dx*cos+dy*sin,ly=-dx*sin+dy*cos;
          const px=Math.max(-o.w/2,Math.min(o.w/2,lx)),py=Math.max(-o.h/2,Math.min(o.h/2,ly));
          const gx=lx-px,gy=ly-py,d=Math.hypot(gx,gy);
          if(d<radius){
            const nx=d>0?-gx/d:lx<0?-1:1,ny=d>0?-gy/d:ly<0?-1:0;
            x=(lx+nx*radius)*cos-(ly+ny*radius)*sin+o.x+o.w/2;
            y=(lx+nx*radius)*sin+(ly+ny*radius)*cos+o.y+o.h/2;
            if(arguments.length>2)return {x,y,blocked:true};
          }
        }
      }
      return arguments.length>2?{x,y,blocked:false}:{x,y}
    }
    function resolveEntityObstacles(entity,radius){
      if(!entity||!Array.isArray(entity.P)||!entity.P[0])return;
      const stride=lowEndDevice?4:2;
      for(let i=0;i<entity.P.length;i+=stride){
        const p=entity.P[i],r=(entity.R&&entity.R[i]?entity.R[i]*entity.sc:12*sc)+radius*(i===0?1:.55);
        const resolved=pointBlockedByObstacle(p.x,p.y,r);
        p.x=resolved.x;p.y=resolved.y;
      }
    }
    function spawnPointBlocked(x,y){
      for(let i=0;i<mapObstacles.length;i++){
        const o=mapObstacles[i];
        if(o.shape==='circle'&&Math.hypot(x-o.x,y-o.y)<o.r+80*sc)return true;
        if(o.shape==='rect'){
          const cos=Math.cos(o.angle||0),sin=Math.sin(o.angle||0),dx=x-o.x-o.w/2,dy=y-o.y-o.h/2;
          const lx=dx*cos+dy*sin,ly=-dx*sin+dy*cos;
          if(Math.abs(lx)<o.w/2+80*sc&&Math.abs(ly)<o.h/2+80*sc)return true;
        }
      }
      return false
    }
    function drawMapObstacles(now){
      if(!mapObstacles.length)return;
      ctx.save();ctx.lineJoin='round';
      for(let i=0;i<mapObstacles.length;i++){
        const o=mapObstacles[i],theme=MAP_THEMES[o.theme]||MAP_THEMES[0];
        if(o.shape==='circle'){
          ctx.save();ctx.translate(o.x,o.y);ctx.rotate((i*1.23+now*.00004)%TAU);
          ctx.shadowColor='rgba(0,0,0,.7)';ctx.shadowBlur=lowEndDevice?4:10;
          ctx.fillStyle=theme.rock;ctx.strokeStyle=theme.accent;ctx.lineWidth=Math.max(1.5,3*sc);
          ctx.beginPath();ctx.moveTo(-o.r*.82,-o.r*.38);ctx.quadraticCurveTo(-o.r*.55,-o.r,o.r*.12,-o.r*.88);ctx.quadraticCurveTo(o.r*.72,-o.r*.7,o.r*.9,-o.r*.05);ctx.quadraticCurveTo(o.r*.78,o.r*.68,o.r*.12,o.r*.82);ctx.quadraticCurveTo(-o.r*.6,o.r*.74,-o.r*.82,-o.r*.38);ctx.closePath();ctx.fill();ctx.stroke();
          ctx.shadowBlur=0;ctx.strokeStyle='rgba(0,0,0,.38)';ctx.lineWidth=1*sc;
          ctx.beginPath();ctx.moveTo(-o.r*.48,-o.r*.25);ctx.lineTo(-o.r*.05,o.r*.1);ctx.lineTo(o.r*.48,-o.r*.18);ctx.moveTo(-o.r*.18,o.r*.12);ctx.lineTo(o.r*.22,o.r*.55);ctx.stroke();
          ctx.restore()
        }else if(o.shape==='rect'){
          ctx.save();ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate(o.angle||0);
          ctx.shadowColor='rgba(0,0,0,.68)';ctx.shadowBlur=lowEndDevice?5:12;
          ctx.fillStyle=theme.rock;ctx.strokeStyle=theme.accent;ctx.lineWidth=Math.max(1.5,3*sc);
          ctx.beginPath();ctx.rect(-o.w/2,-o.h/2,o.w,o.h);ctx.fill();ctx.stroke();
          ctx.shadowBlur=0;ctx.globalAlpha=.72;ctx.strokeStyle='rgba(245,235,203,.42)';ctx.lineWidth=Math.max(1,sc);
          ctx.beginPath();ctx.moveTo(-o.w*.5,0);ctx.lineTo(o.w*.5,0);ctx.moveTo(-o.w*.18,-o.h*.5);ctx.lineTo(-o.w*.18,o.h*.5);ctx.moveTo(o.w*.28,-o.h*.5);ctx.lineTo(o.w*.28,o.h*.5);ctx.stroke();
          ctx.globalAlpha=.5;ctx.fillStyle=theme.accent;
          const blocks=lowEndDevice?3:5;
          for(let b=0;b<blocks;b++){const bx=-o.w*.38+b*o.w*.76/(blocks-1);ctx.beginPath();ctx.moveTo(bx,-o.h*.5);ctx.lineTo(bx+o.w*.08,-o.h*.5-o.h*.22);ctx.lineTo(bx+o.w*.16,-o.h*.5);ctx.closePath();ctx.fill()}
          ctx.restore()
        }
      }
      ctx.restore()
    }
    function nextLevel() {
      clearEclipseEffects();
      if(gameMode==='campaign'){campaignLevelTime=0;campaignLevelKills=0;campaignResultShown=false}
      lvl=gameMode==='campaign'?Math.min(100,lvl+1):lvl+1;stats.bestLevel=Math.max(stats.bestLevel,lvl);bossDue=lvl%8===0;bossSpawned=false;spawnQ=compose(lvl).map((k,i)=>({k,t:.35+i*.11}));
      buildMapObstacles(lvl);
      const act=Math.floor((lvl-1)/8)+1,stage=['LLANURA CARMESÍ','CATACUMBAS DE CENIZA','PÁRAMO DE HUESO','TEMPLO ABISMAL','TRONO DEL REY'][(act-1)%5],boss=bossDue;
      if(lvl>1){hp=Math.min(maxHp,hp+Math.max(8,18-Math.floor(lvl*.08)));fury=Math.min(100,fury+Math.max(8,18-Math.floor(lvl*.06)));for(const key of SLOT_KEYS)if(skillForSlot(key)?.effect!=='eclipse')cd[key]=0}
      const arch=BOSS_ARCHETYPES[(act-1)%BOSS_ARCHETYPES.length],t=LN[lvl]||[boss?arch.name:'OLEADA '+lvl,boss?arch.intro:'Más enemigos y criaturas nuevas'];banner('ACTO '+act+' · NIVEL '+lvl+' — '+(boss?'JEFE: ':'')+stage,boss?arch.name+' · '+arch.intro:(t[1]||t[0])); once('lv', 200, () => lvl % 8 === 0 ? SFX.roar() : SFX.horn());
    }
    function spawnPos() {
      let x,y,tries=0;do{const a=rnd(0,TAU),r=Math.min(WORLD_W,WORLD_H)*rnd(.35,.48);x=Math.max(30,Math.min(WORLD_W-30,pl.P[0].x+Math.cos(a)*r));y=Math.max(30,Math.min(WORLD_H-30,pl.P[0].y+Math.sin(a)*r))}while((dst({x,y},pl.P[0])<Math.min(W,H)*.65||spawnPointBlocked(x,y))&&++tries<10);
      return { x, y }
    }
    function spawn(k, pos) {
      const { x, y } = pos || spawnPos();
      const e = mk(k, x, y); e.h=Math.atan2(pl.P[0].y-y,pl.P[0].x-x); e.P.forEach((p, i) => { p.x = x; p.y = y }); e.A.fill(e.h); en.push(e);
      for (let i = 0; i < 14; i++)part(x, y, rnd(-160, 160), rnd(-160, 160), .6, 3, e.col, true);
    }
    function makePlayer() { grassTracks.length=0;lastGrassPointBySnake.clear();pl = new Snake(WORLD_W/2,WORLD_H/2, { n: 30, hp: 1, v: 0, col: activeSkin().color, s: 1.2 }, 'p'); pl.h = -Math.PI / 2 }
    function tryFullscreen(){if(document.fullscreenElement||matchMedia('(display-mode:fullscreen)').matches)return;const f=document.documentElement.requestFullscreen;if(f)f.call(document.documentElement).catch(()=>{})}
    function startGame(mode='survival',level=1){
      if(state!=='title')return false;
      if(mode!=='campaign'&&mode!=='survival')mode='survival';
      try{
        gameMode=mode;
        campaignStartLevel=mode==='campaign'?Math.max(1,Math.min(campaignUnlocked,Number(level)||1)):1;
        if(mode==='campaign'){activeSessionId=null;saveData.checkpoint=null}
        initAudio();
        newGame(false);
        $('title').style.display='none';
        tryFullscreen();
      }catch(error){
        state='title';
        $('title').style.display='grid';
        console.error('Error al iniciar la partida:',error);
        toast('ERROR AL INICIAR · '+(error?.message||'REINTENTA'));
      }
    }
    function continueSavedGame(id){const session=sessions.find(x=>x.id===id);if(!session)return;gameMode=session.mode||session.checkpoint?.mode||'survival';campaignStartLevel=gameMode==='campaign'?Math.max(1,Math.min(campaignUnlocked,session.checkpoint?.level||session.level||1)):1;activeSessionId=session.id;saveData.checkpoint=session.checkpoint||null;$('title').style.display='none';initAudio();try{if(session.checkpoint)newGame(true);else newGame(false,session.id);tryFullscreen()}catch(error){state='title';$('title').style.display='grid';toast('NO SE PUDO ABRIR LA PARTIDA · '+(error?.message||'REINTENTA'));console.error('Error al continuar partida:',error)}}
    function goHome(){if(state==='play'||state==='pause'||state==='upg')persist(gameMode!=='campaign');state='title';$('title').style.display='grid';$('over').style.display='none';$('pz').style.display='none';$('upg').style.display='none';refreshHome()}
     function saveAndExitSurvival(){if(gameMode!=='survival'||!['pause','play','upg'].includes(state)){toast('SOLO DISPONIBLE EN SUPERVIVENCIA');return}if(state!=='pause'){state='pause';$('pz').style.display='flex';$('upg').style.display='none'}const b=$('pauseSaveExit');b.disabled=true;b.textContent='GUARDANDO…';const ok=persist(true);b.disabled=false;b.textContent='GUARDAR Y SALIR';if(!ok){toast('NO SE PUDO VERIFICAR · SIGUES EN PAUSA');return}state='title';$('title').style.display='grid';$('over').style.display='none';$('pz').style.display='none';$('upg').style.display='none';refreshHome();toast('SUPERVIVENCIA GUARDADA')}
    function restart() { if (state === 'over' && performance.now() - overAt > 700) { $('over').querySelector('h1').textContent='FIN DE PARTIDA';newGame(false)} }
    function togglePause(){
      const pb=$('pbtn');
      if(state==='play'){persist(true);state='pause';$('pauseSaveExit').style.display=gameMode==='survival'?'':'none'; $('pz').style.display = 'flex'; if (AC && AC.suspend) AC.suspend(); if(pb){pb.textContent='▶';pb.setAttribute('aria-label','Reanudar partida');pb.title='Reanudar partida'} }
      else if (state === 'pause') { state = 'play'; $('pz').style.display = 'none'; if (AC && AC.resume) AC.resume(); if(pb){pb.textContent='❚❚';pb.setAttribute('aria-label','Pausar partida');pb.title='Pausar partida'} }
    }
    function newGame(resume=false,sessionId=null){
      if(!resume){growthStacks=0;titan={active:0,cooldown:0,pulse:0,baseScale:0};cobra={phase:0,t:0,target:null,angle:0,hit:false,requested:false};if(gameMode==='campaign'){campaignLevelTime=0;campaignLevelKills=0;campaignResultShown=false}}
      skillFx.length=0;
      const cp=resume?saveData.checkpoint:null;titan=cp&&isPlainRecord(cp.titan)?{active:Math.max(0,Math.min(9,Number(cp.titan.active)||0)),cooldown:Math.max(0,Math.min(35,Number(cp.titan.cooldown)||0)),pulse:Math.max(0,Number(cp.titan.pulse)||0),baseScale:Math.max(0,Number(cp.titan.baseScale)||0)}:{active:0,cooldown:0,pulse:0,baseScale:0};if(resume&&cp?.mode)gameMode=cp.mode; en=[];shots=[];parts=[];tents=[];spawnQ=[];fields.length=0;meteors.length=0;bossDue=false;bossSpawned=false;lvl=cp?cp.level:(gameMode==='campaign'?campaignStartLevel-1:0);score=cp?cp.score:0;U=cp&&cp.U?{...U0,...cp.U}:{...U0};growthStacks=cp?Math.max(0,Number(cp.growthStacks)||0):0;cobra={phase:0,t:0,target:null,angle:0,hit:false,requested:false};maxHp=cp?Math.max(100,Number(cp.maxHp)||100):100;hp=cp?Math.min(maxHp,cp.hp):maxHp; comet = 0; bh = null; pools = []; fury = 0; inv = 0; dash = 0; breath = 0; nova = null; cd.a = cd.s = cd.d = cd.f = 0;guard=guardFlash=0;clearT = 0;
      rf=wf=shake=0;pops=[];streak=streakT=0;slow=1;lastK=null;fury=cp?cp.fury:0;makePlayer();const cpPl=resume&&cp?cp.player:null,cpHead=cpPl&&Array.isArray(cpPl.P)&&cpPl.P[0]?cpPl.P[0]:null,cpX=cpHead&&Number.isFinite(Number(cpHead.x))?Number(cpHead.x):WORLD_W/2,cpY=cpHead&&Number.isFinite(Number(cpHead.y))?Number(cpHead.y):WORLD_H/2;if(cpHead){pl=Object.assign(new Snake(cpX,cpY,{n:cpPl.n,hp:cpPl.max,col:activeSkin().color,v:0,s:1.2},'p'),cpPl);pl.col=activeSkin().color;const sameBuild=!Array.isArray(cp.loadout)||SLOT_KEYS.every((key,i)=>cp.loadout[i]===skillLoadout[i]);guard=sameBuild?(cp.guard||0):0;cd.a=sameBuild?(cp.cooldowns?.a||0):0;cd.s=sameBuild?(cp.cooldowns?.s||0):0;cd.d=sameBuild?(cp.cooldowns?.d||0):0;cd.f=sameBuild?(cp.cooldowns?.f||0):0}if(growthStacks>=3&&pl){const head=pl.P[0];cobra.angle=pl.A[0]||pl.h||0;cobra.anchorX=head.x-Math.cos(cobra.angle)*24*pl.sc;cobra.anchorY=head.y-Math.sin(cobra.angle)*24*pl.sc}state='play'; $('over').style.display='none';$('pz').style.display='none';$('title').style.display='none';if(!resume){saveData.checkpoint=null;if(sessionId){activeSessionId=sessionId;const existing=sessions.find(x=>x.id===sessionId);if(existing){existing.checkpoint=null;existing.ended=false;existing.updatedAt=Date.now()}}else{stats.runs++;if(gameMode==='survival'){activeSessionId='survival-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);sessions.unshift({id:activeSessionId,name:'Supervivencia',mode:'survival',createdAt:Date.now(),updatedAt:Date.now(),level:1,score:0,checkpoint:null,ended:false});trimSessionHistory()}}}if(resume&&cp&&Array.isArray(cp.enemies)&&Array.isArray(cp.spawnQ)){en=cp.enemies.filter(raw=>raw&&Array.isArray(raw.P)&&raw.P[0]&&Number.isFinite(Number(raw.P[0].x))&&Number.isFinite(Number(raw.P[0].y))&&CF[raw.k]).map(raw=>Object.assign(new Snake(Number(raw.P[0].x),Number(raw.P[0].y),{...CF[raw.k],hp:raw.max},raw.k),raw));spawnQ=cp.spawnQ}else{if(resume&&cp)lvl=Math.max(0,cp.level-1);nextLevel()      }buildMapObstacles(lvl||1,!!resume);persist(true);
    }
    function hurt(e, d, kx, ky, quiet) {
      if (e.dead) return; const vulnMul=e.vuln>0?1.3:1; e.hp -= d*(e.boss?1.35:1)*vulnMul; e.flash = .1; e.vx += kx || 0; e.vy += ky || 0; fury = Math.min(100, fury + d * .05 * U.fury);
      if (!quiet) { once('hit', 60, SFX.hit); for (let i = 0; i < 6; i++)part(e.P[0].x, e.P[0].y, rnd(-220, 220), rnd(-220, 220), rnd(.3, .6), 2, '#ff6a3a', false) }
      if (e.hp <= 0) kill(e);
    }
    function kill(e) {
      if(e.dead)return;const deathHead=e.P&&e.P[0];if(deathHead){addSkillFx(e.boss?'boss_death':'enemy_death',deathHead.x,deathHead.y,0);if(e.boss)addSkillFx('boss_death',deathHead.x,deathHead.y,0)}e.dead=true;if(gameMode==='campaign')campaignLevelKills++;const coinBase=({basic:8,spitter:10,dasher:12,armor:16,split:14,mini:5,boss:180}[e.k]||8);const heavy=coinBase>=14;const survivalGain=Math.min(26,6+Math.floor(lvl/5)+(heavy?4:0));const campaignGain=Math.min(60,22+Math.floor(lvl/4)+(heavy?8:0));const coinGain=gameMode==='campaign'?campaignGain:survivalGain;coins+=coinGain;pop(e.P[0].x+12,e.P[0].y+10,'+'+coinGain+' ◈','#ffe3a0',e.boss);stats.kills++;if(e.boss)stats.bosses++;stats.totalScore+=(e.boss?1000:100)*mult();stats.bestCombo=Math.max(stats.bestCombo||1,mult());streak++; streakT = 3.2; const gain = (e.boss ? 1000 : 100) * mult(); score += gain; pop(e.P[0].x, e.P[0].y - 20, '+' + gain + (mult() > 1 ? ' ×' + mult() : ''), e.boss ? '#ffb066' : '#ffd36b', e.boss); fury = Math.min(100, fury + 10 * U.fury); hp = Math.min(maxHp, hp + U.life); SFX[e.boss ? 'boom' : 'kill'](); shake = Math.max(shake, e.boss ? 18 : 5);
      for (let i = 0; i < e.n; i += 2) { const p = e.P[i]; for (let j = 0; j < 3; j++)part(p.x, p.y, rnd(-240, 240), rnd(-240, 240), rnd(.4, .9), 2.5, e.col, true) }
      if (e.k === 'split') for (let i = 0; i < 2 && en.length < MAX_ACTIVE_ENEMIES; i++) en.push(mk('mini', e.P[0].x + rnd(-20, 20), e.P[0].y + rnd(-20, 20)));
      if (e.boss) { const bossReward=gameMode==='campaign'?Math.round(600+lvl*20):Math.round(200+lvl*14);coins+=bossReward;const fragmentReward=gameMode==='campaign'?0:2+Math.floor(lvl/10);if(fragmentReward)skillFragments+=fragmentReward;pop(e.P[0].x,e.P[0].y-54,'BONUS +'+bossReward+' ◈'+(fragmentReward?' · +'+fragmentReward+' ◆':''),'#ffe3a0',true);shots.length = 0; slow = .2; banner('EL REY HA CAÍDO', 'Recompensa de jefe obtenida · '+bossReward+' monedas') }
      checkAchievements();
    }
    function hurtP(d) { if (state !== 'play') return; if(guard>0){guard=0;guardFlash=.45;inv=Math.max(inv,.35);toast('ESCUDO ROTO');SFX.hit();return} if (inv > 0) return; hp -= d * U.def * (titan.active>0?.72:1); inv = .55; streak = 0; shake = Math.max(shake, 8); rf = .3; fury = Math.min(100, fury + d * .4 * U.fury); SFX.hurt(); if (hp <= 0) { hp = 0; gameOver() } }
    function gameOver(){state='over';overAt=performance.now();SFX.over();const nr=score>best&&score>0;best=Math.max(best,score);const finishedId=activeSessionId,finished=sessions.find(x=>x.id===finishedId);if(finished){finished.checkpoint=null;finished.ended=true;finished.level=lvl;finished.score=score;finished.updatedAt=Date.now()}activeSessionId=null;saveData.checkpoint=null;const finalSaveOk=persist(false);if(finalSaveOk&&gameMode==='survival'&&finishedId){try{const backup=JSON.parse(localStorage.getItem(SURVIVAL_BACKUP_KEY)||'null');if(backup&&backup.sessionId===finishedId)localStorage.removeItem(SURVIVAL_BACKUP_KEY)}catch(backupError){console.warn('No se pudo limpiar el respaldo de la partida finalizada',backupError)}}
      $('ovp').textContent = 'Nivel ' + lvl + ' · ' + score + ' puntos · Récord ' + best + (nr ? ' · ¡NUEVO RÉCORD!' : ''); $('over').style.display = 'flex'; checkAchievements()
    }
    function shoot(h,a,v,d,owner=null){if(shots.length>=MAX_ACTIVE_SHOTS)return;once('sh',80,SFX.shoot);if(owner){owner.attackT=.22;owner.attackAngle=a}shots.push({x:h.x,y:h.y,vx:Math.cos(a)*v*sc,vy:Math.sin(a)*v*sc,d,l:5,owner})}

    let aiStepDt=1/60;
    const skillFx=[];
    // Efectos de área persistentes (campos) y meteoros en caída: dan identidad propia a cada habilidad.
    const fields=[],meteors=[];
    function addField(type,x,y,r,d,opts){if(fields.length>10)fields.shift();fields.push(Object.assign({type,x,y,r0:r,r:0,t:0,d},opts||{}))}
    function addMeteor(x,y,tx,ty,d,r,dmg,kind){if(meteors.length>12)meteors.shift();meteors.push({x,y,tx,ty,t:0,d,r,dmg,kind:kind||'meteor'})}
    function addSkillFx(type,x,y,angle=0){if(skillFx.length>18)skillFx.shift();const duration=type==='frost_bloom'?9.4:type==='eclipse'?ECLIPSE_DURATION:type==='void_rift'?1.5:((type==='cataclysm'||type==='meteor_swarm'||type==='soul_reaper')?1.05:0.72);skillFx.push({type,x,y,angle,t:0,d:duration});}
    function clearEclipseEffects(){
      for(let i=fields.length-1;i>=0;i--)if(fields[i].type==='eclipse')fields.splice(i,1);
      for(let i=skillFx.length-1;i>=0;i--)if(skillFx[i].type==='eclipse')skillFx.splice(i,1);
    }
    function chooseTarget(e){
       const h=e.P[0];
       e.targetTimer=(e.targetTimer||0)-aiStepDt;
       if(e.targetTimer>0&&Number.isFinite(e.targetX)&&Number.isFinite(e.targetY))return {x:e.targetX,y:e.targetY};
       const ownPower=Math.max(1,e.hp||e.max||1),ownSize=e.n||1;
       const player=pl.P[0],playerDx=h.x-player.x,playerDy=h.y-player.y;
       const lead=(q,dist)=>{const t=Math.max(.08,Math.min(.52,dist/Math.max(180,e.v*sc*1.65)));return {x:q.x+Math.max(-150,Math.min(150,(q.vx||0)*t)),y:q.y+Math.max(-150,Math.min(150,(q.vy||0)*t))}};
       let best=player,bestPoint=lead(player,Math.hypot(playerDx,playerDy)),bestScore=Math.hypot(playerDx,playerDy)*.76,bestType='player';
       for(let i=0;i<en.length;i++){
         const o=en[i];if(o===e||o.dead||!o.P?.[0])continue;
         const q=o.P[0],dx=h.x-q.x,dy=h.y-q.y,d2=dx*dx+dy*dy;
         if(d2>bestScore*bestScore*3.1)continue;
         const power=Math.max(1,o.hp||o.max||1),size=o.n||1;
         let factor=1.02;
         if(o.boss)factor=e.boss?.88:2.25;
         else if(power<ownPower*.72&&size<=ownSize*1.25)factor=.62;
         else if(power>ownPower*1.35||size>ownSize*1.45)factor=1.62;
         if(o.targetType==='player'&&d2<260*sc*260*sc)factor*=.9;
         const score=Math.sqrt(d2)*factor;
         if(score<bestScore){best=o;bestPoint=lead(q,Math.sqrt(d2));bestScore=score;bestType='enemy'}
       }
       e.targetX=bestPoint.x;e.targetY=bestPoint.y;e.targetType=bestType;
       e.targetTimer=e.boss?.15:.19+rnd(0,.10);
       return {x:e.targetX,y:e.targetY}
     }
     function ai(e, dt) {
      if (e.dead) return;
      const p=pl.P[0],h=e.P[0],target=chooseTarget(e),dx=target.x-h.x,dy=target.y-h.y,d=Math.hypot(dx,dy)||1,k=e.k,sp0= e.v * sc * (e.boss && e.pp === 3 ? 1.5 : 1);
      e.flash = Math.max(0, e.flash - dt); e.bc -= dt; e.cd -= dt; if (e.vuln > 0) e.vuln -= dt; if (e.chill > 0) e.chill -= dt;
      if (e.burn > 0) { e.burn -= dt; e.hp -= 12 * dt; if (Math.random() < .3) part(h.x, h.y, rnd(-30, 30), -40, .6, 1.6, '#ff7a2a', true); if (e.hp <= 0) { kill(e); return } }
      if (e.stun > 0) { e.stun -= dt; e.move(p.x, p.y, 0, 1, dt); return }
      let tx=target.x,ty=target.y,spd=sp0*1.12*(e.chill>0?.45:1),turn=5.4;
      if(d<420*sc){spd*=1.12;turn=6.2}
      if (e.boss) {
        const np = e.hp / e.max > .68 ? 1 : e.hp / e.max > .34 ? 2 : 3;
        if (np !== e.pp) { e.pp=np;const arch=BOSS_ARCHETYPES[e.bossType]||BOSS_ARCHETYPES[0];banner('FASE '+np+' · '+arch.name,np===2?'El jefe cambia su patrón de ataque':'Fase crítica · cuidado con sus embestidas');SFX.roar();shake=14;const addType=e.bossType===2?'armor':np===2?'spitter':'dasher';for(let i=0;i<1&&en.length<MAX_ACTIVE_ENEMIES;i++)en.push(mk(addType,h.x+rnd(-90,90),h.y+rnd(-90,90)))}
        e.cd2 = (e.cd2 === undefined ? 2 : e.cd2) - dt;
        if(e.cd2<=0){const aim=Math.atan2(p.y-h.y,p.x-h.x),style=(BOSS_ARCHETYPES[e.bossType]||BOSS_ARCHETYPES[0]).style,phase=e.pp;if(style==='fan'){const n=phase===1?4:phase===2?5:6;for(let j=-(n>>1);j<=n>>1;j++)shoot(h,aim+j*(phase===3?.14:.2),phase===3?350:280,phase===3?17:14,e)}else if(style==='ring'){const n=phase===1?8:phase===2?11:14;for(let j=0;j<n;j++)shoot(h,j/n*TAU+e.ang,phase===3?300:250,phase===3?15:12,e);e.ang+=.18}else if(style==='burst'){const n=phase===1?8:phase===2?11:14;for(let j=0;j<n;j++)shoot(h,j/n*TAU+e.ang,phase===3?310:255,phase===3?15:12,e);for(let j=-1;j<=1;j++)shoot(h,aim+j*.16,300,14,e);e.ang+=.13}else if(style==='spiral'){const n=phase===1?8:phase===2?11:14;for(let j=0;j<n;j++)shoot(h,j/n*TAU+e.ang,phase===3?310:255,phase===3?15:12,e);e.ang+=phase===3?.58:.36}else{const n=phase===1?6:phase===2?8:11;for(let j=0;j<n;j++)shoot(h,j/n*TAU+e.ang,phase===3?260:215,phase===3?13:10,e);for(let j=-1;j<=1;j++)shoot(h,aim+j*.18,260,phase===3?14:11,e);e.ang+=.27}e.cd2=phase===1?2.6:phase===2?2.1:1.7}
        if(e.boss&&!e.dead){e.hp=Math.min(e.max,e.hp+e.max*(e.pp===3?.00025:e.pp===2?.00015:.0001)*dt);e.v=Math.max(e.v,CF.boss.v*(1.04+Math.min(.14,lvl*.0012)));}
        if(e.pp>=2){e.sp=(e.sp||0)-dt;if(e.sp<=0){const style=(BOSS_ARCHETYPES[e.bossType]||BOSS_ARCHETYPES[0]).style;e.ang+=style==='spiral'?.7:.31;shoot(h,e.ang,style==='spiral'?250:215,style==='spiral'?12:10,e);e.sp=style==='spiral'?.48:.58}}
      }
      if (k === 'spitter') {
        if (d < 220 * sc) { tx = h.x - dx; ty = h.y - dy } else if (d < 330 * sc) { spd *= .4; tx = h.x - dy; ty = h.y + dx }
        if (e.tel > 0) { e.tel -= dt; spd = 0; if (e.tel <= 0) { shoot(h,Math.atan2(dy,dx),300,10,e); e.cd = 2.6 } } else if (e.cd <= 0 && d < 560 * sc) e.tel = .45;
      } else if (k === 'dasher' || (e.boss && e.pp === 3)) {
        if (e.st === 0 && d < 400 * sc && e.cd <= 0) { e.st = 1; e.stT = .7 }
        if (e.st === 1) { e.tel = e.stT; spd = 0; turn = 7; e.stT -= dt; e.lock = Math.atan2(dy, dx); if (e.stT <= 0) { e.st = 2; e.stT = .5; e.tel = 0 } }
        else if (e.st === 2) { spd = sp0 * (e.boss ? 5 : 7); tx = h.x + Math.cos(e.lock) * 100; ty = h.y + Math.sin(e.lock) * 100; turn = 0; e.stT -= dt; if (e.stT <= 0) { e.st = 3; e.stT = .8 } }
        else if (e.st === 3) { spd = sp0 * .3; e.stT -= dt; if (e.stT <= 0) { e.st = 0; e.cd = rnd(1.5, 3) } }
      }
      if(!e.boss&&e.st!==2){const flank=Math.sin(e.ph*.72+e.bioSeed)*(k==='spitter'?40:26)*sc;tx-=dy/d*flank;ty+=dx/d*flank}
      e.move(tx, ty, spd, turn, dt);
      if (e.bc <= 0 && state === 'play') {
        const rr = e.R[0] * e.sc + 9 * pl.sc, q = e.P[0];
        let touchesPlayer=false,rr2=rr*rr;
         for(let i=0;i<10&&i<pl.P.length;i++){const z=pl.P[i],dxp=z.x-q.x,dyp=z.y-q.y;if(dxp*dxp+dyp*dyp<rr2){touchesPlayer=true;break}}
         if(touchesPlayer){hurtP(e.boss?15:e.st===2?17:10);e.bc=1;const a=Math.atan2(dy,dx);pl.vx+=Math.cos(a)*350;pl.vy+=Math.sin(a)*350;e.vx-=Math.cos(a)*200;e.vy-=Math.sin(a)*200}
         let other=null;
         for(let i=0;i<en.length;i++){const o=en[i];if(o===e||o.dead)continue;const op=o.P[0],ox=op.x-q.x,oy=op.y-q.y,limit=e.R[0]*e.sc+o.R[0]*o.sc;if(ox*ox+oy*oy<limit*limit){other=o;break}}
         if(other){const ox=other.P[0].x-q.x,oy=other.P[0].y-q.y,od=Math.hypot(ox,oy)||1;hurt(other,e.boss?16:14,ox/od*220,oy/od*220,true);e.bc=Math.max(e.bc,.65);other.bc=Math.max(other.bc,.65)}
      }
    }

    const COMBOS = { as:'COMETA INFERNAL',ad:'CADENA ESPECTRAL',af:'RUPTURA GLACIAL',ds:'INFIERNO NEGRO',fs:'PACTO DEL GUARDIÁN',df:'SINGULARIDAD' };
    const fx = n => { toast(n);SFX.combo();const h=pl.P[0],count=lowEndDevice?12:22;for(let i=0;i<count;i++){const a=i/count*TAU,v=rnd(90,230);part(h.x+Math.cos(a)*18*pl.sc,h.y+Math.sin(a)*18*pl.sc,Math.cos(a)*v,Math.sin(a)*v,rnd(.35,.7),rnd(2.5,5),i%3===0?'#fff0bd':i%2?'#b879ff':'#ff9c50',true)}pops.push({x:h.x,y:h.y-48,s:'✦ '+n,c:'#ffe1a1',big:true,t:.75,m:.75});shake=Math.max(shake,3) };
    function explode(x, y, r, dmg) {
      r*=U.area||1; dmg*=U.dA||1;
      en.forEach(e => { if (e.dead) return; const q = e.P[0], dd = Math.hypot(q.x - x, q.y - y); if (dd < r) { const a = Math.atan2(q.y - y, q.x - x); hurt(e, dmg, Math.cos(a) * 700, Math.sin(a) * 700); e.burn = 3; e.stun = Math.max(e.stun, .5) } });
      let keptShots=0;for(let i=0;i<shots.length;i++){const shot=shots[i],dx=shot.x-x,dy=shot.y-y;if(dx*dx+dy*dy>r*r)shots[keptShots++]=shot}shots.length=keptShots;
      for (let i = 0, total = lowEndDevice?18:38; i < total; i++) { const a = rnd(0, TAU), v = rnd(150, r * 2.2); part(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(.3, .7), rnd(4, 8), 'fire', true) }
      shake = Math.max(shake, 16); wf = .3; SFX.boom();
    }
    function infierno() {
      const h = pl.P[0], ts = en.filter(e => !e.dead && dst(h, e.P[0]) < 560 * sc).slice(0, 8); if (!ts.length) return false;
      ts.forEach((e, j) => { tents.push({ e, t: 0, i: 5 + j * 3, k: j }); hurt(e, 80 * U.combo * U.dD, 0, 0); e.stun = e.boss ? .6 : 2.2; e.burn = 4; const a = Math.atan2(h.y - e.P[0].y, h.x - e.P[0].x); e.vx += Math.cos(a) * 520; e.vy += Math.sin(a) * 520 });
      for (let i = 0; i < 50; i++) { const a = rnd(0, TAU); part(h.x, h.y, Math.cos(a) * rnd(200, 500), Math.sin(a) * rnd(200, 500), rnd(.4, .8), rnd(3, 6), 'fire', true) }
      breath = 0; cdset('s', 1.4); cdset('d', 1.4); shake = 14; return true;
    }
    function tryCombo(p,k){
      const keys=p.split(''),skills=keys.map(skillForSlot);if(skills.some(x=>!x)||keys.some(key=>cd[key]>0))return false;
      const h=pl.P[0],power=skills.reduce((sum,x)=>sum+(x.effect==='cataclysm'||x.effect==='eclipse'?1.35:x.effect==='nova'?1.2:1),0)/2;
      if(p==='as'){comet=.55;breath=0;dash=0;dashHit=new Set();poolT=0;keys.forEach(key=>cdset(key,1.5));}
      else if(p==='ad'){const targets=en.filter(e=>!e.dead&&dst(h,e.P[0])<680*sc*(U.area||1)).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0])).slice(0,7);if(!targets.length)return false;targets.forEach((e,j)=>{hurt(e,125*U.dD*power,0,0,true);e.stun=Math.max(e.stun,e.boss?.55:1.2);e.burn=Math.max(e.burn,.8);tents.push({e,t:0,i:5+j*3,k:j})});keys.forEach(key=>cdset(key,1.5));}
      else if(p==='af'){explode(h.x,h.y,300*sc*(U.area||1),220*power);en.forEach(e=>{if(!e.dead&&dst(h,e.P[0])<300*sc*(U.area||1))e.stun=Math.max(e.stun,e.boss?.45:1.1)});keys.forEach(key=>cdset(key,1.5));}
      else if(p==='ds'){if(!infierno())return false;}
      else if(p==='fs'){guard=Math.max(guard,4);guardFlash=.55;inv=Math.max(inv,.45);hp=Math.min(maxHp,hp+18*power);explode(h.x,h.y,210*sc*(U.area||1),115*power);keys.forEach(key=>cdset(key,1.5));}
      else if(p==='df'){bh={x:ptr.x,y:ptr.y,t:0,d:2.2};keys.forEach(key=>cdset(key,1.5));}
      else return false;
      fx(COMBOS[p]+' · '+skills.map(x=>x.name.toUpperCase()).join(' + '));return true;
    }
    function single(k) {
      const skill=skillForSlot(k);if(!skill)return false;
      const furyCost=skill.furyCost||0;if(furyCost>0&&fury<furyCost)return false;
      if(cooldownFor(k)>0&&cd[k]>0)return false;
      const h=pl.P[0];
      switch(skill.effect){
        case 'dash': cdset(k);dash=.36;dashHit=new Set();SFX.dash();return true;
        case 'breath': cdset(k);breath=1.45;SFX.fire();return true;
        case 'shadows': {
          // Selección acotada: evita filter + sort + slice en cada activación.
          const maxTargets=lowEndDevice||mobile?2:Math.max(1,Math.min(3,Number(U.tn)||3));
          const range=520*sc*(U.area||1),range2=range*range,chosen=[];
          for(let i=0;i<en.length;i++){
            const e=en[i],q=e&&e.P&&e.P[0];
            if(!e||e.dead||!q)continue;
            const dx=q.x-h.x,dy=q.y-h.y,d2=dx*dx+dy*dy;
            if(d2>range2)continue;
            let at=chosen.length;
            if(at<maxTargets)chosen.push({e,d2});
            else{
              let far=0;for(let j=1;j<chosen.length;j++)if(chosen[j].d2>chosen[far].d2)far=j;
              if(d2<chosen[far].d2)chosen[far]={e,d2};
            }
          }
          if(!chosen.length){lastK=k;lastT=performance.now();return false}
          cdset(k);
          for(let j=0;j<chosen.length;j++){
            const e=chosen[j].e,q=e.P[0],anchorIndex=Math.min(Math.max(0,pl.P.length-1),5+j*4);
            if(pl.P[anchorIndex]&&q&&tents.length<(lowEndDevice||mobile?3:6))tents.push({e,t:0,i:anchorIndex,k:j});
            hurt(e,86*(U.dD||1),0,0);
            if(!e.dead){e.stun=Math.max(e.stun,e.boss?.35:1.1);const a=Math.atan2(h.y-q.y,h.x-q.x);e.vx+=Math.cos(a)*240;e.vy+=Math.sin(a)*240}
          }
          shake=Math.max(shake,4);SFX.tent();return true;
        }
        case 'nova': fury-=furyCost;nova={r:0,hit:new Set()};inv=1.4;shake=18;wf=.72;fx('NOVA ESTELAR');SFX.nova();return true;
        case 'soul_lance': {
          const targets=en.filter(e=>!e.dead&&dst(h,e.P[0])<560*sc).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0])).slice(0,3);if(!targets.length)return false;cdset(k);
          targets.forEach((e,j)=>{hurt(e,90*U.dD*skillTierPower(k),0,0,true);e.stun=Math.max(e.stun,.45);tents.push({e,t:0,i:5+j*3,k:j+2});for(let n=0;n<5;n++)part(e.P[0].x,e.P[0].y,rnd(-90,90),rnd(-90,90),.35,2.8,'#9deaff',true)});
          SFX.shoot();shake=Math.max(shake,4);return true;
        }
        case 'iron_ward': guard=5;guardFlash=.5;cdset(k);SFX.dash();toast('ÉGIDA ACTIVADA');return true;
        case 'ember_ring': {cdset(k);addField('ember',h.x,h.y,380*sc*(U.area||1),3.6,{dmg:200*skillTierPower(k)*U.dA});for(let i=0;i<(lowEndDevice?12:24);i++){const a=i/(lowEndDevice?12:24)*TAU;part(h.x+Math.cos(a)*30*sc,h.y+Math.sin(a)*30*sc,Math.cos(a)*420,Math.sin(a)*420,.5,4,'fire',true)}shake=Math.max(shake,11);SFX.boom();fx('ANILLO DE BRASAS');return true}
        case 'void_chain': {
          const targets=en.filter(e=>!e.dead&&dst(h,e.P[0])<720*sc*(U.area||1)).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0])).slice(0,5);if(!targets.length)return false;cdset(k);
          targets.forEach((e,j)=>{tents.push({e,t:0,i:5+j*3,k:j});hurt(e,110*U.dD*skillTierPower(k),0,0,true);e.stun=Math.max(e.stun,e.boss ? .65 : 1.1);e.burn=Math.max(e.burn,.8)});
          SFX.tent();shake=Math.max(shake,7);return true;
        }
        case 'void_rift': {const target=en.filter(e=>!e.dead&&dst(h,e.P[0])<720*sc).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0]))[0];cdset(k);bh={x:target?target.P[0].x:h.x,y:target?target.P[0].y:h.y,t:0,d:3,power:skillTierPower(k)};fx('FALLA DEL VACÍO');return true}
        case 'cataclysm': {let px=ptr.x,py=ptr.y;if(mobile||Math.hypot(ptr.x-h.x,ptr.y-h.y)<24){const t=en.filter(e=>!e.dead).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0]))[0];if(t){px=t.P[0].x;py=t.P[0].y}}cdset(k);addMeteor(px+rnd(-30,30),py-680*sc,px,py,.62,470*sc*(U.area||1),430*skillTierPower(k),'cataclysm');fx('CATACLISMO');return true}
        case 'frost_bloom': {let hit=0;en.forEach(e=>{if(!e.dead&&dst(h,e.P[0])<620*sc*(U.area||1)){hurt(e,125*U.dA*skillTierPower(k),0,0,true);e.stun=Math.max(e.stun,e.boss?1.1:3.2);e.vuln=Math.max(e.vuln||0,4);hit++}});if(!hit)return false;cdset(k);addField('frost',h.x,h.y,340*sc*(U.area||1),5,{dmg:55*skillTierPower(k)*U.dA});for(let i=0;i<(lowEndDevice?14:30);i++)part(h.x,h.y,rnd(-250,250),rnd(-250,250),.7,3,'#8deaff',true);fx('FLORACIÓN GLACIAL');return true}
        case 'venom_storm': {let hit=0;en.forEach(e=>{if(!e.dead&&dst(h,e.P[0])<700*sc*(U.area||1)){hurt(e,120*U.dS*skillTierPower(k),0,0,true);e.burn=Math.max(e.burn,4);e.stun=Math.max(e.stun,.7);hit++}});if(!hit)return false;cdset(k);addField('venom',h.x,h.y,360*sc*(U.area||1),6,{dmg:52*skillTierPower(k)*U.dS});fx('TORMENTA TÓXICA');return true}
        case 'blood_siphon': {let drained=0;en.forEach(e=>{if(!e.dead&&dst(h,e.P[0])<650*sc*(U.area||1)){const before=e.hp;hurt(e,180*U.dD*skillTierPower(k),0,0,true);drained+=Math.min(before,180*U.dD*skillTierPower(k))}});if(!drained)return false;cdset(k);hp=Math.min(maxHp,hp+Math.min(85,drained*.16));fury=Math.min(100,fury+18);for(let i=0;i<(lowEndDevice?10:20);i++){const a=Math.atan2(h.y-rnd(h.y-300,h.y+300),h.x-rnd(h.x-300,h.x+300));part(h.x+Math.cos(a)*rnd(60,260),h.y+Math.sin(a)*rnd(60,260),-Math.cos(a)*rnd(160,320),-Math.sin(a)*rnd(160,320),.6,3,'#ff456f',true)}fx('PACTO SANGUÍNEO');return true}
        case 'gravity_well': {const targets=en.filter(e=>!e.dead&&dst(h,e.P[0])<900*sc*(U.area||1));if(!targets.length)return false;cdset(k);targets.forEach(e=>{const q=e.P[0],a=Math.atan2(h.y-q.y,h.x-q.x);e.vx+=Math.cos(a)*850;e.vy+=Math.sin(a)*850;e.stun=Math.max(e.stun,e.boss?.7:1.8);e.vuln=Math.max(e.vuln||0,3.5)});addField('gravity',h.x,h.y,340*sc*(U.area||1),3.4,{dmg:115*skillTierPower(k)*U.dA});fx('POZO GRAVITATORIO');return true}
        case 'meteor_swarm': {const targets=en.filter(e=>!e.dead).sort((a,b)=>dst(h,a.P[0])-dst(h,b.P[0])).slice(0,lowEndDevice?3:6);if(!targets.length)return false;cdset(k);targets.forEach((e,j)=>{const q=e.P[0];addMeteor(q.x+rnd(-70,70),q.y-640*sc,q.x,q.y,.5+j*.17,250*sc*(U.area||1),170*skillTierPower(k),'swarm')});fx('LLUVIA DE METEOROS');return true}
        case 'mirror_skin': {cdset(k);guard=18;guardFlash=1;inv=Math.max(inv,2.4);en.forEach(e=>{if(!e.dead&&dst(h,e.P[0])<240*sc){hurt(e,110*U.dD*skillTierPower(k),0,0,true);e.stun=Math.max(e.stun,.8)}});fx('PIEL DE ESPEJO');return true}
        case 'soul_reaper': {const a=pl.A[0],range=520*sc*(U.area||1);let hit=0;for(let i=0;i<en.length;i++){const e=en[i];if(!e||e.dead)continue;const q=e.P[0],ex=q.x-h.x,ey=q.y-h.y;if(Math.hypot(ex,ey)>range||Math.abs(wrap(Math.atan2(ey,ex)-a))>1.2)continue;const damage=e.boss?e.max*.22:(e.hp<=e.max*.35?e.hp*1.2:Math.min(e.hp*.88,900));hurt(e,damage*U.dA*(e.boss?1:skillTierPower(k)),0,0,true);e.burn=Math.max(e.burn,4);e.stun=Math.max(e.stun,e.boss?0:.4);hit++}if(!hit)return false;cdset(k);for(let n=0;n<(lowEndDevice?8:18);n++){const ang=a+rnd(-1.2,1.2),rr=rnd(60,range);part(h.x+Math.cos(ang)*rr,h.y+Math.sin(ang)*rr,rnd(-140,140),rnd(-140,140),.55,3,'#c7a2ff',true)}shake=Math.max(shake,9);SFX.tent();fx('SEGADOR DE ALMAS');return true}
        case 'eclipse': {if(!en.some(e=>!e.dead))return false;cdset(k);addField('eclipse',WORLD_W*.5,WORLD_H*.5,Math.max(WORLD_W,WORLD_H)*.9,ECLIPSE_DURATION,{power:skillTierPower(k),hit:new Set()});shake=24;wf=.7;SFX.eclipse();fx('ECLIPSE ABSOLUTO');return true}
        case 'dragon_beam': {
          const a=pl.A[0],range=900*sc;let hit=0;
          for(let i=0;i<en.length;i++){const e=en[i];if(!e||e.dead)continue;const q=e.P[0],dx=q.x-h.x,dy=q.y-h.y,along=dx*Math.cos(a)+dy*Math.sin(a),side=Math.abs(-dx*Math.sin(a)+dy*Math.cos(a));if(along>0&&along<range&&side<42*sc+e.R[0]*e.sc){hurt(e,205*U.dA*skillTierPower(k),Math.cos(a)*360,Math.sin(a)*360,true);e.burn=Math.max(e.burn,3.5);hit++}}
          if(!hit)return false;cdset(k);shake=Math.max(shake,8);SFX.nova();fx('RAYO DEL DRAGÓN');return true;
        }
        case 'rune_prison': {
          const chosen=[];for(let i=0;i<en.length;i++){const e=en[i];if(!e||e.dead)continue;const q=e.P[0],dx=q.x-h.x,dy=q.y-h.y,d2=dx*dx+dy*dy;if(d2>640*sc*640*sc)continue;if(chosen.length<3)chosen.push({e,d2});else{let far=0;for(let j=1;j<chosen.length;j++)if(chosen[j].d2>chosen[far].d2)far=j;if(d2<chosen[far].d2)chosen[far]={e,d2}}}
          if(!chosen.length)return false;cdset(k);for(let i=0;i<chosen.length;i++){const e=chosen[i].e;hurt(e,170*U.dD*skillTierPower(k),0,0,true);e.stun=Math.max(e.stun,e.boss?.8:2.2);e.vx*=.25;e.vy*=.25}shake=Math.max(shake,6);SFX.tent();fx('PRISIÓN RÚNICA');return true;
        }
        default:return false;
      }
    }
    function skillTierPower(k){const skill=skillForSlot(k);return skill?.tier==='COMÚN'?2.6:skill?.tier==='RARA'?6.5:skill?.tier==='ÉPICA'?9.5:skill?.tier==='LEGENDARIA'?14:skill?.tier==='MÍTICA'?20:1}
    function atk(k) {
      if (state !== 'play') return; initAudio();
      const now = performance.now(), pair = lastK && lastK !== k ? [lastK, k].sort().join('') : '';
      if (pair && skillForSlot(lastK) && skillForSlot(k) && now - lastT < 380 && COMBOS[pair] && tryCombo(pair, k)) { lastK = null; return }
      if (single(k)) { const h=pl.P[0],skill=skillForSlot(k),center=skill?.effect==='eclipse';addSkillFx(skill?.effect||'nova',center?WORLD_W*.5:h.x,center?WORLD_H*.5:h.y,pl.A[0]);lastK = k; lastT = now }
    }
    function fireTick(dt) {
      once('fire', 90, SFX.fire);
      const h = pl.P[0], a = pl.A[0], s = pl.sc, mx = h.x + Math.cos(a) * 16 * s, my = h.y + Math.sin(a) * 16 * s;
      for (let i = 0; i < 8; i++) { const b = a + rnd(-.28, .28), v = rnd(520, 760); part(mx, my, Math.cos(b) * v, Math.sin(b) * v, rnd(.3, .55), rnd(3, 6), 'fire', true) }
      en.forEach(e => {
        if (e.dead) return; let hit = false; for (let i = 0; i < e.n; i += 3) { const q = e.P[i]; if (Math.hypot(q.x - mx, q.y - my) < 380 * sc * (U.area||1) && Math.abs(wrap(Math.atan2(q.y - my, q.x - mx) - a)) < .32) { hit = true; break } }
        if (hit) { hurt(e, 75 * U.dS * dt, 0, 0, true); e.burn = 2.5 }
      });
      shake = Math.max(shake, 2);
    }
    let cameraReady=false;
    function updateCamera(dt=1/60){
      const normalZoom=Math.max(.72,1-Math.max(0,pl.sc-1)*.22-Math.max(0,growthStacks-2)*.025);
      let eclipse=null;
      for(let i=fields.length-1;i>=0;i--)if(fields[i].type==='eclipse'){eclipse=fields[i];break}
      let cinematic=0;
      if(eclipse&&!RM){
        const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
        const pull=smooth(eclipse.t/3.8),returning=smooth((eclipse.t-(ECLIPSE_DURATION-1.1))/1.1);
        cinematic=pull*(1-returning)
      }
      const fitZoom=Math.min(W/WORLD_W,H/WORLD_H)*.9,desiredZoom=normalZoom+(fitZoom-normalZoom)*cinematic;
      cameraZoom+=(desiredZoom-cameraZoom)*(1-Math.exp(-dt*(cinematic>.02?3.8:2.8)));
      const viewW=W/cameraZoom,viewH=H/cameraZoom,cx=WORLD_W*.5*cinematic+pl.P[0].x*(1-cinematic),cy=WORLD_H*.5*cinematic+pl.P[0].y*(1-cinematic);
      const tx=Math.max(0,Math.min(WORLD_W-viewW,cx-viewW/2)),ty=Math.max(0,Math.min(WORLD_H-viewH,cy-viewH/2));
      if(!cameraReady){camX=tx;camY=ty;cameraReady=true;return}
      const k=1-Math.exp(-dt*(cinematic>.02?3.6:13));camX+=(tx-camX)*k;camY+=(ty-camY)*k
    }
     function step(dt) {
      if (state === 'pause') return;
      if(state==='play'&&gameMode==='campaign')campaignLevelTime+=dt;
      shake = Math.max(0, shake - dt * 30); wf = Math.max(0, wf - dt * 1.5); rf = Math.max(0, rf - dt * 1.5); guard=Math.max(0,guard-dt);guardFlash=Math.max(0,guardFlash-dt);
      let aliveParts=0;for(let i=0;i<parts.length;i++){const p=parts[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.l-=dt;if(p.l>0)parts[aliveParts++]=p}parts.length=aliveParts;
      let aliveSkillFx=0;for(let i=0;i<skillFx.length;i++){const q=skillFx[i];q.t+=dt;if(q.t<q.d)skillFx[aliveSkillFx++]=q}skillFx.length=aliveSkillFx;
      let aliveTents=0;for(let i=0;i<tents.length;i++){const q=tents[i];q.t+=dt;if(q.t<.7)tents[aliveTents++]=q}tents.length=aliveTents;
      let alivePops=0;for(let i=0;i<pops.length;i++){const p=pops[i];p.y-=38*dt;p.t-=dt;if(p.t>0)pops[alivePops++]=p}pops.length=alivePops;
      if (parts.length > FX_PART_LIMIT) parts.splice(0, parts.length - FX_PART_LIMIT);
      emb.forEach(e => { e.y -= e.v * dt / H; if (e.y < -.03) { e.y = 1.03; e.x = Math.random() } });
      if(state==='title'){updateCamera();const h=pl.P[0],d=Math.hypot(ptr.x-h.x,ptr.y-h.y); pl.move(ptr.x, ptr.y, d < 14 ? 0 : Math.min(280 * sc, d * 5), 7, dt); return }
      if(state!=='play')return;
      if(cobra.phase===1){cobra.t-=dt;if(cobra.t<=0){cobra.phase=4;cobra.t=0;toast('COBRA ANCESTRAL · SELECCIONA UNA PRESA')}}else if(cobra.phase===2){cobra.t-=dt;if(cobra.target&&!cobra.target.dead){const h=pl.P[0],e=cobra.target.P[0],u=Math.max(0,Math.min(1,1-cobra.t/.5)),ease=u*u*(3-2*u),dx=Math.cos(cobra.angle),dy=Math.sin(cobra.angle),mx=h.x+dx*(58-18*ease)*pl.sc,my=h.y+dy*(58-18*ease)*pl.sc,pull=Math.min(1,dt*(3+ease*8));e.x+=(mx-e.x)*pull;e.y+=(my-e.y)*pull;}if(cobra.t<=0){const target=cobra.target;if(target&&!target.dead&&dst(pl.P[0],target.P[0])<145*pl.sc+target.R[0]*target.sc){cobra.phase=5;cobra.t=.48;cobra.swallowed=false;SFX.roar()}else{cobra.phase=3;cobra.t=.38;cobra.failed=true;cobra.swallowed=false;toast('LA PRESA ESCAPÓ')}}}else if(cobra.phase===5){cobra.t-=dt;const target=cobra.target;if(target&&!target.dead){const h=pl.P[0],e=target.P[0],u=Math.max(0,Math.min(1,1-cobra.t/.48)),ease=u*u*(3-2*u),mx=h.x+Math.cos(cobra.angle)*24*pl.sc,my=h.y+Math.sin(cobra.angle)*24*pl.sc,pull=Math.min(1,dt*(5+ease*17));e.x+=(mx-e.x)*pull;e.y+=(my-e.y)*pull;target.devourScale=1-.94*ease;target.devourAngle=Math.atan2(h.y-e.y,h.x-e.x);target.devourSpin=(target.devourSpin||0)+dt*(4+ease*20);target.devourWobble=Math.sin(target.devourSpin*1.7)*(1-ease)*.13;}if(cobra.t<=0){if(target&&!target.dead&&['basic','spitter','mini'].includes(target.k)){hurt(target,99999,Math.cos(cobra.angle)*260,Math.sin(cobra.angle)*260);growPlayer(4,.045);pop(pl.P[0].x,pl.P[0].y-35,'¡DEVORADO!','#ffcf75',true);cobra.swallowed=true}else{cobra.swallowed=false;cobra.failed=true}cobra.phase=3;cobra.t=.48}}else if(cobra.phase===3){cobra.t-=dt;if(cobra.t<=0){cobra.target=null;cobra.anchorX=pl.P[0].x-Math.cos(cobra.angle)*24*pl.sc;cobra.anchorY=pl.P[0].y-Math.sin(cobra.angle)*24*pl.sc;if(cobra.failed){cobra.phase=6;cobra.t=8;toast('COBRA ENFRIÁNDOSE')}else{cobra.phase=4;cobra.t=0;toast('COBRA LISTA · ELIGE OTRA PRESA')}cobra.failed=false}}else if(cobra.phase===4){cobra.t+=dt;if(!cobraPreyExists()){if(cobra.t>2.6){cobra.phase=6;cobra.t=8;cobra.target=null;toast('COBRA EN REPOSO · SIN PRESAS')}}else cobra.t=0}else if(cobra.phase===6){cobra.t-=dt;if(cobra.t<=0){cobra.phase=4;cobra.t=0;if(pl&&pl.P[0]){const head=pl.P[0];cobra.angle=pl.A[0]||pl.h||0;cobra.anchorX=head.x-Math.cos(cobra.angle)*24*pl.sc;cobra.anchorY=head.y-Math.sin(cobra.angle)*24*pl.sc}toast('COBRA LISTA · TOCA UNA PRESA')}}
      saveTick-=dt;if(saveTick<=0){saveTick=3;persist(true)}
      const h=pl.P[0];let moveMag=0;
      if(joy.active){moveMag=Math.min(1,Math.hypot(joy.dx,joy.dy));const a=Math.atan2(joy.dy,joy.dx);ptr.x=h.x+Math.cos(a)*Math.max(1,Math.min(W,H)*.55);ptr.y=h.y+Math.sin(a)*Math.max(1,Math.min(W,H)*.55)}
      else if(moveKeys.size){let mx=0,my=0;if(moveKeys.has('arrowleft'))mx--;if(moveKeys.has('arrowright'))mx++;if(moveKeys.has('arrowup'))my--;if(moveKeys.has('arrowdown'))my++;const m=Math.hypot(mx,my)||1;mx/=m;my/=m;moveMag=1;ptr.x=h.x+mx*Math.min(W,H)*.55;ptr.y=h.y+my*Math.min(W,H)*.55}
      else if(mobile){ptr.x=h.x;ptr.y=h.y}
      const d=Math.hypot(ptr.x-h.x,ptr.y-h.y);
      for(const k in cd) cd[k] = Math.max(0, cd[k] - dt); inv = Math.max(0, inv - dt); pm = Math.max(0, pm - dt * 3); streakT -= dt; if (streakT <= 0) streak = 0;
       titan.cooldown=Math.max(0,titan.cooldown-dt);if(titan.active>0){titan.active=Math.max(0,titan.active-dt);titan.pulse-=dt;if(titan.pulse<=0){titan.pulse=.28;const head=pl.P[0],radius=620*sc,contact=145*pl.sc;for(let i=0;i<en.length;i++){const enemy=en[i];if(!enemy||enemy.dead||!enemy.P?.[0])continue;const q=enemy.P[0],distance=Math.hypot(q.x-head.x,q.y-head.y);if(distance<radius)enemy.chill=Math.max(enemy.chill||0,enemy.boss?.18:.42);if(distance<contact+enemy.R[0]*enemy.sc)hurt(enemy,enemy.boss?24*U.dA:48*U.dA,0,0,true)}}if(titan.active===0&&titan.baseScale>0){pl.sc=titan.baseScale;titan.baseScale=0;fx('ASCENSIÓN PRIMORDIAL · FINALIZADA')}}
      let spd = moveMag ? 280 * sc * U.spd * moveMag : (d < 18 ? 0 : Math.min(280 * sc * U.spd, d * 3.2)), turn = moveMag ? 9 : 5.8;

      if (dash > 0) {
        dash -= dt; spd = 1000 * sc; turn = 0; pm = Math.max(pm, .7);
        en.forEach(e => { if (!dashHit.has(e) && !e.dead && dst(h, e.P[0]) < 30 * pl.sc + e.R[0] * e.sc) { dashHit.add(e); const a = pl.A[0]; hurt(e, (e.k === 'armor' ? 12 : 42) * U.dA, Math.cos(a) * 500, Math.sin(a) * 500); shake = Math.max(shake, 5) } })
      }
      if (breath > 0) { breath -= dt; spd *= .35; turn = 3.5; pm = 1; fireTick(dt) }
      if (comet > 0) {
        comet -= dt; spd = 1300 * sc; turn = 0; pm = 1; poolT -= dt; if (poolT <= 0) { if(pools.length>=MAX_ACTIVE_POOLS)pools.shift();pools.push({ x: h.x, y: h.y, t: 2.4 }); poolT = .12 }
        for (let i = 0; i < 4; i++)part(h.x, h.y, rnd(-120, 120), rnd(-120, 120), rnd(.3, .6), rnd(4, 8), 'fire', true);
        en.forEach(e => { if (!dashHit.has(e) && !e.dead && dst(h, e.P[0]) < 34 * pl.sc + e.R[0] * e.sc) { dashHit.add(e); hurt(e, 60 * U.combo, Math.cos(pl.A[0]) * 600, Math.sin(pl.A[0]) * 600); e.burn = 3 } });
        if (comet <= 0) explode(h.x, h.y, 190 * sc, 100 * U.combo)
      }
      let alivePools=0;for(let i=0;i<pools.length;i++){const p=pools[i];p.t-=dt;if(p.t>0){pools[alivePools++]=p;for(let j=0;j<en.length;j++){const e=en[j];if(e.dead)continue;let hit=false;for(let k=0;k<e.n;k+=4){const q=e.P[k],dx=q.x-p.x,dy=q.y-p.y;if(dx*dx+dy*dy<(40*sc)*(40*sc)){hit=true;break}}if(hit){hurt(e,60*U.combo*dt,0,0,true);e.burn=Math.max(e.burn,1.5)}}}}pools.length=alivePools;
      if (bh) {
        bh.t += dt; en.forEach(e => {
          if (e.dead) return; const q = e.P[0], a = Math.atan2(bh.y - q.y, bh.x - q.x), dd = Math.hypot(bh.x - q.x, bh.y - q.y);
          if (dd < 650 * sc) { const f = (e.boss ? .35 : 1) * 1800 * dt; e.vx += Math.cos(a) * f; e.vy += Math.sin(a) * f } if (dd < 130 * sc) hurt(e, 110 * U.combo * (bh.power||1) * dt, 0, 0, true)
        });
        shots.forEach(s => { if (Math.hypot(s.x - bh.x, s.y - bh.y) < 110 * sc) s.l = 0 });
        if (bh.t >= bh.d) { explode(bh.x, bh.y, 340 * sc, 220 * U.combo * (bh.power||1)); bh = null }
      }
      // ── Meteoros en caída (Cataclismo / Lluvia de meteoros) ──
      let aliveMeteors=0;
      for(let i=0;i<meteors.length;i++){
        const m=meteors[i];m.t+=dt;
        if(m.t>=m.d){explode(m.tx,m.ty,m.r,m.dmg);if(m.kind==='cataclysm')addField('ember',m.tx,m.ty,300*sc*(U.area||1),3.4,{dmg:70*U.dA});else addField('ember',m.tx,m.ty,150*sc*(U.area||1),1.8,{dmg:36*U.dA});shake=Math.max(shake,m.kind==='cataclysm'?22:8)}
        else meteors[aliveMeteors++]=m;
      }
      meteors.length=aliveMeteors;
      // ── Campos persistentes (brasas, escarcha, veneno, pozo, eclipse) ──
      let aliveFields=0;
      for(let i=0;i<fields.length;i++){
        const f=fields[i];f.t+=dt;const u=Math.min(1,f.t/f.d);
        if(f.type==='ember')f.r=f.r0*Math.min(1,.2+u*1.5);
        else if(f.type==='eclipse')f.r=f.r0*(1-Math.pow(1-Math.min(1,f.t/4.1),3));
        else f.r=f.r0;
        for(let j=0;j<en.length;j++){
          const e=en[j];if(e.dead)continue;const ep=e.P[0],dd=Math.hypot(ep.x-f.x,ep.y-f.y);
          if(f.type==='ember'){const band=f.r*.7;if(dd>band&&dd<f.r+18*sc){const a=Math.atan2(ep.y-f.y,ep.x-f.x);hurt(e,f.dmg*dt,Math.cos(a)*460*dt,Math.sin(a)*460*dt,true);e.burn=Math.max(e.burn,1.8)}}
          else if(f.type==='frost'){if(dd<f.r){hurt(e,f.dmg*dt,0,0,true);e.chill=Math.max(e.chill,.32);e.vuln=Math.max(e.vuln,.32)}}
          else if(f.type==='venom'){if(dd<f.r){hurt(e,f.dmg*dt,0,0,true);e.chill=Math.max(e.chill,.25);e.burn=Math.max(e.burn,1.2)}}
          else if(f.type==='gravity'){if(dd<f.r&&dd>1){const a=Math.atan2(f.y-ep.y,f.x-ep.x),force=(e.boss?.25:1)*1100*dt;e.vx+=Math.cos(a)*force;e.vy+=Math.sin(a)*force;hurt(e,f.dmg*dt,0,0,true);e.vuln=Math.max(e.vuln,.32)}}
          else if(f.type==='eclipse'){
            if(dd<f.r&&dd>1){
              const nx=(f.x-ep.x)/dd,ny=(f.y-ep.y)/dd;
              const orbit=Math.max(0,1-Math.abs(dd-f.r*.34)/(f.r*.28));
              const strength=(e.boss?.22:1)*(250+220*Math.min(1,f.t/2.4))*dt;
              e.vx+=nx*strength-ny*strength*orbit*.72;
              e.vy+=ny*strength+nx*strength*orbit*.72;
              const maxPull=e.boss?185:430,speed=Math.hypot(e.vx,e.vy);
              if(speed>maxPull){e.vx=e.vx/speed*maxPull;e.vy=e.vy/speed*maxPull}
              if(!f.hit.has(e)){
                f.hit.add(e);
                hurt(e,(e.boss?e.max*.24:420)*U.dA*f.power,0,0,true);
                e.burn=Math.max(e.burn,6);
                e.stun=Math.max(e.stun,e.boss?1.2:2.1);
              }
            }
          }
        }
        if(f.type==='gravity'){for(let j=0;j<shots.length;j++){const s=shots[j];if(Math.hypot(s.x-f.x,s.y-f.y)<f.r*.65)s.l=0}}
        if(f.t<f.d)fields[aliveFields++]=f;
      }
      fields.length=aliveFields;
      pl.move(ptr.x,ptr.y,spd,turn,dt);resolveEntityObstacles(pl,18*sc);updateCamera();
      if (nova) {
        nova.r += 1000 * (U.area||1) * dt; en.forEach(e => { if (!e.dead && !nova.hit.has(e) && dst(h, e.P[0]) < nova.r) { nova.hit.add(e); const a = Math.atan2(e.P[0].y - h.y, e.P[0].x - h.x); hurt(e, (e.boss ? 160 : 200) * U.dA, Math.cos(a) * 800, Math.sin(a) * 800); e.stun = 1 } });
        let keptNovaShots=0,novaR2=nova.r*nova.r;for(let i=0;i<shots.length;i++){const shot=shots[i],dx=shot.x-h.x,dy=shot.y-h.y;if(dx*dx+dy*dy>novaR2)shots[keptNovaShots++]=shot}shots.length=keptNovaShots;
        const novaParticles=lowEndDevice?4:8;for(let i=0;i<novaParticles;i++){const a=(i/novaParticles)*TAU+nova.r*.0005;part(h.x+Math.cos(a)*nova.r,h.y+Math.sin(a)*nova.r,Math.cos(a)*72,Math.sin(a)*72,.42,rnd(2,4),'#b8f2ff',true)}
        if (nova.r > Math.hypot(W, H)) nova = null
      }
      let aliveSpawn=0,budget=en.length<MAX_ACTIVE_ENEMIES?1:0;for(let i=0;i<spawnQ.length;i++){const q=spawnQ[i];q.t-=dt;if(q.t<=0&&budget>0){if(!q.pos)q.pos=spawnPos();spawn(q.k,q.pos);q.done=true;budget--}if(!q.done)spawnQ[aliveSpawn++]=q}spawnQ.length=aliveSpawn;
      aiStepDt=dt;for(let i=0,limit=en.length;i<limit;i++){ai(en[i],dt);resolveEntityObstacles(en[i],en[i].R&&en[i].R[0]?en[i].R[0]*en[i].sc*.15:2*sc)}let aliveEnemies=0;for(let i=0;i<en.length;i++)if(!en[i].dead)en[aliveEnemies++]=en[i];en.length=aliveEnemies;updateGrassTracks(dt);
      let aliveShots=0;for(let i=0;i<shots.length;i++){const s=shots[i];s.x+=s.vx*dt;s.y+=s.vy*dt;s.l-=dt;if(s.owner){let hitPlayer=false;for(let j=0;j<9&&j<pl.P.length;j++){const q=pl.P[j],dx=q.x-s.x,dy=q.y-s.y;if(dx*dx+dy*dy<(14*pl.sc)*(14*pl.sc)){hitPlayer=true;break}}if(hitPlayer){hurtP(s.d);s.l=0}else{for(let j=0;j<en.length;j++){const t=en[j];if(t!==s.owner&&!t.dead){const q=t.P[0],dx=q.x-s.x,dy=q.y-s.y,rr=t.R[0]*t.sc+5*sc;if(dx*dx+dy*dy<rr*rr){hurt(t,s.d,s.vx*.1,s.vy*.1,true);s.l=0;break}}}}}if(s.x<0||s.y<0||s.x>WORLD_W||s.y>WORLD_H)s.l=0;if(pointBlockedByObstacle(s.x,s.y,2*sc).blocked)s.l=0;if(s.l>0)shots[aliveShots++]=s}shots.length=aliveShots;if(shots.length>MAX_ACTIVE_SHOTS)shots.splice(0,shots.length-MAX_ACTIVE_SHOTS);
      if (!spawnQ.length && !en.length) { clearT += dt; const bossWarmup=gameMode==='campaign'&&bossDue&&!bossSpawned?2.4:1.6; if(clearT>bossWarmup){clearT=0;if(bossDue&&!bossSpawned){bossSpawned=true;const arch=BOSS_ARCHETYPES[(Math.max(0,Math.floor(lvl/8)-1))%BOSS_ARCHETYPES.length];banner('EL GUARDIÁN HA DESPERTADO',arch.name+' · '+arch.intro);SFX.roar();spawn('boss')}else{const bonus=180+lvl*28,coinBonus=gameMode==='campaign'?0:Math.min(220,28+lvl*7),fragmentBonus=gameMode==='campaign'?0:(lvl%8===0?2:0);score+=bonus;coins+=coinBonus;if(fragmentBonus)skillFragments+=fragmentBonus;pop(pl.P[0].x,pl.P[0].y-42,'+'+bonus+' PTS · +'+coinBonus+' ◈'+(fragmentBonus?' · +'+fragmentBonus+' ◆':''),'#ffe09a',true);if(gameMode==='campaign'){campaignUnlocked=Math.max(campaignUnlocked,Math.min(100,lvl+1));showCampaignResult()}else showUpgrades()}} } else clearT = 0;
    }

    // ── Especies: id interno -> familia de dibujo. Los alias (glacier, toxic, void) reutilizan la familia de su especie.
    const SPECIES_KIND = { ember: 'ember', frost: 'frost', glacier: 'frost', ocean: 'ocean', venom: 'venom', toxic: 'venom', fallen: 'fallen', void: 'fallen', bloodmoon: 'bloodmoon' };
    const SKIN_DETAIL_IDS = new Set(['amethyst', 'gold', 'rose', 'void', 'toxic', 'inferno', 'glacier', 'storm', 'celestial', 'neon', 'ancient']);
    const SPECIES_PAL = {
      amethyst: { bone: '#eee4ff', boneDark: '#8055b8', core: '#1b1028', glow: '#c28bff', eye: '#f7eaff', accent: '#e1caff' },
      gold: { bone: '#fff0bd', boneDark: '#9b6a2c', core: '#251809', glow: '#ffd36b', eye: '#fff6d8', accent: '#ffe6a0' },
      rose: { bone: '#ffe6f0', boneDark: '#a44c72', core: '#260c1c', glow: '#ff83bd', eye: '#fff1f7', accent: '#ffc0dc' },
      frost: { bone: '#eefbff', boneDark: '#86d8f4', core: '#0a3550', glow: '#6fe2ff', eye: '#e9fdff', accent: '#b4f3ff' },
      glacier: { bone: '#f3fdff', boneDark: '#83cbdc', core: '#0b2936', glow: '#a8f3ff', eye: '#ffffff', accent: '#d8fbff' },
      ocean: { bone: '#d2c4ff', boneDark: '#4b3cae', core: '#0b0726', glow: '#5f86ff', eye: '#86f4ff', accent: '#9fc8ff' },
      venom: { bone: '#f1f7c8', boneDark: '#86ad2c', core: '#0f1804', glow: '#a6ff2e', eye: '#e2ff5e', accent: '#d2ff3a' },
      toxic: { bone: '#eaffc7', boneDark: '#577c19', core: '#101b06', glow: '#c5ff42', eye: '#f5ffd8', accent: '#d5ff68' },
      fallen: { bone: '#dccdf0', boneDark: '#4a2a7c', core: '#110520', glow: '#a777ff', eye: '#f0e0ff', accent: '#8a5cf0' },
      void: { bone: '#e4dcff', boneDark: '#514477', core: '#0b0715', glow: '#b8a1ff', eye: '#f5f0ff', accent: '#c6b5ff' },
      bloodmoon: { bone: '#fff2ef', boneDark: '#b9566b', core: '#2a0610', glow: '#ff2d5e', eye: '#ffd3dc', accent: '#ff3b6e' },
      inferno: { bone: '#ffe0c8', boneDark: '#9a4227', core: '#260b08', glow: '#ff3d22', eye: '#fff0dc', accent: '#ff9b38' },
      storm: { bone: '#e1e9ff', boneDark: '#586caf', core: '#0c1027', glow: '#788cff', eye: '#f2f5ff', accent: '#a9b5ff' },
      celestial: { bone: '#fff5d5', boneDark: '#a88745', core: '#231b0b', glow: '#fff0a8', eye: '#ffffff', accent: '#ffe7a0' },
      neon: { bone: '#f5dcff', boneDark: '#883b92', core: '#180b20', glow: '#ff4df0', eye: '#ffffff', accent: '#8ffaff' },
      ancient: { bone: '#ead9b9', boneDark: '#806344', core: '#21170e', glow: '#c49a63', eye: '#fff0c8', accent: '#d8b77c' }
    };
    // Movimiento propio por especie (solo visual: no altera P, R, n ni las colisiones).
    const SPECIES_MOTION = {
      frost: { amp: 1.25, wave: .13, speed: .46, drift: .00024, bend: .022, head: .025 },
      ocean: { amp: 2.25, wave: .075, speed: .3, drift: .00016, bend: .018, head: .018 },
      venom: { amp: 2.7, wave: .19, speed: .76, drift: .00034, bend: .045, head: .038 },
      fallen: { amp: 1.5, wave: .16, speed: .33, drift: .00013, bend: .03, head: .06, jit: 1.2, jitSpeed: 1.7 },
      bloodmoon: { amp: 2.05, wave: .085, speed: .27, drift: .00019, bend: .05, head: .075 }
    };

    // Dibuja a la criatura del jugador. La vista previa usa esta misma función y la misma paleta,
    // así que lo que se ve en la tienda es lo que aparece en partida.
    function drawDemon(t, targetCtx, targetPlayer) {
      const c = targetCtx || ctx, player = targetPlayer || pl;
      if (!player) return;
      const n = Number.isFinite(player.n) ? Math.max(1, Math.min(80, Math.floor(player.n))) : 1;
      const P = Array.isArray(player.P) ? player.P : (player.P = []);
      const A = Array.isArray(player.A) ? player.A : (player.A = []);
      const radii = Array.isArray(player.R) ? player.R : (player.R = []);
      const baseScale = Number.isFinite(player.sc) && player.sc > 0 ? player.sc : Math.max(.65, sc || 1);
      if (!Number.isFinite(player.sc) || player.sc <= 0) player.sc = baseScale;
      for (let i = 0; i < n; i++) {
        const previous = i ? P[i - 1] : { x: WORLD_W * .5 || 0, y: WORLD_H * .5 || 0 };
        if (!P[i] || !Number.isFinite(P[i].x) || !Number.isFinite(P[i].y)) P[i] = { x: previous.x, y: previous.y };
        if (!Number.isFinite(A[i])) A[i] = i ? (A[i - 1] || 0) : 0;
        if (!Number.isFinite(radii[i]) || radii[i] < 0) radii[i] = i ? (radii[i - 1] || 4) : 12;
      }
      const s = baseScale;
      const speciesId = player.previewSkin === true ? (player.previewSpeciesId || 'ember') : (player === pl ? selectedSkin : 'ember');
      const kind = SPECIES_KIND[speciesId] || 'generic';
      const isEmber = kind === 'ember';
      const pal = SPECIES_PAL[speciesId] || SPECIES_PAL[kind] || { bone: '#ece0cf', boneDark: '#8a7860', core: '#120809', glow: player.col || '#ff665e', eye: player.col || '#ffd0c0', accent: player.col || '#ff665e' };
      const mp = SPECIES_MOTION[kind] || null;
      const lowEnd = !!lowEndDevice, last = Math.max(1, n - 1);
      const mph = (player.ph || 0) * .55;
      const jitAt = i => mp && mp.jit ? Math.sin(mph * mp.jitSpeed + t * .0009 + i * 2.7) * mp.jit * s * (i / last) : 0;
      const asymmetry = i => (Math.sin(i * 1.41 + (player.bioSeed||0)) * .78 + Math.sin(i * .47 + (player.bioSeed||0) * 2) * .38) * s * (i / last);
      const motionOffsetX = i => (mp ? -Math.sin(A[i]) * (Math.sin(mph * mp.speed + t * mp.drift - i * mp.wave) * mp.amp * s * (i / last) + jitAt(i)) : 0) - Math.sin(A[i] + Math.PI/2) * asymmetry(i);
      const motionOffsetY = i => (mp ? Math.cos(A[i]) * (Math.sin(mph * mp.speed - i * mp.wave) * mp.amp * s * (i / last) + jitAt(i)) : 0) + Math.cos(A[i] + Math.PI/2) * asymmetry(i);
      const motionAngle = i => A[i] + (mp ? Math.cos(mph * mp.speed + t * mp.drift - i * mp.wave) * (i === 0 ? mp.head : mp.bend * i / last) + (mp.jit ? Math.sin(mph * mp.jitSpeed + i * 2.7) * .08 * (i / last) : 0) : 0);
      // Marco local de cada segmento: x = hacia la cabeza, y = lateral (+ = lado izquierdo del cuerpo).
      const F = i => ({ x: P[i].x + motionOffsetX(i), y: P[i].y + motionOffsetY(i), a: motionAngle(i), r: player.R[i] * s, u: i / n });
      const at = (f, fx, fy) => { const ca = Math.cos(f.a), sa = Math.sin(f.a); return [f.x + fx * ca - fy * sa, f.y + fx * sa + fy * ca] };
      const poly = (pts, fill, stroke, lw) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]); c.closePath(); if (fill) { c.fillStyle = fill; c.fill() } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke() } };
      const hsh = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) };
      const limb = (pts, w, core, bone) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) c.lineTo(pts[k][0], pts[k][1]); c.strokeStyle = core; c.lineWidth = (w + 3) * s; c.stroke(); c.strokeStyle = bone; c.lineWidth = w * s; c.stroke() };
      const claws = (fx, fy, d, count, len, bend, fill, core) => { for (let k = 0; k < count; k++) { const a = d + (k - (count - 1) / 2) * .42, L = len * s, tx = fx + Math.cos(a) * L, ty = fy + Math.sin(a) * L, mx = fx + Math.cos(a + bend * .5) * L * .55, my = fy + Math.sin(a + bend * .5) * L * .55, px = -Math.sin(a) * 1.6 * s, py = Math.cos(a) * 1.6 * s; c.beginPath(); c.moveTo(fx + px, fy + py); c.quadraticCurveTo(mx + px * .5, my + py * .5, tx, ty); c.quadraticCurveTo(mx - px * .5, my - py * .5, fx - px, fy - py); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = core; c.lineWidth = .8 * s; c.stroke() } };

      c.lineJoin = 'round'; c.lineCap = 'round';
      // 1) Aura
      c.globalCompositeOperation = 'lighter';
      const aura0 = isEmber ? 'rgba(170,10,20,.22)' : pal.glow + '38', aura1 = isEmber ? 'rgba(170,10,20,0)' : pal.glow + '00';
      for (let i = 0; i < n; i += (lowEnd ? 18 : 10)) { const p = P[i], g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, 75 * s); g.addColorStop(0, aura0); g.addColorStop(1, aura1); c.fillStyle = g; c.fillRect(p.x - 75 * s, p.y - 75 * s, 150 * s, 150 * s) }
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = inv > 0 && Math.floor(t / 70) % 2 ? .45 : 1;
      const ba = c.globalAlpha;

      // 2) Patas
      const drawLeg = (l, q) => {
        const sx = q[0], sy = q[1], kx = q[2], ky = q[3], fx = q[4], fy = q[5], d = Math.atan2(fy - ky, fx - kx);
        if(kind==='frost'){limb([[sx,sy],[kx,ky],[fx,fy]],4.8,pal.core,pal.bone);poly([[kx-5*s,ky-3*s],[kx+1*s,ky-7*s],[kx+7*s,ky+1*s],[kx,ky+6*s]],pal.accent,pal.core,1*s);claws(fx,fy,d,3,17,.35,pal.accent,pal.core)}
        else if(kind==='ocean'){c.globalAlpha=ba*.78;limb([[sx,sy],[kx,ky],[fx,fy]],2.8,pal.core,pal.glow);poly([[kx,ky],[fx,fy],[fx-Math.cos(d)*15*s,fy-Math.sin(d)*15*s]],pal.glow,pal.core,.8*s);for(let j=-1;j<=1;j++){const a=d+j*.32;c.beginPath();c.moveTo(fx,fy);c.lineTo(fx+Math.cos(a)*17*s,fy+Math.sin(a)*17*s);c.strokeStyle=pal.bone;c.lineWidth=1.1*s;c.stroke()}claws(fx,fy,d,3,14,.5,pal.bone,pal.core);c.globalAlpha=ba}
        else if(kind==='venom'){limb([[sx,sy],[kx,ky],[fx,fy]],5.2,pal.core,pal.bone);poly([[kx-5*s,ky-4*s],[kx+7*s,ky-1*s],[kx+3*s,ky+6*s]],pal.accent,pal.boneDark,1*s);claws(fx,fy,d,4,19,.85,pal.bone,pal.core)}
        else if(kind==='fallen'){const jx=kx+(fx-kx)*.5-Math.sin(d)*7*s*l.s,jy=ky+(fy-ky)*.5+Math.cos(d)*7*s*l.s;limb([[sx,sy],[kx,ky],[jx,jy],[fx,fy]],3.8,pal.core,'#8a6ac0');poly([[jx-5*s,jy-4*s],[jx+8*s,jy],[jx-2*s,jy+7*s]],pal.accent,pal.core,1*s);claws(fx,fy,d+.25*l.s,2,16,1.15,pal.accent,pal.core)}
        else if(kind==='bloodmoon'){limb([[sx,sy],[kx,ky],[fx,fy]],3.2,pal.core,pal.bone);c.fillStyle=pal.glow;c.beginPath();c.arc(kx,ky,2.6*s,0,TAU);c.fill();c.strokeStyle=pal.accent;c.lineWidth=1.5*s;c.beginPath();c.arc(fx,fy,5*s,d-1.05,d+.85);c.stroke();claws(fx,fy,d,3,18,1,pal.bone,pal.core)}
        else{limb([[sx,sy],[kx,ky],[fx,fy]],3.6,pal.core,pal.bone);poly([[kx-4*s,ky-3*s],[kx+5*s,ky-5*s],[kx+7*s,ky+3*s],[kx,ky+5*s]],pal.accent,pal.core,.8*s);claws(fx,fy,d,3,15,.5,pal.bone,pal.core)}
      };
      player.legs.forEach(l => {
        if (!l.f) return; const q = player.ik(l);
        if (!isEmber) return drawLeg(l, q);
        c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); c.lineTo(q[4], q[5]); c.strokeStyle = '#0a0305'; c.lineWidth = 8 * s; c.stroke(); c.strokeStyle = '#8a0f1a'; c.lineWidth = 4 * s; c.stroke();
        const d = Math.atan2(q[5] - q[3], q[4] - q[2]); c.strokeStyle = '#d9c7b0'; c.lineWidth = 2; [-.7, -.25, .25, .7].forEach(o => { c.beginPath(); c.moveTo(q[4], q[5]); c.lineTo(q[4] + Math.cos(d + o) * 12 * s, q[5] + Math.sin(d + o) * 12 * s); c.stroke() });
      });

      // 3) Cuerpo
      const bodies = {
        frost() {
          for (let i = n - 3; i >= 3; i -= lowEnd ? 4 : 2) { const f = F(i); [-1, 1].forEach(sd => poly([at(f, .6 * f.r, sd * .6 * f.r), at(f, -1.1 * f.r, sd * (3.1 * f.r + 10 * s)), at(f, -.5 * f.r, sd * .6 * f.r)], i % 4 ? pal.accent : pal.bone, pal.core, s)) }
          for (let i = n - 1; i >= 0; i--) { const f = F(i), L = f.r * 1.02, W = f.r * .98; poly([at(f, L, 0), at(f, .4 * L, W), at(f, -.5 * L, .85 * W), at(f, -L, 0), at(f, -.5 * L, -.85 * W), at(f, .4 * L, -W)], pal.bone, pal.core, 1.2 * s); c.beginPath(); c.moveTo(...at(f, 0, 0)); c.lineTo(...at(f, .4 * L, W)); c.strokeStyle = pal.boneDark; c.lineWidth = .9 * s; c.stroke() }
        },
        ocean() {
          for (let i = n - 1; i >= 0; i -= lowEnd ? 4 : 2) { const f = F(i); c.globalCompositeOperation = 'lighter'; c.globalAlpha = ba * (.25 + .2 * (1 - f.u)); c.fillStyle = pal.glow; c.beginPath(); c.ellipse(f.x, f.y, f.r * 1.8, f.r * 1.15, f.a, 0, TAU); c.fill() }
          c.globalCompositeOperation = 'source-over'; c.globalAlpha = ba;
          for (let i = n - 5; i >= 3; i -= 2) { const f = F(i), fade = ba * (.3 + .6 * (1 - f.u)); [-1, 1].forEach(sd => { const p0 = at(f, .2 * f.r, sd * .35 * f.r), p1 = at(f, -.5 * f.r, sd * 1.9 * f.r), p2 = at(f, -1.3 * f.r, sd * 1.1 * f.r); c.globalAlpha = fade; c.beginPath(); c.moveTo(p0[0], p0[1]); c.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]); c.strokeStyle = pal.glow; c.lineWidth = 2 * s; c.stroke(); c.strokeStyle = pal.bone; c.lineWidth = .8 * s; c.stroke(); c.fillStyle = pal.eye; c.beginPath(); c.arc(p2[0], p2[1], 1.3 * s, 0, TAU); c.fill() }) }
          c.globalAlpha = ba;
          for (let i = n - 1; i >= 0; i--) { const f = F(i); c.beginPath(); c.ellipse(f.x, f.y, f.r * 1.02, f.r * .55, f.a, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.core; c.lineWidth = s; c.stroke() }
          for (let i = n - 2; i >= 2; i -= 4) { const f = F(i); [-1, 1].forEach(sd => poly([at(f, .2 * f.r, sd * .25 * f.r), at(f, -.3 * f.r, sd * 1.3 * f.r), at(f, -1.8 * f.r, sd * (2.6 * f.r + 4 * s)), at(f, -.7 * f.r, sd * .35 * f.r)], pal.core, pal.glow, .9 * s)) }
        },
        venom() {
          for (let i = n - 4; i >= 3; i -= 2) { const f = F(i); [-1, 1].forEach(sd => { const r0 = at(f, .5 * f.r, sd * .35 * f.r), k0 = at(f, .7 * f.r, sd * 2.6 * f.r), r1 = at(f, -.5 * f.r, sd * 2.3 * f.r); c.beginPath(); c.moveTo(r0[0], r0[1]); c.quadraticCurveTo(k0[0], k0[1], r1[0], r1[1]); c.strokeStyle = pal.core; c.lineWidth = 5 * s; c.stroke(); c.strokeStyle = pal.bone; c.lineWidth = 3 * s; c.stroke(); if (i % 4 === 1) poly([at(f, .1 * f.r, sd * 2.2 * f.r), at(f, -1.4 * f.r, sd * (3.7 * f.r + 6 * s)), at(f, -.3 * f.r, sd * 2 * f.r)], pal.accent, pal.core, .9 * s) }) }
          for (let i = n - 1; i >= 0; i--) { const f = F(i); c.beginPath(); c.ellipse(f.x, f.y, f.r * .95, f.r * .82, f.a, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.boneDark; c.lineWidth = 1.5 * s; c.stroke() }
        },
        fallen() {
          for (let i = n - 2; i >= 2; i--) { if (i % 2) continue; const f = F(i); [-1, 1].forEach(sd => { if (hsh(i, sd > 0 ? 6 : 5) < .5) return; const L = (1.5 + hsh(i, 7) * 1.9) * f.r + 7 * s; poly([at(f, .4 * f.r, sd * .5 * f.r), at(f, (hsh(i, 8) - .5) * 1.2 * f.r, sd * L), at(f, -.6 * f.r, sd * .6 * f.r)], pal.accent, pal.core, .9 * s) }) }
          for (let i = n - 1; i >= 0; i--) { const f = F(i), j1 = hsh(i, 1) * 2 - 1, j2 = hsh(i, 2) * 2 - 1, j3 = hsh(i, 3) * 2 - 1, q = at(f, 0, j3 * f.r * .35); c.beginPath(); c.ellipse(q[0], q[1], f.r * (.8 + .3 * j1), f.r * (.5 + .25 * j2), f.a + j3 * .25, 0, TAU); c.fillStyle = '#2e1850'; c.fill(); c.strokeStyle = pal.bone; c.lineWidth = 1.3 * s; c.stroke(); if (i % 3 === 0) { const a1 = at(f, -.6 * f.r, -.3 * f.r), a2 = at(f, .4 * f.r, .5 * f.r); c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(a2[0], a2[1]); c.strokeStyle = pal.glow; c.lineWidth = s; c.stroke() } }
        },
        bloodmoon() {
          for (let i = n - 5; i >= 3; i -= lowEnd ? 4 : 2) { const f = F(i), fade = ba * (.5 + .5 * (1 - f.u)); [-1, 1].forEach(sd => { const r0 = at(f, .4 * f.r, sd * .4 * f.r), k0 = at(f, -.1 * f.r, sd * 2.1 * f.r), r1 = at(f, -1.2 * f.r, sd * 1.2 * f.r); c.globalAlpha = fade; c.beginPath(); c.moveTo(r0[0], r0[1]); c.quadraticCurveTo(k0[0], k0[1], r1[0], r1[1]); c.strokeStyle = pal.core; c.lineWidth = 2.6 * s; c.stroke(); c.strokeStyle = pal.bone; c.lineWidth = 1.3 * s; c.stroke() }) }
          c.globalAlpha = ba;
          for (let i = n - 2; i >= 2; i -= 2) { const f = F(i); [-1, 1].forEach(sd => poly([at(f, .3 * f.r, sd * .8 * f.r), at(f, -.6 * f.r, sd * (2.4 * f.r + 6 * s)), at(f, -.3 * f.r, sd * .6 * f.r)], pal.accent, pal.core, .9 * s)) }
          for (let i = n - 1; i >= 0; i--) { const f = F(i); c.beginPath(); c.ellipse(f.x, f.y, f.r * .84, f.r * .5, f.a, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.boneDark; c.lineWidth = 1.2 * s; c.stroke() }
        },
        generic() {
          for (let i = n - 2; i >= 2; i -= 2) { const f = F(i); [-1, 1].forEach(sd => poly([at(f, .4 * f.r, sd * .6 * f.r), at(f, -.5 * f.r, sd * (2 * f.r + 5 * s)), at(f, -.4 * f.r, sd * .5 * f.r)], pal.glow, pal.core, .8 * s)) }
          for (let i = n - 1; i >= 0; i--) { const f = F(i); c.beginPath(); c.ellipse(f.x, f.y, f.r * .9, f.r * .6, f.a, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.core; c.lineWidth = 1.2 * s; c.stroke() }
        }
      };
      if (isEmber) {
        // Carmesí: dibujo original, sin cambios de anatomía.
        for (let i = n - 1; i >= 0; i--) {
          const p = P[i], r = player.R[i] * s, u = i / n, px = p.x + motionOffsetX(i), py = p.y + motionOffsetY(i), ang = motionAngle(i);
          if (i >= 2 && i < n - 3) [-1, 1].forEach(sd => { const pa = ang + sd * Math.PI / 2, ta = ang + sd * (Math.PI / 2 + .8), L = r * 1.1 + 5 * s; c.beginPath(); c.moveTo(px + Math.cos(pa - sd * .25) * r, py + Math.sin(pa - sd * .25) * r); c.lineTo(px + Math.cos(pa) * r + Math.cos(ta) * L, py + Math.sin(pa) * r + Math.sin(ta) * L); c.lineTo(px + Math.cos(pa + sd * .25) * r, py + Math.sin(pa + sd * .25) * r); c.fillStyle = i % 2 ? '#a89580' : '#d9c7b0'; c.fill() });
          c.beginPath(); c.arc(px, py, r, 0, TAU); c.fillStyle = 'hsl(' + (350 + u * 8) + ',75%,' + (12 - 7 * u) + '%)'; c.fill(); c.strokeStyle = 'hsla(355,85%,' + (42 - 22 * u) + '%,.95)'; c.lineWidth = 1.4; c.stroke()
        }
      } else bodies[kind] ? bodies[kind]() : bodies.generic();

      const drawDemonicSpines=()=>{
        const seed=player.bioSeed||0,stride=lowEnd?5:3;
        c.save();c.lineJoin='miter';c.globalAlpha=ba*(titan.active>0?.96:.84);
        for(let i=n-5;i>3;i-=stride){
          const f=F(i),r=f.r,side=hsh(i,seed+11)>.5?1:-1,reach=1.05+hsh(i,seed+17)*.9;
          const root=at(f,.08*r,side*.48*r),tip=at(f,-.62*r,side*(1.05*r+reach*r)),outer=at(f,-1.08*r,side*.58*r),inner=at(f,-.4*r,side*.12*r);
          poly([root,tip,outer,inner],titan.active>0?(i%2?'#f0bd64':'#9e2624'):(hsh(i,seed+23)>.58?pal.accent:pal.boneDark),pal.core,Math.max(.7,.9*s));
          if(titan.active>0&&!lowEnd){c.globalAlpha=ba*.56;c.strokeStyle='#fff0bb';c.lineWidth=.8*s;c.beginPath();c.moveTo(...root);c.lineTo(...tip);c.stroke();c.globalAlpha=ba*.96}
        }
        c.restore()
      };
      drawDemonicSpines();

      const drawSkinMarks = () => {
        if (!SKIN_DETAIL_IDS.has(speciesId)) return;
        const step = lowEnd ? 6 : 3;
        c.save();
        c.globalAlpha = ba * .82;
        for (let i = n - 5; i > 2; i -= step) {
          const f = F(i), r = f.r;
          if (speciesId === 'amethyst') {
            poly([at(f, .45 * r, 0), at(f, 0, -.62 * r), at(f, -.65 * r, 0), at(f, 0, .62 * r)], pal.accent, pal.core, .7 * s);
          } else if (speciesId === 'gold') {
            poly([at(f, .55 * r, -.65 * r), at(f, -.4 * r, -.82 * r), at(f, -.75 * r, 0), at(f, -.4 * r, .82 * r), at(f, .55 * r, .65 * r)], pal.boneDark, pal.accent, .85 * s);
            c.beginPath(); c.moveTo(...at(f, .2 * r, 0)); c.lineTo(...at(f, -.48 * r, 0)); c.strokeStyle = pal.bone; c.lineWidth = .8 * s; c.stroke();
          } else if (speciesId === 'rose') {
            [-1, 1].forEach(sd => poly([at(f, .35 * r, sd * .35 * r), at(f, -.1 * r, sd * 1.5 * r), at(f, -.9 * r, sd * 1.15 * r), at(f, -.48 * r, sd * .2 * r)], pal.accent, pal.boneDark, .65 * s));
          } else if (speciesId === 'void') {
            [-1, 1].forEach(sd => poly([at(f, .35 * r, sd * .3 * r), at(f, -.25 * r, sd * 1.5 * r), at(f, -.9 * r, sd * .65 * r), at(f, -.25 * r, sd * .5 * r)], pal.accent, pal.core, .7 * s));
          } else if (speciesId === 'toxic') {
            [-1, 1].forEach(sd => { const p = at(f, -.15 * r, sd * .62 * r); c.beginPath(); c.arc(p[0], p[1], Math.max(1.5 * s, r * .24), 0, TAU); c.fillStyle = pal.glow; c.fill(); c.strokeStyle = pal.core; c.lineWidth = .65 * s; c.stroke(); });
          } else if (speciesId === 'inferno') {
            [-1, 1].forEach(sd => poly([at(f, .5 * r, sd * .35 * r), at(f, .12 * r, sd * 1.25 * r), at(f, -.28 * r, sd * .5 * r), at(f, -.75 * r, sd * 1.35 * r), at(f, -.55 * r, sd * .25 * r)], pal.accent, pal.core, .65 * s));
          } else if (speciesId === 'glacier') {
            [-1, 1].forEach(sd => poly([at(f, .35 * r, sd * .55 * r), at(f, -.2 * r, sd * 1.75 * r), at(f, -.8 * r, sd * .45 * r)], pal.accent, pal.boneDark, .7 * s));
          } else if (speciesId === 'storm') {
            poly([at(f, .45 * r, -.5 * r), at(f, .05 * r, -.08 * r), at(f, .3 * r, .08 * r), at(f, -.5 * r, .58 * r), at(f, -.08 * r, .12 * r), at(f, -.32 * r, -.05 * r)], pal.accent, pal.core, .55 * s);
          } else if (speciesId === 'celestial') {
            c.beginPath(); c.ellipse(f.x, f.y, r * .72, r * .5, f.a, 0, TAU); c.strokeStyle = pal.accent; c.lineWidth = .8 * s; c.stroke();
            c.beginPath(); c.arc(f.x, f.y, Math.max(1.3 * s, r * .16), 0, TAU); c.fillStyle = pal.glow; c.fill();
          } else if (speciesId === 'neon') {
            const p0 = at(f, .42 * r, 0), p1 = at(f, -.48 * r, 0);
            c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.strokeStyle = pal.accent; c.lineWidth = Math.max(1.2 * s, r * .24); c.stroke();
            c.beginPath(); c.arc(...at(f, -.02 * r, 0), Math.max(1 * s, r * .12), 0, TAU); c.fillStyle = pal.glow; c.fill();
          } else if (speciesId === 'ancient') {
            const p0 = at(f, .36 * r, -.38 * r), p1 = at(f, -.12 * r, 0), p2 = at(f, .36 * r, .38 * r);
            c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.moveTo(...at(f, -.48 * r, -.3 * r)); c.lineTo(...at(f, -.48 * r, .3 * r)); c.strokeStyle = pal.accent; c.lineWidth = .8 * s; c.stroke();
          }
        }
        c.restore();
      };
      drawSkinMarks();

      // Armadura evolutiva: placas y espinas visibles desde la primera etapa.
      if(growthStacks>0){const stage=Math.min(3,growthStacks),stride=lowEnd?5:(stage===1?4:stage===2?3:2);c.save();c.globalAlpha=titan.active>0?.98:.58+stage*.1;c.globalCompositeOperation=titan.active>0?'lighter':'source-over';for(let i=n-5;i>3;i-=stride){const f=F(i),r=f.r,edge='#7b532d',metal=titan.active>0?'#ffe7a0':'#d7b16a',dark='#30251b';poly([at(f,.72*r,-.58*r),at(f,-.52*r,-.9*r),at(f,-.92*r,0),at(f,-.52*r,.9*r),at(f,.72*r,.58*r)],dark,metal,1.1*s);poly([at(f,.28*r,-.66*r),at(f,-1.35*r,-1.42*r),at(f,-.42*r,-.28*r)],metal,edge,.8*s);poly([at(f,.28*r,.66*r),at(f,-1.35*r,1.42*r),at(f,-.42*r,.28*r)],metal,edge,.8*s);if(stage>=2){poly([at(f,.18*r,-.18*r),at(f,-.72*r,-1.72*r),at(f,-.5*r,-.15*r)],'#f2d18a',edge,.7*s);poly([at(f,.18*r,.18*r),at(f,-.72*r,1.72*r),at(f,-.5*r,.15*r)],'#f2d18a',edge,.7*s)}}c.restore()}

      // 4) Contorno luminoso y marcas de evolución
      const h = P[0];
      c.save(); c.shadowColor = isEmber ? '#ff3b1f' : pal.glow; c.shadowBlur = lowEnd ? 4 : 12 + fury / 8;
      c.strokeStyle = isEmber ? 'rgba(255,' + (70 + fury / 2) + ',30,' + (.55 + .3 * Math.sin(t / 220)) + ')' : pal.glow; c.lineWidth = 2.4;
      c.beginPath(); const glowStep = lowEnd ? 3 : 2; for (let i = 3; i < n - 4; i += glowStep) { const pulse = 1 + Math.sin(t * .008 - i * .24) * (lowEnd ? .018 : .045); const gx = h.x + (P[i].x + motionOffsetX(i) - h.x) * pulse, gy = h.y + (P[i].y + motionOffsetY(i) - h.y) * pulse; i === 3 ? c.moveTo(gx, gy) : c.lineTo(gx, gy) } c.stroke(); c.restore();
      const evo = Math.min(1, Math.max(0, (n - 24) / 90));
      if (evo > .04) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .18 + evo * .22; c.strokeStyle = isEmber ? (fury > 70 ? '#ffb347' : '#b34cff') : pal.accent; c.lineWidth = (lowEnd ? 1.2 : 2) * s; const step = lowEnd ? Math.max(12, Math.floor(n / 9)) : Math.max(8, Math.floor(n / 14)); for (let i = step; i < n - 5; i += step) { const q = P[i], rr = player.R[i] * s * (1.45 + evo * .25); c.beginPath(); c.arc(q.x + motionOffsetX(i), q.y + motionOffsetY(i), rr, 0, TAU); c.stroke() } c.restore() }

      // 5) Cabeza (espacio local: +x hacia adelante, unidades de cabeza escaladas por s)
      c.save(); c.translate(h.x, h.y); c.rotate(motionAngle(0)); c.scale(s, s);
      const cp = cobraPose();
      const cobraOpen = cp.open;
      const recoil = Math.max(0, -cp.ext), stretch = Math.max(0, cp.ext), swallowPulse = cp.swallow * .1;
      c.translate(-recoil * 13 + stretch * 14, 0); c.rotate(cp.bob * .012); c.scale(1 + stretch * .16 + swallowPulse, 1 - recoil * .05 - stretch * .08 - swallowPulse * .4);
      const headParts = {
        frost() {
          [-1, 1].forEach(sd => { poly([[-3, sd * 6], [-14, sd * 12], [-31, sd * 31], [-17, sd * 13], [-8, sd * 9]], pal.bone, pal.core, 1.1); poly([[-6, sd * 5], [-20, sd * 7], [-25, sd * 18], [-12, sd * 10]], pal.accent, pal.core, .9); poly([[5, sd * 5], [19, sd * 10], [8, sd * 2.5]], pal.accent, pal.core, .9) });
          poly([[10, 0], [5, -7], [-7, -8], [-12, -3], [-12, 3], [-7, 8], [5, 7]], pal.bone, pal.core, 1.3);
        },
        ocean() {
          [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(-2, sd * 5); c.quadraticCurveTo(-14, sd * 12, -31, sd * 29); c.quadraticCurveTo(-18, sd * 16, -6, sd * 7); c.closePath(); c.fillStyle = pal.core; c.fill(); c.strokeStyle = pal.glow; c.lineWidth = 1.3; c.stroke() });
          c.beginPath(); c.ellipse(2, 0, 11, 6.8, 0, 0, TAU); c.fillStyle = pal.core; c.fill(); c.strokeStyle = pal.bone; c.lineWidth = 1.1; c.stroke();
        },
        venom() {
          [-1, 1].forEach(sd => poly([[-3, sd * 5], [-16, sd * 12], [-6, sd * 2]], pal.accent, pal.core, .9));
          c.beginPath(); c.ellipse(3, 0, 12, 9, 0, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.boneDark; c.lineWidth = 1.6; c.stroke();
          [-1, 1].forEach(sd => { poly([[-2, sd * 6], [7, sd * 8], [5, sd * 4]], pal.boneDark); poly([[8, sd * 4], [13, sd * 12], [11, sd * 3.5]], '#fbffe6', pal.core, .6) });
        },
        fallen() {
          c.beginPath(); c.moveTo(-4, -6); c.quadraticCurveTo(-20, -12, -24, -31); c.quadraticCurveTo(-27, -18, -12, -8); c.closePath(); c.fillStyle = pal.accent; c.fill(); c.strokeStyle = pal.core; c.lineWidth = 1; c.stroke();
          poly([[-4, 6], [-12, 9], [-9, 13], [-4, 10]], pal.boneDark, pal.core, .8);
          poly([[-2, -7], [-6, -18], [3, -8]], pal.accent, pal.core, .8);
          poly([[10, -1], [6, -8], [-5, -8], [-11, -4], [-10, 3], [-4, 8], [7, 5]], pal.bone, pal.core, 1.2);
          poly([[4, -5], [9, -15], [9, -4]], pal.accent, pal.core, .8);
        },
        bloodmoon() {
          c.save(); c.beginPath(); c.arc(-6, 0, 23, Math.PI * .62, Math.PI * 1.38); c.strokeStyle = pal.glow; c.globalAlpha = ba * .35; c.lineWidth = 2.2; c.stroke(); c.restore();
          [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(0, sd * 6); c.quadraticCurveTo(-8, sd * 30, -26, sd * 33); c.quadraticCurveTo(-14, sd * 23, -4, sd * 8); c.closePath(); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.glow; c.lineWidth = 1.4; c.stroke() });
          c.beginPath(); c.ellipse(4, 0, 11, 7, 0, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.boneDark; c.lineWidth = 1.2; c.stroke();
        },
        generic() {
          c.beginPath(); c.ellipse(4, 0, 11, 7, 0, 0, TAU); c.fillStyle = pal.bone; c.fill(); c.strokeStyle = pal.core; c.lineWidth = 1.2; c.stroke();
        }
      };
      if (!isEmber) c.scale(1.3, 1.3);
      if(!isEmber)(headParts[kind]||headParts.generic)();
      // Rasgos craneales asimétricos: cada especie conserva una silueta propia y evita el aspecto de máscara duplicada.
      {const side=(Math.sin((player.bioSeed||0)*1.73)>.0?1:-1),horn=(x,y,scale,fill)=>poly([[x,y],[x-8*scale,y-side*15*scale],[x+2*scale,y-side*10*scale],[x+7*scale,y+2*scale]],fill,pal.core,1.1);c.save();c.lineJoin='round';
        if(kind==='frost'){horn(-5,side*8,1.15,pal.bone);poly([[-7,side*7],[-19,side*18],[-8,side*23],[1,side*12]],pal.accent,pal.core,1);}
        else if(kind==='ocean'){c.beginPath();c.moveTo(-7,side*4);c.quadraticCurveTo(-28,side*5,-38,side*23);c.quadraticCurveTo(-18,side*19,-4,side*9);c.closePath();c.fillStyle=pal.glow;c.fill();c.strokeStyle=pal.bone;c.lineWidth=1.2;c.stroke();}
        else if(kind==='venom'){poly([[-4,side*4],[7,side*8],[11,side*16],[2,side*11]],pal.boneDark,pal.core,1);poly([[8,side*1],[18,side*5],[12,side*9]],pal.bone,pal.core,.8);}
        else if(kind==='fallen'){horn(-7,side*7,1.65,pal.accent);poly([[-7,-side*7],[-16,-side*19],[-2,-side*12]],pal.boneDark,pal.core,1);}
        else if(kind==='bloodmoon'){c.beginPath();c.moveTo(-8,side*5);c.quadraticCurveTo(-25,side*15,-34,side*31);c.quadraticCurveTo(-13,side*24,-4,side*10);c.closePath();c.fillStyle=pal.bone;c.fill();c.strokeStyle=pal.glow;c.lineWidth=1.4;c.stroke();poly([[2,-side*5],[-8,-side*15],[3,-side*10]],pal.accent,pal.core,.9);}
        else{horn(-5,side*6,1.2,pal.accent);poly([[3,-side*5],[-9,-side*15],[1,-side*10]],pal.boneDark,pal.core,1);}
        // Ceja y placa de mandíbula desplazadas para romper la simetría sin alterar hitboxes.
        c.strokeStyle=pal.accent;c.lineWidth=2.1;c.beginPath();c.moveTo(-1,side*5);c.quadraticCurveTo(8,side*12,17,side*6);c.stroke();
        poly([[1,-side*5],[8,-side*10],[14,-side*5],[8,-side*2]],pal.boneDark,pal.core,.7);c.restore();}
      const drawSkinCrest = () => {
        if (!SKIN_DETAIL_IDS.has(speciesId)) return;
        c.save();
        c.lineJoin = 'round';
        c.shadowColor = pal.glow;
        c.shadowBlur = lowEnd ? 0 : 5;
        if (speciesId === 'amethyst') {
          [-1, 1].forEach(sd => poly([[-7, sd * 4], [-17, sd * 13], [-11, sd * 24], [-3, sd * 9]], pal.accent, pal.core, 1));
        } else if (speciesId === 'gold') {
          poly([[-9, -5], [-8, -15], [-3, -9], [2, -18], [6, -7], [12, -5], [7, 1], [-5, 1]], pal.boneDark, pal.accent, 1.2);
          c.strokeStyle = pal.glow; c.lineWidth = 1; c.beginPath(); c.moveTo(-8, -3); c.lineTo(9, -3); c.stroke();
        } else if (speciesId === 'rose') {
          [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(-5, sd * 5); c.quadraticCurveTo(-20, sd * 7, -16, sd * 20); c.quadraticCurveTo(-4, sd * 17, -2, sd * 7); c.closePath(); c.fillStyle = pal.accent; c.fill(); c.strokeStyle = pal.boneDark; c.lineWidth = 1; c.stroke(); });
        } else if (speciesId === 'void') {
          [-1, 1].forEach(sd => poly([[-8, sd * 5], [-22, sd * 13], [-13, sd * 17], [-19, sd * 25], [-5, sd * 13]], pal.accent, pal.core, 1));
        } else if (speciesId === 'toxic') {
          [-1, 1].forEach(sd => { c.beginPath(); c.arc(10, sd * 14, 4.5, 0, TAU); c.fillStyle = pal.glow; c.fill(); c.strokeStyle = pal.core; c.lineWidth = 1; c.stroke(); });
          poly([[-8, -5], [-16, -14], [-4, -10], [2, -4]], pal.accent, pal.core, .8);
        } else if (speciesId === 'inferno') {
          [-1, 1].forEach(sd => poly([[-7, sd * 5], [-18, sd * 12], [-15, sd * 21], [-8, sd * 15], [-3, sd * 8]], pal.accent, pal.core, 1));
        } else if (speciesId === 'glacier') {
          [-1, 1].forEach(sd => poly([[-5, sd * 5], [-12, sd * 14], [-5, sd * 25], [0, sd * 9]], pal.accent, pal.boneDark, .9));
          poly([[8, -4], [16, -11], [12, -2]], pal.bone, pal.boneDark, .8);
        } else if (speciesId === 'storm') {
          poly([[-13, -2], [-3, -15], [-5, -7], [5, -12], [-6, 3], [-4, -4]], pal.accent, pal.core, .9);
          c.strokeStyle = pal.glow; c.lineWidth = 1; c.beginPath(); c.moveTo(-12, 4); c.lineTo(-19, 12); c.lineTo(-12, 10); c.stroke();
        } else if (speciesId === 'celestial') {
          c.beginPath(); c.ellipse(-2, 0, 20, 15, -.18, Math.PI * 1.08, Math.PI * 1.92); c.strokeStyle = pal.accent; c.lineWidth = 2; c.stroke();
          c.beginPath(); c.arc(-2, -15, 2.5, 0, TAU); c.fillStyle = pal.glow; c.fill();
        } else if (speciesId === 'neon') {
          c.strokeStyle = pal.accent; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-10, -9); c.lineTo(4, -9); c.moveTo(-10, 9); c.lineTo(4, 9); c.stroke();
          c.fillStyle = pal.glow; c.beginPath(); c.arc(-11, 0, 2.4, 0, TAU); c.fill();
        } else if (speciesId === 'ancient') {
          poly([[-13, -7], [-5, -14], [3, -7], [-5, 0]], pal.boneDark, pal.accent, 1);
          c.strokeStyle = pal.accent; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-5, -11); c.lineTo(-5, -3); c.moveTo(-9, -7); c.lineTo(-1, -7); c.stroke();
        }
        c.restore();
      };
      drawSkinCrest();
      if(titan.active>0){
        const side=Math.cos((player.bioSeed||0)*1.31)>0?1:-1;
        c.save();c.globalAlpha=.96;c.globalCompositeOperation='source-over';c.shadowColor='#ff603d';c.shadowBlur=lowEnd?0:8;
        poly([[-7,side*4],[-14,side*13],[-29,side*31],[-20,side*25],[-13,side*9]],'#2a090d','#ffc66b',1.35);
        poly([[-9,-side*5],[-16,-side*12],[-19,-side*22],[-11,-side*14]],'#21080d','#d54b3c',1);
        c.strokeStyle='rgba(255,209,119,.9)';c.lineWidth=1.3;c.beginPath();c.moveTo(-2,side*3);c.lineTo(5,side*1);c.lineTo(12,side*4);c.stroke();c.restore()
      }
      // Anillos de crecimiento: dentro de la cabeza se dibujan en coordenadas locales (antes usaban P[0] del mundo y se desplazaban).
      if(titan.active>0){c.save();c.globalCompositeOperation='lighter';c.globalAlpha=.7;c.strokeStyle='#ffe39a';c.shadowColor='#ffc95f';c.shadowBlur=lowEnd?3:14;c.lineWidth=3/s;c.beginPath();c.arc(0,0,player.R[0]+(20+Math.sin(t*.012)*4)/s,0,TAU);c.stroke();c.restore()}

      if (growthStacks > 0) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(.72, .28 + growthStacks * .09); c.strokeStyle = '#ff8b45'; c.lineWidth = (2.5 + Math.min(3, growthStacks * .45)) / s; c.beginPath(); c.arc(0, 0, player.R[0] + (9 + Math.sin(t * .006) * 3) / s, 0, TAU); c.stroke(); c.globalAlpha *= .55; c.beginPath(); c.arc(0, 0, player.R[0] + (15 + Math.cos(t * .004) * 4) / s, 0, TAU); c.stroke(); c.restore() }
      if (growthStacks >= 3) { c.save(); c.globalAlpha = .42 + Math.min(.4, growthStacks * .05); c.strokeStyle = '#d34b35'; c.lineWidth = 3 + Math.min(3, player.sc); c.beginPath(); c.moveTo(-7, -10); c.quadraticCurveTo(-38, -34, -48, -8); c.moveTo(-7, 10); c.quadraticCurveTo(-38, 34, -48, 8); c.stroke(); c.restore() }
      if ([1,2,3,4,5].includes(cobra.phase)) {
        // Capucha de cobra: abanico ovalado y continuo, sin apéndices puntiagudos que parezcan orejas.
        const hoodOpen=Math.max(0,Math.min(1.15,cp.hood)),breath=Math.sin(t*.012)*.035*hoodOpen;
        c.save();c.globalAlpha=.96;c.shadowColor='#d68a35';c.shadowBlur=lowEnd?1:7;
        const hoodGrad=c.createLinearGradient(-58,0,-7,0);hoodGrad.addColorStop(0,'#24100f');hoodGrad.addColorStop(.48,'#71321f');hoodGrad.addColorStop(1,'#3b1714');
        c.fillStyle=hoodGrad;c.strokeStyle='#e0a34c';c.lineWidth=2.2;
        c.beginPath();c.moveTo(-7,-5);
        c.bezierCurveTo(-20,-13-hoodOpen*8,-29,-31-hoodOpen*8-breath*12,-43,-32-hoodOpen*10);
        c.bezierCurveTo(-59,-35-hoodOpen*8,-63,-15,-61,0);
        c.bezierCurveTo(-63,15,-59,35+hoodOpen*8,-43,32+hoodOpen*10);
        c.bezierCurveTo(-29,31+hoodOpen*8+breath*12,-20,13+hoodOpen*8,-7,5);
        c.closePath();c.fill();c.stroke();
        c.shadowBlur=0;
        // Nervaduras simétricas que nacen junto al cuello y recorren la capucha.
        c.strokeStyle='rgba(246,195,112,.82)';c.lineWidth=1.15;
        [-1,1].forEach(sd=>{
          c.beginPath();c.moveTo(-11,sd*4);
          c.quadraticCurveTo(-30,sd*(15+hoodOpen*8),-48,sd*(23+hoodOpen*7));c.stroke();
          c.beginPath();c.moveTo(-14,sd*5);
          c.quadraticCurveTo(-34,sd*(12+hoodOpen*8),-57,sd*(8+hoodOpen*5));c.stroke();
        });
        // Ocelos discretos: patrón dorsal, no cuernos ni orejas.
        c.fillStyle='rgba(235,174,89,.8)';
        [-1,1].forEach(sd=>{c.beginPath();c.ellipse(-39,sd*(12+hoodOpen*3),4.2,7.2,sd*.18,0,TAU);c.fill();c.strokeStyle='rgba(35,12,12,.8)';c.lineWidth=1;c.stroke()});
        c.restore();
      }
      if (evo > .12) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .35 + evo * .4; c.strokeStyle = fury > 70 ? '#ffc15c' : '#a95cff'; c.lineWidth = 2; c.beginPath(); c.moveTo(-5, -7); c.lineTo(-15 - evo * 9, -18 - evo * 8); c.lineTo(-1, -10); c.moveTo(-5, 7); c.lineTo(-15 - evo * 9, 18 + evo * 8); c.lineTo(-1, 10); c.stroke(); c.restore() }
      if (isEmber) [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(-1, sd * 8); c.quadraticCurveTo(-12, sd * 24, -34, sd * 14); c.strokeStyle = '#14070a'; c.lineWidth = 7; c.stroke(); c.strokeStyle = '#d9c7b0'; c.lineWidth = 3.4; c.stroke() });
      const bitePmJaw = pm;
      if (bitePmJaw > .05 || cobraOpen > .05) { const jaw = Math.max(bitePmJaw, cobraOpen), fangExt = Math.max(bitePmJaw, cp.fang); c.fillStyle = '#1b0005'; c.beginPath(); c.ellipse(11, 0, 15, Math.min(17, 2 + jaw * 11), 0, 0, TAU); c.fill(); c.save(); c.globalAlpha = Math.min(1, ba * .92); const gth = c.createRadialGradient(17, 0, 1, 15, 0, 13); gth.addColorStop(0, '#ff5a4a'); gth.addColorStop(1, '#5e0c14'); c.fillStyle = gth; c.beginPath(); c.ellipse(14, 0, 9 + 4 * jaw, Math.max(1, jaw * 5.5), 0, 0, TAU); c.fill(); c.restore(); if (cobraOpen > .15) { c.strokeStyle = '#f4b2a0'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -5 - jaw * 5); c.quadraticCurveTo(10, -2, 23, -5 - jaw * 5); c.stroke(); c.fillStyle = '#fff4e2'; [-1, 1].forEach(sd => { const base = sd * (5 + jaw * 1.6), len = 7 + fangExt * 11; c.beginPath(); c.moveTo(7, base - 2); c.lineTo(9.5, base + sd * len); c.lineTo(12.5, base - 2); c.closePath(); c.fill(); c.beginPath(); c.moveTo(9, base * .8 - 1.4); c.lineTo(10.6, base * .8 + sd * (3.5 + fangExt * 4.5)); c.lineTo(12.4, base * .8 - 1.4); c.closePath(); c.fill() }); const tl = cp.tongue * 20; if (tl > 2) { c.strokeStyle = '#ff6c70'; c.lineWidth = 2; c.beginPath(); c.moveTo(15, 0); c.quadraticCurveTo(15 + tl * .6, Math.sin(t * .02) * 1.6, 15 + tl, 0); c.stroke(); c.lineWidth = 1.6; [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(15 + tl * .82, 0); c.lineTo(15 + tl, sd * (2.5 + cp.tongue * 3)); c.stroke() }) } } }
      // Mandíbulas
      const jawOpen = Math.max(pm, cobraOpen);
      [-1, 1].forEach(sd => {
        c.save(); c.translate(2, 0); c.rotate(sd * jawOpen * .55); c.beginPath(); c.moveTo(-7, 0); c.lineTo(-7, sd * 10.5); c.quadraticCurveTo(11, sd * 11, 18, 0); c.closePath(); c.fillStyle = isEmber ? '#22050a' : pal.core; c.fill(); c.strokeStyle = isEmber ? '#b0242d' : pal.glow; c.lineWidth = 1.3; c.stroke();
        c.fillStyle = isEmber ? '#d9c7b0' : pal.bone; [5, 9, 12, 15].forEach((k, j) => { const hh = (j % 2 ? 4.5 : 7) * (1 + jawOpen * .35); c.beginPath(); c.moveTo(k - 1.6, 0); c.lineTo(k + 1.6, 0); c.lineTo(k, -sd * hh); c.fill() }); c.restore()
      });
      // Ojos
      const eyeConstrict = 1 - Math.max(0, cp.eye) * .4;
      [-1, 1].forEach(sd => {
        c.save(); c.translate(4, sd * 6.4); c.rotate(-sd * .5);
        c.shadowColor = isEmber ? '#ff3b1f' : pal.glow; c.shadowBlur = isEmber ? 18 : (lowEnd ? 0 : 10);
        c.fillStyle = isEmber ? (Math.max(pm, cobraOpen) > .5 ? '#ffb066' : '#ff3b1f') : pal.eye; c.beginPath(); c.ellipse(0, 0, 4.2, 2.3 * eyeConstrict, 0, 0, TAU); c.fill();
        c.shadowBlur = 0; c.fillStyle = '#0a0002'; c.beginPath(); c.ellipse(0, 0, .9 * eyeConstrict, 2.2 * eyeConstrict, 0, 0, TAU); c.fill(); c.restore()
      });
      c.restore(); c.globalAlpha = 1;
    }
    function drawTents(t) {
      if(!pl||!Array.isArray(pl.P))return;
      let validTents=0;for(let i=0;i<tents.length;i++){const q=tents[i];if(q&&q.e&&Array.isArray(q.e.P)&&q.e.P[0]&&pl.P[q.i]&&Number.isFinite(q.t))tents[validTents++]=q}tents.length=validTents;
      tents.forEach(q => {
        const b=pl.P[q.i],T=q.e.P[0];
        if(!b||!T||!Number.isFinite(b.x)||!Number.isFinite(b.y)||!Number.isFinite(T.x)||!Number.isFinite(T.y))return;
        const dx=T.x-b.x,dy=T.y-b.y,L=Math.hypot(dx,dy)||1,w=Math.sin(t/90+q.k)*.3*L*Math.max(0,1-q.t/.7),cx=(b.x+T.x)/2-dy/L*w,cy=(b.y+T.y)/2+dx/L*w,fade=Math.min(1,(1-q.t/.7)*2);
        const pt=u=>[(1-u)*(1-u)*b.x+2*u*(1-u)*cx+u*u*T.x,(1-u)*(1-u)*b.y+2*u*(1-u)*cy+u*u*T.y];
        const steps=lowEndDevice||mobile?6:9;
        ctx.shadowColor='#7a2ab0';ctx.shadowBlur=lowEndDevice||mobile?0:5;
        ctx.strokeStyle='rgba(130,50,210,'+.42*fade+')';ctx.lineCap='round';
        ctx.beginPath();
        for(let j=0;j<=steps;j++){const a=pt(j/steps);if(j===0)ctx.moveTo(a[0],a[1]);else ctx.lineTo(a[0],a[1]);}
        ctx.lineWidth=7*pl.sc;ctx.stroke();
        ctx.shadowBlur=0;ctx.strokeStyle='rgba(6,0,10,'+fade+')';ctx.lineWidth=3.5*pl.sc;ctx.stroke();
      });
    }
    const RM_MQ = matchMedia('(prefers-reduced-motion: reduce)');
    let RM = RM_MQ.matches;
    const emb = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), v: rnd(8, 26), r: rnd(.8, 2.2), ph: rnd(0, TAU) }));
    const glowSpr = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(190,255,215,1)'); r.addColorStop(.25, 'rgba(125,255,160,.55)'); r.addColorStop(1, 'rgba(125,255,160,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return c })();
    function lsGet() { try { return +localStorage.getItem('arena_serpientes_best') || 0 } catch (e) { return 0 } }
    function buildBG(themeId=0) {
      currentMapTheme=Math.max(0,Math.min(4,themeId));
      const mapTheme=[
        {base:'#1d7035',bloom:'rgba(92,246,74,.22)',edge:'#1c070b',edge2:'#07050a',accent:'rgba(255,59,31,.11)'},
        {base:'#5f4b43',bloom:'rgba(209,160,123,.22)',edge:'#120d0c',edge2:'#080708',accent:'rgba(226,155,112,.12)'},
        {base:'#787b58',bloom:'rgba(217,210,164,.20)',edge:'#17170f',edge2:'#080909',accent:'rgba(217,210,164,.12)'},
        {base:'#213f49',bloom:'rgba(121,181,183,.22)',edge:'#071315',edge2:'#05080a',accent:'rgba(121,181,183,.12)'},
        {base:'#3e2b3c',bloom:'rgba(192,139,194,.22)',edge:'#130915',edge2:'#080609',accent:'rgba(192,139,194,.13)'}
      ][currentMapTheme];
      bgc = document.createElement('canvas'); bgc.width = Math.max(1, W * dpr); bgc.height = Math.max(1, H * dpr); const g = bgc.getContext('2d'); g.scale(dpr, dpr);
      const turfSize=lowEndDevice?1024:(mobile?1536:2048),detailScale=turfSize/512,turf=document.createElement('canvas');turf.width=turf.height=turfSize;
      const detailCount=count=>Math.round(count*detailScale);
      const tg=turf.getContext('2d');
      const wrapTexturePoint=(x,y,pad,paint)=>{
        const minX=x>turfSize-pad?-1:0,maxX=x<pad?1:0,minY=y>turfSize-pad?-1:0,maxY=y<pad?1:0;
        for(let ix=minX;ix<=maxX;ix++)for(let iy=minY;iy<=maxY;iy++)paint(x+ix*turfSize,y+iy*turfSize)
      };
      tg.fillStyle=mapTheme.base;tg.fillRect(0,0,turfSize,turfSize);
      for(let i=0;i<36;i++){
        const x=Math.random()*turfSize,y=Math.random()*turfSize,r=90+Math.random()*150;
        const tint=[mapTheme.bloom,'rgba(16,190,115,.2)','rgba(45,205,127,.17)','rgba(145,241,65,.16)'][i%4];
        wrapTexturePoint(x,y,r,(px,py)=>{
          const bloom=tg.createRadialGradient(px,py,1,px,py,r);
          bloom.addColorStop(0,tint);bloom.addColorStop(.62,'rgba(33,147,67,.12)');bloom.addColorStop(1,'rgba(33,147,67,0)');
          tg.fillStyle=bloom;tg.fillRect(px-r,py-r,r*2,r*2)
        })
      }
      const grassZones=Array.from({length:lowEndDevice?28:40},()=>({x:Math.random()*turfSize,y:Math.random()*turfSize,r:58+Math.random()*92}));
      const grassPoint=()=>{
        if(Math.random()<.82){
          const zone=grassZones[Math.floor(Math.random()*grassZones.length)],angle=Math.random()*TAU,r=Math.sqrt(Math.random())*zone.r;
          return{x:(zone.x+Math.cos(angle)*r+turfSize)%turfSize,y:(zone.y+Math.sin(angle)*r+turfSize)%turfSize}
        }
        return{x:Math.random()*turfSize,y:Math.random()*turfSize}
      };
      for(let i=0;i<detailCount(lowEndDevice?20:32);i++){
        const x=Math.random()*turfSize,y=Math.random()*turfSize,r=24+Math.random()*40;
        const tint=i%3===0?'rgba(8,66,39,.2)':i%3===1?'rgba(10,80,48,.15)':'rgba(30,115,53,.1)';
        wrapTexturePoint(x,y,r,(px,py)=>{
          const soil=tg.createRadialGradient(px,py,1,px,py,r);
          soil.addColorStop(0,tint);soil.addColorStop(.58,'rgba(20,91,44,.045)');soil.addColorStop(1,'rgba(20,91,44,0)');
          tg.fillStyle=soil;tg.fillRect(px-r,py-r,r*2,r*2)
        })
      }
      for(let i=0;i<detailCount(136);i++){
        const x=Math.random()*turfSize,y=Math.random()*turfSize,rx=12+Math.random()*27,ry=rx*(.35+Math.random()*.7),angle=Math.random()*Math.PI;
        const shade=i%5===0?'rgba(99,224,79,.12)':i%3===0?'rgba(5,54,31,.18)':'rgba(38,137,63,.1)';
        wrapTexturePoint(x,y,Math.max(rx,ry),(px,py)=>{
          tg.fillStyle=shade;tg.beginPath();tg.ellipse(px,py,rx,ry,angle,0,TAU);tg.fill()
        })
      }
      for(let i=0,grassStrokes=detailCount(lowEndDevice?1320:2440);i<grassStrokes;i++){
        const point=grassPoint(),x=point.x,y=point.y,h=2+Math.random()*9;
        const cx=x+(Math.random()-.5)*3,ex=x+(Math.random()-.5)*5,ey=y-h;
        tg.strokeStyle=i%7===0?'rgba(155,255,112,.58)':i%3===0?'rgba(7,72,37,.48)':'rgba(63,196,83,.5)';
        tg.lineWidth=.55+Math.random()*.65;
        wrapTexturePoint(x,y,10,(px,py)=>{
          tg.beginPath();tg.moveTo(px,py);tg.quadraticCurveTo(cx+(px-x),py-h*.55,ex+(px-x),ey+(py-y));tg.stroke()
        })
      }
      const clumps=detailCount(lowEndDevice?64:100);
      for(let i=0;i<clumps;i++){
        const point=grassPoint(),x=point.x,y=point.y,lean=(Math.random()-.5)*4,rotation=(Math.random()-.5)*.35;
        const heights=Array.from({length:5},()=>6+Math.random()*12);
        wrapTexturePoint(x,y,18,(px,py)=>{
          tg.save();tg.translate(px,py);tg.rotate(rotation);
          for(let j=0;j<5;j++){
            const h=heights[j],w=(j-2)*1.5;
            tg.strokeStyle=j%2?'rgba(125,255,104,.66)':'rgba(12,91,46,.68)';tg.lineWidth=.8;
            tg.beginPath();tg.moveTo(w,2);tg.quadraticCurveTo(w+lean,-h*.5,w+lean*1.7,-h);tg.stroke()
          }
          tg.restore()
        })
      }
      for(let i=0;i<detailCount(lowEndDevice?28:44);i++){
        const point=grassPoint(),x=point.x,y=point.y,rx=1.5+Math.random()*4,ry=1+Math.random()*2.2,a=Math.random()*TAU;
        const leafShade=i%3?'rgba(20,107,57,.68)':'rgba(55,190,88,.68)';
        wrapTexturePoint(x,y,6,(px,py)=>{
          tg.save();tg.translate(px,py);tg.rotate(a);tg.fillStyle=leafShade;
          tg.beginPath();tg.moveTo(-rx,-ry*.25);tg.quadraticCurveTo(-rx*.7,-ry*1.3,0,-ry);tg.quadraticCurveTo(rx*1.2,-ry*.4,rx,ry*.25);tg.quadraticCurveTo(rx*.4,ry*1.1,-rx,ry*.25);tg.fill();
          tg.strokeStyle='rgba(169,255,133,.4)';tg.lineWidth=.6;tg.beginPath();tg.moveTo(-rx*.65,0);tg.lineTo(rx*.6,0);tg.stroke();tg.restore()
        })
      }
      for(let i=0;i<detailCount(72);i++){
        const point=grassPoint(),x=point.x,y=point.y,angle=Math.random()*TAU;
        const branches=Array.from({length:4},(_,j)=>({cx:(j-1.5)*2,cy:-3,ex:(j-1.5)*3,ey:-5-Math.random()*4}));
        wrapTexturePoint(x,y,12,(px,py)=>{
          tg.save();tg.translate(px,py);tg.rotate(angle);
          branches.forEach((b,j)=>{
            tg.strokeStyle=j%2?'rgba(119,226,101,.43)':'rgba(8,66,37,.46)';tg.lineWidth=1;
            tg.beginPath();tg.moveTo(0,0);tg.quadraticCurveTo(b.cx,b.cy,b.ex,b.ey);tg.stroke()
          });
          tg.restore()
        })
      }
      for(let i=0;i<detailCount(72);i++){
        const point=grassPoint(),x=point.x,y=point.y,rx=1+Math.random()*2.2,ry=.7+Math.random()*1.2,angle=Math.random()*TAU;
        const shade=i%3?'rgba(5,58,34,.38)':'rgba(101,227,94,.22)';
        wrapTexturePoint(x,y,4,(px,py)=>{
          tg.fillStyle=shade;tg.beginPath();tg.ellipse(px,py,rx,ry,angle,0,TAU);tg.fill()
        })
      }
      for(let i=0;i<detailCount(lowEndDevice?24:40);i++){
        const point=grassPoint(),x=point.x,y=point.y,r=1.2+Math.random()*2.2;
        const shade=i%4?'rgba(115,230,112,.32)':'rgba(5,69,40,.58)';
        wrapTexturePoint(x,y,4,(px,py)=>{
          tg.fillStyle=shade;tg.beginPath();tg.arc(px,py,r,0,TAU);tg.fill();
          tg.strokeStyle='rgba(184,255,148,.3)';tg.lineWidth=.55;tg.beginPath();tg.arc(px-r*.2,py-r*.2,r*.46,0,Math.PI);tg.stroke()
        })
      }
      for(let i=0;i<detailCount(lowEndDevice?8:14);i++){
        const point=grassPoint(),x=point.x,y=point.y,petalColor=['#ffd84a','#ff83c8','#a8a0ff','#fff18a'][i%4],size=1.2+Math.random()*.8;
        wrapTexturePoint(x,y,7,(px,py)=>{
          tg.fillStyle=petalColor;
          for(let petal=0;petal<4;petal++){const angle=petal*Math.PI/2;tg.beginPath();tg.ellipse(px+Math.cos(angle)*size*1.5,py+Math.sin(angle)*size*1.5,size*.72,size*1.05,angle,0,TAU);tg.fill()}
          tg.fillStyle='#fff4a8';tg.beginPath();tg.arc(px,py,size*.65,0,TAU);tg.fill()
        })
      }
      groundPattern = g.createPattern(turf, 'repeat');
      // Overlay precalculado: el sombreado no crea gradientes nuevos en cada fotograma.
      ambientOverlay = document.createElement('canvas'); ambientOverlay.width = Math.max(1, W * dpr); ambientOverlay.height = Math.max(1, H * dpr);
      const ag = ambientOverlay.getContext('2d'); ag.scale(dpr, dpr);
      const ambient = ag.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .12, W / 2, H / 2, Math.max(W, H) * .78);
      ambient.addColorStop(0, 'rgba(104,151,72,.045)'); ambient.addColorStop(.58, 'rgba(4,12,7,.015)'); ambient.addColorStop(1, 'rgba(2,7,5,.34)');
      ag.fillStyle = ambient; ag.fillRect(0, 0, W, H);
      const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .15, W / 2, H / 2, Math.max(W, H) * .7);
      gr.addColorStop(0, mapTheme.edge); gr.addColorStop(1, mapTheme.edge2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const R = Math.min(W, H) * .36; g.save(); g.translate(W / 2, H / 2); g.strokeStyle = mapTheme.accent; g.lineWidth = 2;
      [[1, []], [.82, [2, 10]], [.5, []]].forEach(([m, d]) => { g.setLineDash(d); g.beginPath(); g.arc(0, 0, R * m, 0, TAU); g.stroke() }); g.setLineDash([]);
      for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; g.beginPath(); g.moveTo(Math.cos(a) * R * .82, Math.sin(a) * R * .82); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke() }
      g.beginPath(); for (let i = 0; i <= 7; i++) { const a = i * 3 / 7 * TAU - Math.PI / 2, x = Math.cos(a) * R * .82, y = Math.sin(a) * R * .82; i ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke(); g.restore();
      g.shadowColor = mapTheme.accent.replace(/,[^)]*\)/,',.8)').replace('rgba','rgba'); g.shadowBlur = 14; g.strokeStyle = mapTheme.accent.replace(/,[^)]*\)/,',.4)').replace('rgba','rgba'); g.lineWidth = 2; g.strokeRect(10, 10, W - 20, H - 20);
    }
    function updateGrassTracks(dt){
      const trackLimit=lowEndDevice?80:MAX_GRASS_TRACKS;
      let alive=0;
      for(let i=0;i<grassTracks.length;i++){const mark=grassTracks[i];mark.life-=dt;if(mark.life>0)grassTracks[alive++]=mark}
      grassTracks.length=alive;
      const movers=[pl,...en],active=new Set(movers);
      for(const mover of lastGrassPointBySnake.keys())if(!active.has(mover))lastGrassPointBySnake.delete(mover);
      for(const mover of movers){
        const head=mover&&mover.P&&mover.P[0];if(!head)continue;
        const previous=lastGrassPointBySnake.get(mover);
        if(!previous){lastGrassPointBySnake.set(mover,{x:head.x,y:head.y});continue}
        const dx=head.x-previous.x,dy=head.y-previous.y,distance=Math.hypot(dx,dy),spacing=27;
        if(distance<spacing)continue;
        const angle=Math.atan2(dy,dx),steps=Math.min(3,Math.floor(distance/spacing)),size=Math.max(13,Math.min(28,(mover.R[0]||12)*mover.sc*1.3));
        for(let i=1;i<=steps;i++){
          if(grassTracks.length>=trackLimit)grassTracks.shift();
          const progress=Math.min(1,spacing*i/distance);
          grassTracks.push({x:previous.x+dx*progress,y:previous.y+dy*progress,angle,size,life:2.8});
        }
        lastGrassPointBySnake.set(mover,{x:head.x,y:head.y})
      }
    }
    function drawGrassTracks(){
      for(const mark of grassTracks){
        const fade=Math.min(1,mark.life/.55)*(mark.life/2.8);
        if(fade<.015)continue;
        ctx.save();ctx.translate(mark.x,mark.y);ctx.rotate(mark.angle);ctx.globalAlpha=fade;
        ctx.fillStyle='rgba(6,62,41,.78)';ctx.beginPath();ctx.ellipse(0,0,mark.size*1.35,mark.size*.52,0,0,TAU);ctx.fill();
        ctx.strokeStyle='rgba(91,220,99,.76)';ctx.lineWidth=1.1;
        for(let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(i*mark.size*.34,-mark.size*.24);ctx.quadraticCurveTo(i*mark.size*.28,-mark.size*.52,i*mark.size*.18,-mark.size*.7);ctx.stroke()}
        ctx.restore()
      }
    }
    function drawEmbers(t) { if(!settings.particles) return; ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ff7a3a'; for(let i=0;i<emb.length&&( !lowEndDevice||i<18);i++){const e=emb[i];ctx.globalAlpha=.25+.25*Math.sin(t/500+e.ph);ctx.beginPath();ctx.arc(e.x*W+Math.sin(t/900+e.ph)*14,e.y*H,e.r*sc,0,TAU);ctx.fill()}ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over' }
    function drawTelegraphs(t) {
      spawnQ.forEach(q => {
        if (!q.pos) return; const u = Math.max(0, Math.min(1, q.t)), c = CF[q.k].col, r = (q.k === 'boss' ? 70 : 34) * sc * (.5 + u * .9);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .25 + .55 * (1 - u); ctx.strokeStyle = c; ctx.shadowColor = c; ctx.shadowBlur = lowEndDevice?0:14; ctx.lineWidth = lowEndDevice?1.4:2;
        ctx.beginPath(); ctx.arc(q.pos.x, q.pos.y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(q.pos.x, q.pos.y, r * .55, t / 200, t / 200 + TAU); ctx.stroke(); ctx.restore()
      })
    }
    function drawMeteors(now){
      for(let i=0;i<meteors.length;i++){
        const m=meteors[i],u=Math.min(1,m.t/m.d),x=m.x+(m.tx-m.x)*u,y=m.y+(m.ty-m.y)*u;
        const dx=m.tx-m.x,dy=m.ty-m.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len,big=m.kind==='cataclysm';
        ctx.save();
        // Telegráfico del punto de impacto.
        ctx.globalAlpha=.6*(1-u)+.15;ctx.strokeStyle='#ffb45e';ctx.lineWidth=2.5*sc;ctx.setLineDash([10*sc,8*sc]);
        ctx.beginPath();ctx.arc(m.tx,m.ty,m.r*.55,0,TAU);ctx.stroke();ctx.setLineDash([]);
        ctx.globalCompositeOperation='lighter';
        const tail=(big?260:170)*sc*(.5+u*.8);
        const grd=ctx.createLinearGradient(x,y,x-ux*tail,y-uy*tail);
        grd.addColorStop(0,'rgba(255,240,190,.95)');grd.addColorStop(.4,'rgba(255,140,40,.8)');grd.addColorStop(1,'rgba(255,60,10,0)');
        ctx.strokeStyle=grd;ctx.lineWidth=(big?16:11)*sc;ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-ux*tail,y-uy*tail);ctx.stroke();
        ctx.shadowColor='#ff9a3c';ctx.shadowBlur=lowEndDevice?0:22;
        ctx.fillStyle='rgba(255,235,180,.95)';ctx.beginPath();ctx.arc(x,y,(big?16:11)*sc,0,TAU);ctx.fill();
        ctx.restore();
      }
    }
    function drawFields(now){
      if(!fields.length)return;
      // Núcleos oscuros (pozo y eclipse) en modo normal, para que oscurezcan el terreno.
      ctx.save();
      for(let i=0;i<fields.length;i++){
        const f=fields[i],u=Math.min(1,f.t/f.d),fade=(1-u)*(.7+.3*Math.sin(now*.01+i));
        if(f.type!=='gravity'&&f.type!=='eclipse')continue;
        ctx.globalAlpha=Math.max(0,fade);
        const grd=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,f.r);
        if(f.type==='gravity'){grd.addColorStop(0,'rgba(6,0,18,.9)');grd.addColorStop(.45,'rgba(70,25,150,.5)');grd.addColorStop(1,'rgba(150,90,255,0)')}
        else{grd.addColorStop(0,'rgba(0,0,0,.96)');grd.addColorStop(.22,'rgba(8,4,12,.78)');grd.addColorStop(.48,'rgba(92,34,10,.28)');grd.addColorStop(.72,'rgba(205,112,38,.13)');grd.addColorStop(1,'rgba(0,0,0,0)')}
        ctx.fillStyle=grd;ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,TAU);ctx.fill();
      }
      ctx.restore();
      ctx.save();ctx.globalCompositeOperation='lighter';
      for(let i=0;i<fields.length;i++){
        const f=fields[i],u=Math.min(1,f.t/f.d),fade=(1-u)*(.75+.25*Math.sin(now*.01+i)),r=f.r;
        ctx.globalAlpha=Math.max(0,fade);ctx.shadowBlur=lowEndDevice?0:14;
        if(f.type==='ember'){
          const grd=ctx.createRadialGradient(f.x,f.y,Math.max(1,r*.62),f.x,f.y,r*1.06);
          grd.addColorStop(0,'rgba(255,120,30,0)');grd.addColorStop(.6,'rgba(255,135,40,.55)');grd.addColorStop(1,'rgba(255,60,10,0)');
          ctx.fillStyle=grd;ctx.beginPath();ctx.arc(f.x,f.y,r*1.06,0,TAU);ctx.fill();
          ctx.strokeStyle='rgba(255,196,120,.9)';ctx.shadowColor='#ff7a20';ctx.lineWidth=3*sc;ctx.beginPath();ctx.arc(f.x,f.y,r*.88,0,TAU);ctx.stroke();
          const n=lowEndDevice?6:12;ctx.lineWidth=2*sc;
          for(let k=0;k<n;k++){const a=now/300+k*TAU/n;ctx.beginPath();ctx.moveTo(f.x+Math.cos(a)*r*.86,f.y+Math.sin(a)*r*.86);ctx.lineTo(f.x+Math.cos(a)*r*(1.02+.05*Math.sin(now/120+k)),f.y+Math.sin(a)*r*(1.02+.05*Math.sin(now/120+k)));ctx.stroke()}
        }else if(f.type==='frost'){
          const grd=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,r);
          grd.addColorStop(0,'rgba(120,230,255,.18)');grd.addColorStop(.7,'rgba(150,238,255,.3)');grd.addColorStop(1,'rgba(210,252,255,0)');
          ctx.fillStyle=grd;ctx.beginPath();ctx.arc(f.x,f.y,r,0,TAU);ctx.fill();
          ctx.strokeStyle='rgba(190,246,255,.9)';ctx.shadowColor='#8beaff';ctx.lineWidth=2*sc;
          for(let k=0;k<6;k++){const a=k*TAU/6+now/2400;ctx.beginPath();ctx.moveTo(f.x,f.y);ctx.lineTo(f.x+Math.cos(a)*r,f.y+Math.sin(a)*r);ctx.stroke();ctx.beginPath();ctx.moveTo(f.x+Math.cos(a)*r*.5,f.y+Math.sin(a)*r*.5);ctx.lineTo(f.x+Math.cos(a+.45)*r*.68,f.y+Math.sin(a+.45)*r*.68);ctx.stroke()}
        }else if(f.type==='venom'){
          const grd=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,r);
          grd.addColorStop(0,'rgba(160,255,120,.24)');grd.addColorStop(.75,'rgba(120,220,60,.18)');grd.addColorStop(1,'rgba(80,160,40,0)');
          ctx.fillStyle=grd;ctx.beginPath();ctx.arc(f.x,f.y,r,0,TAU);ctx.fill();
          ctx.shadowColor='#8bff83';ctx.fillStyle='rgba(200,255,140,.55)';
          const n=lowEndDevice?8:16;
          for(let k=0;k<n;k++){const a=now/500+k*2.4,rr=r*(.25+.7*((k*.37)%1));ctx.beginPath();ctx.arc(f.x+Math.cos(a+k)*rr,f.y+Math.sin(a*1.3+k)*rr,(2.5+2.4*Math.sin(now/160+k))*sc,0,TAU);ctx.fill()}
        }else if(f.type==='gravity'){
          ctx.strokeStyle='rgba(186,130,255,.9)';ctx.shadowColor='#a04bff';ctx.lineWidth=2.5*sc;
          for(let k=0;k<5;k++){const a=now/220+k*TAU/5;ctx.beginPath();ctx.arc(f.x,f.y,r*(.2+k*.17),a,a+2.4);ctx.stroke()}
        }else if(f.type==='eclipse'){
          const spin=now*.00019,progress=Math.min(1,f.t/4.1),core=Math.max(118*sc,r*.07),diskY=f.y-core*.22;
          ctx.globalAlpha=fade*.92;ctx.shadowColor='#ff9a42';ctx.shadowBlur=lowEndDevice?0:22;
          const disk=ctx.createRadialGradient(f.x,diskY,core*.42,f.x,diskY,Math.max(core*2.8,r*.42));
          disk.addColorStop(0,'rgba(0,0,0,.98)');disk.addColorStop(.48,'rgba(9,5,9,.92)');disk.addColorStop(.62,'rgba(255,190,105,.35)');disk.addColorStop(.72,'rgba(255,112,35,.16)');disk.addColorStop(1,'rgba(0,0,0,0)');
          ctx.fillStyle=disk;ctx.beginPath();ctx.arc(f.x,f.y,Math.max(core*2.8,r*.42),0,TAU);ctx.fill();
          ctx.strokeStyle='rgba(255,205,145,.9)';ctx.lineWidth=(lowEndDevice?2:4)*sc;
          ctx.beginPath();ctx.ellipse(f.x,diskY,core*2.15,core*.52,spin,0,TAU);ctx.stroke();
          ctx.strokeStyle='rgba(255,247,224,.92)';ctx.lineWidth=1.5*sc;
          ctx.beginPath();ctx.ellipse(f.x,diskY,core*1.68,core*.31,-spin*.72,0,TAU*.86);ctx.stroke();
          ctx.save();ctx.globalCompositeOperation='source-over';ctx.shadowColor='#050308';ctx.shadowBlur=lowEndDevice?0:18;ctx.fillStyle='#020104';ctx.beginPath();ctx.arc(f.x,f.y,core*.72,0,TAU);ctx.fill();ctx.restore();
          ctx.strokeStyle='rgba(255,224,177,.68)';ctx.lineWidth=(lowEndDevice?1.2:2.4)*sc;ctx.beginPath();ctx.ellipse(f.x,f.y,core*1.48,core*.34,spin*.5,0,TAU);ctx.stroke();
          if(!lowEndDevice){ctx.strokeStyle='rgba(255,156,76,.34)';ctx.lineWidth=1.3*sc;for(let arm=0;arm<3;arm++){const a=spin+arm*TAU/3;ctx.beginPath();ctx.ellipse(f.x,f.y,core*(2.35+arm*.18),core*(.58+arm*.04),a,.25,2.55);ctx.stroke()}}
          const arcs=lowEndDevice?2:4;
          ctx.strokeStyle='rgba(255,176,92,.56)';ctx.lineWidth=2*sc;
          for(let n=0;n<arcs;n++){const a=spin+n*TAU/arcs;ctx.beginPath();ctx.ellipse(f.x,f.y, r*(.18+n*.055),r*(.07+n*.018),a,0,TAU*.82);ctx.stroke()}
          if(progress>.25){ctx.globalAlpha=fade*.3;ctx.strokeStyle='rgba(255,232,195,.8)';ctx.lineWidth=1.2*sc;ctx.beginPath();ctx.arc(f.x,f.y,r*.82,spin,spin+TAU*.72);ctx.stroke()}
        }
      }
      ctx.restore();
    }
    function drawSkillFx(now){
      if(!skillFx.length)return;
      ctx.save();ctx.globalCompositeOperation='lighter';
      for(let i=0;i<skillFx.length;i++){
        const q=skillFx[i],u=Math.min(1,q.t/q.d),fade=(q.type==='frost_bloom'||q.type==='eclipse'?Math.min(1,q.t/(q.d*.12))*Math.min(1,(1-u)/.2):1-u)*(.88+.12*Math.sin(now*.006+i)),r=(70+u*230)*sc*(1+(lowEndDevice?.012:.035)*Math.sin(now*.009+i));
        const palette={boss_death:'#ffb36b',enemy_death:'#ff6a4a',dash:'#b77aff',breath:'#ff762d',shadows:'#9a5cff',nova:'#a9efff',soul_lance:'#8cecff',iron_ward:'#a9eaff',ember_ring:'#ff6a25',void_chain:'#a77bff',void_rift:'#b46aff',cataclysm:'#ff9c48',frost_bloom:'#8beaff',venom_storm:'#8bff83',blood_siphon:'#ff456f',gravity_well:'#b57aff',meteor_swarm:'#ffad58',dragon_beam:'#ffb34d',rune_prison:'#7edcff',mirror_skin:'#9deaff',soul_reaper:'#c7a2ff',eclipse:'#8d5bff'};
        const c=palette[q.type]||'#fff';ctx.globalAlpha=fade;ctx.strokeStyle=c;ctx.fillStyle=c;ctx.lineWidth=(q.type==='void_chain'?4:3)*sc;ctx.shadowColor=c;ctx.shadowBlur=lowEndDevice?0:12;
        if(q.type==='frost_bloom'){
           // Floración Glaciar: flor cristalina, sello rúnico y corona orbital.
           const p=Math.max(0,Math.min(1,u/.72)),seal=Math.max(0,Math.min(1,(u-.12)/.48)),crown=Math.max(0,Math.min(1,(u-.32)/.34));
           const rot=now*.00022,petals=lowEndDevice?10:14,flowerR=185*sc,sealR=(120+seal*790)*sc,orbitR=(65+crown*205)*sc;
           ctx.save();ctx.globalAlpha=fade*.92;ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowBlur=lowEndDevice?0:14;ctx.shadowColor='#8beaff';
           if(seal>0){ctx.globalAlpha=fade*.58;ctx.strokeStyle='#9ceeff';ctx.lineWidth=2.2*sc;ctx.beginPath();ctx.arc(q.x,q.y,sealR,0,TAU);ctx.stroke();ctx.globalAlpha=fade*.36;ctx.lineWidth=1.1*sc;ctx.beginPath();ctx.arc(q.x,q.y,sealR*.86,-rot,TAU-rot);ctx.stroke();const marks=lowEndDevice?12:28;for(let n=0;n<marks;n++){const a=n*TAU/marks+rot;const ix=q.x+Math.cos(a)*sealR*.91,iy=q.y+Math.sin(a)*sealR*.91,ox=q.x+Math.cos(a)*sealR,oy=q.y+Math.sin(a)*sealR;ctx.beginPath();ctx.moveTo(ix,iy);ctx.lineTo(ox,oy);ctx.stroke();if(!lowEndDevice&&n%2===0){ctx.beginPath();ctx.arc(q.x+Math.cos(a)*sealR*.78,q.y+Math.sin(a)*sealR*.78,3.2*sc,0,TAU);ctx.stroke()}}}
           ctx.globalAlpha=fade*(.45+.48*p);ctx.fillStyle='rgba(115,222,255,.13)';ctx.strokeStyle='#b9f5ff';ctx.lineWidth=2.4*sc;
           for(let n=0;n<petals;n++){const a=n*TAU/petals+rot*.42,open=.42+.58*p;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(a);ctx.beginPath();ctx.ellipse(flowerR*.57*open,0,flowerR*.68*open,flowerR*.27*open,0,0,TAU);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(flowerR*.55*open,-flowerR*.2*open,flowerR*1.2*open,0);ctx.stroke();ctx.restore()}
           ctx.globalAlpha=fade;ctx.fillStyle='#e8fcff';ctx.beginPath();ctx.arc(q.x,q.y,Math.max(5,18*sc*(.7+.3*Math.sin(now*.008))),0,TAU);ctx.fill();ctx.strokeStyle='#79dcff';ctx.lineWidth=2*sc;ctx.beginPath();ctx.arc(q.x,q.y,25*sc,rot,rot+Math.PI*1.7);ctx.stroke();
           if(crown>0){const count=lowEndDevice?8:16;ctx.globalAlpha=fade*(.55+.4*crown);ctx.strokeStyle='#d5faff';ctx.fillStyle='rgba(111,211,255,.18)';ctx.lineWidth=2.2*sc;for(let n=0;n<count;n++){const a=n*TAU/count-rot*1.8,rr=orbitR*(.82+.18*Math.sin(now*.002+n)),cx=q.x+Math.cos(a)*rr,cy=q.y+Math.sin(a)*rr,size=(17+(n%3)*5)*sc;ctx.save();ctx.translate(cx,cy);ctx.rotate(a+.35);ctx.beginPath();ctx.moveTo(0,-size*1.7);ctx.lineTo(size*.48,0);ctx.lineTo(0,size*1.7);ctx.lineTo(-size*.48,0);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore()}}
           // Floración extrema: segunda corona, vetas radiales y remolinos de ventisca.
           const frostTime=q.t,wideRing=(260+Math.min(1,frostTime/4)*680)*sc,spin=now*.00042;
           ctx.globalAlpha=fade*.42;ctx.strokeStyle='#c9f8ff';ctx.lineWidth=2.2*sc;
           ctx.beginPath();ctx.arc(q.x,q.y,wideRing,spin,spin+TAU*.88);ctx.stroke();
           ctx.globalAlpha=fade*.26;ctx.strokeStyle='#62cfff';ctx.beginPath();ctx.arc(q.x,q.y,wideRing*.78,-spin,TAU-spin);ctx.stroke();
           const frostRays=lowEndDevice?10:22;for(let n=0;n<frostRays;n++){const angle=n*TAU/frostRays+spin*.4,inner=wideRing*.82,outer=wideRing*(1.08+.08*Math.sin(frostTime*2+n));ctx.beginPath();ctx.moveTo(q.x+Math.cos(angle)*inner,q.y+Math.sin(angle)*inner);ctx.lineTo(q.x+Math.cos(angle)*outer,q.y+Math.sin(angle)*outer);ctx.stroke()}
           ctx.globalAlpha=fade*.34;ctx.strokeStyle='#e8fcff';const gusts=lowEndDevice?3:6;for(let n=0;n<gusts;n++){const angle=spin*2+n*TAU/gusts;ctx.beginPath();ctx.ellipse(q.x,q.y,wideRing*.62,wideRing*.22,angle,0,TAU*.78);ctx.stroke()}
           ctx.restore();continue;
         }else if(q.type==='eclipse'){
           // ECLIPSE ABSOLUTO · lente gravitacional, disco relativista y chorros bipolares.
           const t=q.t,ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
                const awakening=ease(t/1.5),diskOpen=ease((t-.8)/2.6),lens=ease((t-1.2)/2.4),collapse=ease((t-(q.d-1.8))/1.8);
           const spin=now*.00046,visualScale=sc/Math.max(.24,cameraZoom),core=(104+8*Math.sin(now*.002))*visualScale*(.72+.28*awakening);
           const diskRx=core*(2.25+1.15*diskOpen),diskRy=core*.42,tilt=-.12,halo=(2.7+2.9*lens)*core,centerY=q.y-core*.08;
           ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
           const shadow=ctx.createRadialGradient(q.x,q.y,core*.35,q.x,q.y,halo);
           shadow.addColorStop(0,'rgba(0,0,0,.98)');shadow.addColorStop(.13,'rgba(2,1,7,.94)');shadow.addColorStop(.34,'rgba(8,5,20,.62)');shadow.addColorStop(.68,'rgba(16,8,31,.2)');shadow.addColorStop(1,'rgba(0,0,0,0)');
           ctx.globalAlpha=fade*.94;ctx.fillStyle=shadow;ctx.beginPath();ctx.arc(q.x,q.y,halo,0,TAU);ctx.fill();
           const jetLength=halo*(.58+.42*diskOpen)*(1-collapse),jetWidth=core*(.58+.3*awakening);
           if(jetLength>core){
             ctx.globalCompositeOperation='lighter';ctx.globalAlpha=fade*(.38+.48*awakening);
             for(let side=-1;side<=1;side+=2){
               const endY=q.y-side*jetLength;
               let jet=null;
               if(!lowEndDevice){jet=ctx.createLinearGradient(q.x,q.y-side*core*.72,q.x,endY);jet.addColorStop(0,'rgba(255,241,211,.88)');jet.addColorStop(.18,'rgba(147,114,255,.62)');jet.addColorStop(.62,'rgba(92,112,255,.23)');jet.addColorStop(1,'rgba(102,79,255,0)')}
               ctx.strokeStyle=jet||'rgba(125,115,255,.24)';ctx.shadowColor='#8c82ff';ctx.shadowBlur=lowEndDevice?0:22;ctx.lineWidth=jetWidth;
               ctx.beginPath();ctx.moveTo(q.x,q.y-side*core*.72);ctx.bezierCurveTo(q.x+core*.2,q.y-side*core*1.8,q.x-core*.18,q.y-side*jetLength*.72,q.x+core*.08,endY);ctx.stroke();
               if(!lowEndDevice){ctx.globalAlpha=fade*.4;ctx.strokeStyle='rgba(221,211,255,.76)';ctx.shadowBlur=8;ctx.lineWidth=Math.max(1.5,jetWidth*.16);ctx.beginPath();ctx.moveTo(q.x,q.y-side*core*.85);ctx.bezierCurveTo(q.x+core*.16,q.y-side*core*2,q.x-core*.12,q.y-side*jetLength*.72,q.x+core*.08,endY);ctx.stroke();ctx.globalAlpha=fade*(.38+.48*awakening)}
               const shockCount=lowEndDevice?1:3;ctx.shadowColor='#d7d0ff';ctx.shadowBlur=lowEndDevice?0:12;
               for(let n=0;n<shockCount;n++){const travel=(now*.00022+n/shockCount)%1,y=q.y-side*jetLength*travel,width=jetWidth*(.48+.38*travel),pulse=.72+.28*Math.sin(now*.009+n*2.4);ctx.globalAlpha=fade*(.16+.2*awakening)*pulse;ctx.strokeStyle=n===0?'rgba(246,239,255,.82)':'rgba(143,161,255,.62)';ctx.lineWidth=Math.max(1,core*.025);ctx.beginPath();ctx.ellipse(q.x+core*.06,y,width,core*(.08+.07*travel),spin*.18,0,TAU);ctx.stroke()}
             }
           }
           ctx.globalCompositeOperation='lighter';ctx.globalAlpha=fade*(.35+.48*diskOpen);ctx.shadowBlur=lowEndDevice?0:26;ctx.shadowColor='#ff8b45';
           // Lado lejano del disco: luz roja y dorada, parcialmente ocultada por el horizonte.
           ctx.strokeStyle='rgba(255,84,38,.68)';ctx.lineWidth=core*.38;ctx.beginPath();ctx.ellipse(q.x,centerY,diskRx,diskRy,tilt,Math.PI,TAU);ctx.stroke();
           ctx.strokeStyle='rgba(255,190,115,.84)';ctx.lineWidth=core*.15;ctx.beginPath();ctx.ellipse(q.x,centerY,diskRx*.91,diskRy*.76,tilt,Math.PI*1.04,Math.PI*1.96);ctx.stroke();
           ctx.strokeStyle='rgba(179,156,255,.52)';ctx.lineWidth=core*.11;ctx.beginPath();ctx.ellipse(q.x,centerY,core*1.55,core*.62,tilt,Math.PI*1.1,Math.PI*1.9);ctx.stroke();
           // Lente gravitacional: arcos de luz que reaparecen sobre el horizonte.
           ctx.globalAlpha=fade*(.52+.34*lens);ctx.shadowColor='#f6d5ff';ctx.shadowBlur=lowEndDevice?0:18;
           ctx.strokeStyle='rgba(255,239,220,.92)';ctx.lineWidth=Math.max(1.5,core*.075);ctx.beginPath();ctx.ellipse(q.x,centerY,core*1.48,core*.79,tilt,Math.PI*1.06,Math.PI*1.94);ctx.stroke();
           ctx.strokeStyle='rgba(156,147,255,.7)';ctx.lineWidth=Math.max(1,core*.035);ctx.beginPath();ctx.ellipse(q.x,centerY,core*1.72,core*.96,tilt,Math.PI*.08,Math.PI*.92);ctx.stroke();
           // Horizonte de sucesos y anillo de fotones.
           ctx.globalAlpha=fade;ctx.globalCompositeOperation='source-over';ctx.shadowBlur=lowEndDevice?0:20;ctx.shadowColor='#ffca9b';
           ctx.fillStyle='#010106';ctx.beginPath();ctx.arc(q.x,q.y,core,0,TAU);ctx.fill();
           ctx.globalCompositeOperation='lighter';ctx.strokeStyle='rgba(255,245,226,.98)';ctx.lineWidth=Math.max(2,core*.055);ctx.beginPath();ctx.ellipse(q.x,q.y,core*1.075,core*.98,0,spin,spin+TAU*.94);ctx.stroke();
           ctx.strokeStyle='rgba(255,125,66,.84)';ctx.lineWidth=Math.max(1.2,core*.035);ctx.beginPath();ctx.ellipse(q.x,q.y,core*1.16,core*1.04,0,-spin*.7,-spin*.7+TAU*.76);ctx.stroke();
           // Lado cercano: bandas de plasma y una corriente blanca más caliente.
           ctx.globalAlpha=fade*(.58+.38*diskOpen);ctx.shadowColor='#ff9b52';ctx.shadowBlur=lowEndDevice?0:22;
           ctx.strokeStyle='rgba(255,101,43,.76)';ctx.lineWidth=core*.34;ctx.beginPath();ctx.ellipse(q.x,centerY,diskRx,diskRy,tilt,0,Math.PI);ctx.stroke();
           ctx.strokeStyle='rgba(255,197,125,.92)';ctx.lineWidth=core*.13;ctx.beginPath();ctx.ellipse(q.x,centerY,diskRx*.88,diskRy*.72,tilt,.06,Math.PI*.94);ctx.stroke();
           ctx.strokeStyle='rgba(255,250,231,.94)';ctx.lineWidth=Math.max(1.5,core*.045);ctx.beginPath();ctx.ellipse(q.x,centerY,diskRx*.68,diskRy*.45,tilt,.13,Math.PI*.87);ctx.stroke();
           const streams=lowEndDevice?5:10;ctx.shadowBlur=lowEndDevice?0:8;
           for(let n=0;n<streams;n++){
             const turbulence=Math.sin(now*.0017+n*2.1),orbit=spin*(n%2?-.72:1.08)+n*TAU/streams+turbulence*.12,rx=core*(1.48+(n%5)*.32+turbulence*.09),ry=rx*(.36+.05*Math.sin(now*.002+n)),arc=.19+(n%3)*.08,flare=.35+.65*Math.max(0,Math.sin(now*.004+n*2.7));
             ctx.globalAlpha=fade*(.16+.34*flare);ctx.strokeStyle=n%4===0?'rgba(181,164,255,.88)':n%3===0?'rgba(255,246,219,.92)':'rgba(255,146,73,.82)';
             ctx.lineWidth=Math.max(1,core*(n%3===0?.026:.014));ctx.beginPath();ctx.ellipse(q.x+core*.08*turbulence,centerY+core*.04*Math.cos(now*.0013+n),rx,ry,tilt+turbulence*.035,orbit,orbit+arc);ctx.stroke()
           }
           // La turbulencia se condensa en nudos de plasma que brillan y se apagan.
           const knots=lowEndDevice?6:12;ctx.shadowBlur=lowEndDevice?0:10;
           for(let n=0;n<knots;n++){
             const a=spin*(1.15+n%3*.22)+n*TAU/knots+.08*Math.sin(now*.002+n*1.9),rr=core*(1.38+(n%4)*.31+.08*Math.sin(now*.003+n)),x=q.x+Math.cos(a)*rr,y=centerY+Math.sin(a)*rr*.48,pulse=Math.max(0,Math.sin(a+spin+now*.002+n));
             ctx.globalAlpha=fade*(.2+.68*pulse);ctx.fillStyle=n%3===0?'#d7c8ff':'#ffe6b4';
             ctx.beginPath();ctx.ellipse(x,y,Math.max(1.5,core*(.025+.02*pulse)),Math.max(1,core*(.014+.012*pulse)),a,0,TAU);ctx.fill();
             if(pulse>.78&&!lowEndDevice){ctx.globalAlpha=fade*(pulse-.72)*.32;ctx.strokeStyle='#fff0ce';ctx.lineWidth=Math.max(1,core*.012);ctx.beginPath();ctx.ellipse(x,y,core*(.09+.04*pulse),core*.038,a,0,TAU);ctx.stroke()}
           }
           // Ondas espaciales: anillos oblicuos que se contraen durante el colapso.
           const wave=(t*.42)%1,waveR=halo*(.48+wave*.52)*(1-.5*collapse);
           ctx.globalAlpha=fade*(.12+.2*lens)*(1-collapse*.65);ctx.strokeStyle='rgba(178,157,255,.72)';ctx.lineWidth=Math.max(1,core*.018);
           ctx.beginPath();ctx.ellipse(q.x,q.y,waveR,waveR*.38,tilt+spin*.12,spin,spin+TAU*.88);ctx.stroke();
           if(collapse>0){ctx.globalAlpha=fade*collapse*.86;ctx.strokeStyle='rgba(245,224,255,.94)';ctx.lineWidth=Math.max(1.5,core*.028);ctx.beginPath();ctx.ellipse(q.x,q.y,halo*(1-collapse*.78),halo*.3,tilt,0,TAU);ctx.stroke()}
           ctx.restore();continue;
         }else if(q.type==='breath'||q.type==='soul_lance'||q.type==='dash'||q.type==='dragon_beam'){
          const wide=q.type==='dragon_beam'?1.5:1;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);ctx.beginPath();ctx.moveTo(0,-12*sc*wide);ctx.lineTo(r*2.1,-r*.42*wide);ctx.lineTo(r*2.55,0);ctx.lineTo(r*2.1,r*.42*wide);ctx.lineTo(0,12*sc*wide);ctx.closePath();ctx.stroke();ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(r*2.25,0);ctx.stroke();ctx.restore();
        }else if(q.type==='soul_reaper'){
          // Guadaña: arco de siega en el sentido de avance.
          ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);ctx.lineWidth=(lowEndDevice?3:5)*sc;ctx.beginPath();ctx.arc(0,0,r*1.9,-1.2,1.2);ctx.stroke();ctx.lineWidth=2*sc;ctx.beginPath();ctx.arc(0,0,r*1.55,-1.2,1.2);ctx.stroke();const blades=lowEndDevice?3:5;for(let n=0;n<blades;n++){const a=-1.15+n*(2.3/(blades-1));ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.32,Math.sin(a)*r*.32);ctx.lineTo(Math.cos(a)*r*1.9,Math.sin(a)*r*1.9);ctx.stroke()}ctx.restore();
        }else if(q.type==='void_chain'||q.type==='shadows'||q.type==='rune_prison'){
          const sides=q.type==='rune_prison'?6:5;ctx.beginPath();for(let n=0;n<sides;n++){const a=now/180+n*TAU/sides,rr=r*(.45+.12*Math.sin(now/90+n));const x=q.x+Math.cos(a)*rr,y=q.y+Math.sin(a)*rr;if(!n)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath();ctx.stroke();for(let n=0;n<4;n++){const a=now/160+n*TAU/4;ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+Math.cos(a)*r,q.y+Math.sin(a)*r);ctx.stroke()}
          if(q.type==='rune_prison'){ctx.lineWidth=2*sc;ctx.beginPath();ctx.arc(q.x,q.y,r*.62,-now/300,-now/300+2.4);ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,r*.62,now/300,now/300+2.4);ctx.stroke()}
        }else if(q.type==='cataclysm'||q.type==='meteor_swarm'){
          // Sigilo de invocación en el suelo: los meteoros en sí los dibuja drawMeteors().
          ctx.lineWidth=2*sc;ctx.beginPath();ctx.arc(q.x,q.y,r*.5,0,TAU);ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,r*.78,0,TAU);ctx.stroke();
          for(let n=0;n<6;n++){const a=now/220+n*TAU/6;ctx.beginPath();ctx.moveTo(q.x+Math.cos(a)*r*.5,q.y+Math.sin(a)*r*.5);ctx.lineTo(q.x+Math.cos(a)*r*.78,q.y+Math.sin(a)*r*.78);ctx.stroke()}
          ctx.beginPath();for(let n=0;n<6;n++){const a=-now/300+n*TAU/6,x=q.x+Math.cos(a)*r*.68,y=q.y+Math.sin(a)*r*.68;if(!n)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath();ctx.stroke();
        }else if(q.type==='ember_ring'){
          ctx.lineWidth=(lowEndDevice?3:4)*sc;ctx.beginPath();ctx.arc(q.x,q.y,r*.55,0,TAU);ctx.stroke();ctx.lineWidth=2*sc;ctx.beginPath();ctx.arc(q.x,q.y,r*.82,0,TAU);ctx.stroke();
          const n=lowEndDevice?6:12;for(let k=0;k<n;k++){const a=now/240+k*TAU/n;ctx.beginPath();ctx.moveTo(q.x+Math.cos(a)*r*.82,q.y+Math.sin(a)*r*.82);ctx.lineTo(q.x+Math.cos(a)*r*(1.02+.06*Math.sin(now/100+k)),q.y+Math.sin(a)*r*(1.02+.06*Math.sin(now/100+k)));ctx.stroke()}
        }else if(q.type==='blood_siphon'){
          ctx.lineWidth=(lowEndDevice?3:4)*sc;ctx.beginPath();ctx.arc(q.x,q.y,r*.6,0,TAU);ctx.stroke();
          const n=lowEndDevice?5:9;ctx.lineWidth=2*sc;for(let k=0;k<n;k++){const a=now/200+k*TAU/n;ctx.beginPath();ctx.moveTo(q.x+Math.cos(a)*r*1.05,q.y+Math.sin(a)*r*1.05);ctx.lineTo(q.x+Math.cos(a)*r*.35,q.y+Math.sin(a)*r*.35);ctx.stroke()}
        }else if(q.type==='boss_death'||q.type==='enemy_death'){const burst=q.type==='boss_death'?1.25:.72;ctx.lineWidth=lowEndDevice?2:3;ctx.beginPath();ctx.arc(q.x,q.y,r*burst,0,TAU);ctx.stroke();if(q.type==='boss_death'&&!lowEndDevice){ctx.beginPath();ctx.arc(q.x,q.y,r*burst*.62,0,TAU);ctx.stroke()}
        }else{
          const rings=lowEndDevice?2:(q.type==='void_rift'||q.type==='gravity_well'?4:2);for(let n=0;n<rings;n++){ctx.beginPath();ctx.arc(q.x,q.y,r*(.45+n*.24),now/260+n*1.5,now/260+n*1.5+Math.PI*1.65);ctx.stroke()}
          if(q.type==='void_rift'||q.type==='gravity_well'){ctx.lineWidth=2*sc;for(let n=0;n<3;n++){const a=now/180+n*TAU/3;ctx.beginPath();ctx.arc(q.x,q.y,r*(.5+n*.2),a,a+2);ctx.stroke()}}
          if(q.type==='frost_bloom'){for(let n=0;n<6;n++){const a=n*TAU/6;ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+Math.cos(a)*r,q.y+Math.sin(a)*r);ctx.stroke()}}
          if(q.type==='venom_storm'){ctx.lineWidth=2*sc;for(let n=0;n<(lowEndDevice?6:12);n++){const a=now/400+n*2.4,rr=r*(.3+.6*((n*.4)%1));ctx.beginPath();ctx.arc(q.x+Math.cos(a)*rr,q.y+Math.sin(a)*rr,3*sc,0,TAU);ctx.stroke()}}
          if(q.type==='iron_ward'||q.type==='mirror_skin'){ctx.beginPath();ctx.arc(q.x,q.y,r*.65,0,TAU);ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,r*.8,0,TAU);ctx.stroke()}
          if(q.type==='eclipse'){ctx.fillStyle='rgba(30,5,55,.32)';ctx.beginPath();ctx.arc(q.x,q.y,r,0,TAU);ctx.fill();ctx.stroke()}
        }
      }
      ctx.restore();
    }
    function drawEclipseLensing(q,core,fade,now){
      const transform=ctx.getTransform(),cx=(transform.a*q.x+transform.c*q.y+transform.e)/dpr,cy=(transform.b*q.x+transform.d*q.y+transform.f)/dpr,screenCore=core*Math.hypot(transform.a,transform.b)/dpr,padding=Math.min(Math.max(W,H)*.5,420),outer=Math.min(screenCore*3.05,padding-12);
      if(outer<12||fade<.04)return;
      const cropW=Math.min(cv.width,Math.ceil(padding*2*dpr)),cropH=Math.min(cv.height,Math.ceil(padding*2*dpr));
      if(!eclipseLensCanvas)eclipseLensCanvas=document.createElement('canvas');
      if(eclipseLensCanvas.width!==cropW||eclipseLensCanvas.height!==cropH){eclipseLensCanvas.width=cropW;eclipseLensCanvas.height=cropH;eclipseLensCtx=eclipseLensCanvas.getContext('2d')}
      if(!eclipseLensCtx)return;
      const sourceX=Math.max(0,Math.min(cv.width-cropW,Math.floor((cx-padding)*dpr))),sourceY=Math.max(0,Math.min(cv.height-cropH,Math.floor((cy-padding)*dpr)));
      if(now-eclipseLensLastAt>= (lowEndDevice?80:42)){
        eclipseLensLastAt=now;
        eclipseLensCtx.clearRect(0,0,cropW,cropH);
        eclipseLensCtx.drawImage(cv,sourceX,sourceY,cropW,cropH,0,0,cropW,cropH);
      }
      const patchX=sourceX/dpr,patchY=sourceY/dpr,patchW=cropW/dpr,patchH=cropH/dpr,inner=screenCore*1.08;
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='screen';
      ctx.beginPath();ctx.arc(cx,cy,outer*.9,0,TAU);ctx.arc(cx,cy,inner,0,TAU,true);ctx.clip();
      const ghostCount=lowEndDevice?1:2;
      for(let n=0;n<ghostCount;n++){
        const direction=n===0?1:-1,scale=1.025+Math.sin(now*.0018+n)*.012;
        ctx.save();ctx.globalAlpha=fade*(n===0?.12:.075);ctx.translate(cx+direction*screenCore*.035,cy-direction*screenCore*.025);ctx.scale(scale,scale);ctx.drawImage(eclipseLensCanvas,patchX-cx,patchY-cy,patchW,patchH);ctx.restore()
      }
      const slices=lowEndDevice?4:8;
      for(let n=0;n<slices;n++){
        const start=n*TAU/slices+now*.000025,end=start+TAU/slices*.92,shift=Math.sin(now*.001+n*2.3)*Math.min(9,screenCore*.055),tangent=n%2?shift:-shift;
        ctx.save();ctx.beginPath();ctx.arc(cx,cy,outer,start,end);ctx.arc(cx,cy,inner,end,start,true);ctx.closePath();ctx.clip();ctx.globalAlpha=fade*(lowEndDevice?.055:.075);ctx.drawImage(eclipseLensCanvas,patchX+tangent,patchY+shift*.55,patchW,patchH);ctx.restore()
      }
      ctx.restore()
    }
    function drawEclipseForeground(now){
      for(const q of skillFx){
        if(q.type!=='eclipse')continue;
        const u=Math.min(1,q.t/q.d),fade=(Math.min(1,q.t/(q.d*.12))*Math.min(1,(1-u)/.2))*(.88+.12*Math.sin(now*.006));
        if(fade<=0)continue;
        const visualScale=sc/Math.max(.24,cameraZoom),core=(104+8*Math.sin(now*.002))*visualScale*(.72+.28*Math.max(0,Math.min(1,q.t/1.5)));
        drawEclipseLensing(q,core,fade,now);
        ctx.save();ctx.globalAlpha=fade;ctx.globalCompositeOperation='source-over';ctx.fillStyle='#010106';ctx.beginPath();ctx.arc(q.x,q.y,core,0,TAU);ctx.fill();
        ctx.globalCompositeOperation='lighter';ctx.shadowColor='#fff0d6';ctx.shadowBlur=lowEndDevice?0:18;ctx.strokeStyle='rgba(255,244,221,.98)';ctx.lineWidth=Math.max(2,core*.055);ctx.beginPath();ctx.ellipse(q.x,q.y,core*1.075,core*.98,0,now*.00046,now*.00046+TAU*.94);ctx.stroke();ctx.restore()
      }
    }
    // Iconos de estado sobre cada enemigo: vulnerabilidad, quemadura, congelación y aturdimiento.
    function drawStatusIcons(t){
      if(!en.length)return;
      for(let i=0;i<en.length;i++){
        const e=en[i];if(!e||e.dead)continue;
        const ic=[];
        if(e.vuln>0)ic.push(['#ff9a4d','v']);
        if(e.burn>0)ic.push(['#ff5a2a','f']);
        if(e.chill>0)ic.push(['#6fe6ff','s']);
        if(e.stun>0)ic.push(['#ffe066','x']);
        if(!ic.length)continue;
        const hd=e.P[0],s=e.sc||1,r=Math.max(5,Math.min(9,7*s)),gap=r*2.2;
        const x0=hd.x-(ic.length-1)*gap/2,y0=hd.y-(e.boss?46:32)*s-r;
        ctx.save();
        for(let n=0;n<ic.length;n++){
          const x=x0+n*gap,y=y0,col=ic[n][0],sym=ic[n][1];
          ctx.fillStyle='rgba(8,5,12,.82)';ctx.strokeStyle=col;ctx.lineWidth=1.4;
          ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.stroke();
          ctx.lineWidth=1.7;ctx.lineCap='round';ctx.beginPath();
          if(sym==='v'){ctx.moveTo(x-r*.42,y-r*.24);ctx.lineTo(x,y+r*.36);ctx.lineTo(x+r*.42,y-r*.24);ctx.stroke()}
          else if(sym==='f'){ctx.moveTo(x,y-r*.55);ctx.lineTo(x+r*.38,y+r*.38);ctx.lineTo(x-r*.38,y+r*.38);ctx.closePath();ctx.fillStyle=col;ctx.fill()}
          else if(sym==='s'){for(let k=0;k<3;k++){const a=k*Math.PI/3,c=Math.cos(a)*r*.62,sn=Math.sin(a)*r*.62;ctx.moveTo(x-c,y-sn);ctx.lineTo(x+c,y+sn)}ctx.stroke()}
          else{ctx.moveTo(x-r*.52,y-r*.52);ctx.lineTo(x+r*.52,y+r*.52);ctx.moveTo(x+r*.52,y-r*.52);ctx.lineTo(x-r*.52,y+r*.52);ctx.stroke()}
        }
        ctx.restore()
      }
    }
    function drawShots() { ctx.globalCompositeOperation = 'lighter'; if(!lowEndDevice)shots.forEach(s => ctx.drawImage(glowSpr, s.x - 18 * sc, s.y - 18 * sc, 36 * sc, 36 * sc)); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#d8ffe4'; shots.forEach(s => { ctx.beginPath(); ctx.arc(s.x, s.y, 4 * sc, 0, TAU); ctx.fill() }) }
    function drawParts() {
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
        parts.forEach(p => {
          if (!!p.add !== !!pass) return; const u = 1 - p.l / p.m;
          if (p.col === 'fire') { ctx.globalAlpha = Math.max(0, 1 - u) * .6; ctx.fillStyle = u < .3 ? '#fff0a8' : u < .6 ? '#ff9a2a' : '#ff3010'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + u * 3) * sc, 0, TAU); ctx.fill() }
          else { ctx.globalAlpha = Math.max(0, 1 - u); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill() }
        })
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    }
    function drawPops() {
      if (!pops.length) return; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      pops.forEach(p => { ctx.globalAlpha = Math.min(1, p.t / p.m * 2.2); ctx.font = '700 ' + (p.big ? 24 : 15) + 'px Cinzel,Georgia,serif'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(p.s, p.x, p.y); ctx.fillStyle = p.c; ctx.fillText(p.s, p.x, p.y) });
      ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
    }
    let radarLastDraw=0;
    function drawRadar(now=performance.now()) {
      if(!settings.minimap||now-radarLastDraw<(lowEndDevice?240:120))return;
      radarLastDraw=now;
      const r=$('radar'),g=r.getContext('2d'),w=r.width,h=r.height,pad=12,iw=w-pad*2,ih=h-pad*2;
      g.clearRect(0,0,w,h);g.save();g.beginPath();g.arc(w/2,h/2,Math.min(iw,ih)/2,0,TAU);g.clip();
      const field=g.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.min(iw,ih)/2);
      field.addColorStop(0,'rgba(19,38,24,.98)');field.addColorStop(1,'rgba(4,11,7,.98)');
      g.fillStyle=field;g.fillRect(0,0,w,h);g.strokeStyle='rgba(125,190,135,.2)';g.lineWidth=1;
      for(let n=1;n<=3;n++){g.beginPath();g.arc(w/2,h/2,Math.min(iw,ih)*n/8,0,TAU);g.stroke()}
      g.beginPath();g.moveTo(w/2,pad);g.lineTo(w/2,h-pad);g.moveTo(pad,h/2);g.lineTo(w-pad,h/2);g.stroke();
      g.strokeStyle='rgba(95,228,255,.28)';
      for(let i=0;i<16;i++){const a=i/16*TAU,inner=Math.min(iw,ih)/2-8,outer=inner+(i%4===0?5:2);g.beginPath();g.moveTo(w/2+Math.cos(a)*inner,h/2+Math.sin(a)*inner);g.lineTo(w/2+Math.cos(a)*outer,h/2+Math.sin(a)*outer);g.stroke()}
      const radarR=Math.min(iw,ih)/2-4,radarPoint=(x,y)=>{let dx=(Math.max(0,Math.min(WORLD_W,x))/WORLD_W-.5)*2,dy=(Math.max(0,Math.min(WORLD_H,y))/WORLD_H-.5)*2,len=Math.hypot(dx,dy);if(len>1){dx/=len;dy/=len}return{x:w/2+dx*radarR,y:h/2+dy*radarR,edge:len>.94}};
      const drawThreat=(e,p)=>{
        const x=p.x,y=p.y,color=e.boss?'#ff6d71':e.k==='spitter'?'#8aff9f':e.k==='armor'?'#8fbaff':e.k==='split'?'#dc9aff':e.k==='dasher'?'#ffd27a':'#e5e9cf',size=e.boss?4.7:(p.edge?3.2:2.5);
        g.save();g.fillStyle=color;g.strokeStyle=color;g.shadowColor=color;g.shadowBlur=e.boss?8:3;g.lineWidth=1.2;
        if(e.boss){g.beginPath();g.moveTo(x,y-size-1);g.lineTo(x+size+1,y);g.lineTo(x,y+size+1);g.lineTo(x-size-1,y);g.closePath();g.fill();g.beginPath();g.arc(x,y,size+3,0,TAU);g.stroke()}
        else if(e.k==='spitter'){g.beginPath();g.moveTo(x,y-size);g.lineTo(x+size,y+size);g.lineTo(x-size,y+size);g.closePath();g.fill()}
        else if(e.k==='armor'){g.fillRect(x-size,y-size,size*2,size*2)}
        else if(e.k==='dasher'){g.beginPath();g.moveTo(x,y-size-1);g.lineTo(x+size,y);g.lineTo(x,y+size+1);g.closePath();g.fill()}
        else{g.beginPath();g.arc(x,y,size,0,TAU);g.fill()}
        if(p.edge){g.shadowBlur=0;g.beginPath();g.arc(x,y,size+3,0,TAU);g.stroke()}
        g.restore()
      };
      en.forEach(e=>{if(!e.dead)drawThreat(e,radarPoint(e.P[0].x,e.P[0].y))});
      spawnQ.forEach(q=>{if(!q.pos)return;const p=radarPoint(q.pos.x,q.pos.y);g.save();g.strokeStyle='#dca0ff';g.lineWidth=1.3;g.shadowColor='#b967ff';g.shadowBlur=5;g.beginPath();g.moveTo(p.x,p.y-3);g.lineTo(p.x+3,p.y);g.lineTo(p.x,p.y+3);g.lineTo(p.x-3,p.y);g.closePath();g.stroke();g.restore()});
      const playerPoint=radarPoint(pl.P[0].x,pl.P[0].y),px=playerPoint.x,py=playerPoint.y;
      g.save();g.shadowColor='#5fe4ff';g.shadowBlur=12;g.fillStyle='rgba(3,14,18,.98)';g.beginPath();g.arc(px,py,8,0,TAU);g.fill();g.strokeStyle='#5fe4ff';g.lineWidth=2;g.beginPath();g.arc(px,py,7,0,TAU);g.stroke();g.fillStyle='#eaffff';g.beginPath();g.moveTo(px,py-5);g.lineTo(px+4,py);g.lineTo(px,py+5);g.lineTo(px-4,py);g.closePath();g.fill();g.restore();g.restore();
      g.strokeStyle='rgba(95,228,255,.78)';g.lineWidth=2;g.beginPath();g.arc(w/2,h/2,(Math.min(iw,ih)/2)+1,0,TAU);g.stroke()
    }
    function draw(t) {
      if (state !== _ps) { _ps = state; document.body.dataset.s = state }
      const sk = settings.shake&&!RM ? shake : 0; ctx.setTransform(dpr, 0, 0, dpr, sk?(Math.random()-.5)*sk*dpr:0, sk?(Math.random()-.5)*sk*dpr:0); ctx.fillStyle = '#07050a'; ctx.fillRect(-30, -30, W + 60, H + 60);
      ctx.drawImage(bgc,0,0,W,H);
      // Halo arcano en el perímetro: ilumina el vacío exterior sin cubrir el terreno.
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='screen';
      const edgePulse=.5+.5*Math.sin(t/850);
      const edgeGlow=(x,y,r,color,alpha)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color.replace('A',String(alpha*(.65+.35*edgePulse))));g.addColorStop(1,color.replace('A','0'));ctx.fillStyle=g;ctx.fillRect(Math.max(0,x-r),Math.max(0,y-r),Math.min(W,2*r),Math.min(H,2*r))};
      edgeGlow(W*.04,H*.48,Math.min(W,H)*.46,'rgba(140,35,255,A)',.23);
      edgeGlow(W*.96,H*.44,Math.min(W,H)*.42,'rgba(255,45,92,A)',.18);
      edgeGlow(W*.5,H*.02,Math.min(W,H)*.30,'rgba(68,115,255,A)',.13);
      // Pequeños glifos orbitan por el borde; se mantienen fuera de la zona de juego.
      ctx.lineWidth=1;ctx.strokeStyle='rgba(191,126,255,.32)';ctx.shadowColor='#a84dff';ctx.shadowBlur=lowEndDevice?3:8;
      const orbitR=Math.min(W,H)*.43;
      for(let i=0;i<(lowEndDevice?8:14);i++){const a=t*.00012+i*TAU/(lowEndDevice?8:14),x=W/2+Math.cos(a)*orbitR,y=H/2+Math.sin(a)*orbitR,rr=3+(i%3)*1.5;ctx.save();ctx.translate(x,y);ctx.rotate(a+t*.0002);ctx.beginPath();ctx.moveTo(0,-rr*1.8);ctx.lineTo(rr,0);ctx.lineTo(0,rr*1.8);ctx.lineTo(-rr,0);ctx.closePath();ctx.stroke();if(i%3===0){ctx.beginPath();ctx.arc(0,0,rr*2.2,0,TAU);ctx.stroke()}ctx.restore()}
      ctx.restore();ctx.save();ctx.translate(W/2,H/2);ctx.scale(cameraZoom,cameraZoom);ctx.translate(-W/(2*cameraZoom)-camX,-H/(2*cameraZoom)-camY);
      if(groundPattern){
        ctx.fillStyle=groundPattern;ctx.fillRect(0,0,WORLD_W,WORLD_H);
        if(state==='play')drawGrassTracks();
        ctx.save();ctx.lineJoin='round';ctx.strokeStyle='rgba(2,10,6,.86)';ctx.lineWidth=24;ctx.shadowColor='#153d20';ctx.shadowBlur=lowEndDevice?0:18;ctx.strokeRect(8,8,WORLD_W-16,WORLD_H-16);
        ctx.strokeStyle='rgba(112,164,101,.72)';ctx.lineWidth=4;ctx.shadowBlur=lowEndDevice?0:8;ctx.setLineDash([42,20]);ctx.strokeRect(8,8,WORLD_W-16,WORLD_H-16);
        ctx.strokeStyle='rgba(95,228,255,.7)';ctx.lineWidth=2;ctx.shadowColor='#5fe4ff';ctx.shadowBlur=lowEndDevice?0:10;ctx.setLineDash([3,18]);ctx.strokeRect(8,8,WORLD_W-16,WORLD_H-16);ctx.setLineDash([]);
        const corners=[[24,24,1,1],[WORLD_W-24,24,-1,1],[24,WORLD_H-24,1,-1],[WORLD_W-24,WORLD_H-24,-1,-1]];
        ctx.strokeStyle='rgba(95,228,255,.82)';ctx.lineWidth=2;ctx.shadowBlur=lowEndDevice?0:9;
        corners.forEach(([x,y,sx,sy])=>{ctx.beginPath();ctx.moveTo(x+sx*30,y);ctx.lineTo(x,y);ctx.lineTo(x,y+sy*30);ctx.moveTo(x+sx*11,y+sy*5);ctx.lineTo(x+sx*17,y+sy*11);ctx.lineTo(x+sx*11,y+sy*17);ctx.stroke()});
        ctx.restore()
        drawMapObstacles(t);
      }
      ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);drawEmbers(t);ctx.restore();
      drawTelegraphs(t);
      ctx.globalCompositeOperation = 'lighter'; pools.forEach(p => { ctx.fillStyle = 'rgba(255,110,30,' + Math.min(1, p.t) * .5 + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, 30 * sc * (.8 + .2 * Math.sin(t / 80 + p.y)), 0, TAU); ctx.fill() }); ctx.globalCompositeOperation = 'source-over';
      if (bh) {
        ctx.save(); ctx.translate(bh.x, bh.y); const r = (40 + Math.sin(t / 80) * 3) * sc * (1 + bh.t * .3), g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(.45, 'rgba(10,0,20,.95)'); g2.addColorStop(1, 'rgba(120,40,200,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, TAU); ctx.fill();
        ctx.shadowColor = '#a04bff'; ctx.shadowBlur = 18; ctx.strokeStyle = 'rgba(190,120,255,.8)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, r * (1.1 + i * .35), t / 300 + i * 2, t / 300 + i * 2 + 2.2); ctx.stroke() } ctx.restore()
      }
      drawFields(t);drawMeteors(t);drawSkillFx(t);drawTents(t);en.forEach(e=>e.drawBone());drawStatusIcons(t);drawShots();drawDemon(t);drawTitanPulse(t);drawEclipseForeground(t);if(mobile){const q=pl.P[0],a=joy.active?Math.atan2(joy.dy,joy.dx):pl.A[0],dist=Math.min(W,H)*.28,ax=q.x+Math.cos(a)*dist,ay=q.y+Math.sin(a)*dist,r=14*sc;ctx.save();ctx.globalAlpha=.88;ctx.strokeStyle='#f4cd78';ctx.fillStyle='#fff0bd';ctx.lineWidth=2;ctx.shadowColor='#ffb840';ctx.shadowBlur=lowEndDevice?3:8;ctx.beginPath();ctx.arc(ax,ay,r,0,TAU);ctx.stroke();ctx.beginPath();ctx.arc(ax,ay,3*sc,0,TAU);ctx.fill();ctx.beginPath();ctx.moveTo(ax-r*1.5,ay);ctx.lineTo(ax-r*.65,ay);ctx.moveTo(ax+r*.65,ay);ctx.lineTo(ax+r*1.5,ay);ctx.moveTo(ax,ay-r*1.5);ctx.lineTo(ax,ay-r*.65);ctx.moveTo(ax,ay+r*.65);ctx.lineTo(ax,ay+r*1.5);ctx.stroke();if(joy.active){ctx.globalAlpha=.22;ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(ax,ay);ctx.stroke()}ctx.restore()}
      if(dash>0||comet>0||breath>0){const h=pl.P[0],a=pl.A[0];ctx.save();ctx.translate(h.x,h.y);ctx.rotate(a);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=lowEndDevice?.28:.48;ctx.strokeStyle=breath>0?'#ff9a36':'#a94cff';ctx.lineWidth=lowEndDevice?3:5;ctx.beginPath();if(breath>0){ctx.moveTo(8,-5);ctx.lineTo(150*sc,-52*sc);ctx.lineTo(190*sc,0);ctx.lineTo(150*sc,52*sc);ctx.lineTo(8,5)}else{ctx.moveTo(-12,-pl.R[0]*2);ctx.lineTo(-42*sc,-pl.R[0]*3);ctx.moveTo(-12,pl.R[0]*2);ctx.lineTo(-42*sc,pl.R[0]*3)}ctx.stroke();ctx.restore()}
      if(nova){const nx=pl.P[0].x,ny=pl.P[0].y,pulse=.5+.5*Math.sin(t*.018),core=Math.max(7,30-nova.r*.018);ctx.save();ctx.globalCompositeOperation='lighter';ctx.shadowColor='#8deaff';ctx.shadowBlur=lowEndDevice?5:32;ctx.strokeStyle='rgba(220,250,255,.96)';ctx.lineWidth=lowEndDevice?4:7;ctx.beginPath();ctx.arc(nx,ny,nova.r,0,TAU);ctx.stroke();ctx.strokeStyle='rgba(139,205,255,.78)';ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(nx,ny,Math.max(0,nova.r-12),0,TAU);ctx.stroke();ctx.strokeStyle='rgba(191,145,255,.62)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(nx,ny,nova.r+8+ pulse*3,0,TAU);ctx.stroke();ctx.shadowBlur=lowEndDevice?2:18;ctx.fillStyle='rgba(235,252,255,.9)';ctx.beginPath();ctx.arc(nx,ny,core,0,TAU);ctx.fill();ctx.strokeStyle='rgba(164,225,255,.86)';ctx.lineWidth=lowEndDevice?1.5:2;for(let i=0;i<8;i++){const a=i*Math.PI/4+t*.0007,inner=core+5,outer=core+13+pulse*5;ctx.beginPath();ctx.moveTo(nx+Math.cos(a)*inner,ny+Math.sin(a)*inner);ctx.lineTo(nx+Math.cos(a)*outer,ny+Math.sin(a)*outer);ctx.stroke()}ctx.restore()}
      drawParts();drawPops();ctx.restore();ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);if(ambientOverlay)ctx.drawImage(ambientOverlay,0,0,W,H);if(titan.active>0&&state==='play')drawTitanOverlay(t);ctx.restore();drawRadar(t);ctx.globalAlpha=1; ctx.globalCompositeOperation = 'source-over';
      const bs = en.find(e => e.boss); if (bs) { const w = Math.min(W * .5, 420), x = (W - w) / 2; ctx.fillStyle = '#200'; ctx.fillRect(x, 50, w, 8); ctx.fillStyle=bs.bossGlow||'#ff6a5a';ctx.fillRect(x,50,w*Math.max(0,bs.hp/bs.max),8);ctx.strokeStyle=bs.bossGlow||'#ff6a5a'; ctx.strokeRect(x, 50, w, 8); ctx.fillStyle=bs.bossGlow||'#ffb0a5';ctx.font='700 11px Cinzel,Georgia,serif';ctx.textAlign='center';ctx.fillText(bs.bossName||'JEFE DE LA ARENA',W/2,44); ctx.textAlign = 'left' }
      if (hp < maxHp * .35 && state === 'play') { const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .75); v.addColorStop(0, 'rgba(150,0,10,0)'); v.addColorStop(1, 'rgba(150,0,10,' + (.3 + .2 * Math.sin(t / 180)) + ')'); ctx.fillStyle = v; ctx.fillRect(-30, -30, W + 60, H + 60) }
      if (rf > 0) { ctx.fillStyle = 'rgba(190,0,10,' + rf * (RM?.2:.8) + ')'; ctx.fillRect(-30, -30, W + 60, H + 60) }
      if (wf > 0) { ctx.fillStyle = 'rgba(255,200,150,' + wf * (RM?.3:1.2) + ')'; ctx.fillRect(-30, -30, W + 60, H + 60) }
      $('hp').style.width = (hp / maxHp * 100) + '%'; $('fu').style.width = fury + '%'; $('fub').classList.toggle('rdy', fury >= 100);
      const mm=mult(),act=Math.max(1,Math.ceil(lvl/5)),stage=['LLANURA CARMESÍ','CATACUMBAS','PÁRAMO DE HUESO','TEMPLO ABISMAL','TRONO DEL REY'][(act-1)%5],ls='ACTO '+act+' · '+stage+'<br>NIVEL '+lvl+'/100<br>'+score + ' pts · <small class="coin-readout">◈ '+coins+'</small><br><small>RÉCORD ' + Math.max(best, score) + '</small><br><small>SERPIENTES ' + (en.length + spawnQ.length) + '</small>' + (mm > 1 ? '<br><b class="st">RACHA ×' + mm + '</b>' : ''); if (ls !== _ls) { _ls = ls; $('lv').innerHTML = ls }
      KB.forEach(b => {
        const k=b.dataset.k,skill=skillForSlot(k),cost=skill?.furyCost||0,base=cooldownFor(k),v=cost?1-Math.min(1,fury/cost):(base?Math.min(1,cd[k]/(base*U.cd)):1),rd=!!skill&&(cost?fury>=cost:cd[k]<=0);
        b.style.setProperty('--c', v);
        if (rd && !b._r) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); ping(k) }
        b._r=rd;b.classList.toggle('rdy',rd);b.querySelector('small').textContent=!skill?'VACÍA':(rd?'LISTA':(cost?Math.floor(fury)+'%':cd[k].toFixed(1)))
      });
      const titanBtn=$('titanBtn');if(titanBtn){const unlocked=growthStacks>=3,ready=unlocked&&titan.cooldown<=0&&titan.active<=0;titanBtn.style.setProperty('--titan-c',titan.cooldown>0?Math.min(1,titan.cooldown/35):0);titanBtn.classList.toggle('unlocked',unlocked);titanBtn.classList.toggle('rdy',ready);titanBtn.classList.toggle('active',titan.active>0);titanBtn.querySelector('small').textContent=!unlocked?(growthStacks+'/3'):(titan.active>0?titan.active.toFixed(1)+'s':(ready?'LISTA':titan.cooldown.toFixed(1)+'s'));titanBtn.setAttribute('aria-label',!unlocked?'Titán Despierto bloqueado, etapa '+growthStacks+' de 3':(titan.active>0?'Titán Despierto activo':'Activar Titán Despierto, recarga '+titan.cooldown.toFixed(1)+' segundos'));}

      CH.forEach(el=>{const pair=el.dataset.pair;if(!pair)return;const keys=pair.split('');el.classList.toggle('on',keys.every(key=>!!skillForSlot(key))&&keys.every(key=>cd[key]<=0))});
    }
    function drawTitanPulse(now){
      if(titan.active<=0||!pl||!pl.P[0])return;
      const phase=Math.max(0,Math.min(1,1-titan.pulse/.28)),fade=(1-phase)*(.72+.28*Math.sin(now*.009)),radius=(30+phase*620)*sc,h=pl.P[0],count=lowEndDevice?6:14;
      if(fade<.025)return;
      ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=fade*.72;ctx.shadowColor='#ff4b32';ctx.shadowBlur=lowEndDevice?0:18;ctx.strokeStyle='rgba(255,111,63,.86)';ctx.lineWidth=(3.4-phase*1.6)*sc;ctx.beginPath();ctx.arc(h.x,h.y,radius,0,TAU);ctx.stroke();
      ctx.globalAlpha=fade*.34;ctx.strokeStyle='rgba(255,214,129,.9)';ctx.shadowColor='#ffc66b';ctx.shadowBlur=lowEndDevice?0:10;ctx.lineWidth=Math.max(1,1.3*sc);
      for(let i=0;i<count;i++){const a=now*.00018+i*TAU/count,inner=radius*(.94+.02*Math.sin(i+now*.003)),outer=radius*(1.015+.025*Math.sin(now*.006+i*1.7));ctx.beginPath();ctx.moveTo(h.x+Math.cos(a)*inner,h.y+Math.sin(a)*inner);ctx.lineTo(h.x+Math.cos(a)*outer,h.y+Math.sin(a)*outer);ctx.stroke()}
      ctx.restore()
    }
    function drawTitanOverlay(now){
      const fade=Math.min(1,titan.active/.72),pulse=.5+.5*Math.sin(now*.012),edge=Math.min(W,H)*.19;
      ctx.save();ctx.globalAlpha=fade;ctx.fillStyle='rgba(28,0,6,.16)';ctx.fillRect(0,0,W,H);
      const veil=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.18,W/2,H/2,Math.max(W,H)*.76);veil.addColorStop(0,'rgba(105,0,18,.035)');veil.addColorStop(.62,'rgba(95,0,13,.13)');veil.addColorStop(1,'rgba(18,0,5,.68)');ctx.fillStyle=veil;ctx.fillRect(0,0,W,H);
      ctx.globalCompositeOperation='lighter';ctx.strokeStyle='rgba(220,25,48,'+(.28+.2*pulse)+')';ctx.lineWidth=1.5;ctx.strokeRect(8,8,W-16,H-16);
      const corner=(x,y,sx,sy)=>{ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);ctx.strokeStyle='rgba(255,65,75,'+(.55+.25*pulse)+')';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,24+3*pulse,0,Math.PI*1.55);ctx.moveTo(0,-38);ctx.lineTo(0,-13);ctx.lineTo(8,-4);ctx.lineTo(27,-4);ctx.moveTo(-7,-22);ctx.lineTo(-18,-34);ctx.moveTo(7,-22);ctx.lineTo(19,-35);ctx.stroke();ctx.beginPath();ctx.moveTo(27,0);ctx.lineTo(42,12);ctx.lineTo(32,27);ctx.lineTo(48,43);ctx.stroke();ctx.restore()};
      corner(18,18,1,1);corner(W-18,18,-1,1);corner(18,H-18,1,-1);corner(W-18,H-18,-1,-1);
      ctx.strokeStyle='rgba(255,45,65,'+(.22+.2*pulse)+')';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(0,H*.22);ctx.lineTo(W*.045,H*.27);ctx.lineTo(W*.025,H*.34);ctx.moveTo(W,H*.31);ctx.lineTo(W*.955,H*.36);ctx.lineTo(W*.978,H*.42);ctx.moveTo(W*.08,H);ctx.lineTo(W*.12,H*.94);ctx.lineTo(W*.17,H*.97);ctx.moveTo(W*.91,H);ctx.lineTo(W*.87,H*.94);ctx.lineTo(W*.82,H*.97);ctx.stroke();
      ctx.globalCompositeOperation='source-over';ctx.textAlign='center';ctx.font='700 '+Math.max(10,Math.min(15,W*.025))+'px Cinzel,Georgia,serif';ctx.fillStyle='rgba(255,115,125,'+(.7+.2*pulse)+')';ctx.shadowColor='#ff102f';ctx.shadowBlur=lowEndDevice?3:12;ctx.fillText('ASCENSIÓN PRIMORDIAL',W/2,H-22);ctx.restore();
    }
    function activateTitan(){if(state!=='play'||!pl)return false;if(growthStacks<3){toast('TITÁN BLOQUEADO · COMPLETA LAS 3 ETAPAS');return false}if(titan.active>0){toast('TITÁN DESPIERTO · '+titan.active.toFixed(1)+'s');return false}if(titan.cooldown>0){toast('TITÁN EN RECARGA · '+titan.cooldown.toFixed(1)+'s');return false}titan.baseScale=pl.sc;pl.sc=Math.min(2.1,pl.sc*1.2);titan.active=9;titan.cooldown=35;titan.pulse=0;shake=Math.max(shake,16);wf=Math.max(wf,.85);inv=Math.max(inv,.55);fx('TITÁN DESPIERTO');banner('ASCENSIÓN PRIMORDIAL','Gravedad enemiga · Espinas titánicas · 9 segundos');SFX.titan();return true}
     const setP=e=>{const r=cv.getBoundingClientRect();ptr.x=(e.clientX-r.left)/cameraZoom+camX;ptr.y=(e.clientY-r.top)/cameraZoom+camY};
    const COBRA_PREY=['basic','spitter','mini'];
    function cobraPreyExists(){for(let i=0;i<en.length;i++){const e=en[i];if(!e.dead&&!e.boss&&COBRA_PREY.includes(e.k))return true}return false}
    function cancelCobra(msg){cobra.phase=6;cobra.t=8;cobra.target=null;cobra.failed=false;cobra.swallowed=false;if(msg)toast(msg)}
    function cobraPose(){
      const p=cobra.phase,t=cobra.t,now=performance.now(),cl=x=>Math.max(0,Math.min(1,x)),flick=(v,rate)=>Math.pow(Math.max(0,Math.sin(v*rate)),8);
      const o={ext:0,neck:0,open:0,hood:0,fang:0,tongue:0,swallow:0,bob:0,eye:0};
      if(p===1){
        const u=cl(1-t/.55),e=u*u*(3-2*u);
        o.ext=-.62*e;o.neck=1.15*e;o.hood=.28+.72*e;o.open=.04+.13*e;o.fang=.24*e;
        o.tongue=flick(now*.001,10)*(.45+.55*e);o.bob=Math.sin(u*Math.PI)*2.1;o.eye=.58*e;
      }else if(p===2){
        const u=cl(1-t/.5),strike=Math.sin(u*Math.PI),snap=Math.sin(u*Math.PI*2);
        o.ext=.18*strike;o.neck=.18*strike;o.hood=1;o.open=.3+strike*.95;o.fang=Math.min(1,strike*1.2);o.eye=.8*strike;
        o.tongue=flick(u,14);o.bob=snap*2.4;
      }else if(p===3){
        const u=cl(1-t/.48);
        const recoil=Math.exp(-u*5);
        o.ext=-.32*recoil;o.neck=.25*recoil;o.hood=.72-.22*u;o.open=cobra.swallowed?u*.9:(1-u)*.36;o.swallow=cobra.swallowed?u:0;o.bob=Math.sin(u*Math.PI*2)*1.1*recoil;
        o.tongue=cobra.swallowed?0:flick(now*.001,8)*.35;
      }else if(p===4){
        const breath=1+Math.sin(now*.0021)*.045;
        o.hood=.84*breath;o.open=.07;o.bob=Math.sin(now*.0032)*1.1;o.tongue=flick(now*.001,7)*.9;
      }else if(p===5){
        const u=cl(1-t/.48),chew=Math.abs(Math.sin(u*Math.PI*3));
        o.ext=.16+chew*.08;o.neck=.12;o.hood=.94;o.open=.18+chew*.48;o.swallow=u;o.bob=Math.sin(u*Math.PI*3)*1.4;o.fang=.4+chew*.45;
      }
      return o;
    }
    function chooseCobraTarget(e){if(growthStacks<3||cobra.phase!==4||!pl||!pl.P[0])return;setP(e);let target=null,best=Infinity,blocked=false,outOfRange=false;const head=pl.P[0];for(const enemy of en){if(enemy.dead||enemy.boss||!enemy.P?.[0])continue;let near=Infinity;for(let i=0;i<enemy.n;i+=2){const q=enemy.P[i];if(!q)continue;const d=Math.hypot(q.x-ptr.x,q.y-ptr.y);if(d<near)near=d}const hitRadius=Math.max(30*sc,enemy.R[0]*enemy.sc+18*sc);if(near>hitRadius)continue;if(!COBRA_PREY.includes(enemy.k)){blocked=true;continue}const range=Math.hypot(enemy.P[0].x-head.x,enemy.P[0].y-head.y);if(range>260*pl.sc+enemy.R[0]*enemy.sc){outOfRange=true;continue}if(near<best){best=near;target=enemy}}if(!target){cancelCobra(blocked?'OBJETIVO DEMASIADO FUERTE · COBRA EN REPOSO':outOfRange?'PRESA FUERA DE ALCANCE · ACÉRCATE':'MODO COBRA CANCELADO');return}cobra.target=target;cobra.angle=Math.atan2(target.P[0].y-head.y,target.P[0].x-head.x);cobra.phase=2;cobra.t=.5;cobra.hit=false;cobra.failed=false;cobra.swallowed=false;shake=Math.max(shake,4);SFX.roar()}
    if(!mobile)addEventListener('pointermove',setP);
    cv.addEventListener('pointerdown',e=>{setP(e);initAudio()});const je=$('joystick'),jk=$('joyknob');function ju(e){const r=je.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,m=Math.hypot(dx,dy)||1,k=Math.min(1,m/(r.width*.36));joy.dx=dx/m*k;joy.dy=dy/m*k;jk.style.left=(50+joy.dx*36)+'%';jk.style.top=(50+joy.dy*36)+'%'}je.addEventListener('pointerdown',e=>{e.preventDefault();joy.active=true;joy.id=e.pointerId;je.setPointerCapture(e.pointerId);ju(e);initAudio()});je.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.id)ju(e)});const jeEnd=e=>{if(e.pointerId===joy.id){joy.active=false;joy.dx=joy.dy=0;jk.style.left=jk.style.top='50%'}};je.addEventListener('pointerup',jeEnd);je.addEventListener('pointercancel',jeEnd);
    document.querySelectorAll('.k').forEach(b => {
      b.style.touchAction='none';
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if(e.button!==undefined&&e.button!==0)return; initAudio(); atk(b.dataset.k); });
      b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();b.blur()});
    });
    addEventListener('keydown', e => {
      if(e.target instanceof HTMLElement&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
      const moveKey=String(e.key||'').toLowerCase();
      if(['arrowup','arrowdown','arrowleft','arrowright'].includes(moveKey)){moveKeys.add(moveKey);if(!mobile)e.preventDefault()}
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      initAudio(); const k = String(e.key||'').toLowerCase();
      if (k === 'p' || k === 'escape') { if (!e.repeat) togglePause(); return }
      if(k==='g'&&!e.repeat){activateTitan();e.preventDefault();return}
      if (state === 'upg' && k.length === 1 && '1234567'.includes(k)) { pickUpg(+k - 1); return }
      if (k.length === 1 && 'asdf'.includes(k) && !e.repeat) { atk(k); e.preventDefault() }
      if ((k === 'enter' || k === ' ') && !e.repeat) { const hv=$('homeView'); if (state === 'title' && hv && hv.style.display !== 'none') startGame(); else if (state === 'over') restart() }
    });
    addEventListener('keyup',e=>{if(e.target instanceof HTMLElement&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;moveKeys.delete(String(e.key||'').toLowerCase())});addEventListener('blur',()=>moveKeys.clear());
    $('titanBtn').addEventListener('click',e=>{e.preventDefault();activateTitan()});$('re').addEventListener('click',restart);$('go').addEventListener('click',()=>startGame('survival'));$('homeContinue').addEventListener('click',()=>{const id=$('homeContinue').dataset.sessionId;if(id)continueSavedGame(id)});$('campaignGo').addEventListener('click',()=>showHomePage('campaignPage'));$('campaignGrid').addEventListener('click',e=>{const b=e.target.closest('button[data-campaign-level]');if(!b||b.disabled)return;const level=Number(b.dataset.campaignLevel);if(level>campaignUnlocked)return;startGame('campaign',level)});
    $('loadoutGrid').addEventListener('click',e=>{if(e.target.closest('#resetLoadout'))resetLoadout();const touchEquip=e.target.closest('[data-touch-equip]');if(touchEquip){equipSkill(Number(touchEquip.dataset.touchSlot),touchEquip.dataset.touchEquip);touchSkillSelection='';renderLoadout();return}const item=e.target.closest('[data-skill-drag]');if(item&&hasTouchInput()&&!e.target.closest('[data-remove-slot]')){touchSkillSelection=touchSkillSelection===item.dataset.skillDrag?'':item.dataset.skillDrag;renderLoadout();return}const remove=e.target.closest('[data-remove-slot]');if(remove)equipSkill(Number(remove.dataset.removeSlot),'')});
    $('loadoutGrid').addEventListener('dragstart',e=>{const item=e.target.closest('[data-skill-drag]');if(!item)return;e.dataTransfer.setData('text/plain',item.dataset.skillDrag);e.dataTransfer.effectAllowed='move';item.classList.add('is-dragging')});
    $('loadoutGrid').addEventListener('dragend',e=>{const item=e.target.closest('[data-skill-drag]');if(item)item.classList.remove('is-dragging');document.querySelectorAll('.loadout-slot.is-drag-over').forEach(slot=>slot.classList.remove('is-drag-over'))});
    $('loadoutGrid').addEventListener('dragover',e=>{const slot=e.target.closest('.loadout-slot');if(!slot)return;e.preventDefault();e.dataTransfer.dropEffect='move';slot.classList.add('is-drag-over')});
    $('loadoutGrid').addEventListener('dragleave',e=>{const slot=e.target.closest('.loadout-slot');if(slot&&!slot.contains(e.relatedTarget))slot.classList.remove('is-drag-over')});
    $('loadoutGrid').addEventListener('drop',e=>{const slot=e.target.closest('.loadout-slot');if(!slot)return;e.preventDefault();slot.classList.remove('is-drag-over');const id=e.dataTransfer.getData('text/plain');if(id)equipSkill(Number(slot.dataset.slot),id)});
    $('shopList').addEventListener('click',e=>{const b=e.target.closest('button[data-buy-skill]');if(b&&!b.disabled)buySkill(b.dataset.buySkill)});$('masteryList').addEventListener('click',e=>{const b=e.target.closest('button[data-upgrade-skill]');if(b&&!b.disabled)upgradeSkill(b.dataset.upgradeSkill)});
    $('shopSearch').addEventListener('input',e=>{shopSearchTerm=e.target.value.trim();renderShop()});$('shopTierFilter').addEventListener('change',e=>{shopTierFilter=e.target.value;renderShop()});
    function showHomePage(pageId){const allowed=['homeView','shopPage','skillsPage','campaignPage','profilePage','skinsPage','heroPage','survivalPage','wavesPage','settingsPage'];if(!allowed.includes(pageId)){toast('SECCIÓN NO DISPONIBLE');return false}const views=[$('homeView'),...document.querySelectorAll('#title > .section-page')];let found=false;for(const view of views){if(!view)continue;const active=view.id===pageId;view.classList.toggle('is-active',active);view.hidden=!active;view.setAttribute('aria-hidden',String(!active));if(active)found=true}if(!found){toast('NO SE ENCONTRÓ LA SECCIÓN');return false}const title=$('title');if(title)title.scrollTop=0;if(pageId==='shopPage')renderShop();if(pageId==='skillsPage')renderLoadout();if(pageId==='campaignPage')renderCampaign();if(pageId==='profilePage')renderProfile();if(pageId==='skinsPage')renderSkins();document.querySelectorAll('.top-nav [data-page]').forEach(b=>b.classList.toggle('is-active',b.dataset.page===pageId));return true}document.addEventListener('click',e=>{const b=e.target&&e.target.closest?e.target.closest('button'):null;if(!b)return;if(b.id==='startSurvivalMode'){e.preventDefault();e.stopImmediatePropagation();startGame('survival');return}if(b.id==='go'){e.preventDefault();e.stopImmediatePropagation();startGame('survival');return}if(b.id==='campaignGo'){e.preventDefault();e.stopImmediatePropagation();showHomePage('campaignPage');return}if(b.matches('[data-skin-preview]')){e.preventDefault();e.stopImmediatePropagation();openSkinPreview(b.dataset.skinPreview);return}if(b.matches('[data-close-skin-preview]')){e.preventDefault();e.stopImmediatePropagation();closeSkinPreview();return}if(b.matches('button[data-skin-action]')){e.preventDefault();e.stopImmediatePropagation();if(!b.disabled)chooseSkin(b.dataset.skinAction);return}if(b.matches('button[data-page]')){e.preventDefault();e.stopImmediatePropagation();showHomePage(b.dataset.page)}},true);document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button[data-page]');if(b){e.preventDefault();showHomePage(b.dataset.page)}});$('sessionList').addEventListener('click',e=>{const del=e.target.closest('button[data-delete-session]');if(del){const id=del.dataset.deleteSession;if(!id)return;const session=sessions.find(x=>x.id===id);if(!session)return;if(!confirm('¿Eliminar esta sesión y su progreso guardado?'))return;const previousSessions=sessions,previousActiveSessionId=activeSessionId;sessions=sessions.filter(x=>x.id!==id);if(activeSessionId===id)activeSessionId=null;if(!persist(false)){sessions=previousSessions;activeSessionId=previousActiveSessionId;refreshHome();toast('NO SE PUDO VERIFICAR · LA SESIÓN SE CONSERVÓ');return}try{const backup=JSON.parse(localStorage.getItem(SURVIVAL_BACKUP_KEY)||'null');if(backup&&backup.sessionId===id)localStorage.removeItem(SURVIVAL_BACKUP_KEY)}catch(backupError){console.warn('No se pudo limpiar el respaldo de la sesión eliminada',backupError)}refreshHome();toast('SESIÓN ELIMINADA');return}const b=e.target.closest('button[data-session-id]');if(b&&!b.disabled)continueSavedGame(b.dataset.sessionId)});$('rs').addEventListener('click',togglePause);$('pauseSaveExit').addEventListener('click',saveAndExitSurvival);$('overHome').addEventListener('click',goHome);$('pauseHome').addEventListener('click',goHome);
    $('pbtn').addEventListener('pointerdown', e => { e.preventDefault(); togglePause() });
    addEventListener('blur', () => { moveKeys.clear() });
    document.addEventListener('visibilitychange', () => { if (!hasTouchInput() && !mobile && document.hidden && state === 'play') togglePause() });
    window.addEventListener('pagehide',()=>{if(gameMode==='survival'&&['play','pause','upg'].includes(state))persist(true)});
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b) b.blur() });
    const KB = [...document.querySelectorAll('.k')], CH = [...document.querySelectorAll('#combos span')];
    KB.forEach(b => { b._n = b.lastElementChild.textContent; b._r = true });
    const th = {}; function once(k, ms, f) { const n = performance.now(); if (n - (th[k] || 0) > ms) { th[k] = n; f() } }
    function toast(t) { const e = $('toast'); e.textContent = t; e.style.opacity = 1; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.opacity = 0, 1100) }
    const UPG = [
      {id:'power',name:'☠ Núcleo devastador',desc:'Aumenta el daño de tus habilidades equipadas un 18% por elección.',apply:()=>{U.dA*=1.18;U.dS*=1.18;U.dD*=1.18}},
      {id:'area',name:'🌌 Dominio expansivo',desc:'Aumenta el radio de las habilidades de área un 16% por elección.',apply:()=>U.area=(U.area||1)*1.16},
      {id:'cool',name:'⏳ Flujo abisal',desc:'Reduce los enfriamientos un 9% por elección.',apply:()=>U.cd=Math.max(.48,U.cd*.91)},
      {id:'vital',name:'❤ Corazón colosal',desc:'+22 de vida máxima y recupera 35 al instante.',apply:()=>{maxHp+=22;hp=Math.min(maxHp,hp+35)}},
      {id:'growth',name:'🐍 Evolución titánica',desc:'Etapa I: placas y espinas. Etapa II: armadura reforzada. Etapa III: desbloquea Titán Despierto.',apply:()=>{const before=Math.min(3,growthStacks);growthStacks=Math.min(3,growthStacks+1);growPlayer(9,.12);if(before<3&&growthStacks===3){toast('ASCENSIÓN PRIMORDIAL · TITÁN DESPIERTO DESBLOQUEADO');banner('TITÁN DESPIERTO','Pulsa G o el nuevo botón para transformarte durante 9 segundos')}}},
      {id:'speed',name:'⚡ Instinto depredador',desc:'Aumenta la velocidad de movimiento un 9% por elección.',apply:()=>U.spd=Math.min(1.65,U.spd*1.09)},
      {id:'fury',name:'🔥 Furia acumulada',desc:'Generas un 18% más de furia al dañar enemigos.',apply:()=>U.fury=Math.min(2.4,U.fury*1.18)},
      {id:'dash',name:'⚡ Ruptura de cometa',desc:'Embestida: +24% de daño y +12% de alcance.',skill:'dash',apply:()=>{U.dA*=1.24;U.area=(U.area||1)*1.12}},
      {id:'breath',name:'🔥 Corona infernal',desc:'Aliento: +25% de daño y mayor alcance.',skill:'breath',apply:()=>{U.dS*=1.25;U.area=(U.area||1)*1.1}},
      {id:'shadows',name:'🕷 Legión de sombras',desc:'Sombras: +22% de daño y un tentáculo adicional.',skill:'shadows',apply:()=>{U.dD*=1.22;U.tn=Math.min(10,U.tn+1)}},
      {id:'nova',name:'✦ Supernova eterna',desc:'Nova: +25% de daño y expansión más rápida.',skill:'nova',apply:()=>{U.dA*=1.25;U.area=(U.area||1)*1.14}}
    ];
    SKILL_CATALOG.filter(skill=>!UPG.some(upgrade=>upgrade.skill===skill.id)).forEach(skill=>UPG.push({id:'mastery_'+skill.id,name:skill.icon+' Maestría: '+skill.name,desc:'Evoluciona esta habilidad: +12% de poder y recarga más rápida. Maestría máxima: 5.',skill:skill.id,apply:()=>{U.dA*=1.12;U.dS*=1.12;U.dD*=1.12;U.cd=Math.max(.5,U.cd*.97)}}));
    function showUpgrades(){state='upg';const head=$('upg').querySelector('h2');if(head)head.textContent='ELIGE TU EVOLUCIÓN · NIVEL '+lvl;persist(true);const equipped=skillLoadout.filter(Boolean);const tailored=UPG.filter(u=>!u.skill||(equipped.includes(u.skill)&&(Number(skillMasteries[u.skill])||0)<5));const pool=tailored.slice();for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}const choices=pool.slice(0,Math.min(6,pool.length));const skillChoices=pool.filter(u=>u.skill&&equipped.includes(u.skill)&&(Number(skillMasteries[u.skill])||0)<5);if(skillChoices.length&&!choices.some(u=>u.skill))choices[choices.length-1]=skillChoices[Math.floor(Math.random()*skillChoices.length)];const defensive=pool.find(u=>u.id==='vital');if(defensive&&hp<=maxHp*.4&&!choices.some(u=>u.id==='vital'))choices[choices.length-1]=defensive;const uniqueChoices=[...new Map(choices.map(u=>[u.id,u])).values()];for(const candidate of pool){if(uniqueChoices.length>=Math.min(6,pool.length))break;if(!uniqueChoices.some(u=>u.id===candidate.id))uniqueChoices.push(candidate)}upgCur=uniqueChoices.map(u=>UPG.indexOf(u));
      $('cards').innerHTML=upgCur.map((i,n)=>'<button type="button" data-n="'+n+'"><i>MEJORA '+String(n+1).padStart(2,'0')+'</i><b>'+UPG[i].name+'</b><span>'+UPG[i].desc+'</span></button>').join('');
      $('upg').style.display='flex';SFX.up();
    }
    function pickUpg(n){if(state!=='upg'||upgCur[n]===undefined)return;const chosen=UPG[upgCur[n]];chosen.apply();if(chosen.skill&&skillById(chosen.skill)){const before=Math.max(0,Math.min(5,Number(skillMasteries[chosen.skill])||0)),after=Math.min(5,before+1);skillMasteries[chosen.skill]=after;if(after>before){const skill=skillById(chosen.skill);if(after===3||after===5){toast(after===5?'✦ EVOLUCIÓN MÁXIMA · '+skill.name.toUpperCase():'✧ HABILIDAD EVOLUCIONADA · '+skill.name.toUpperCase());banner(after===5?'EVOLUCIÓN MÁXIMA':'NUEVA EVOLUCIÓN',skill.name+' · MAESTRÍA '+after+'/5')}else toast('MAESTRÍA '+after+'/5 · '+skill.name.toUpperCase())}}stats.upgrades++;$('cards').innerHTML='';$('upg').style.display='none';state='play';SFX.up();nextLevel();persist(true)}
    $('cards').addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickUpg(+b.dataset.n) });$('campaignNextBtn').addEventListener('click',()=>closeCampaignResult(false));$('campaignBackBtn').addEventListener('click',()=>closeCampaignResult(true));
    // ---- sonido (sintetizado, sin archivos): buses separados de música y efectos
    let AC = null, master, musicGain, sfxGain, nb, muted = false, beat = 0;
    function initAudio() {
      if (AC) { AC.state === 'suspended' && state !== 'pause' && AC.resume(); return }
      try {
        AC = new (window.AudioContext || window.webkitAudioContext)();
        master = AC.createGain(); master.gain.value = muted ? 0 : 1; master.connect(AC.destination);
        sfxGain = AC.createGain(); sfxGain.gain.value = (settings.sfxVolume / 100) * .8; sfxGain.connect(master);
        musicGain = AC.createGain(); musicGain.gain.value = muted ? 0 : (settings.musicVolume / 100) * .5; musicGain.connect(master);
        nb = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++)d[i] = Math.random() * 2 - 1;
        // Música: drone grave de fondo.
        const g = AC.createGain(); g.gain.value = .05; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
        [41, 41.7, 61.5].forEach((fr,i) => { const o = AC.createOscillator(); o.type = i?'triangle':'sine'; o.frequency.value = fr; o.connect(f); o.start() }); f.connect(g); g.connect(musicGain);
        // Música: pad armónico suave (cuerpo melódico).
        const pad = AC.createGain(); pad.gain.value = .03; const pf = AC.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 900;
        [130.8, 164.8, 196].forEach((fr, i) => { const o = AC.createOscillator(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = fr; o.detune.value = i * 3 - 3; const l = AC.createGain(); l.gain.value = .42; o.connect(l); l.connect(pf); o.start() }); pf.connect(pad); pad.connect(musicGain);
        // Música: pulso rítmico y bajo, en su propio bus.
        setInterval(() => {
          if (!AC || muted || state === 'over' || state === 'pause' || state === 'title') return; const bn = [55, 55, 65.4, 49][(beat >> 1) & 3]; tone(bn, bn * .96, .42, 'triangle', .035, 0, musicGain);
          if (beat % 2 === 0) tone(82, 38, .2, 'sine', .11, 0, musicGain); if (en.length && beat % 4 === 3) noise(.09, .025, 1800, 420, 'lowpass', 0, musicGain); beat++
        }, 400);
      } catch (e) { AC = null }
    }
    function tone(f0, f1, dur, type, vol, delay = 0, bus = null) {
      if (!AC) return; const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(bus || sfxGain); o.start(t); o.stop(t + dur + .02)
    }
    function noise(dur, vol, f0, f1, type = 'bandpass', delay = 0, bus = null) {
      if (!AC) return; const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = nb; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f); f.connect(g); g.connect(bus || sfxGain); s.start(t); s.stop(t + dur + .05)
    }
    const SFX = {
      dash: () => { noise(.24, .12, 2400, 260, 'bandpass'); tone(145, 42, .3, 'sine', .16); tone(520, 190, .12, 'triangle', .035) },
      fire: () => { noise(.14, .075, 1900, 420, 'bandpass'); tone(175, 78, .12, 'sine', .035) },
      tent: () => { tone(148, 48, .42, 'sine', .15); tone(296, 110, .3, 'triangle', .045, .025); noise(.34, .075, 1050, 150, 'lowpass') },
      nova: () => { tone(142, 24, 1.05, 'sine', .34); tone(320, 52, .78, 'triangle', .075, .035); noise(.96, .2, 1850, 65, 'lowpass') },
      hit: () => { tone(174, 58, .12, 'sine', .105); noise(.065, .065, 2100, 560, 'bandpass') },
      kill: () => { noise(.2, .085, 1250, 180, 'lowpass'); tone(112, 52, .24, 'sine', .11) },
      hurt: () => { tone(188, 62, .23, 'triangle', .17); tone(94, 40, .2, 'sine', .09, .015); noise(.12, .065, 720, 155, 'lowpass') },
      shoot: () => { tone(430, 125, .105, 'sine', .055); noise(.055, .03, 2700, 1000, 'highpass') },
      combo: () => { tone(130, 392, .48, 'sine', .16); tone(196, 587, .56, 'triangle', .075, .035); noise(.28, .065, 1500, 260, 'lowpass') },
      boom: () => { tone(88, 24, .62, 'sine', .3); tone(46, 22, .76, 'sine', .16, .025); noise(.5, .17, 860, 48, 'lowpass') },
      roar: () => { tone(72, 34, 1.05, 'sine', .21); tone(146, 58, .82, 'triangle', .065, .04); noise(.78, .11, 520, 68, 'lowpass') },
      eclipse: () => { tone(66, 22, 2.15, 'sine', .3); tone(132, 38, 1.8, 'triangle', .09, .045); noise(2, .15, 1750, 38, 'lowpass'); noise(1.25, .045, 360, 48, 'bandpass', .08) },
      titan: () => { tone(52, 20, 1.1, 'sine', .28); tone(104, 34, .82, 'triangle', .11, .03); noise(.72, .15, 1100, 45, 'lowpass'); noise(.3, .04, 850, 2100, 'bandpass', .12) },
      horn: () => { tone(82, 82, .58, 'sine', .1); tone(123, 123, .62, 'triangle', .055, .025); tone(164, 164, .5, 'sine', .03, .05) },
      up: () => { [392, 494, 587, 784].forEach((f, i) => tone(f, f * 1.015, .22, i%2?'sine':'triangle', .065, i * .07)) },
      over: () => { tone(174, 28, 1.55, 'sine', .24); tone(87, 24, 1.8, 'triangle', .09, .06); noise(1.25, .14, 640, 42, 'lowpass') }
    };
    function ping(k) { const f = { a: 523, s: 659, d: 440, f: 880 }[k]; tone(f, f * 1.5, .2, 'sine', .09) }
    const installButton=$('installApp');let installPrompt=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;installButton.style.display='inline-block'});installButton.addEventListener('click',async()=>{if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null}else toast('En el menú del navegador: “Añadir a pantalla de inicio” o “Instalar app”')});addEventListener('appinstalled',()=>{installButton.style.display='none';toast('APP INSTALADA')});if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./service-worker.js').catch(()=>{});const alreadyInstalled=matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;installButton.style.display=alreadyInstalled?'none':'inline-block';
    $('mute').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); applyAudioSettings(); renderSettings(); if (settings.sound) initAudio() });
    let settingsSaveTimer = 0; const scheduleSaveSettings = () => { clearTimeout(settingsSaveTimer); settingsSaveTimer = setTimeout(saveSettings, 300) };
    document.addEventListener('click',e=>{
      const seg=e.target.closest('[data-setting]');
      if(seg){settings[seg.dataset.setting]=seg.dataset.value;saveSettings();applySettings();renderSettings();return}
      const sw=e.target.closest('[data-toggle]');
      if(sw){const key=sw.dataset.toggle;settings[key]=!settings[key];saveSettings();applySettings();renderSettings();if(key==='sound'&&settings.sound)initAudio();return}
      if(e.target.closest('#resetSettings')){settings={...SETTINGS_DEFAULTS};saveSettings();applySettings();renderSettings();toast('AJUSTES RESTABLECIDOS')}
    });
    document.addEventListener('input',e=>{
      const r=e.target.closest('[data-range]');
      if(!r)return;
      const key=r.dataset.range;settings[key]=Number(r.value);
      if(key==='resolution'){const o=r.parentElement.querySelector('output');if(o)o.textContent=settings.resolution+'%';scheduleSaveSettings();return}
      applyAudioSettings();const o=r.parentElement.querySelector('output');if(o)o.textContent=String(settings[key]);scheduleSaveSettings()
    });
    document.addEventListener('change',e=>{const r=e.target.closest('[data-range="resolution"]');if(!r)return;clearTimeout(settingsSaveTimer);settingsSaveTimer=0;applySettings();saveSettings()});
    RM_MQ.addEventListener?.('change',()=>{RM=RM_MQ.matches||settings.reduceMotion});
    let prev = performance.now(), fpsFrames = 0, fpsLast = performance.now(), fpsEl = null, runtimeFaulted = false;
    const RUNTIME_REPORT_KEY='demon_snike_runtime_reports_v1',recentRuntimeActions=[];
    function rememberRuntimeAction(action){recentRuntimeActions.push({action:String(action).slice(0,80),at:new Date().toISOString()});if(recentRuntimeActions.length>12)recentRuntimeActions.shift()}
    function safeRuntimeText(value){return String(value||'').replace(/([?&](?:access_token|refresh_token|provider_token|code|token)=)[^&\s]+/gi,'$1[redacted]').replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer [redacted]').slice(0,1200)}
    function runtimeStack(error){return safeRuntimeText(error&&error.stack||'').replace(/\?.*?(?=:\d+(?::\d+)?(?:\s|$))/g,'? [redacted]')}
    function runtimeFingerprint(source,message,stack){let text=source+'|'+message+'|'+stack.split('\n').slice(0,3).join('|'),hash=2166136261;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(16).padStart(8,'0')}
    function runtimeContext(source,message,stack){const activeState=String(state||'unknown'),unsafe=source.indexOf('RENDER')>=0||activeState==='play'||activeState==='upg';return {id:'DS-'+runtimeFingerprint(source,message,stack),source,severity:unsafe?'CRITICAL':(activeState==='title'?'WARNING':'ERROR'),message,stack:stack||'No hay traza disponible',state:activeState,mode:String(gameMode||'unknown'),level:Number(lvl)||0,score:Number(score)||0,session:activeSessionId?'active':'none',action:recentRuntimeActions.length?recentRuntimeActions[recentRuntimeActions.length-1].action:'none',recentActions:recentRuntimeActions.slice(-6),screen:{width:Math.round(innerWidth||0),height:Math.round(innerHeight||0),online:navigator.onLine},path:location.pathname,at:new Date().toISOString(),unsafe}}
    document.addEventListener('click',event=>{const target=event.target.closest('button,[data-skill-id],[data-page]');if(target)rememberRuntimeAction(target.id||target.dataset.skillId||target.dataset.page||target.textContent.trim())});
    function saveRuntimeReport(report){try{const old=JSON.parse(localStorage.getItem(RUNTIME_REPORT_KEY)||'[]'),list=Array.isArray(old)?old.filter(isPlainRecord):[],same=list.find(item=>item.id===report.id);if(same){same.count=(same.count||1)+1;same.lastSeen=report.at}else list.unshift({...report,count:1});localStorage.setItem(RUNTIME_REPORT_KEY,JSON.stringify(list.slice(0,10)))}catch(storageError){console.warn('No se pudo guardar el diagnóstico local',storageError)}}
    function runtimeReportText(report){return ['DEMON-SNIKE · DIAGNÓSTICO DE RUNTIME','ID: '+report.id,'Severidad: '+report.severity,'Origen: '+report.source,'Mensaje: '+report.message,'Estado: '+report.state,'Modo: '+report.mode,'Nivel: '+report.level,'Puntuación: '+report.score,'Última acción: '+report.action,'Ruta: '+report.path,'Fecha: '+report.at,'Traza: '+report.stack].join('\n')}
    function showRuntimeError(error,source='JUEGO'){const message=safeRuntimeText(error&&error.message||error||'Error desconocido'),stack=runtimeStack(error),report=runtimeContext(source,message,stack);console.error('Demon-Snike '+source+' ['+report.id+']:',error);saveRuntimeReport(report);let panel=$('runtimeError');if(!panel){panel=document.createElement('div');panel.id='runtimeError';panel.innerHTML='<b>DIAGNÓSTICO DEL MOTOR</b><strong data-runtime-severity></strong><p data-runtime-message></p><small data-runtime-summary></small><pre data-runtime-details></pre><div class="runtime-actions"><button type="button" data-runtime-copy>COPIAR REPORTE</button><button type="button" data-runtime-download>DESCARGAR</button><button type="button" data-runtime-home>VOLVER AL MENÚ</button></div>';document.body.appendChild(panel);panel.querySelector('[data-runtime-home]').addEventListener('click',()=>{runtimeFaulted=false;panel.style.display='none';goHome();prev=performance.now();requestAnimationFrame(loop)});panel.querySelector('[data-runtime-copy]').addEventListener('click',async()=>{const text=panel.dataset.report||'';try{await navigator.clipboard.writeText(text);toast('REPORTE COPIADO')}catch(copyError){console.warn('No se pudo copiar el reporte',copyError);toast('NO SE PUDO COPIAR · USA DESCARGAR')}});panel.querySelector('[data-runtime-download]').addEventListener('click',()=>{const blob=new Blob([panel.dataset.report||''],{type:'text/plain'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='demon-snike-'+(panel.dataset.reportId||'runtime')+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),0)})}panel.dataset.report=runtimeReportText(report);panel.dataset.reportId=report.id;panel.querySelector('[data-runtime-severity]').textContent=report.severity+' · '+report.id;panel.querySelector('[data-runtime-message]').textContent=report.source+': '+report.message;panel.querySelector('[data-runtime-summary]').textContent=report.unsafe?'La partida se pausó para proteger tu progreso. Puedes exportar este diagnóstico.':'El juego sigue activo; el error se registró sin pausar la arena.';let stored=[];try{const parsed=JSON.parse(localStorage.getItem(RUNTIME_REPORT_KEY)||'[]');stored=Array.isArray(parsed)?parsed.filter(isPlainRecord):[]}catch(storageError){console.warn('No se pudo leer el contador del diagnóstico',storageError)}panel.querySelector('[data-runtime-details]').textContent='Estado: '+report.state+' · Modo: '+report.mode+' · Nivel: '+report.level+' · Repeticiones: '+(stored.find(item=>item.id===report.id)?.count||1)+'\nÚltima acción: '+report.action+'\nTraza: '+report.stack;panel.style.display='flex';if(report.unsafe){runtimeFaulted=true;state='pause'}}
    window.addEventListener('error',e=>showRuntimeError(e.error||e.message,'JAVASCRIPT'));window.addEventListener('unhandledrejection',e=>{e.preventDefault();showRuntimeError(e.reason,'PROMESA')});
    function loop(now) { if(runtimeFaulted)return; const dt = Math.max(0, Math.min(.05, (now - prev) / 1000)); prev = now; fpsFrames++; if (settings.fps && now - fpsLast >= 500) { if (!fpsEl) fpsEl = $('fpsMeter'); if (fpsEl) fpsEl.textContent = Math.round(fpsFrames * 1000 / (now - fpsLast)) + ' FPS'; fpsFrames = 0; fpsLast = now } else if (!settings.fps) { fpsFrames = 0; fpsLast = now } try { slow = Math.min(1, slow + dt * .7); step(dt * slow); draw(now) } catch(error) { showRuntimeError(error,'RENDER / ACTUALIZACIÓN') } if(!runtimeFaulted)requestAnimationFrame(loop) }
    // ── Pantalla de carga "Sistema" (se muestra antes de entrar a la arena) ──
    function runLoader(){
      const el=$('loader');if(!el||el.dataset.ready==='1')return;el.dataset.ready='1';
      const fill=$('loaderBarFill'),pct=$('loaderPct'),statusEl=$('loaderStatus'),logEl=$('loaderLog'),arc=$('loaderArc'),arcGlow=$('loaderArcGlow'),progress=$('loaderProgress'),circ=2*Math.PI*120;
      const steps=[['ENLAZANDO NÚCLEO DEMONÍACO',true],['CALIBRANDO SENSORES DE LA ARENA'],['DESPERTANDO INSTINTOS DE CAZA'],['INVOCANDO HORDAS Y GUARDIANES',true],['SINCRONIZANDO BESTIARIO Y HABILIDADES'],['ACCESO CONCEDIDO',true]];
      const dur=RM?1100:2500,t0=performance.now();let done=false,logged=-1;
      function finish(){
        if(done)return;done=true;fill.style.width='100%';pct.textContent='100';statusEl.textContent='ACCESO CONCEDIDO';if(arc)arc.style.strokeDashoffset='0';if(arcGlow)arcGlow.style.strokeDashoffset='0';if(progress)progress.setAttribute('aria-valuenow','100');
        setTimeout(()=>{el.classList.add('done');setTimeout(()=>el.remove(),700)},RM?140:360);
      }
      function tick(now){
        const k=Math.min(1,(now-t0)/dur),p=Math.round(k*100);
        fill.style.width=p+'%';pct.textContent=String(p);if(arc)arc.style.strokeDashoffset=String(circ*(1-p/100));if(arcGlow)arcGlow.style.strokeDashoffset=String(circ*(1-p/100));if(progress)progress.setAttribute('aria-valuenow',String(p));
        const idx=Math.min(steps.length-1,Math.floor(k*steps.length));
        if(idx!==logged){logged=idx;const step=steps[idx]||steps[0];statusEl.textContent=step[0]+'…';const row=document.createElement('span');row.innerHTML='&gt; '+step[0]+(step[1]?' <b>[OK]</b>':'');logEl.appendChild(row);while(logEl.children.length>4)logEl.removeChild(logEl.firstChild)}
        if(k<1)requestAnimationFrame(tick);else finish();
      }
      requestAnimationFrame(tick);
      el.addEventListener('click',()=>finish());
      addEventListener('keydown',()=>finish(),{once:true});
    }
    showHomePage('homeView');applySettings();makePlayer();refreshHome();runLoader();requestAnimationFrame(loop);
