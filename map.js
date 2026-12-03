/* ============================================================
   map.js — 三场景、门派区、碰撞、传送、NPC、火柴人绘制
   （重绘版：峡谷木桥 / 密林 / 断崖 + 火柴人 NPC + 向量传送阵）
   ============================================================ */

const GameMap = {
  currentZone: 'hunt',
  currentScene: 'bridge',
  teleportCooldown: 0,
  npcHint: null,

  enterHunt(){
    this.currentZone = 'hunt';
    const scenes = ['bridge','forest','cliff'];
    this.currentScene = scenes[Math.floor(Math.random()*scenes.length)];
    Combat.reset();
    if(Player.data) { Player.data.waveCount = 0; Player.data.bossStreak = 0; }
    const d = Player.data;
    // Boss 强度 = 连杀阶段；被动状态每次进入重置
    Combat.spawnBoss(this.map().bossPos.x, this.map().bossPos.y, d.bossStreak || 0);
    Game.spawnWave();
    Player.data.hp = Math.min(Player.data.maxHp, Player.data.hp);
    const sp = this.map().playerSpawn || { x:200, y:80 };
    if(window.Game) Game.playerPos = { x: sp.x, y: sp.y };
  },

  enterSect(){
    this.currentZone = 'sect';
    Combat.reset();
    if(window.Game) Game.playerPos = { x:200, y:110 };
  },

  map(){
    return GAME_DATA.MAPS[this.currentScene];
  },

  // ===== 碰撞 =====
  isBlocked(x, y, r){
    if(this.currentZone !== 'hunt') return false;
    const obs = this.map().obstacles;
    for(const o of obs){
      if(x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.h){
        return true;
      }
    }
    if(x < r || x > GAME_DATA.CANVAS_W - r) return true;
    if(y < r || y > GAME_DATA.CANVAS_H - r) return true;
    return false;
  },

  movePlayer(dx, dy, speed, dt){
    if(!window.Game) return;
    const p = Game.playerPos;
    const r = 14;
    let nx = p.x + dx * speed * dt;
    let ny = p.y + dy * speed * dt;
    if(!this.isBlocked(nx, p.y, r)) p.x = nx;
    if(!this.isBlocked(p.x, ny, r)) p.y = ny;
  },

  // ===== 传送判定 =====
  checkTeleport(){
    if(this.teleportCooldown > 0) return;
    const p = window.Game.playerPos;
    const tp = GAME_DATA.TELEPORT;

    if(this.currentZone === 'hunt'){
      const t = tp.huntZone;
      if(Math.hypot(p.x - t.x, p.y - t.y) < 32){
        this.teleportCooldown = 1.5;
        UI.showTeleportHint();
        if(window.SFX) SFX.play('teleport');
        setTimeout(() => { this.enterSect(); Game.save(); }, 400);
      }
    } else {
      const t = tp.sectZone;
      if(Math.hypot(p.x - t.x, p.y - t.y) < 32){
        this.teleportCooldown = 1.5;
        UI.showTeleportHint();
        if(window.SFX) SFX.play('teleport');
        setTimeout(() => { this.enterHunt(); Game.save(); }, 400);
      }
      if(Player.data.huashanUnlocked && !Player.data.huashanFirstClear){
        const h = tp.huashanGate;
        if(Math.hypot(p.x - h.x, p.y - h.y) < 32){
          this.teleportCooldown = 1.5;
          UI.showTeleportHint();
          if(window.SFX) SFX.play('teleport');
          setTimeout(() => { Game.startHuashan(); }, 400);
        }
      }
    }
  },

  checkNPC(){
    if(this.currentZone !== 'sect'){ this.npcHint = null; return; }
    const p = window.Game.playerPos;
    let near = null;
    for(const npc of GAME_DATA.SECT_NPCS){
      if(Math.hypot(p.x - npc.x, p.y - npc.y) < 42){ near = npc; break; }
    }
    this.npcHint = near;
  },

  // ===== 绘制入口 =====
  draw(ctx){
    if(this.currentZone === 'hunt') this.drawHunt(ctx);
    else this.drawSect(ctx);
  },

  // ============ 打怪区 ============
  drawHunt(ctx){
    const map = this.map();
    const W = GAME_DATA.CANVAS_W, H = GAME_DATA.CANVAS_H;
    const t = performance.now()/1000;

    // 地面渐变
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, map.ground[0]);
    g.addColorStop(1, map.ground[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 微妙网格
    ctx.strokeStyle = 'rgba(0,0,0,0.10)';
    ctx.lineWidth = 1;
    for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

    // 深渊（先画，桥和岩壁盖在上面）
    if(map.chasm) this.drawChasm(ctx, map);

    // 岩壁（bridge 场景）
    if(map.wall){
      for(const o of map.obstacles){
        if(o.h >= 400) this.drawRockWall(ctx, o, map.wall);
      }
    }

    // 障碍石块（rock kind）
    for(const o of map.obstacles){
      if(o.kind === 'rock') this.drawRock(ctx, o.x + o.w/2, o.y + o.h/2, Math.max(o.w, o.h)/2);
    }

    // 木桥
    if(map.bridge) this.drawBridge(ctx, map);

    // 装饰
    const dc = map.decor || {};
    if(dc.trees) dc.trees.forEach(tr => this.drawTree(ctx, tr.x, tr.y, tr.s));
    if(dc.grass) dc.grass.forEach(p => this.drawGrass(ctx, p.x, p.y, t));
    if(dc.flowers) dc.flowers.forEach(p => this.drawFlower(ctx, p.x, p.y));
    if(dc.rocks) dc.rocks.forEach(r => this.drawRock(ctx, r.x, r.y, 9*r.s));
    if(dc.bones) dc.bones.forEach(b => this.drawBones(ctx, b.x, b.y));
    if(dc.banners) dc.banners.forEach(b => this.drawBanner(ctx, b.x, b.y, t));

    // 场景名牌
    this.drawPlaque(ctx, map.name, 14, 78, '#e8d9b0');
  },

  drawChasm(ctx, map){
    const W = GAME_DATA.CANVAS_W;
    const c = map.chasm;
    // 深渊主体（上浅下深）
    const g = ctx.createLinearGradient(0, c.y, 0, c.y + c.h);
    g.addColorStop(0, '#14100c');
    g.addColorStop(0.5, '#060505');
    g.addColorStop(1, '#100c0a');
    ctx.fillStyle = g;
    ctx.fillRect(0, c.y, W, c.h);
    // 锯齿边缘
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    for(let x = 0; x < W; x += 22){
      const j1 = 4 + ((x * 7919) % 9);
      const j2 = 4 + ((x * 5417) % 8);
      ctx.beginPath();
      ctx.moveTo(x, c.y); ctx.lineTo(x + 11, c.y + j1); ctx.lineTo(x + 22, c.y);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, c.y + c.h); ctx.lineTo(x + 11, c.y + c.h - j2); ctx.lineTo(x + 22, c.y + c.h);
      ctx.closePath(); ctx.fill();
    }
    // 底部幽光
    ctx.fillStyle = 'rgba(80,140,160,0.10)';
    ctx.fillRect(0, c.y + c.h - 12, W, 12);
  },

  drawRockWall(ctx, o, colors){
    const g = ctx.createLinearGradient(o.x, o.y, o.x + (o.w > o.h ? 0 : o.w), o.y + (o.w > o.h ? o.h : 0));
    g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]);
    ctx.fillStyle = g;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    // 岩层纹理
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    const horiz = o.h > o.w;
    for(let i = 0; i < 8; i++){
      const off = (i * 97) % (horiz ? o.h : o.w);
      ctx.beginPath();
      if(horiz){
        const yy = o.y + off;
        ctx.moveTo(o.x, yy);
        ctx.bezierCurveTo(o.x + o.w*0.3, yy+6, o.x + o.w*0.7, yy-6, o.x + o.w, yy);
      } else {
        const xx = o.x + off;
        ctx.moveTo(xx, o.y);
        ctx.bezierCurveTo(xx+6, o.y + o.h*0.3, xx-6, o.y + o.h*0.7, xx, o.y + o.h);
      }
      ctx.stroke();
    }
    // 朝向走廊的高光边
    ctx.strokeStyle = 'rgba(255,220,160,0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if(o.x === 0){ ctx.moveTo(o.x + o.w, o.y); ctx.lineTo(o.x + o.w, o.y + o.h); }
    else { ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y + o.h); }
    ctx.stroke();
  },

  drawBridge(ctx, map){
    const c = map.chasm;
    const b = map.bridge;
    // 桥面木板
    for(let y = c.y - 4; y < c.y + c.h + 4; y += 12){
      ctx.fillStyle = ((y/12)|0) % 2 ? '#7a5a34' : '#6b4d2c';
      ctx.fillRect(b.x, y, b.w, 10);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x, y, b.w, 10);
    }
    // 桥沿
    ctx.fillStyle = '#4a341c';
    ctx.fillRect(b.x - 3, c.y - 4, 3, c.h + 8);
    ctx.fillRect(b.x + b.w, c.y - 4, 3, c.h + 8);
    // 绳索栏杆
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x - 1, c.y - 4);
    ctx.quadraticCurveTo(b.x - 6, c.y + c.h/2, b.x - 1, c.y + c.h + 4);
    ctx.moveTo(b.x + b.w + 1, c.y - 4);
    ctx.quadraticCurveTo(b.x + b.w + 6, c.y + c.h/2, b.x + b.w + 1, c.y + c.h + 4);
    ctx.stroke();
  },

  drawRock(ctx, x, y, r){
    ctx.fillStyle = '#5a5148';
    ctx.beginPath();
    ctx.moveTo(x - r, y + r*0.4);
    ctx.lineTo(x - r*0.5, y - r*0.7);
    ctx.lineTo(x + r*0.2, y - r);
    ctx.lineTo(x + r*0.8, y - r*0.3);
    ctx.lineTo(x + r, y + r*0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(x - r*0.5, y - r*0.7);
    ctx.lineTo(x + r*0.2, y - r);
    ctx.lineTo(x + r*0.35, y - r*0.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + r*0.55, r*1.1, r*0.25, 0, 0, Math.PI*2);
    ctx.fill();
  },

  drawTree(ctx, x, y, s){
    // 树干
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(x - 3*s, y, 6*s, 16*s);
    // 树冠（三层）
    const greens = ['#2d4a24', '#38592c', '#41682f'];
    greens.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y - 6*s - i*10*s, (20 - i*4)*s, 0, Math.PI*2);
      ctx.fill();
    });
    // 高光
    ctx.fillStyle = 'rgba(255,255,200,0.10)';
    ctx.beginPath();
    ctx.arc(x - 6*s, y - 22*s, 9*s, 0, Math.PI*2);
    ctx.fill();
  },

  drawGrass(ctx, x, y, t){
    const sway = Math.sin(t*2 + x) * 1.5;
    ctx.strokeStyle = 'rgba(120,170,90,0.7)';
    ctx.lineWidth = 1.5;
    for(let i = -1; i <= 1; i++){
      ctx.beginPath();
      ctx.moveTo(x + i*3, y);
      ctx.quadraticCurveTo(x + i*4 + sway, y - 6, x + i*5 + sway*1.5, y - 10 - Math.abs(i)*-2);
      ctx.stroke();
    }
  },

  drawFlower(ctx, x, y){
    ctx.fillStyle = '#e57373';
    for(let i = 0; i < 5; i++){
      const a = i/5 * Math.PI*2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a)*3, y + Math.sin(a)*3, 2, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff59d';
    ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI*2); ctx.fill();
  },

  drawBones(ctx, x, y){
    ctx.strokeStyle = 'rgba(220,215,200,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y);
    ctx.moveTo(x - 3, y - 4); ctx.lineTo(x + 3, y + 4);
    ctx.stroke();
  },

  drawBanner(ctx, x, y, t){
    ctx.strokeStyle = '#6a4a2a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 26); ctx.stroke();
    const wave = Math.sin(t*3 + x) * 2;
    ctx.fillStyle = '#a52a2a';
    ctx.beginPath();
    ctx.moveTo(x, y - 26);
    ctx.lineTo(x + 16 + wave, y - 22);
    ctx.lineTo(x + 14 + wave, y - 12);
    ctx.lineTo(x, y - 16);
    ctx.closePath(); ctx.fill();
  },

  drawPlaque(ctx, text, x, y, color){
    ctx.font = '12px "PingFang HK","Microsoft JhengHei",sans-serif';
    const w = ctx.measureText(text).width + 16;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(x - 4, y - 14, w, 20, 4);
    ctx.fill();
    ctx.fillStyle = color || '#fff';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + 4, y);
  },

  // ============ 门派区 ============
  drawSect(ctx){
    const deco = GAME_DATA.SECT_DECO;
    const W = GAME_DATA.CANVAS_W, H = GAME_DATA.CANVAS_H;
    const t = performance.now()/1000;

    // 地面
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, deco.ground[0]);
    g.addColorStop(1, deco.ground[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 网格
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

    // 远山
    deco.mountains.forEach(m => {
      ctx.fillStyle = 'rgba(70,95,75,0.5)';
      ctx.beginPath();
      ctx.moveTo(m.x - 60*m.s, 80);
      ctx.lineTo(m.x, 8*m.s);
      ctx.lineTo(m.x + 60*m.s, 80);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(180,200,180,0.35)';
      ctx.beginPath();
      ctx.moveTo(m.x - 14*m.s, 30*m.s);
      ctx.lineTo(m.x, 8*m.s);
      ctx.lineTo(m.x + 14*m.s, 30*m.s);
      ctx.closePath();
      ctx.fill();
    });

    // 石板路
    ctx.fillStyle = 'rgba(160,150,130,0.28)';
    deco.path.forEach((p, i) => {
      ctx.beginPath();
      ctx.ellipse(p.x + Math.sin(i*3)*6, p.y, 16, 10, 0, 0, Math.PI*2);
      ctx.fill();
    });

    // 河流（岸 + 水）
    ctx.strokeStyle = '#5a4a33';
    ctx.lineWidth = 16;
    ctx.beginPath();
    const rv = deco.river.points;
    ctx.moveTo(rv[0].x, rv[0].y);
    for(let i=1;i<rv.length;i++) ctx.lineTo(rv[i].x, rv[i].y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,160,200,0.75)';
    ctx.lineWidth = 11;
    ctx.stroke();
    // 波光
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    const wob = Math.sin(t*1.5) * 3;
    ctx.beginPath();
    ctx.moveTo(90, 568 + wob); ctx.lineTo(150, 572 + wob);
    ctx.moveTo(220, 592 - wob); ctx.lineTo(280, 588 - wob);
    ctx.stroke();

    // 古屋
    deco.houses.forEach(h => this.drawHouse(ctx, h));

    // 树
    deco.trees.forEach(tr => this.drawTree(ctx, tr.x, tr.y, tr.s));

    // 灯笼
    deco.lanterns.forEach((l, i) => {
      const glow = 0.6 + Math.sin(t*2 + i*2) * 0.25;
      ctx.strokeStyle = '#4a3421';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x, l.y - 22); ctx.stroke();
      const rg = ctx.createRadialGradient(l.x, l.y - 26, 1, l.x, l.y - 26, 14);
      rg.addColorStop(0, 'rgba(255,180,80,' + (0.5*glow) + ')');
      rg.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(l.x, l.y - 26, 14, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#d84315';
      ctx.beginPath(); ctx.ellipse(l.x, l.y - 26, 5, 6.5, 0, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,150,0.9)';
      ctx.beginPath(); ctx.ellipse(l.x, l.y - 26, 2.5, 4, 0, 0, Math.PI*2); ctx.fill();
    });

    // NPC（火柴人造型）
    for(const npc of GAME_DATA.SECT_NPCS){
      this.drawFigure(ctx, {
        x: npc.x, y: npc.y, s: 0.72, color: npc.color,
        t, kind: npc.kind, idle: true
      });
      // 名字牌
      ctx.font = '11px "PingFang HK",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const nw = ctx.measureText(npc.name).width + 10;
      ctx.beginPath(); ctx.roundRect(npc.x - nw/2, npc.y + 6, nw, 15, 3); ctx.fill();
      ctx.fillStyle = npc.color;
      ctx.fillText(npc.name, npc.x, npc.y + 17);
    }

    // 接近提示
    if(this.npcHint){
      const txt = '点按打开 · ' + this.npcHint.name;
      ctx.font = '12px "PingFang HK",sans-serif';
      const w = ctx.measureText(txt).width + 18;
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.beginPath(); ctx.roundRect(this.npcHint.x - w/2, this.npcHint.y - 108, w, 22, 11); ctx.fill();
      ctx.fillStyle = '#ffd54f';
      ctx.textAlign = 'center';
      ctx.fillText(txt, this.npcHint.x, this.npcHint.y - 93);
    }

    // 名牌
    this.drawPlaque(ctx, '门派区 · 安全区', 14, 78, '#8ee6b0');

    // 传送阵
    const tp = GAME_DATA.TELEPORT.sectZone;
    this.drawTeleport(ctx, tp.x, tp.y, t);

    // 华山论剑传送阵
    if(Player.data.huashanUnlocked && !Player.data.huashanFirstClear){
      const h = GAME_DATA.TELEPORT.huashanGate;
      this.drawTeleport(ctx, h.x, h.y, t, '#ff5252');
      const bob = Math.sin(t*3) * 3;
      ctx.fillStyle = '#ff5252';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', h.x, h.y - 30 + bob);
      ctx.fillStyle = '#ffd54f';
      ctx.font = '11px "PingFang HK",sans-serif';
      ctx.fillText('华山论剑', h.x, h.y + 34);
    }
  },

  drawHouse(ctx, h){
    // 屋身
    ctx.fillStyle = '#6a4f38';
    ctx.fillRect(h.x, h.y, h.w, h.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(h.x, h.y, h.w, h.h);
    // 木梁
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    for(let i = 1; i < 3; i++){
      ctx.beginPath();
      ctx.moveTo(h.x + h.w*i/3, h.y + 2);
      ctx.lineTo(h.x + h.w*i/3, h.y + h.h - 2);
      ctx.stroke();
    }
    // 屋顶（双层）
    ctx.fillStyle = h.roof || '#5a3a28';
    ctx.beginPath();
    ctx.moveTo(h.x - 10, h.y);
    ctx.lineTo(h.x + h.w/2, h.y - 24);
    ctx.lineTo(h.x + h.w + 10, h.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(h.x - 6, h.y - 2);
    ctx.lineTo(h.x + h.w/2, h.y - 22);
    ctx.lineTo(h.x + h.w/2, h.y - 16);
    ctx.lineTo(h.x - 2, h.y - 2);
    ctx.closePath(); ctx.fill();
    // 门 + 窗
    ctx.fillStyle = '#2a1a0a';
    ctx.fillRect(h.x + h.w/2 - 8, h.y + h.h - 22, 16, 22);
    ctx.fillStyle = 'rgba(255,214,120,0.75)';
    ctx.fillRect(h.x + 10, h.y + 14, 12, 12);
    ctx.fillRect(h.x + h.w - 22, h.y + 14, 12, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.strokeRect(h.x + 10, h.y + 14, 12, 12);
    ctx.strokeRect(h.x + h.w - 22, h.y + 14, 12, 12);
  },

  drawTeleport(ctx, x, y, t, color){
    const c = color || '#90caf9';
    ctx.save();
    ctx.translate(x, y);
    // 外圈
    const pulse = 0.75 + Math.sin(t*4) * 0.25;
    ctx.globalAlpha = 0.35 * pulse;
    ctx.strokeStyle = c;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI*2); ctx.stroke();
    // 旋转弧
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 2.5;
    for(let i = 0; i < 3; i++){
      const a0 = t * 2 + i * (Math.PI*2/3);
      ctx.beginPath();
      ctx.arc(0, 0, 16, a0, a0 + 1.2);
      ctx.stroke();
    }
    // 中心光点
    ctx.globalAlpha = 0.5 + 0.3*pulse;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(0, 0, 5 + pulse*2, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  },

  // ============ 火柴人渲染（玩家/怪/Boss/NPC 共用） ============
  // opts: {x, y, s, color, t, atk, weapon, headband, horns, aura, hitFlash, sitting, kind, idle, facing}
  drawFigure(ctx, opt) {
  const {x, y, s, color, t, atk, weapon, sitting} = opt;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y+2, 15*s, 5*s, 0, 0, Math.PI*2); ctx.fill();
  
  if (sitting) {
    ctx.fillStyle = color; ctx.fillRect(x-12*s, y-16*s, 24*s, 16*s);
    ctx.fillStyle = '#ffcc80'; ctx.fillRect(x-7*s, y-28*s, 14*s, 14*s);
    return;
  }

  const legSwing = Math.sin(t*8) * 3 * s;
  ctx.fillStyle = '#222';
  ctx.fillRect(x - 8*s + legSwing, y - 12*s, 6*s, 12*s);
  ctx.fillRect(x + 2*s - legSwing, y - 12*s, 6*s, 12*s);

  ctx.fillStyle = color;
  ctx.fillRect(x - 8*s, y - 30*s, 16*s, 18*s);
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 8*s, y - 20*s, 16*s, 2*s);

  ctx.fillStyle = '#ffcc80'; ctx.fillRect(x - 7*s, y - 44*s, 14*s, 14*s);
  ctx.fillStyle = color; ctx.fillRect(x - 8*s, y - 46*s, 16*s, 4*s);
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 4*s, y - 38*s, 2*s, 2*s);
  ctx.fillRect(x + 2*s, y - 38*s, 2*s, 2*s);

  ctx.fillStyle = color;
  if(atk > 0){
    const reach = 15 * s * Math.sin(atk*Math.PI);
    ctx.fillRect(x + 8*s, y - 28*s + reach, 4*s, 14*s);
  } else {
    ctx.fillRect(x - 12*s, y - 28*s, 4*s, 14*s);
    ctx.fillRect(x + 8*s, y - 28*s, 4*s, 14*s);
  }
  
  if (weapon && weapon !== 'fist' && atk > 0) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 10*s, y - 28*s + 15*s*Math.sin(atk*Math.PI), 2*s, 20*s);
  }
},
   drawFigure(ctx, o){
    const x = o.x, y = o.y, s = o.s || 1;
    const t = o.t || 0;
    const color = o.hitFlash > 0 ? '#ffffff' : (o.color || '#fff');
    const headR = 12*s;
    const headY = y - 72*s;
    const bodyTop = y - 60*s;
    const bodyBot = y - 26*s;
    const walking = !o.idle && !o.sitting;
    const legSwing = walking ? Math.sin(t*9)*7*s : 0;
    const armSwing = walking ? Math.sin(t*9+Math.PI)*5*s : 0;
    const atk = o.atk || 0; // 0-1 出拳进度

    // 光环（Boss）
    if(o.aura){
      const rg = ctx.createRadialGradient(x, y-45*s, 4, x, y-45*s, 52*s);
      rg.addColorStop(0, 'rgba(255,40,40,0.30)');
      rg.addColorStop(1, 'rgba(255,40,40,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(x, y-45*s, 52*s, 0, Math.PI*2); ctx.fill();
    }

    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x, y+2, 20*s, 5.5*s, 0, 0, Math.PI*2); ctx.fill();

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 5.5*s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if(o.sitting || o.kind === 'meditate'){
      // 打坐：盘腿 + 双手放膝
      ctx.beginPath(); ctx.ellipse(x, y - 6*s, 16*s, 7*s, 0, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, bodyTop); ctx.lineTo(x, bodyBot + 4*s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, bodyTop + 10*s); ctx.lineTo(x - 13*s, bodyBot); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, bodyTop + 10*s); ctx.lineTo(x + 13*s, bodyBot); ctx.stroke();
    } else {
      // 脚
      ctx.beginPath(); ctx.moveTo(x, bodyBot); ctx.lineTo(x - 9*s + legSwing, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, bodyBot); ctx.lineTo(x + 9*s - legSwing, y); ctx.stroke();
      // 身（梯形：肩宽）
      ctx.beginPath(); ctx.moveTo(x, bodyTop); ctx.lineTo(x, bodyBot); ctx.stroke();
      ctx.lineWidth = 7*s;
      ctx.beginPath(); ctx.moveTo(x - 7*s, bodyTop + 3*s); ctx.lineTo(x + 7*s, bodyTop + 3*s); ctx.stroke();
      ctx.lineWidth = 5.5*s;
    }

    // 手臂 + 武器
   const shoulderY = bodyTop + 8 * s;
    if (atk > 0) {
      // 出招：右拳大幅前伸、身体前倾
      const reach = 44 * s * Math.sin(Math.min(1, atk) * Math.PI);
      const lean = reach * 0.25;
      const hx = x + 10 * s + reach,
        hy = shoulderY + reach * 0.15;
      ctx.beginPath();
      ctx.moveTo(x, shoulderY);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      // 拳风
      ctx.beginPath();
      ctx.arc(hx + 3 * s, hy, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
      // 左手后摆
      ctx.beginPath();
      ctx.moveTo(x, shoulderY);
      ctx.lineTo(x - 14 * s, shoulderY + 16 * s);
      ctx.stroke();
      if (o.weapon && o.weapon !== "fist")
        this.drawWeapon(ctx, o.weapon, hx, hy, s, "atk", lean);
    } else {
      // 站立：右手持武器下垂，左手自然摆
      ctx.beginPath();
      ctx.moveTo(x, shoulderY);
      ctx.lineTo(x + 12 * s + armSwing, shoulderY + 18 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, shoulderY);
      ctx.lineTo(x - 12 * s - armSwing, shoulderY + 18 * s);
      ctx.stroke();
      if (o.weapon && o.weapon !== "fist") {
        this.drawWeapon(
          ctx,
          o.weapon,
          x + 12 * s + armSwing,
          shoulderY + 18 * s,
          s,
          "idle"
        );
      }
    }

    // 头
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.arc(x, headY, headR, 0, Math.PI * 2);
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = o.hitFlash > 0 ? "#fff" : "rgba(20,20,20,0.85)";
    ctx.beginPath();
    ctx.arc(x - 4 * s, headY - 1 * s, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 4 * s, headY - 1 * s, 1.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;

    // 头巾（门派色）
    if (o.headband) {
      ctx.strokeStyle = o.headband;
      ctx.lineWidth = 4.5 * s;
      ctx.beginPath();
      ctx.arc(x, headY - 2 * s, headR + 1, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      // 巾尾
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath();
      ctx.moveTo(x - headR, headY - 3 * s);
      ctx.lineTo(x - headR - 6 * s, headY + 6 * s);
      ctx.stroke();
      ctx.strokeStyle = color;
    }

    // 角（Boss）
    if (o.horns) {
      ctx.fillStyle = o.hitFlash > 0 ? "#fff" : "#3a2a2a";
      ctx.beginPath();
      ctx.moveTo(x - headR * 0.85, headY - headR * 0.5);
      ctx.lineTo(x - headR * 1.5, headY - headR * 1.7);
      ctx.lineTo(x - headR * 0.35, headY - headR * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + headR * 0.85, headY - headR * 0.5);
      ctx.lineTo(x + headR * 1.5, headY - headR * 1.7);
      ctx.lineTo(x + headR * 0.35, headY - headR * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
    }

    // NPC 专属造型
    if (o.kind === "master") {
      // 长白胡须
      ctx.strokeStyle = "rgba(240,240,240,0.9)";
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(x, headY + headR * 0.7);
      ctx.lineTo(x, headY + headR * 2.1);
      ctx.stroke();
      ctx.strokeStyle = color;
      // 拄杖
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(x + 16 * s, shoulderY - 4 * s);
      ctx.lineTo(x + 18 * s, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 16 * s, shoulderY - 6 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === "trainer") {
      // 发髻
      ctx.beginPath();
      ctx.arc(x, headY - headR - 2 * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === "crafter") {
      // 围裙 + 背后大锤
      ctx.fillStyle = "rgba(90,60,35,0.9)";
      ctx.beginPath();
      ctx.moveTo(x - 8 * s, bodyTop + 6 * s);
      ctx.lineTo(x + 8 * s, bodyTop + 6 * s);
      ctx.lineTo(x + 6 * s, bodyBot + 2 * s);
      ctx.lineTo(x - 6 * s, bodyBot + 2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.save();
      ctx.translate(x - 14 * s, shoulderY + 2 * s);
      ctx.rotate(-0.6);
      ctx.fillRect(-1.5 * s, -14 * s, 3 * s, 14 * s);
      ctx.fillRect(-5 * s, -18 * s, 10 * s, 7 * s);
      ctx.restore();
    } else if (o.kind === "challenge") {
      // 背后交叉双剑
      ctx.save();
      ctx.translate(x, shoulderY + 6 * s);
      ctx.strokeStyle = "rgba(220,225,235,0.85)";
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath();
      ctx.moveTo(-12 * s, 12 * s);
      ctx.lineTo(10 * s, -14 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(12 * s, 12 * s);
      ctx.lineTo(-10 * s, -14 * s);
      ctx.stroke();
      ctx.restore();
    }
  },

  // 武器：sword 幼长白线 / blade 粗短线 / staff 长棍 / whip 波浪线
  drawWeapon(ctx, type, hx, hy, s, pose, lean) {
    ctx.save();
    ctx.translate(hx, hy);
    if (pose === "atk") {
      // 出招时武器向前（水平）
      if (type === "sword") {
        ctx.strokeStyle = "#e8ecf4";
        ctx.lineWidth = 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(26 * s, 0);
        ctx.stroke();
        ctx.strokeStyle = "#8a6a3a";
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        ctx.moveTo(-2 * s, -3 * s);
        ctx.lineTo(-2 * s, 3 * s);
        ctx.stroke();
      } else if (type === "blade") {
        ctx.strokeStyle = "#d8dce4";
        ctx.lineWidth = 5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(15 * s, 0);
        ctx.stroke();
      } else if (type === "staff") {
        ctx.strokeStyle = "#7a5a34";
        ctx.lineWidth = 3.5 * s;
        ctx.beginPath();
        ctx.moveTo(-8 * s, 0);
        ctx.lineTo(34 * s, 0);
        ctx.stroke();
      } else if (type === "whip") {
        ctx.strokeStyle = "#c9803a";
        ctx.lineWidth = 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 1; i <= 4; i++) {
          ctx.lineTo(i * 8 * s, Math.sin(i * 2.2) * 5 * s);
        }
        ctx.stroke();
      }
    } else {
      // 待机：武器下垂（竖）
      if (type === "sword") {
        ctx.strokeStyle = "#e8ecf4";
        ctx.lineWidth = 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(2 * s, 28 * s);
        ctx.stroke();
      } else if (type === "blade") {
        ctx.strokeStyle = "#d8dce4";
        ctx.lineWidth = 5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(1 * s, 16 * s);
        ctx.stroke();
      } else if (type === "staff") {
        ctx.strokeStyle = "#7a5a34";
        ctx.lineWidth = 3.5 * s;
        ctx.beginPath();
        ctx.moveTo(0, -14 * s);
        ctx.lineTo(0, 32 * s);
        ctx.stroke();
      } else if (type === "whip") {
        ctx.strokeStyle = "#c9803a";
        ctx.lineWidth = 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 1; i <= 3; i++) {
          ctx.lineTo(Math.sin(i * 2.2) * 4 * s, i * 9 * s);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  },
};

window.GameMap = GameMap;
