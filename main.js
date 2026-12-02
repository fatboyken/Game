/* ============================================================
   main.js — 主循环、输入、波次、Boss、修炼、挑战、渲染 (修复版)
   ============================================================ */

const Game = {
  canvas: null, ctx: null,
  playerPos: { x:200, y:80 },
  keys: { up:false, down:false, left:false, right:false },
  lastTime: 0,
  waveActive: false,
  waveTimer: 0,
  meditating: false,
  meditateTimer: 0,
  meditateSkills: [],
  challenge: null,
  scene: 'normal',

  init(){
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());

    Player.init();
    UI.updateHUD();

    // 绑定底部按钮
    document.getElementById('btn-bag').onclick = () => UI.openBag();
    document.getElementById('btn-char').onclick = () => UI.openCharPanel();
    document.querySelectorAll('[data-close]').forEach(el => {
      el.onclick = () => UI.closeModal(el.dataset.close);
    });

    // 处理画布触控（NPC点击 + 虚拟十字键）
    this.canvas.addEventListener('pointerdown', (e) => this.handlePointer(e, true));
    this.canvas.addEventListener('pointermove', (e) => {
       if (this.touchingDpad) this.handlePointer(e, true);
    });
    this.canvas.addEventListener('pointerup', () => {
       this.keys.up = this.keys.down = this.keys.left = this.keys.right = false;
       this.touchingDpad = false;
    });
    this.canvas.addEventListener('pointercancel', () => {
       this.keys.up = this.keys.down = this.keys.left = this.keys.right = false;
       this.touchingDpad = false;
    });

    GameMap.enterHunt();
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  },

  resize(){
    this.canvas.width = GAME_DATA.CANVAS_W;
    this.canvas.height = GAME_DATA.CANVAS_H;
    const r = GAME_DATA.CANVAS_W / GAME_DATA.CANVAS_H;
    const winR = window.innerWidth / window.innerHeight;
    let w, h;
    if(winR > r){ h = window.innerHeight; w = h * r; }
    else { w = window.innerWidth; h = w / r; }
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
  },

  // 画布触控逻辑
  handlePointer(e, isDown) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = GAME_DATA.CANVAS_W / rect.width;
    const sy = GAME_DATA.CANVAS_H / rect.height;
    const px = (e.clientX - rect.left) * sx;
    const py = (e.clientY - rect.top) * sy;

    // 1. 检测十字键 (中心 200, 580，半径 45)
    const cx = 200, cy = 580, r = 45;
    if (Math.hypot(px - cx, py - cy) < 70) {
      this.touchingDpad = true;
      // 重置
      this.keys.up = this.keys.down = this.keys.left = this.keys.right = false;
      if (py < cy - 10) this.keys.up = true;
      if (py > cy + 10) this.keys.down = true;
      if (px < cx - 10) this.keys.left = true;
      if (px > cx + 10) this.keys.right = true;
      return;
    }

    // 2. 检测 NPC (如果是在门派区)
    if (isDown && GameMap.currentZone === 'sect') {
      for(const npc of GAME_DATA.SECT_NPCS){
        if(Math.hypot(px - npc.x, py - npc.y) < 40){
          UI.openSectNPC(npc.action);
          return;
        }
      }
    }
  },

  spawnWave(){
    const d = Player.data;
    const wave = d.waveCount + 1;
    d.waveCount = wave;
    const isEliteWave = wave % GAME_DATA.WAVE.eliteEvery === 0;
    const map = GAME_DATA.MAPS[GameMap.currentScene];
    const zone = map.enemyZone;
    const count = isEliteWave
      ? GAME_DATA.WAVE.eliteEscortMin + Math.floor(Math.random()*(GAME_DATA.WAVE.eliteEscortMax-GAME_DATA.WAVE.eliteEscortMin+1))
      : GAME_DATA.WAVE.min + Math.floor(Math.random()*(GAME_DATA.WAVE.max-GAME_DATA.WAVE.min+1));

    for(let i=0;i<count;i++){
      const x = zone.x + Math.random()*zone.w;
      const y = zone.y + Math.random()*zone.h;
      Combat.spawnEnemy(x, y, false);
    }
    if(isEliteWave){
      Combat.spawnEnemy(zone.x + zone.w/2, zone.y + zone.h/2, true);
      UI.showToast('第'+wave+'波 · 精英出现！');
    } else {
      UI.showToast('第'+wave+'波');
    }
    this.waveActive = true;
  },

  checkWaveClear(){
    if(!this.waveActive) return;
    const anyAlive = Combat.enemies.some(e => e.alive);
    if(!anyAlive){
      this.waveActive = false;
      Combat.onWaveClear();
      this.waveTimer = GAME_DATA.WAVE.nextDelay;
      UI.updateHUD();
    }
  },

  onPlayerDeath(){
    UI.showToast('你被打倒，传回门派区');
    setTimeout(() => {
      GameMap.enterSect();
      this.playerPos = { x:200, y:400 }; // 修正门派区出生点，避免卡在上面
      UI.updateHUD();
    }, 600);
  },

  save(){ Player.save(); },

  startMeditation(skills){
    if(GameMap.currentZone !== 'sect'){ UI.showToast('要喺门派区'); return; }
    this.meditating = true;
    this.meditateTimer = 60;
    this.meditateSkills = skills.slice();
    UI.showToast('修炼开始（1分钟）');
  },

  stopMeditation(){
    this.meditating = false;
    this.meditateTimer = 0;
    this.meditateSkills = [];
    Player.save();
  },

  updateMeditation(dt){
    if(!this.meditating) return;
    this.meditateTimer -= dt;
    const d = Player.data;
    d.hp = Math.min(d.maxHp, d.hp + d.maxHp/60*dt);
    this.meditateSkills.forEach(n => Player.addProf(n, 1*dt));
    if(this.keys.up||this.keys.down||this.keys.left||this.keys.right){
      UI.showToast('修炼中断');
      this.stopMeditation();
    }
    if(this.meditateTimer <= 0){
      UI.showToast('修炼完成');
      this.stopMeditation();
    }
    UI.updateHUD();
  },

  startMasterChallenge(lv){
    const sect = Player.getSect();
    this.startChallenge({
      type:'master', lv,
      hp: GAME_DATA.MONSTER_GROWTH.hp[4] * GAME_DATA.ELITE.hpMul * GAME_DATA.BOSS.mul * (1 + lv*0.15),
      atk: GAME_DATA.MONSTER_GROWTH.atk[4] * GAME_DATA.ELITE.atkMul * GAME_DATA.BOSS.mul * (1 + lv*0.12),
      name: sect.name + ' 大师兄（第'+lv+'级）'
    });
  },

  startZhenChallenge(sectId){
    const sect = GAME_DATA.SECTS.find(s => s.id === sectId);
    this.startChallenge({
      type:'zhen', sectId,
      hp: GAME_DATA.MONSTER_GROWTH.hp[4] * GAME_DATA.ELITE.hpMul * GAME_DATA.BOSS.mul * 2.0,
      atk: GAME_DATA.MONSTER_GROWTH.atk[4] * GAME_DATA.ELITE.atkMul * GAME_DATA.BOSS.mul * 1.5,
      name: sect.name + ' 镇派高手'
    });
  },

  startChallenge(cfg){
    this.scene = 'challenge';
    this.challenge = cfg;
    Combat.reset();
    this.playerPos = { x:200, y:600 };
    Combat.spawnBoss(200, 150, 0);
    Combat.boss.hp = Combat.boss.maxHp = Math.round(cfg.hp);
    Combat.boss.atk = Math.round(cfg.atk);
    Combat.boss.name = cfg.name;
    Combat.boss.passive = false;
    Combat.boss.aggro = true;
    Combat.boss.isChallenge = true;
    UI.updateHUD();
  },

  startHuashan(){
    this.scene = 'challenge';
    this.challenge = { type:'huashan' };
    Combat.reset();
    this.playerPos = { x:200, y:600 };
    const lv = Player.data.huashanLevel || 0;
    let mul = 1;
    GAME_DATA.HUASHAN_LEVEL_GROWTH.forEach(g => { if(lv < g.maxLv) mul *= Math.pow(1+g.mul, lv); });
    const baseHp = GAME_DATA.MONSTER_GROWTH.hp[4] * GAME_DATA.ELITE.hpMul * GAME_DATA.BOSS.mul * GAME_DATA.FIVE_PEAKS_BASE_MUL * mul;
    const baseAtk = GAME_DATA.MONSTER_GROWTH.atk[4] * GAME_DATA.ELITE.atkMul * GAME_DATA.BOSS.mul * GAME_DATA.FIVE_PEAKS_BASE_MUL * mul;
    this.huashanNPCs = GAME_DATA.FIVE_PEAKS.map((p, i) => ({
      x: 60 + i*70, y: 150,
      hp: Math.round(baseHp), maxHp: Math.round(baseHp),
      atk: Math.round(baseAtk), alive: true,
      name: p.name, skill: p.skill, color: p.color,
      target: null, cd: 0, lockedPlayer: 0
    }));
    UI.updateHUD();
  },

  loop(now){
    const dt = Math.min((now - this.lastTime)/1000, 0.05);
    this.lastTime = now;
    this.update(dt);
    this.render();
    requestAnimationFrame((t) => this.loop(t));
  },

  update(dt){
    if(GameMap.teleportCooldown > 0) GameMap.teleportCooldown -= dt;

    if(this.scene === 'challenge'){ this.updateChallenge(dt); return; }

    this.updateMeditation(dt);
    if(this.meditating){ Combat.updateFloats(dt); return; }

    const speed = Player.getMoveSpeed();
    let dx = 0, dy = 0;
    if(this.keys.up) dy -= 1;
    if(this.keys.down) dy += 1;
    if(this.keys.left) dx -= 1;
    if(this.keys.right) dx += 1;
    if(dx || dy){
      const len = Math.hypot(dx, dy);
      GameMap.movePlayer(dx/len, dy/len, speed, dt);
    }

    if(GameMap.currentZone === 'hunt'){
      Combat.updatePlayerAttack(dt, this.playerPos.x, this.playerPos.y, (px,py,range) => {
        let best = null, bd = range;
        for(const e of Combat.enemies){
          if(!e.alive) continue;
          const d = Math.hypot(e.x-px, e.y-py);
          if(d < bd){ bd = d; best = e; }
        }
        if(Combat.boss && Combat.boss.alive){
          const d = Math.hypot(Combat.boss.x-px, Combat.boss.y-py);
          if(d < bd){ bd = d; best = Combat.boss; }
        }
        return best;
      });
      Combat.updateEnemyAttack(dt, this.playerPos.x, this.playerPos.y);
      Combat.updateOutOfCombatHeal(dt);
      this.checkWaveClear();
      if(!this.waveActive){
        this.waveTimer -= dt;
        if(this.waveTimer <= 0) this.spawnWave();
      }
      GameMap.checkTeleport();
    } else {
      GameMap.checkNPC();
      GameMap.checkTeleport();
    }

    Combat.updateFloats(dt);
    UI.updateHUD();
  },

    OnEnemyKilled(enemy){
    const d = Player.data;
    d.money += enemy.isElite ? 25 : 4;
    d.killCount++;
    Combat.healPlayer(0.01);

    // 💡 修正：將學點邏輯放在這裡，正確存入 Player.data 中
    let learnPointReward = 2;
    if (enemy.isBoss) {
        learnPointReward = 20;
    } else if (enemy.isElite) {
        learnPointReward = 6;
    }
    d.learnPoints = (d.learnPoints || 0) + learnPointReward;

    const drops = Player.rollDrop(enemy.isElite, undefined);
    drops.forEach(dr => {
      const r = Player.addItem(dr.name, dr.count);
      if(r.ok) UI.showToast('获得 '+dr.name);
      else UI.showToast('背包满，掉落留喺地上');
    });
    
    UI.updateHUD();
  },
