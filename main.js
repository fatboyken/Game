/* ============================================================
   main.js — 主循环、浮动摇杆、波次、Boss 重生、华山混战、渲染
   （修订版：浮动摇杆 / 击杀死怪掉学点 / Boss 死后重生疯狗 /
     华山论剑真混战 AI / 标题与暂停）
   ============================================================ */

const Game = {
  canvas: null, ctx: null,
  playerPos: { x:200, y:640 },
  keys: { up:false, down:false, left:false, right:false },
  joy: { active:false, id:null, ax:0, ay:0, vx:0, vy:0 },
  lastTime: 0,
  waveActive: false,
  waveTimer: 0,
  meditating: false,
  meditateTimer: 0,
  meditateSkills: [],
  challenge: null,
  scene: 'normal',       // normal / challenge
  titleShown: true,
  paused: false,
  _bossHandled: false,

  init(){
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());

    Player.init();
    UI.updateHUD();
    UI.bindButtons();

    // 标题画面
    const title = document.getElementById('title-screen');
    document.getElementById('btn-start').onclick = () => {
      title.classList.remove('show');
      this.titleShown = false;
      if(window.SFX){ SFX.ensure(); SFX.play('unlock'); }
      if(GameMap.currentZone === 'hunt' && !this.waveActive && Combat.enemies.length === 0){
        GameMap.enterHunt();
      }
    };
    title.classList.add('show');

    // 页面隐藏自动暂停
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
    });

    // 画布触控：浮动摇杆 + NPC 点按
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.canvas.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.canvas.addEventListener('pointercancel', (e) => this.onPointerUp(e));

    // 键盘（桌面调试）
    window.addEventListener('keydown', (e) => this.setKey(e.key, true));
    window.addEventListener('keyup', (e) => this.setKey(e.key, false));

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

  // ===== 输入：浮动摇杆 =====
  canvasPos(e){
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (GAME_DATA.CANVAS_W / rect.width),
      y: (e.clientY - rect.top) * (GAME_DATA.CANVAS_H / rect.height)
    };
  },

  onPointerDown(e){
    if(this.titleShown) return;
    const p = this.canvasPos(e);

    // NPC 点按（门派区）
    if(GameMap.currentZone === 'sect' && this.scene === 'normal'){
      for(const npc of GAME_DATA.SECT_NPCS){
        if(Math.hypot(p.x - npc.x, p.y - npc.y) < 40){
          if(window.SFX) SFX.play('ui');
          UI.openSectNPC(npc.action);
          return;
        }
      }
    }
    // 其他位置 → 摇杆
    this.joy.active = true;
    this.joy.id = e.pointerId;
    this.joy.ax = p.x; this.joy.ay = p.y;
    this.joy.vx = 0; this.joy.vy = 0;
    if(this.meditating){ UI.showToast('修炼中断'); this.stopMeditation(); }
  },

  onPointerMove(e){
    if(!this.joy.active || e.pointerId !== this.joy.id) return;
    const p = this.canvasPos(e);
    let dx = p.x - this.joy.ax, dy = p.y - this.joy.ay;
    const len = Math.hypot(dx, dy);
    const max = 46;
    if(len > max){ dx = dx/len*max; dy = dy/len*max; }
    this.joy.vx = dx / max;
    this.joy.vy = dy / max;
  },

  onPointerUp(e){
    if(e.pointerId !== this.joy.id) return;
    this.joy.active = false;
    this.joy.vx = 0; this.joy.vy = 0;
  },

  setKey(k, down){
    const map = { w:'up', W:'up', ArrowUp:'up', s:'down', S:'down', ArrowDown:'down',
                  a:'left', A:'left', ArrowLeft:'left', d:'right', D:'right', ArrowRight:'right' };
    if(map[k]) this.keys[map[k]] = down;
  },

  inputVector(){
    let dx = 0, dy = 0;
    if(this.joy.active){
      const m = Math.hypot(this.joy.vx, this.joy.vy);
      if(m > 0.18){ dx = this.joy.vx; dy = this.joy.vy; }
    } else {
      if(this.keys.up) dy -= 1;
      if(this.keys.down) dy += 1;
      if(this.keys.left) dx -= 1;
      if(this.keys.right) dx += 1;
      const len = Math.hypot(dx, dy);
      if(len > 0){ dx /= len; dy /= len; }
    }
    return { dx, dy };
  },

  // ===== 波次 =====
  spawnWave(){
    const d = Player.data;
    const wave = d.waveCount + 1;
    d.waveCount = wave;
    const isEliteWave = wave % GAME_DATA.WAVE.eliteEvery === 0;
    const map = GAME_DATA.MAPS[GameMap.currentScene];
    const zone = map.enemyZone;
    let count;
    if(wave <= GAME_DATA.WAVE.earlyWaves){
      count = GAME_DATA.WAVE.earlyMin + Math.floor(Math.random()*(GAME_DATA.WAVE.earlyMax-GAME_DATA.WAVE.earlyMin+1));
    } else {
      count = GAME_DATA.WAVE.min + Math.floor(Math.random()*(GAME_DATA.WAVE.max-GAME_DATA.WAVE.min+1));
    }
    if(isEliteWave){
      count = GAME_DATA.WAVE.eliteEscortMin + Math.floor(Math.random()*(GAME_DATA.WAVE.eliteEscortMax-GAME_DATA.WAVE.eliteEscortMin+1));
    }

    for(let i=0;i<count;i++){
      const x = zone.x + Math.random()*zone.w;
      const y = zone.y + Math.random()*zone.h;
      Combat.spawnEnemy(x, y, false);
    }
    if(isEliteWave){
      Combat.spawnEnemy(zone.x + zone.w/2, zone.y + zone.h/2, true);
      UI.showToast('第'+wave+'波 · 精英出现！');
      if(window.SFX) SFX.play('boss');
    } else {
      UI.showToast('第 '+wave+' 波');
    }
    this.waveActive = true;
  },

  // 檢測新死亡的敵人 → 發放擊殺獎勵（原版遺留 bug：從未調用，導致零掉落）
  checkKills(){
    for(const e of Combat.enemies){
      if(!e.alive && !e.counted){
        e.counted = true;
        this.onEnemyKilled(e);
      }
    }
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

  // ===== Boss 死亡处理 + 重生 =====
  checkBossDeath(){
    if(!Combat.boss) { this._bossHandled = false; return; }
    if(Combat.boss.alive) return;
    if(this._bossHandled) return;
    this._bossHandled = true;
    this.onBossKilled();
    Combat.boss = null;
    Combat.bossRespawnTimer = 10; // 10 秒后重生（疯狗模式）
  },

  updateBossRespawn(dt){
    if(Combat.bossRespawnTimer > 0){
      Combat.bossRespawnTimer -= dt;
      if(Combat.bossRespawnTimer <= 0 && GameMap.currentZone === 'hunt'){
        const d = Player.data;
        const map = GAME_DATA.MAPS[GameMap.currentScene];
        Combat.spawnBoss(map.bossPos.x, map.bossPos.y, d.bossStreak || 0);
        UI.showToast('Boss 重生，注意！');
      }
    }
  },

  onPlayerDeath(){
    UI.showToast('你被打倒，传回门派区');
    this.waveActive = false;
    this.waveTimer = 3;
    setTimeout(() => {
      GameMap.enterSect();
      this.playerPos = { x:200, y:110 };
      UI.updateHUD();
    }, 600);
  },

  save(){ Player.save(); },

  // ===== 修炼 =====
  startMeditation(skills){
    if(GameMap.currentZone !== 'sect'){ UI.showToast('要喺门派区'); return; }
    this.meditating = true;
    this.meditateTimer = 20;
    this.meditateSkills = skills.slice();
    if(window.SFX) SFX.play('meditate');
    UI.showToast('修炼开始（20秒）');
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
    d.hp = Math.min(d.maxHp, d.hp + d.maxHp/20*dt);
    this.meditateSkills.forEach(n => Player.addProf(n, 5*dt));
    const v = this.inputVector();
    if(v.dx || v.dy){
      UI.showToast('修炼中断');
      this.stopMeditation();
    }
    if(this.meditateTimer <= 0){
      UI.showToast('修炼完成');
      if(window.SFX) SFX.play('levelup');
      this.stopMeditation();
    }
    UI.updateHUD();
  },

  // ===== 挑战 =====
  startMasterChallenge(lv){
    const sect = Player.getSect();
    this.startChallenge({
      type:'master', lv, sect: this.dataSectId(),
      hp: GAME_DATA.MONSTER_GROWTH.hp[4] * GAME_DATA.ELITE.hpMul * GAME_DATA.BOSS.mul * (1 + lv*0.15),
      atk: GAME_DATA.MONSTER_GROWTH.atk[4] * GAME_DATA.ELITE.atkMul * GAME_DATA.BOSS.mul * (1 + lv*0.12),
      name: sect.name + ' 大师兄（第'+lv+'级）'
    });
  },

  dataSectId(){ return Player.data.sect; },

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
    const d = Player.data;
    const lv = d.huashanLevel || 0;
    let mul = 1;
    GAME_DATA.HUASHAN_LEVEL_GROWTH.forEach(g => { if(lv < g.maxLv) mul *= Math.pow(1+g.mul, lv); });
    const baseHp = GAME_DATA.MONSTER_GROWTH.hp[4] * GAME_DATA.ELITE.hpMul * GAME_DATA.BOSS.mul * GAME_DATA.FIVE_PEAKS_BASE_MUL * mul;
    const baseAtk = GAME_DATA.MONSTER_GROWTH.atk[4] * GAME_DATA.ELITE.atkMul * GAME_DATA.BOSS.mul * GAME_DATA.FIVE_PEAKS_BASE_MUL * mul;
    this.huashanNPCs = GAME_DATA.FIVE_PEAKS.map((p, i) => ({
      x: 60 + i*70, y: 150,
      hp: Math.round(baseHp), maxHp: Math.round(baseHp),
      atk: Math.round(baseAtk), alive: true,
      name: p.name, skill: p.skill, color: p.color,
      weaponType: GAME_DATA.WEAPON_BY_TYPE[p.type] || 'fist',
      target: null, retargetT: 0, cd: 0,
      hitFlash: 0, bob: i * 1.3
    }));
    if(window.SFX) SFX.play('boss');
    UI.updateHUD();
  },

  // ===== 主循环 =====
  loop(now){
    const dt = Math.min((now - this.lastTime)/1000, 0.05);
    this.lastTime = now;
    if(!this.paused && !this.titleShown) this.update(dt);
    this.render();
    requestAnimationFrame((t) => this.loop(t));
  },

  update(dt){
    if(GameMap.teleportCooldown > 0) GameMap.teleportCooldown -= dt;

    if(this.scene === 'challenge'){ this.updateChallenge(dt); return; }

    this.updateMeditation(dt);
    if(this.meditating){ Combat.updateFloats(dt); return; }

    const v = this.inputVector();
    if(v.dx || v.dy){
      const mag = this.joy.active ? Math.min(1, Math.hypot(this.joy.vx, this.joy.vy)) : 1;
      const speed = Player.getMoveSpeed() * Math.max(0.5, mag);
      GameMap.movePlayer(v.dx, v.dy, speed, dt);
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
      this.checkKills();
      this.checkWaveClear();
      this.checkBossDeath();
      this.updateBossRespawn(dt);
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

  // ===== 击杀奖励（学点 + 铜钱 + 掉落） =====
  onEnemyKilled(enemy){
    const d = Player.data;
    d.money += enemy.isElite ? 150 : 70);
    Player.addXp(enemy.isElite ? 200 : 90);
    d.killCount++;
    Combat.healPlayer(0.01);
    const xpGain = enemy.isElite ? GAME_DATA.XP_DROP.elite : GAME_DATA.XP_DROP.mob;
    Player.addXp(xpGain);
    Combat.addFloat(enemy.x, enemy.y - 95*enemy.size, '+'+xpGain+' 学点', '#ffd54f', 10);
    const drops = Player.rollDrop(enemy.isElite, undefined);
    if(drops.length > 0){
      if(window.SFX) SFX.play('drop');
      drops.forEach(dr => {
        const r = Player.addItem(dr.name, dr.count);
        if(r.ok) Combat.addFloat(enemy.x, enemy.y - 112*enemy.size, '获得 '+dr.name, '#69f0ae', 12);
        else UI.showToast('背包满，'+dr.name+' 掉落消失');
      });
    }
    if(window.SFX) SFX.play('coin');
    UI.updateHUD();
  },

  onBossKilled(){
    const d = Player.data;
    d.money += 2000;
    d.bossStreak = Math.min(5, d.bossStreak + 1);
    Combat.onBossKill();
    Player.addXp(GAME_DATA.XP_DROP.boss);
     // 随机加1点属性
const attrs = ['arm','bone','agi','luck','wit'];
Player.addAttr(attrs[Math.floor(Math.random()*5)], 1);
// 必掉属性丹
Player.addItem('属性丹', 1);
    Combat.addFloat(this.playerPos.x, this.playerPos.y - 90, '+'+GAME_DATA.XP_DROP.boss+' 学点', '#ffd54f', 10);
    if(window.SFX) SFX.play('win');
    const drops = Player.rollDrop(false, d.bossStreak);
    drops.forEach(dr => {
      const r = Player.addItem(dr.name, dr.count);
      if(r.ok){ UI.showToast('Boss 掉落 '+dr.name); Combat.addFloat(this.playerPos.x, this.playerPos.y - 108, 'Boss 掉落 '+dr.name, '#69f0ae', 12); }
    });
    UI.updateHUD();
  },

  // ===== 华山论剑：6 人混战 AI =====
  huashanPickTarget(n, idx){
    const npcs = this.huashanNPCs;
    // 统计锁定玩家的人数
    let playerLocks = 0;
    npcs.forEach((m, j) => { if(j !== idx && m.alive && m.target === 'player') playerLocks++; });

    // 候选：玩家 + 其他存活 NPC
    const cands = [];
    const dp = Math.hypot(n.x - this.playerPos.x, n.y - this.playerPos.y);
    cands.push({ key:'player', dist: dp });
    npcs.forEach((m, j) => {
      if(j === idx || !m.alive) return;
      cands.push({ key:j, dist: Math.hypot(n.x - m.x, n.y - m.y) });
    });
    cands.sort((a,b) => a.dist - b.dist);
    // 首选最近；若最近是玩家且已有 2 人锁玩家，则改选最近 NPC
    let pick = cands[0];
    if(pick && pick.key === 'player' && playerLocks >= GAME_DATA.HUASHAN_MAX_PLAYER_LOCK){
      const npcCand = cands.find(c => c.key !== 'player');
      if(npcCand) pick = npcCand;
    }
    n.target = pick ? pick.key : 'player';
    n.retargetT = 1.5 + Math.random()*1.5;
  },

  updateChallenge(dt){
  if(this.keys.up) { // 按上键直接退出挑战
    this.scene = 'normal'; this.challenge = null; 
    GameMap.enterSect(); this.playerPos = {x:200,y:400}; return;
  }
  // ...原有代码
    const c = this.challenge;
    if(!c) return;

    // 移动
    const v = this.inputVector();
    if(v.dx || v.dy) GameMap.movePlayer(v.dx, v.dy, Player.getMoveSpeed(), dt);

    // 玩家攻击
    Combat.updatePlayerAttack(dt, this.playerPos.x, this.playerPos.y, (px,py,range) => {
      if(c.type === 'huashan'){
        let best=null, bd=range;
        for(const n of (this.huashanNPCs||[])){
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

    // Boss 挑战（大师兄 / 镇派）
    if(c.type !== 'huashan' && Combat.boss && Combat.boss.alive && Combat.boss.aggro){
      const b = Combat.boss;
      b.cd = Math.max(0, b.cd - dt);
      b.hitFlash = Math.max(0, (b.hitFlash||0) - dt);
      const dist = Math.hypot(b.x-this.playerPos.x, b.y-this.playerPos.y);
      if(dist > 74){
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

    // 华山混战：NPC 互相打 + 打玩家
    if(c.type === 'huashan' && this.huashanNPCs){
      const npcs = this.huashanNPCs;
      npcs.forEach((n, i) => {
        if(!n.alive) return;
        n.cd = Math.max(0, n.cd - dt);
        n.hitFlash = Math.max(0, (n.hitFlash||0) - dt);
        n.retargetT -= dt;
        const tgtAlive = n.target === 'player' || (npcs[n.target] && npcs[n.target].alive);
        if(!tgtAlive || n.retargetT <= 0) this.huashanPickTarget(n, i);

        const tgt = n.target === 'player'
          ? { x: this.playerPos.x, y: this.playerPos.y, isPlayer: true }
          : { x: npcs[n.target].x, y: npcs[n.target].y, isPlayer: false, ref: npcs[n.target] };

        const dist = Math.hypot(n.x - tgt.x, n.y - tgt.y);
        if(dist > 78){
          const dx = tgt.x - n.x, dy = tgt.y - n.y;
          n.x += dx/dist * 62 * dt;
          n.y += dy/dist * 62 * dt;
        } else if(n.cd <= 0){
          n.cd = 1.7;
          if(tgt.isPlayer){
            Combat.enemyHitPlayer({ x:n.x, y:n.y, atk:n.atk, skill:n.skill, size:1.0 }, this.playerPos.x, this.playerPos.y);
          } else {
            const dmg = Math.max(1, Math.round(n.atk * (0.8 + Math.random()*0.4)));
            tgt.ref.hp -= dmg;
            tgt.ref.hitFlash = 0.15;
            Combat.addFloat(tgt.ref.x, tgt.ref.y - 56, '-'+dmg, '#ffab91', 14);
            Combat.addFloat(n.x, n.y - 46, n.skill, '#ffd54f', 11);
            if(tgt.ref.hp <= 0){
              tgt.ref.hp = 0;
              tgt.ref.alive = false;
              Combat.addFloat(tgt.ref.x, tgt.ref.y - 40, '倒地', '#90a4ae', 14);
            }
            if(window.SFX) SFX.play('hit');
          }
        }
      });

      if(npcs.every(n => !n.alive)) this.onChallengeWin();
    }

    Combat.updateFloats(dt);
    UI.updateHUD();
  },

  onChallengeWin(){
    const c = this.challenge;
    const d = Player.data;
    if(c.type === 'master'){
      d.masterLevel[c.sect] = Math.max(d.masterLevel[c.sect]||0, c.lv);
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
        Player.addItem('属性丹', GAME_DATA.HUASHAN_REPEAT_REWARD.pills);
        Player.addItem('宝典', GAME_DATA.HUASHAN_REPEAT_REWARD.books);
        d.money += GAME_DATA.HUASHAN_REPEAT_REWARD.money;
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
    if(window.SFX) SFX.play('win');
    UI.showToast('挑战成功！');
    this.scene = 'normal';
    this.challenge = null;
    this.huashanNPCs = null;
    GameMap.enterSect();
    this.playerPos = { x:200, y:110 };
  },

  // ===== 渲染 =====
  render(){
    const ctx = this.ctx;
    const t = performance.now()/1000;

    if(this.paused){
      // 暂停时静态渲染场景 + 遮罩
if (this.scene === "challenge") this.renderChallenge(ctx, t);
      else {
        GameMap.draw(ctx);
        this.drawPlayer(ctx, t);
      }
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(0, 0, GAME_DATA.CANVAS_W, GAME_DATA.CANVAS_H);
      ctx.fillStyle = "#ffd54f";
      ctx.font = 'bold 22px "PingFang HK",sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("已暂停", 200, 360);
      return;
    }

    if (this.scene === "challenge") {
      this.renderChallenge(ctx, t);
    } else {
      GameMap.draw(ctx);
      if (this.meditating) this.renderMeditate(ctx);
      this.drawPlayer(ctx, t);
      if (GameMap.currentZone === "hunt") {
        this.drawEnemies(ctx, t);
        this.drawBoss(ctx, t);
      }
      this.drawFloats(ctx);
      this.drawJoystick(ctx);
    }
  },

  renderMeditate(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, GAME_DATA.CANVAS_W, GAME_DATA.CANVAS_H);
    ctx.fillStyle = "#ffd54f";
    ctx.font = '18px "PingFang HK",sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("修炼中…… " + Math.ceil(this.meditateTimer) + " 秒", 200, 340);
    this.meditateSkills.forEach((n, i) => {
      ctx.fillStyle = "#e0e0e0";
      ctx.font = '14px "PingFang HK",sans-serif';
      ctx.fillText(n + " 熟练度 +", 200, 378 + i * 22);
    });
  },

  playerHeadband() {
    const sect = Player.getSect();
    return sect ? sect.color : "#4fc3f7";
  },

  playerWeapon() {
    const battle = Player.getBattleSkills();
    if (battle.length === 0) return "fist";
    return GAME_DATA.WEAPON_BY_TYPE[battle[0].type] || "fist";
  },

  drawPlayer(ctx, t) {
    const d = Player.data;
    const atk = Combat.playerAtkAnim > 0 ? 1 - Combat.playerAtkAnim / 0.3 : 0;
    GameMap.drawFigure(ctx, {
      x: this.playerPos.x,
      y: this.playerPos.y,
      s: 0.8,
      color: "#4fc3f7",
      t,
      atk,
      weapon: this.playerWeapon(),
      headband: this.playerHeadband(),
      sitting: this.meditating,
    });
    // 血条
    drawBar(
      ctx,
      this.playerPos.x - 30,
      this.playerPos.y + 12,
      60,
      7,
      d.hp / d.maxHp,
      "#e53935",
      "#69f0ae"
    );
    ctx.fillStyle = "#ffd54f";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      Math.round(d.hp) + "/" + d.maxHp,
      this.playerPos.x,
      this.playerPos.y + 30
    );
    if (d.currentTitle) {
      ctx.fillStyle = "#ce93d8";
      ctx.fillText(d.currentTitle, this.playerPos.x, this.playerPos.y - 78);
    }
  },

  drawEnemies(ctx, t) {
    for (const e of Combat.enemies) {
      if (!e.alive) continue;
      GameMap.drawFigure(ctx, {
        x: e.x,
        y: e.y,
        s: e.size,
        t: t + e.bob,
        color: e.isElite ? "#ba68c8" : "#ffb74d",
        weapon: e.weaponType,
        hitFlash: e.hitFlash || 0,
      });
      drawBar(
        ctx,
        e.x - 20,
        e.y - 62 * e.size - 8,
        40,
        5,
        e.hp / e.maxHp,
        "#4caf50"
      );
      ctx.fillStyle = e.isElite ? "#e1bee7" : "#ffcc80";
      ctx.font = '10px "PingFang HK",sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(e.name, e.x, e.y + 18);
    }
  },

  drawBoss(ctx, t) {
    const b = Combat.boss;
    if (!b || !b.alive) return;
    GameMap.drawFigure(ctx, {
      x: b.x,
      y: b.y,
      s: 1.05,
      t,
      color: b.passive ? "#8e4444" : "#e53935",
      horns: true,
      aura: true,
      hitFlash: b.hitFlash || 0,
    });
    drawBar(ctx, b.x - 35, b.y - 88, 70, 7, b.hp / b.maxHp, "#ff1744");
    ctx.fillStyle = "#ff8a80";
    ctx.font = 'bold 11px "PingFang HK",sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(b.name, b.x, b.y + 22);
    // 被动状态提示
    if (b.passive && !b.aggro) {
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = "11px sans-serif";
      const zzz = "z" + (Math.floor(t * 2) % 2 ? "z" : "");
      ctx.fillText(zzz, b.x + 22, b.y - 88);
    }
  },

  drawFloats(ctx) {
    for (const f of Combat.floats) {
      ctx.globalAlpha = Math.min(1, f.life / 0.5);
      ctx.font = "bold " + f.size + 'px "PingFang HK",sans-serif';
      ctx.textAlign = "center";
      ctx.strokeStyle = "rgba(0,0,0,0.75)";
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
  },

  drawJoystick(ctx) {
    if (!this.joy.active || this.meditating) return;
    const j = this.joy;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(j.ax, j.ay, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.arc(j.ax + j.vx * 46, j.ay + j.vy * 46, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  // 挑战场景（大师兄 / 华山论剑）
  renderChallenge(ctx, t) {
    const W = GAME_DATA.CANVAS_W,
      H = GAME_DATA.CANVAS_H;
    // 擂台地板
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#241a14");
    g.addColorStop(1, "#332219");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 地板木纹
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1;
    for (let y = 60; y < H; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // 中央擂台圈
    ctx.strokeStyle = "rgba(255,213,79,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(200, 380, 150, 200, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,213,79,0.18)";
    ctx.beginPath();
    ctx.ellipse(200, 380, 165, 215, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 两侧锦旗
    for (const bx of [36, 364]) {
      ctx.strokeStyle = "#5a4a2a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx, 120);
      ctx.lineTo(bx, 240);
      ctx.stroke();
      const wave = Math.sin(t * 2 + bx) * 3;
      ctx.fillStyle = "#8e2424";
      ctx.beginPath();
      ctx.moveTo(bx, 126);
      ctx.lineTo(bx + (bx < 200 ? 26 : -26) + wave, 134);
      ctx.lineTo(bx + (bx < 200 ? 24 : -24) + wave, 168);
      ctx.lineTo(bx, 176);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffd54f";
      ctx.font = '12px "PingFang HK",sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("武", bx + (bx < 200 ? 13 : -13), 156);
    }

    const c = this.challenge;
    if (c && c.type === "huashan" && this.huashanNPCs) {
      this.huashanNPCs.forEach((n) => {
        if (!n.alive) return;
        GameMap.drawFigure(ctx, {
          x: n.x,
          y: n.y,
          s: 0.85,
          t: t + n.bob,
          color: n.color,
          weapon: n.weaponType,
          hitFlash: n.hitFlash || 0,
        });
        drawBar(ctx, n.x - 20, n.y - 66, 40, 5, n.hp / n.maxHp, "#ffd54f");
        ctx.fillStyle = n.color;
        ctx.font = '10px "PingFang HK",sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(n.name, n.x, n.y + 18);
        // 锁定玩家标记
        if (n.target === "player") {
          ctx.fillStyle = "#ff5252";
          ctx.font = "bold 12px sans-serif";
          ctx.fillText("▼", n.x, n.y - 76);
        }
      });
    } else if (Combat.boss && Combat.boss.alive) {
      this.drawBoss(ctx, t);
    }

    this.drawPlayer(ctx, t);
    this.drawFloats(ctx);
    this.drawJoystick(ctx);
  },
};

// 血条（带边框）
function drawBar(ctx, x, y, w, h, ratio, color, border) {
  ratio = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "#3a0a0a";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * ratio, h);
  if (border) {
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(x, y, w * ratio, 1.5);
  }
}

window.addEventListener("load", () => Game.init());
window.Game = Game;
