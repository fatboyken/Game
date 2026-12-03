/* ============================================================
   combat.js — 战斗：出招、冷却、伤害、飘字、MISS、生成怪、死亡判定
   ============================================================ */

const Combat = {
  floats: [],      // 飘字 {x,y,text,color,life,size}
  enemies: [],     // 小怪/精英 {x,y,hp,maxHp,atk,def,speed,alive,name,type,skill,cd,homeX,homeY}
  boss: null,      // Boss
  playerCd: 0,     // 玩家出招冷却
  playerAtkAnim: 0,// 攻击动画计时
  lastHitTime: 0,  // 上次被击中时间（脱战判定）
  invuln: 0,       // 无敌时间（复活后短暂）

  // ===== 初始化 =====
  reset(){
    this.floats = [];
    this.enemies = [];
    this.boss = null;
    this.playerCd = 0;
    this.playerAtkAnim = 0;
    this.lastHitTime = 0;
    this.invuln = 0;
  },

  addFloat(x, y, text, color, size){
    this.floats.push({ x, y, text, color: color||'#fff', size: size||16, life: 1.0 });
  },

  // ===== 生成小怪 =====
  spawnEnemy(x, y, isElite){
    const d = Player.data;
    const lv = this.getMonsterLevel();
    const baseHp = GAME_DATA.MONSTER_GROWTH.hp[lv-1];
    const baseAtk = GAME_DATA.MONSTER_GROWTH.atk[lv-1];
    let hp = baseHp, atk = baseAtk, def = 0, size = 0.9;

    if(isElite){
      hp = Math.round(baseHp * GAME_DATA.ELITE.hpMul);
      atk = Math.round(baseAtk * GAME_DATA.ELITE.atkMul);
      def = GAME_DATA.ELITE.defAdd;
      size = 1.2;
    }

    // 随机武功名（按等级抽）
    const skill = this.randomEnemySkill(lv);

    this.enemies.push({
      x, y, homeX: x, homeY: y,
      hp, maxHp: hp, atk, def, size,
      speed: GAME_DATA.MONSTER_BASE.speed,
      alive: true,
      isElite: !!isElite,
      name: isElite ? '精英' : '小怪',
      skill, cd: 0,
      bob: Math.random() * Math.PI * 2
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
      hp, maxHp: hp, atk, def, size: 1.5,
      speed: GAME_DATA.MONSTER_BASE.speed * spdMul,
      alive: true,
      name: '红名高手',
      skill: '降龙十八掌',
      cd: 0, bob: 0,
      passive: true,   // 初见被动
      streak,
      spdMul
    };
  },

  // ===== 玩家攻击判定 =====
  updatePlayerAttack(dt, playerX, playerY, findNearestTarget){
    const d = Player.data;
    this.playerCd = Math.max(0, this.playerCd - dt);
    this.playerAtkAnim = Math.max(0, this.playerAtkAnim - dt);

    if(this.playerCd > 0) return;

    const target = findNearestTarget(playerX, playerY, 70);
    if(!target) return;

    const skills = Player.getBattleSkills();
    if(skills.length === 0){
      // 冇勾选任何外功，出普攻（弱）
      this.playerCd = 0.8;
      this.playerAtkAnim = 0.3;
      this.dealDamage(target, 3, '普攻', false);
      return;
    }
// 當打死一隻怪時（e.hp <= 0 且 e.alive）：
if (e.hp <= 0 && e.alive) {
  e.alive = false;
  
  const d = Player.data;
  
  // 1. 增加金錢與學點
  d.money += e.isElite ? 25 : 5;
  const xpGain = e.isElite ? 800 : 150;
  Player.addXp(xpGain);
  
  // 2. 累計擊殺數
  d.killCount = (d.killCount || 0) + 1;
  
  // 3. 呼叫 player.js 裡面的 rollDrop 獲取掉落物！
  const drops = Player.rollDrop(e.isElite);
  drops.forEach(dr => {
    const res = Player.addItem(dr.name, dr.count);
    if (res.ok) {
      UI.showToast('獲得 ' + dr.name + ' x' + dr.count);
    } else {
      UI.showToast('背包已滿，' + dr.name + ' 掉落地上');
    }
  });

  UI.showToast('獲得學點 +' + xpGain);
  UI.updateHUD();
}

    // 加权随机选招（按级数权重，高阶低几率）
    const weights = skills.map(sk => GAME_DATA.SKILL_WEIGHT[sk.tier] || 1);
    const totalW = weights.reduce((a,b)=>a+b,0);
    let r = Math.random() * totalW;
    let chosen = skills[0];
    for(let i=0;i<skills.length;i++){
      r -= weights[i];
      if(r <= 0){ chosen = skills[i]; break; }
    }

    // 冷却 = 该招级数冷却 × (1 - 冷却缩减)
    const baseCd = GAME_DATA.SKILL_CD[chosen.tier] || 1.0;
    this.playerCd = baseCd * (1 - Player.getCdReduce());
    this.playerAtkAnim = 0.3;

    // 命中判定
    if(Math.random() > Player.getHitRate()){
      this.addFloat(target.x, target.y - 60*target.size, 'MISS', '#90a4ae', 16);
      return;
    }

    // 伤害 = 威力系数 × 臂力加成 × 随机浮动
    const power = GAME_DATA.SKILL_POWER[chosen.tier] || 1.0;
    const armMul = Player.getDamageMul();
    const rand = 0.85 + Math.random() * 0.3;
    let dmg = Math.round(8 * power * armMul * rand);

    // 暴击 5%×1.5
    let crit = false;
    if(Math.random() < 0.05){ dmg = Math.round(dmg * 1.5); crit = true; }

    this.dealDamage(target, dmg, chosen.name, crit);
    Player.addProf(chosen.name, 1);
  },

  dealDamage(target, dmg, skillName, crit){
    const def = target.def || 0;
    const realDmg = Math.max(1, Math.round(dmg * (1 - def)));
    target.hp -= realDmg;
    this.addFloat(target.x, target.y - 60*target.size, '-'+realDmg, crit?'#ff5252':'#ffffff', crit?20:18);
    this.addFloat(target.x, target.y - 80*target.size, skillName, '#ffd54f', 13);
    if(target.hp <= 0){
      target.hp = 0;
      target.alive = false;
      this.addFloat(target.x, target.y - 70*target.size, '倒地', '#ffd54f', 16);
    }
  },

  // ===== 敌人攻击玩家 =====
  updateEnemyAttack(dt, playerX, playerY){
    const d = Player.data;
    if(this.invuln > 0){ this.invuln = Math.max(0, this.invuln - dt); }

    // 小怪 / 精英
    for(const e of this.enemies){
      if(!e.alive) continue;
      e.cd = Math.max(0, e.cd - dt);

      const dist = Math.hypot(e.x - playerX, e.y - playerY);
      if(dist > 70){
        // 追（离开出生点 200 像素放弃）
        const homeDist = Math.hypot(e.x - e.homeX, e.y - e.homeY);
        if(homeDist < GAME_DATA.WAVE.chaseRange){
          const dx = playerX - e.x, dy = playerY - e.y;
          e.x += dx/dist * e.speed * dt;
          e.y += dy/dist * e.speed * dt;
        } else {
          // 返回原位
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
    }

    // Boss
    if(this.boss && this.boss.alive){
      const b = this.boss;
      b.cd = Math.max(0, b.cd - dt);
      const dist = Math.hypot(b.x - playerX, b.y - playerY);

      // 疯狗模式：主动追；被动模式：被打过先还手（用 lastHitTime 判断）
      if(!b.passive || (b.passive && b.aggro)){
        if(dist > 80){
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
    // 玩家闪避
    if(Math.random() < Player.getDodge()){
      this.addFloat(playerX, playerY - 60, 'MISS', '#69f0ae', 16);
      this.healPlayer(GAME_DATA.HEAL.dodge);
      return;
    }
    // 伤害
    const reduce = Player.getDefReduce();
    let dmg = Math.round(enemy.atk * (1 - reduce));
    if(enemy.isElite) dmg = Math.round(dmg * 1.2);
    dmg = Math.max(1, dmg);
    d.hp -= dmg;
    this.addFloat(playerX, playerY - 60, '-'+dmg, '#ff5252', 16);
    this.addFloat(enemy.x, enemy.y - 46, enemy.skill, '#ff9800', 12);
    this.lastHitTime = performance.now();
    if(d.hp <= 0){ d.hp = 0; this.playerDie(); }
  },

  // ===== 玩家死亡 =====
  playerDie(){
    Player.applyDeathPenalty();
    const d = Player.data;
    d.hp = Math.round(d.maxHp * 0.3); // 传回门派区，血剩 30%
    this.invuln = 2;
    // 位置由 main.js 处理（传回门派区）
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
  },

  // ===== 擊殺敵人獲得學點（已內建） =====
    OnEnemyKilled(enemy){
    const d = Player.data;
    d.money += enemy.isElite ? 25 : 4;
    d.killCount++;
    this.healPlayer(0.01);

    // 精準補上學點掉落：小怪 +2、精英 +6、Boss +20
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
  }

};

window.Combat = Combat;