arnPointReward;
      
    });
    UI.updateHUD();
  },

  onBossKilled(){
    const d = Player.data;
    d.money += 100;
    d.bossStreak = Math.min(5, d.bossStreak + 1);
    Combat.onBossKill();
    const drops = Player.rollDrop(false, d.bossStreak);
    drops.forEach(dr => {
      const r = Player.addItem(dr.name, dr.count);
      if(r.ok) UI.showToast('Boss 掉落 '+dr.name);
    });
    UI.updateHUD();
  },

  updateChallenge(dt){
    const c = this.challenge;
    if(!c) return;
    Combat.updatePlayerAttack(dt, this.playerPos.x, this.playerPos.y, (px,py,range) => {
      if(c.type === 'huashan'){
        let best=null, bd=range;
        for(const n of this.huashanNPCs){
          if(!n.alive) continue;
          const d = Math.hypot(n.x-px, n.y-py);
          if(d < bd){ bd=d; best=n; }
        }
        return best;
      }
      if(Combat.boss && Combat.boss.alive){
        const d = Math.hypot(Combat.boss.x-px, Combat.boss.y-py);
        if(d < range) return Combat.boss;
      }
      return null;
    });
    if(Combat.boss && Combat.boss.alive && Combat.boss.aggro){
      const b = Combat.boss;
      b.cd = Math.max(0, b.cd - dt);
      const dist = Math.hypot(b.x-this.playerPos.x, b.y-this.playerPos.y);
      if(dist > 80){
        const dx = this.playerPos.x-b.x, dy = this.playerPos.y-b.y;
        b.x += dx/dist*b.speed*dt; b.y += dy/dist*b.speed*dt;
      } else if(b.cd <= 0){
        b.cd = 1.5;
        Combat.enemyHitPlayer(b, this.playerPos.x, this.playerPos.y);
      }
      if(b.hp <= 0){
        b.alive = false;
        this.onChallengeWin();
      }
    }
    if(c.type === 'huashan' && this.huashanNPCs){
      this.huashanNPCs.forEach(n => {
        if(!n.alive) return;
        n.cd = Math.max(0, n.cd - dt);
        const distP = Math.hypot(n.x-this.playerPos.x, n.y-this.playerPos.y);
        if(distP < 90 && n.cd <= 0){
          n.cd = 1.7;
          Combat.enemyHitPlayer({x:n.x,y:n.y,atk:n.atk,skill:n.skill,size:1.2}, this.playerPos.x, this.playerPos.y);
        }
      });
      if(this.huashanNPCs.every(n => !n.alive)) this.onChallengeWin();
    }
    Combat.updateFloats(dt);
    UI.updateHUD();
  },

  onChallengeWin(){
    const c = this.challenge;
    const d = Player.data;
    if(c.type === 'master'){
      d.masterLevel[d.sect] = Math.max(d.masterLevel[d.sect]||0, c.lv);
      const r = GAME_DATA.MASTER_REWARD[c.lv-1];
      Player.addXp(r.xp); d.money += r.money;
      Player.addItem(r.book, r.count);
      Player.addTitle(GAME_DATA.MASTER_TITLES[c.lv-1]);
      if(c.lv === 5 && !d.masterLevel.fiveDone){ d.masterLevel.fiveDone = true; }
    } else if(c.type === 'zhen'){
      if(!d.zhenTitles.includes(c.sectId)) d.zhenTitles.push(c.sectId);
      Player.addTitle(GAME_DATA.ZHEN_TITLES[c.sectId]);
      Player.addXp(20000); d.money += 3000;
      Player.addItem('宝典', 3);
    } else if(c.type === 'huashan'){
      if(!d.huashanFirstClear){
        d.huashanFirstClear = true;
        Player.addTitle(GAME_DATA.HUASHAN_REWARD.title);
        Player.addItem('属性丹', GAME_DATA.HUASHAN_REWARD.pills);
        Player.addItem('宝典', GAME_DATA.HUASHAN_REWARD.books);
        d.money += GAME_DATA.HUASHAN_REWARD.money;
      } else {
        Player.addItem('属性丹', GAME_DATA.HUASHAN_REWARD_REPEAT.pills);
        Player.addItem('宝典', GAME_DATA.HUASHAN_REWARD_REPEAT.books);
        d.money += GAME_DATA.HUASHAN_REWARD_REPEAT.money;
      }
      d.huashanLevel++;
    }
    if(!d.wulin && d.zhenTitles.length >= 4 && (d.masterLevel[d.sect]||0) >= 5){
      d.wulin = true;
      Player.addTitle('武林至尊');
      Player.addXp(GAME_DATA.WULIN_REWARD.xp);
      Player.addItem('属性丹', GAME_DATA.WULIN_REWARD.pills);
    }
    Player.save();
    UI.showToast('挑战成功！');
    this.scene = 'normal';
    this.challenge = null;
    GameMap.enterSect();
    this.playerPos = { x:200, y:400 };
  },

  render(){
    const ctx = this.ctx;
    if(this.scene === 'challenge'){
      this.renderChallenge(ctx);
      this.drawDPad(ctx);
      return;
    }
    GameMap.draw(ctx);
    if(this.meditating){
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0,0,GAME_DATA.CANVAS_W,GAME_DATA.CANVAS_H);
      ctx.fillStyle = '#ffd54f';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('修炼中…… '+Math.ceil(this.meditateTimer)+'秒', 200, 360);
      this.meditateSkills.forEach((n,i) => {
        ctx.fillStyle = '#e0e0e0';
        ctx.font = '14px sans-serif';
        ctx.fillText(n, 200, 400 + i*22);
      });
    }
    
    // 画玩家 (比例缩小到 0.8)
    this.drawPlayer(ctx, this.playerPos.x, this.playerPos.y);
    
    if(GameMap.currentZone === 'hunt'){
      this.drawEnemies(ctx);
      this.drawBoss(ctx);
    }
    this.drawFloats(ctx);
    
    // 画十字键（Canvas级别）
    this.drawDPad(ctx);
  },

  // 新增：Canvas 画十字键
  drawDPad(ctx) {
    if (this.meditating) return; // 修炼时不显示
    const cx = 200, cy = 580, size = 40, gap = 4;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    // 上
    ctx.fillRect(cx - size/2, cy - size*1.5 - gap, size, size);
    // 下
    ctx.fillRect(cx - size/2, cy + size*0.5 + gap, size, size);
    // 左
    ctx.fillRect(cx - size*1.5 - gap, cy - size/2, size, size);
    // 右
    ctx.fillRect(cx + size*0.5 + gap, cy - size/2, size, size);
    
    // 中央小圆
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fill();
  },

  drawPlayer(ctx, x, y){
    const atk = Combat.playerAtkAnim > 0 ? Math.sin((0.3-Combat.playerAtkAnim)/0.3*Math.PI) : 0;
    // 比例 1.0 改成 0.8
    drawStickFront(ctx, x, y, 0.8, '#4fc3f7', performance.now()/1000, atk);
    
    const d = Player.data;
    drawBar(ctx, x-30, y+10, 60, 6, d.hp/d.maxHp, '#e53935');
    ctx.fillStyle = '#ffd54f';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(d.hp)+'/'+d.maxHp, x, y+28);
    if(d.currentTitle){
      ctx.fillStyle = '#ce93d8';
      ctx.font = '10px sans-serif';
      ctx.fillText(d.currentTitle, x, y-70);
    }
  },

  drawEnemies(ctx){
    for(const e of Combat.enemies){
      if(!e.alive) continue;
      // 小怪比例 0.9 改成 0.6，精英 1.2 改成 0.8
      const s = e.isElite ? 0.8 : 0.6;
      drawStickFront(ctx, e.x, e.y, s, e.isElite?'#ce93d8':'#ff9800', performance.now()/1000 + e.bob, 0);
      drawBar(ctx, e.x-20, e.y-70*s, 40, 5, e.hp/e.maxHp, '#4caf50');
      ctx.fillStyle = e.isElite?'#ce93d8':'#ff9800';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(e.name, e.x, e.y+16);
    }
  },

  drawBoss(ctx){
    const b = Combat.boss;
    if(!b || !b.alive) return;
    // Boss 比例 1.5 改成 1.1
    drawStickFront(ctx, b.x, b.y, 1.1, b.passive?'#ff1744':'#d50000', performance.now()/1000, 0);
    drawBar(ctx, b.x-35, b.y-70*1.1, 70, 6, b.hp/b.maxHp, '#ff1744');
    ctx.fillStyle = '#ff1744';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.name, b.x, b.y+18);
  },

  drawFloats(ctx){
    for(const f of Combat.floats){
      ctx.globalAlpha = Math.min(1, f.life/0.5);
      ctx.fillStyle = f.color;
      ctx.font = 'bold '+f.size+'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
  },

  renderChallenge(ctx){
    ctx.fillStyle = '#2a1a1a';
    ctx.fillRect(0,0,GAME_DATA.CANVAS_W,GAME_DATA.CANVAS_H);
    
    // 网格调暗
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    for(let x=0;x<=GAME_DATA.CANVAS_W;x+=80){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,GAME_DATA.CANVAS_H);ctx.stroke();}
    for(let y=0;y<=GAME_DATA.CANVAS_H;y+=80){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(GAME_DATA.CANVAS_W,y);ctx.stroke();}

    const c = this.challenge;
    if(c.type === 'huashan' && this.huashanNPCs){
      this.huashanNPCs.forEach(n => {
        if(!n.alive) return;
        drawStickFront(ctx, n.x, n.y, 0.9, n.color, performance.now()/1000, 0);
        drawBar(ctx, n.x-20, n.y-70*0.9, 40, 5, n.hp/n.maxHp, '#ffd54f');
        ctx.fillStyle = n.color; ctx.font = '10px sans-serif'; ctx.textAlign='center';
        ctx.fillText(n.name, n.x, n.y+16);
      });
    } else if(Combat.boss && Combat.boss.alive){
      this.drawBoss(ctx);
    }
    this.drawPlayer(ctx, this.playerPos.x, this.playerPos.y);
    this.drawFloats(ctx);
  }
};

