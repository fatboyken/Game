/* ============================================================
   combat.js — 战斗：逐招独立冷却、加权随机出招、伤害、飘字、生成怪
   （修订版：每招独立冷却；全冷却中先出普攻；Boss 被打会还手、死后重生疯狗）
   ============================================================ */

const Combat = {
  floats: [],      // 飘字 {x,y,text,color,life,size}
  enemies: [],     // 小怪/精英
  boss: null,      // Boss
  skillCd: {},     // { 武功名: 剩余冷却 } —— 逐招独立冷却
  normalCd: 0,     // 普攻冷却
  playerAtkAnim: 0,
  lastHitTime: 0,
  invuln: 0,
  bossRespawnTimer: 0, // Boss 重生倒计时（秒）

  reset(){
    this.floats = [];
    this.enemies = [];
    this.boss = null;
    this.skillCd = {};
    this.normalCd = 0;
    this.playerAtkAnim = 0;
    this.lastHitTime = 0;
    this.invuln = 0;
    this.bossRespawnTimer = 0;
  },

  addFloat(x, y, text, color, size){
    this.floats.push({ x, y, text, color: color||'#fff', size: size||16, life: 1.0 });
  },

  // ===== 生成小怪 =====
  spawnEnemy(x, y, isElite){
    const lv = this.getMonsterLevel();
    const baseHp = GAME_DATA.MONSTER_GROWTH.hp[lv-1];
    const baseAtk = GAME_DATA.MONSTER_GROWTH.atk[lv-1];
    let hp = baseHp, atk = baseAtk, def = 0;
    let size = 0.62;
    if(isElite){
      hp = Math.round(baseHp * GAME_DATA.ELITE.hpMul);
      atk = Math.round(baseAtk * GAME_DATA.ELITE.atkMul);
      def = GAME_DATA.ELITE.defAdd;
      size = 0.85;
    }

    const skill = this.randomEnemySkill(lv);
    const type = GAME_DATA.SKILL_TYPE_MAP[skill] || '拳法';

    this.enemies.push({
      x, y, homeX: x, homeY: y,
      hp, maxHp: hp, atk, def, size,
      speed: GAME_DATA.MONSTER_BASE.speed,
      alive: true,
      isElite: !!isElite,
      name: isElite ? '精英' : '小怪',
      skill, weaponType: GAME_DATA.WEAPON_BY_TYPE[type] || 'fist',
      cd: 0,
      bob: Math.random() * Math.PI * 2,
      hitFlash: 0
    });
  },

  // 怪物等级 = 玩家最高外功级数（1-5）
  getMonsterLevel(){
    const d = Player.data;
    let maxTier = 1;
    for(const n in d.skills){
      const sk = d.skills[n];
      if(sk.type !== '内功' && sk.type !== '身法'){
        if(sk.tier > maxTier) maxTier = sk.tier;
      }
    }
    return Math.max(1, Math.min(5, maxTier));
  },

  randomEnemySkill(lv){
    const all = [];
    GAME_DATA.SECTS.forEach(s => {
      s.outerA.forEach((o,i) => { if(i < lv) all.push(o.name); });
      s.outerB.forEach((o,i) => { if(i < lv) all.push(o.name); });
    });
    return all.length > 0 ? all[Math.floor(Math.random()*all.length)] : '普通拳脚';
  },

  // ===== 生成 Boss =====
  spawnBoss(x, y, streak){
    const lv = this.getMonsterLevel();
    const eliteHp = GAME_DATA.MONSTER_GROWTH.hp[lv-1] * GAME_DATA.ELITE.hpMul;
    const eliteAtk = GAME_DATA.MONSTER_GROWTH.atk[lv-1] * GAME_DATA.ELITE.atkMul;
    const st = GAME_DATA.BOSS_STREAK[Math.min(streak, 5)];

    const hp = Math.round(eliteHp * GAME_DATA.BOSS.mul * st.hp);
    const atk = Math.round(eliteAtk * GAME_DATA.BOSS.mul * st.atk);
    const def = GAME_DATA.ELITE.defAdd + st.def * 0.05;
    const spdMul = st.spd;

    this.boss = {
      x, y, homeX: x, homeY: y,
      hp, maxHp: hp, atk, def, size: 1.05,
      speed: GAME_DATA.MONSTER_BASE.speed * spdMul,
      alive: true,
      name: streak > 0 ? '红名高手·狂' : '红名高手',
      skill: '降龙十八掌',
      weaponType: 'fist',
      cd: 0, bob: 0,
      passive: streak === 0,   // 初见被动匿角落；重生后疯狗
      aggro: streak > 0,
      streak,
      hitFlash: 0
    };
    if(window.SFX) SFX.play('boss');
  },

  // ===== 玩家攻击判定（逐招独立冷却） =====
  updatePlayerAttack(dt, playerX, playerY, findNearestTarget){
    // 冷却递减
    for(const k in this.skillCd){
      this.skillCd[k] -= dt;
      if(this.skillCd[k] <= 0) delete this.skillCd[k];
    }
    this.normalCd = Math.max(0, this.normalCd - dt);
    this.playerAtkAnim = Math.max(0, this.playerAtkAnim - dt);

    const target = findNearestTarget(playerX, playerY, 78);
    if(!target) return;

    const skills = Player.getBattleSkills().filter(sk => !(this.skillCd[sk.name] > 0));

    // 全冷却中 → 普攻
    if(skills.length === 0){
      if(this.normalCd > 0) return;
      this.normalCd = 0.8;
      this.playerAtkAnim = 0.25;
      this.dealDamage(target, 4, '普攻', false);
      return;
    }

    // 加权随机选招（按级数权重）
    const weights = skills.map(sk => GAME_DATA.SKILL_WEIGHT[sk.tier] || 1);
    const totalW = weights.reduce((a,b)=>a+b,0);
    let r = Math.random() * totalW;
    let chosen = skills[0];
    for(let i=0;i<skills.length;i++){
      r -= weights[i];
      if(r <= 0){ chosen = skills[i]; break; }
    }

    // 该招进入独立冷却
    const baseCd = GAME_DATA.SKILL_CD[chosen.tier] || 1.0;
    this.skillCd[chosen.name] = baseCd * (1 - Player.getCdReduce());
    this.playerAtkAnim = 0.3;

    // 命中判定
    if(Math.random() > Player.getHitRate()){
      this.addFloat(target.x, target.y - 60*target.size, 'MISS', '#90a4ae', 15);
      if(window.SFX) SFX.play('miss');
      return;
    }

    // 伤害 = 威力系数 × 臂力加成 × 随机浮动
    const power = GAME_DATA.SKILL_POWER[chosen.tier] || 1.0;
    const armMul = Player.getDamageMul();
    const rand = 0.85 + Math.random() * 0.3;
    let dmg = Math.round(10 * power * armMul * rand);

    let crit = false;
    if(Math.random() < 0.05){ dmg = Math.round(dmg * 1.5); crit = true; }

    this.dealDamage(target, dmg, chosen.name, crit);
    Player.addProf(chosen.name, 1);
    if(window.SFX) SFX.play(crit ? 'crit' : 'hit');
  },

  // 供 UI 查询某招冷却
  getSkillCd(name){
    return this.skillCd[name] || 0;
  },

  dealDamage(target, dmg, skillName, crit){
    const def = target.def || 0;
    const realDmg = Math.max(1, Math.round(dmg * (1 - def)));
    target.hp -= realDmg;
    if(target.hitFlash !== undefined) target.hitFlash = 0.15;
    this.addFloat(target.x, target.y - 62*target.size, '-'+realDmg, crit?'#ff5252':'#ffffff', crit?20:17);
    if(skillName && skillName !== '普攻'){
      this.addFloat(target.x, target.y - 82*target.size, skillName, '#ffd54f', 12);
    }
    // Boss 被打会还手
    if(target === this.boss){ target.aggro = true; }
    if(target.hp <= 0){
      target.hp = 0;
      target.alive = false;
    }
  },

  // ===== 敌人攻击玩家 =====
  updateEnemyAttack(dt, playerX, playerY){
    if(this.invuln > 0){ this.invuln = Math.max(0, this.invuln - dt); }

    // 小怪 / 精英：追击 + 简单散开
    const n = this.enemies.length;
    for(let i=0;i<n;i++){
      const e = this.enemies[i];
      if(!e.alive) continue;
      e.cd = Math.max(0, e.cd - dt);
      e.hitFlash = Math.max(0, (e.hitFlash||0) - dt);

      const dist = Math.hypot(e.x - playerX, e.y - playerY);
      if(dist > 66){
        const homeDist = Math.hypot(e.x - e.homeX, e.y - e.homeY);
        if(homeDist < GAME_DATA.WAVE.chaseRange || dist < 90){
          const dx = playerX - e.x, dy = playerY - e.y;
          e.x += dx/dist * e.speed * dt;
          e.y += dy/dist * e.speed * dt;
        } else {
          const hdx = e.homeX - e.x, hdy = e.homeY - e.y;
          const hd = Math.hypot(hdx, hdy);
          if(hd > 2){
            e.x += hdx/hd * e.speed * dt;
            e.y += hdy/hd * e.speed * dt;
          }
        }
      } else if(e.cd <= 0 && this.invuln <= 0){
        e.cd = 1.5;
        this.enemyHitPlayer(e, playerX, playerY);
      }

      // 同类散开（避免叠在一起）
      for(let j=i+1;j<n;j++){
        const o = this.enemies[j];
        if(!o.alive) continue;
        const dx = e.x - o.x, dy = e.y - o.y;
        const d = Math.hypot(dx, dy);
        if(d > 0.01 && d < 26){
          const push = (26 - d) * 0.5;
          e.x += dx/d * push; e.y += dy/d * push;
          o.x -= dx/d * push; o.y -= dy/d * push;
        }
      }
    }

    // Boss
    if(this.boss && this.boss.alive){
      const b = this.boss;
      b.cd = Math.max(0, b.cd - dt);
      b.hitFlash = Math.max(0, (b.hitFlash||0) - dt);
      const dist = Math.hypot(b.x - playerX, b.y - playerY);

      if(!b.passive || b.aggro){
        if(dist > 72){
          const dx = playerX - b.x, dy = playerY - b.y;
          b.x += dx/dist * b.speed * dt;
          b.y += dy/dist * b.speed * dt;
        } else if(b.cd <= 0 && this.invuln <= 0){
          b.cd = 1.5;
          this.enemyHitPlayer(b, playerX, playerY);
        }
      }
    }
  },

  enemyHitPlayer(enemy, playerX, playerY){
    const d = Player.data;
    if(Math.random() < Player.getDodge()){
      this.addFloat(playerX, playerY - 60, '闪避', '#69f0ae', 15);
      this.healPlayer(GAME_DATA.HEAL.dodge);
      Player.addProfMove(0.2);
      if(window.SFX) SFX.play('dodge');
      return;
    }
    const reduce = Player.getDefReduce();
    let dmg = Math.round(enemy.atk * (1 - reduce));
    if(enemy.isElite) dmg = Math.round(dmg * 1.2);
    dmg = Math.max(1, dmg);
    d.hp -= dmg;
    this.addFloat(playerX, playerY - 60, '-'+dmg, '#ff5252', 16);
    if(enemy.skill) this.addFloat(enemy.x, enemy.y - 46, enemy.skill, '#ff9800', 12);
    Player.addProfInner(0.2);
    this.lastHitTime = performance.now();
    if(window.SFX) SFX.play('hurt');
    if(d.hp <= 0){ d.hp = 0; this.playerDie(); }
  },

  // ===== 玩家死亡 =====
  playerDie(){
    Player.applyDeathPenalty();
    const d = Player.data;
    d.hp = Math.round(d.maxHp * 0.3);
    this.invuln = 2;
    if(window.SFX) SFX.play('die');
    if(window.Game && Game.onPlayerDeath) Game.onPlayerDeath();
  },

  healPlayer(ratio){
    const d = Player.data;
    d.hp = Math.min(d.maxHp, d.hp + Math.round(d.maxHp * ratio));
  },

  // ===== 脱战回血 =====
  updateOutOfCombatHeal(dt){
    const now = performance.now();
    const outSec = (now - this.lastHitTime) / 1000;
    if(outSec >= GAME_DATA.HEAL.outOfCombatSec){
      const rate = Player.getOutOfCombatHealRate();
      const d = Player.data;
      d.hp = Math.min(d.maxHp, d.hp + d.maxHp * rate * dt);
    }
  },

  // ===== 飘字更新 =====
  updateFloats(dt){
    for(const f of this.floats){ f.y -= 45*dt; f.life -= dt; }
    this.floats = this.floats.filter(f => f.life > 0);
  },

  // ===== 清波回血 =====
  onWaveClear(){
    this.healPlayer(GAME_DATA.HEAL.clearWave);
  },

  onBossKill(){
    this.healPlayer(GAME_DATA.HEAL.killBoss);
  }
};

window.Combat = Combat;
