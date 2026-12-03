/* ============================================================
   map.js — 三场景、门派区、障碍碰撞、传送点、NPC 绘制
   ============================================================ */

const GameMap = {
  currentZone: 'hunt',    // 'hunt' 或 'sect'
  currentScene: 'bridge', // bridge / forest / cliff
  teleportCooldown: 0,
  npcHint: null,

  // ===== 进入区域 =====
  enterHunt(){
    this.currentZone = 'hunt';
    // 随机场景
    const scenes = ['bridge','forest','cliff'];
    this.currentScene = scenes[Math.floor(Math.random()*scenes.length)];
    Combat.reset();
     // 【新增這行】每次進入打怪區，波次歸零，避免難度累積太高
    Player.data.waveCount = 0; 

    // 生成第一波
    Game.spawnWave();
    // Boss 位置
    const map = GAME_DATA.MAPS[this.currentScene];
    Combat.spawnBoss(map.bossPos.x, map.bossPos.y, 0);
    // 玩家位置
    Player.data.hp = Math.min(Player.data.maxHp, Player.data.hp);
    if(window.Game) Game.playerPos = { x:200, y:80 };
  },

  enterSect(){
    this.currentZone = 'sect';
    Combat.reset();
    if(window.Game) Game.playerPos = { x:200, y:100 };
  },

  // ===== 碰撞（纯障碍矩形） =====
  isBlocked(x, y, r){
    if(this.currentZone !== 'hunt') return false;
    const map = GAME_DATA.MAPS[this.currentScene];
    const obs = map.obstacles;
    for(const o of obs){
      if(x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.h){
        return true;
      }
    }
    // 画布边界
    if(x < r || x > GAME_DATA.CANVAS_W - r) return true;
    if(y < r || y > GAME_DATA.CANVAS_H - r) return true;
    return false;
  },

  // ===== 玩家移动 =====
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
      if(Math.hypot(p.x - t.x, p.y - t.y) < 50){
        this.teleportCooldown = 1.5;
        UI.showTeleportHint();
        setTimeout(() => { this.enterSect(); Game.save(); }, 400);
      }
    } else {
      // 门派区：上方传送点去返打怪区
      const t = tp.sectZone;
      if(Math.hypot(p.x - t.x, p.y - t.y) < 50){
        this.teleportCooldown = 1.5;
        UI.showTeleportHint();
        setTimeout(() => { this.enterHunt(); Game.save(); }, 400);
      }
      // 华山论剑传送点（解锁后）
      if(Player.data.huashanUnlocked && !Player.data.huashanFirstClear){
        const h = tp.huashanGate;
        if(Math.hypot(p.x - h.x, p.y - h.y) < 30){
          this.teleportCooldown = 1.5;
          UI.showTeleportHint();
          setTimeout(() => { Game.startHuashan(); }, 400);
        }
      }
    }
  },

  // ===== NPC 接近判定 =====
  checkNPC(){
    if(this.currentZone !== 'sect'){ this.npcHint = null; return; }
    const p = window.Game.playerPos;
    let near = null;
    for(const npc of GAME_DATA.SECT_NPCS){
      if(Math.hypot(p.x - npc.x, p.y - npc.y) < 45){ near = npc; break; }
    }
    this.npcHint = near;
  },

  // ===== 绘制 =====
  draw(ctx){
    if(this.currentZone === 'hunt') this.drawHunt(ctx);
    else this.drawSect(ctx);
  },

  drawHunt(ctx){
    const map = GAME_DATA.MAPS[this.currentScene];
    const W = GAME_DATA.CANVAS_W, H = GAME_DATA.CANVAS_H;

    // 底色
    ctx.fillStyle = map.bgColor;
    ctx.fillRect(0, 0, W, H);

    // 网格
    ctx.strokeStyle = map.gridColor;
    ctx.lineWidth = 1;
    for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

    // 场景名
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(map.name, 12, 72);

    // 障碍（悬崖）
    ctx.fillStyle = '#1a1a1a';
    for(const o of map.obstacles){
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 1;
      ctx.strokeRect(o.x, o.y, o.w, o.h);
      // 碎石纹理
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for(let i=0;i<o.w;i+=30){
        for(let j=0;j<o.h;j+=30){
          ctx.fillRect(o.x+i+2, o.y+j+2, 6, 6);
        }
      }
      ctx.fillStyle = '#1a1a1a';
    }

    // 独木桥高亮
    if(map.bridge){
      ctx.fillStyle = 'rgba(139,105,20,0.4)';
      ctx.fillRect(map.bridge.x, map.bridge.y, map.bridge.w, map.bridge.h);
    }

    // 树林（装饰）
    if(map.trees){
      for(const t of map.trees){
        ctx.fillStyle = '#1a3a1a';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 18, 0, Math.PI*2);
        ctx.fill();
        ctx.fillStyle = '#3a2a1a';
        ctx.fillRect(t.x-2, t.y+10, 4, 10);
      }
    }

    // 传送点
    const tp = GAME_DATA.TELEPORT.huntZone;
    this.drawTeleport(ctx, tp.x, tp.y, performance.now()/1000);
  },

  drawSect(ctx){
    const deco = GAME_DATA.SECT_DECO;
    const W = GAME_DATA.CANVAS_W, H = GAME_DATA.CANVAS_H;

    // 底色
    ctx.fillStyle = deco.bgColor;
    ctx.fillRect(0, 0, W, H);

    // 网格
    ctx.strokeStyle = deco.gridColor;
    ctx.lineWidth = 1;
    for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

    // 远山
    for(const m of deco.mountains){
      ctx.fillStyle = 'rgba(80,100,80,0.35)';
      ctx.beginPath();
      ctx.moveTo(m.x-50*m.s, 60);
      ctx.lineTo(m.x, 10*m.s);
      ctx.lineTo(m.x+50*m.s, 60);
      ctx.closePath();
      ctx.fill();
    }

    // 河流
    ctx.strokeStyle = 'rgba(80,160,200,0.45)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    const rv = deco.river.points;
    ctx.moveTo(rv[0].x, rv[0].y);
    for(let i=1;i<rv.length;i++) ctx.lineTo(rv[i].x, rv[i].y);
    ctx.stroke();

    // 古屋
    for(const h of deco.houses){
      // 屋身
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(h.x, h.y, h.w, h.h);
      // 屋顶
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath();
      ctx.moveTo(h.x-8, h.y);
      ctx.lineTo(h.x + h.w/2, h.y-20);
      ctx.lineTo(h.x + h.w + 8, h.y);
      ctx.closePath();
      ctx.fill();
      // 门
      ctx.fillStyle = '#2a1a0a';
      ctx.fillRect(h.x + h.w/2 - 6, h.y + h.h - 18, 12, 18);
    }

    // 安全区提示
    ctx.fillStyle = 'rgba(105,240,174,0.5)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('门派区 · 安全区', 12, 72);

    // NPC
    for(const npc of GAME_DATA.SECT_NPCS){
      ctx.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(npc.icon, npc.x, npc.y);
      ctx.fillStyle = '#e0e0e0';
      ctx.font = '11px sans-serif';
      ctx.fillText(npc.name, npc.x, npc.y + 18);
    }

    // NPC 提示
    if(this.npcHint){
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      const txt = '👆 ' + this.npcHint.name;
      ctx.font = '13px sans-serif';
      const w = ctx.measureText(txt).width + 20;
      ctx.fillRect(this.npcHint.x - w/2, this.npcHint.y - 52, w, 22);
      ctx.fillStyle = '#ffd54f';
      ctx.textAlign = 'center';
      ctx.fillText(txt, this.npcHint.x, this.npcHint.y - 36);
    }

    // 传送点（上方，去返打怪区）
    const tp = GAME_DATA.TELEPORT.sectZone;
    this.drawTeleport(ctx, tp.x, tp.y, performance.now()/1000);

    // 华山论剑传送点
    if(Player.data.huashanUnlocked && !Player.data.huashanFirstClear){
      const h = GAME_DATA.TELEPORT.huashanGate;
      this.drawTeleport(ctx, h.x, h.y, performance.now()/1000, '#ff1744');
      ctx.fillStyle = '#ff1744';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', h.x, h.y - 32);
      ctx.fillStyle = '#ffd54f';
      ctx.font = '11px sans-serif';
      ctx.fillText('华山论剑', h.x, h.y + 30);
    }
  },

  drawTeleport(ctx, x, y, t, color){
    const c = color || '#90caf9';
    ctx.save();
    ctx.translate(x, y);
    const pulse = 0.7 + Math.sin(t*4)*0.3;
    ctx.strokeStyle = c.replace(')', ','+pulse+')').replace('rgb','rgba');
    if(!c.startsWith('#')){ ctx.strokeStyle = c; ctx.globalAlpha = pulse; }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI*2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.rotate(t);
    ctx.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌀', 0, 10);
    ctx.restore();
  }
};

window.GameMap = GameMap;
