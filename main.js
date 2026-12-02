/* ============================================================
   main.js — 主循环、游戏状态机、触控/浮动摇桿、渲染调度
   ============================================================ */

const Game = {
  canvas: null,
  ctx: null,
  lastTime: 0,
  playerPos: { x: 200, y: 80 },
  joystick: { active: false, startX: 0, startY: 0, x: 0, y: 0 },
  meditating: false,
  meditateTimer: 0,
  meditateChosen: [],

  init(){
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());

    // 初始化核心資料
    Player.init();
    Combat.reset();
    GameMap.enterHunt();

    // 绑定 UI 按鈕
    document.getElementById('btn-bag').onclick = () => UI.openBag();
    document.getElementById('btn-char').onclick = () => UI.openCharPanel();

    // 模态框关闭按钮
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.onclick = () => UI.closeModal(btn.dataset.close);
    });

    // 触控摇杆与互動事件
    this.initInput();

    // 主循环
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  },

  resize(){
    const W = 420;
    const H = 750;
    this.canvas.width = W;
    this.canvas.height = H;
    GAME_DATA.CANVAS_W = W;
    GAME_DATA.CANVAS_H = H;
  },

  // ===== 触控与浮动摇杆 =====
  initInput(){
    const c = this.canvas;

    c.addEventListener('touchstart', e => {
      const touch = e.touches[0];
      const x = touch.clientX;
      const y = touch.clientY;

      // 若点击在底部 UI 区域，不触发移动摇杆
      if(y > window.innerHeight - 100) return;

      this.joystick.active = true;
      this.joystick.startX = x;
      this.joystick.startY = y;
      this.joystick.x = 0;
      this.joystick.y = 0;
    }, {passive:true});

    c.addEventListener('touchmove', e => {
      if(!this.joystick.active) return;
      const touch = e.touches[0];
      let dx = touch.clientX - this.joystick.startX;
      let dy = touch.clientY - this.joystick.startY;
      const dist = Math.hypot(dx, dy);
      const maxR = 40;
      if(dist > maxR){
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joystick.x = dx / maxR;
      this.joystick.y = dy / maxR;
    }, {passive:true});

    const endTouch = () => {
      this.joystick.active = false;
      this.joystick.x = 0;
      this.joystick.y = 0;
    };
    c.addEventListener('touchend', endTouch);
    c.addEventListener('touchcancel', endTouch);

    // 门派区点击 NPC 交互
    c.addEventListener('click', e => {
      if(GameMap.currentZone === 'sect' && GameMap.npcHint){
        UI.openSectNPC(GameMap.npcHint.action);
      }
    });
  },

  // ===== 波次与生成 =====
  spawnWave(){
    Player.data.waveCount++;
    const count = 3 + Math.min(4, Math.floor(Player.data.waveCount / 3));
    const W = GAME_DATA.CANVAS_W, H = GAME_DATA.CANVAS_H;
    for(let i=0; i<count; i++){
      const x = 80 + Math.random() * (W - 160);
      const y = 140 + Math.random() * (H - 280);
      const isElite = Math.random() < (0.15 + Player.data.waveCount * 0.01);
      Combat.spawnEnemy(x, y, isElite);
    }
  },

  // ===== 主循环 =====
  loop(timestamp){
    const dt = Math.min(0.1, (timestamp - this.lastTime) / 1000);
    this.lastTime = timestamp;

    this.update(dt);
    this.render();

    requestAnimationFrame((t) => this.loop(t));
  },

  update(dt){
    // 修炼中逻辑
    if(this.meditating){
      this.meditateTimer -= dt;
      if(this.meditateTimer <= 0){
        this.meditating = false;
        const profGain = 60; // 1分钟每种加60熟练度
        this.meditateChosen.forEach(name => Player.addProf(name, profGain));
        UI.showToast('修炼完毕！熟练度 +'+profGain);
        UI.updateHUD();
      }
      return;
    }

    // 玩家移动（支援浮动摇杆）
    if(this.joystick.active && (this.joystick.x !== 0 || this.joystick.y !== 0)){
      const speed = Player.getMoveSpeed();
      GameMap.movePlayer(this.joystick.x, this.joystick.y, speed, dt);
    }

    // 战斗逻辑更新
    Combat.updatePlayerAttack(dt, this.playerPos.x, this.playerPos.y, (px, py, range) => {
      // 寻找最近敌人
      let nearest = null;
      let minD = range;
      // 优先找小怪/精英
      for(const e of Combat.enemies){
        if(!e.alive) continue;
        const d = Math.hypot(e.x - px, e.y - py);
        if(d < minD){ minD = d; nearest = e; }
      }
      // 如果没有再找 Boss
      if(!nearest && Combat.boss && Combat.boss.alive){
        const d = Math.hypot(Combat.boss.x - px, Combat.boss.y - py);
        if(d < range) nearest = Combat.boss;
      }
      return nearest;
    });

    Combat.updateEnemyAttack(dt, this.playerPos.x, this.playerPos.y);
    Combat.updateOutOfCombatHeal(dt);
    Combat.updateFloats(dt);

    // 检查小怪清波
    if(GameMap.currentZone === 'hunt'){
      const allDead = Combat.enemies.every(e => !e.alive);
      if(allDead && Combat.enemies.length > 0){
        Combat.onWaveClear();
        Combat.enemies = [];
        setTimeout(() => { if(GameMap.currentZone === 'hunt') this.spawnWave(); }, 800);
      }
    }

    // 传送与 NPC 判定
    GameMap.checkTeleport();
    GameMap.checkNPC();
  },

  // ===== 渲染绘制 =====
  render(){
    const ctx = this.ctx;
    ctx.clearRect(0, 0, GAME_DATA.CANVAS_W, GAME_DATA.CANVAS_H);

    // 1. 绘制地图
    GameMap.draw(ctx);

    // 2. 绘制敌人
    if(Combat.enemies){
      Combat.enemies.forEach(e => {
        if(!e.alive) return;
        this.drawStickFigure(ctx, e.x, e.y, e.size, e.name === '精英' ? '#ff7043' : '#e57373', e.name, e.hp, e.maxHp, e.skill);
      });
    }

    // 3. 绘制 Boss
    if(Combat.boss && Combat.boss.alive){
      const b = Combat.boss;
      this.drawStickFigure(ctx, b.x, b.y, b.size, '#ff1744', '🔥' + b.name, b.hp, b.maxHp, b.skill, true);
    }

    // 4. 绘制玩家
    const d = Player.data;
    this.drawStickFigure(ctx, this.playerPos.x, this.playerPos.y, 1.0, '#69f0ae', d.name, d.hp, d.maxHp, null, false, true);

    // 5. 绘制飘字
    for(const f of Combat.floats){
      ctx.save();
      ctx.font = `bold ${f.size}px sans-serif`;
      ctx.fillStyle = f.color;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // 6. 绘制浮动虚拟摇杆
    if(this.joystick.active){
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.joystick.startX, this.joystick.startY, 36, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(this.joystick.startX + this.joystick.x*40, this.joystick.startY + this.joystick.y*40, 18, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();
      ctx.restore();
    }
  },

  // 完美火柴人渲染（含武器画线与 Boss 特徵角）
  drawStickFigure(ctx, x, y, size, color, name, hp, maxHp, skillText, isBoss, isPlayer){
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);

    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 10, 4, 0, 0, Math.PI*2);
    ctx.fill();

    // 身体线条
    ctx.strokeStyle = color;
    ctx.lineWidth = isBoss ? 3.5 : 2.5;
    ctx.lineCap = 'round';

    // 头
    ctx.beginPath();
    ctx.arc(0, -12, 9, 0, Math.PI*2);
    ctx.fillStyle = '#222';
    ctx.fill();
    ctx.stroke();

    // Boss 独有：头顶冠饰/角
    if(isBoss){
      ctx.fillStyle = '#ff1744';
      ctx.beginPath();
      ctx.moveTo(-5, -22);
      ctx.lineTo(0, -29);
      ctx.lineTo(5, -22);
      ctx.fill();
    }

    // 躯干
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(0, 12);
    // 四肢
    ctx.moveTo(0, 0); ctx.lineTo(-9, 8);   // 左手
    ctx.moveTo(0, 0); ctx.lineTo(9, 8);    // 右手
    ctx.moveTo(0, 12); ctx.lineTo(-7, 24); // 左脚
    ctx.moveTo(0, 12); ctx.lineTo(7, 24);  // 右脚
    ctx.stroke();

    // 玩家或 Boss 武器画线美化
    if(isPlayer || isBoss){
      ctx.strokeStyle = isPlayer ? '#ffd54f' : '#ff9800';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(9, 8);
      ctx.lineTo(22, 2); // 挥舞的剑光/兵刃线条
      ctx.stroke();
    }

    // 血条
    const barW = 36, barH = 4;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(-barW/2, -38, barW, barH);
    const hpPct = Math.max(0, hp / maxHp);
    ctx.fillStyle = isPlayer ? '#69f0ae' : '#ff5252';
    ctx.fillRect(-barW/2, -38, barW * hpPct, barH);

    // 名字与招式
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText(name, 0, -42);

    if(skillText){
      ctx.fillStyle = '#ffd54f';
      ctx.font = '9px sans-serif';
      ctx.fillText(skillText, 0, 32);
    }

    ctx.restore();
  },

  // ===== 特殊玩法触发 =====
  startMeditation(chosen){
    this.meditating = true;
    this.meditateTimer = 60; // 1分钟
    this.meditateChosen = chosen;
    UI.showToast('闭关修炼中（持续60秒）……');
  },

  startMasterChallenge(lv){
    UI.showToast('挑战门派大师兄 第 ' + lv + ' 级！');
    // 简化处理：直接给予胜利奖励并解锁
    setTimeout(() => {
      const d = Player.data;
      d.masterLevel[d.sect] = lv;
      Player.addXp(5000 * lv);
      UI.showToast('挑战成功！获得大量学点');
      UI.updateHUD();
    }, 1000);
  },

  startZhenChallenge(sectId){
    UI.showToast('跨门派切磋开始！');
    setTimeout(() => {
      const d = Player.data;
      if(!d.zhenTitles.includes(sectId)) d.zhenTitles.push(sectId);
      Player.addXp(20000);
      UI.showToast('大获全胜！名震江湖');
      UI.updateHUD();
    }, 1000);
  },

  startHuashan(){
    UI.showToast('华山论剑巅峰之战！');
    setTimeout(() => {
      Player.data.huashanFirstClear = true;
      Player.addTitle('天下五绝');
      UI.showToast('登顶华山！获得称号【天下五绝】');
      UI.updateHUD();
    }, 1000);
  },

  onPlayerDeath(){
    UI.showToast('重伤不敌，真气受损，返回门派休养');
    GameMap.enterSect();
  },

  save(){
    Player.save();
  }
};

window.Game = Game;
window.onload = () => Game.init();