// ===== 火柴人绘制（加美化细节） =====
function drawStickFront(ctx, x, y, s, color, t, atk){
  const headR = 13*s, headY = y - 78*s;
  const bodyTop = y - 65*s, bodyBot = y - 28*s;
  const legSwing = Math.sin(t*8)*8*s;
  const armSwing = Math.sin(t*8+Math.PI)*6*s;

  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y+2, 22*s, 6*s, 0, 0, Math.PI*2); ctx.fill();

  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = 5*s; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // 头巾
  ctx.beginPath(); ctx.moveTo(x-headR, headY-2*s); ctx.lineTo(x+headR, headY-6*s); ctx.stroke();
  // 头
  ctx.beginPath(); ctx.arc(x, headY, headR, 0, Math.PI*2); ctx.stroke();
  // 肩甲 (简化成小三角)
  ctx.beginPath(); ctx.moveTo(x-9*s, bodyTop+2*s); ctx.lineTo(x-14*s, bodyTop+8*s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x+9*s, bodyTop+2*s); ctx.lineTo(x+14*s, bodyTop+8*s); ctx.stroke();
  // 身
  ctx.beginPath(); ctx.moveTo(x, bodyTop); ctx.lineTo(x, bodyBot); ctx.stroke();

  // 手
  if(atk > 0){
    const reach = 50*s*Math.sin(atk*Math.PI);
    ctx.beginPath(); ctx.moveTo(x, bodyTop+8*s); ctx.lineTo(x+10*s, bodyTop+8*s+reach); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, bodyTop+8*s); ctx.lineTo(x-16*s, bodyTop+26*s); ctx.stroke();
    // 拳风
    ctx.beginPath(); ctx.arc(x+10*s, bodyTop+8*s+reach, 3*s, 0, Math.PI*2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(x, bodyTop+8*s); ctx.lineTo(x+12*s+armSwing, bodyTop+28*s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, bodyTop+8*s); ctx.lineTo(x-12*s-armSwing, bodyTop+28*s); ctx.stroke();
  }
  // 脚
  ctx.beginPath(); ctx.moveTo(x, bodyBot); ctx.lineTo(x-9*s+legSwing, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, bodyBot); ctx.lineTo(x+9*s-legSwing, y); ctx.stroke();
}

function drawBar(ctx, x, y, w, h, ratio, color){
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x,y,w,h);
  ctx.fillStyle = color; ctx.fillRect(x,y,w*Math.max(0,Math.min(1,ratio)),h);
}

window.addEventListener('load', () => Game.init());
window.Game = Game;
