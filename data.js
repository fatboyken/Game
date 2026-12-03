/* ============================================================
   data.js — 所有静态数据：门派、招式、数值、掉落、地图、称号
   （平衡修订版：前期緩坡、掉率提升、場景裝飾數據）
   ============================================================ */

const GAME_DATA = {};

// ===== 画布 / 基础 =====
GAME_DATA.CANVAS_W = 400;
GAME_DATA.CANVAS_H = 720;

// ===== 武功升级门槛（0→1 唔使钱） =====
GAME_DATA.SKILL_THRESHOLD = [50, 100, 300, 800, 2000]; // 由当前级升下一级所需熟练度
GAME_DATA.SKILL_MONEY     = [0, 50, 150, 400, 1000];    // 由当前级升下一级所需铜钱
GAME_DATA.SKILL_POWER     = [1.0, 1.3, 1.7, 2.2, 3.0];  // 各级威力系数
GAME_DATA.SKILL_WEIGHT    = [40, 30, 18, 9, 3];          // 各级出招权重
GAME_DATA.SKILL_CD        = [1.0, 1.3, 1.7, 2.2, 3.0];   // 各级冷却（秒）
GAME_DATA.XIAOXIAMI_COEF  = 0.6; // 小虾米拳门槛系数

// ===== 学点掉落（打怪） =====
GAME_DATA.XP_DROP = { mob: 2, elite: 6, boss: 20 };

// ===== 残章/秘籍/宝典加熟练度 =====
GAME_DATA.BOOK_PROF = { '残章': 10, '秘籍': 50, '宝典': 250 };

// ===== 九大类 =====
GAME_DATA.BOOK_CATEGORIES = ['拳法','指法','掌法','剑法','刀法','棍法','鞭法','身法','内功'];

// ===== 武器画法（按武功类型） =====
GAME_DATA.WEAPON_BY_TYPE = {
  '剑法': 'sword',   // 幼长白线
  '刀法': 'blade',   // 粗短线
  '棍法': 'staff',   // 长棍
  '鞭法': 'whip',    // 波浪线
  '拳法': 'fist', '掌法': 'fist', '指法': 'fist'
};

// 从所有门派招式建「招式名 → 类型」查询表
GAME_DATA.SKILL_TYPE_MAP = {};
GAME_DATA.SECTS_SOURCE = null; // 占位，下面填完门派后生成

// ===== 掉落权重（总池 1000 份） =====
// 残章 10% = 100，秘籍 8% = 80，宝典 2.5% = 25
GAME_DATA.DROP = {
  '残章': {
    totalWeight: 100,
    inner: { '拳法':14,'指法':14,'掌法':14,'剑法':14,'刀法':14,'棍法':14,'鞭法':14,'身法':1,'内功':1 }
  },
  '秘籍': {
    totalWeight: 80,
    inner: { '拳法':10,'指法':10,'掌法':10,'剑法':10,'刀法':10,'棍法':10,'鞭法':10,'身法':5,'内功':5 }
  },
  '宝典': {
    totalWeight: 25,
    inner: { '拳法':3,'指法':3,'掌法':3,'剑法':3,'刀法':3,'棍法':3,'鞭法':3,'身法':0.5,'内功':0.5 }
  }
};
GAME_DATA.DROP_TOTAL_WEIGHT = 1000;

// ===== 拜师帖 =====
GAME_DATA.JOIN_TICKET_DROP_RATE = 0.08; // 未拜师时，每杀一只小怪 8%
GAME_DATA.JOIN_TICKET_PITY = 10;        // 最多 10 杀必掉一张（保底）

// ===== 五属性 =====
GAME_DATA.ATTRS = [
  { key:'arm',  name:'臂力', desc:'攻击 +0.3%/点，背包 +1 格/点' },
  { key:'bone', name:'筋骨', desc:'血上限 +0.4%/点，防御 +0.2%/点' },
  { key:'agi',  name:'机敏', desc:'闪避 +0.3%/点，命中 +0.2%/点，冷却 -0.1%/点' },
  { key:'luck', name:'福缘', desc:'掉率 +0.25%/点' },
  { key:'wit',  name:'悟性', desc:'学点折扣 -0.25%/点' }
];
GAME_DATA.ATTR_MAX = 100;

// ===== 洗点价钱（按已洗点数递增） =====
GAME_DATA.WASH_COST = [30, 60, 120]; // 1-20 / 21-50 / 51-100

// ===== 背包 =====
GAME_DATA.BAG_BASE = 30;
GAME_DATA.BAG_TEMP = 3;
GAME_DATA.BAG_UP_COST = [50, 100, 200, 400]; // 31-40 / 41-50 / 51-60 / 61-70
GAME_DATA.BAG_UP_MAX = 70;

// ===== 小怪 / 精英 / Boss 基础值（1-5级） =====
GAME_DATA.MONSTER_BASE = {
  hp: 50, atk: 3, def: 0, speed: 55
};
GAME_DATA.MONSTER_GROWTH = {
  hp: [50, 65, 85, 110, 145],
  atk: [3, 4, 5, 6, 7]
};
GAME_DATA.ELITE = { hpMul: 3, atkMul: 1.4, defAdd: 0.08 };
GAME_DATA.BOSS = { mul: 1.6 }; // Boss = 精英 ×1.6

// Boss 连杀成长
GAME_DATA.BOSS_STREAK = [
  { hp:1.0,  atk:1.0,  def:1.0,  spd:1.0,  drop:null },
  { hp:1.2,  atk:1.12, def:1.1,  spd:1.05, drop:null },
  { hp:1.5,  atk:1.25, def:1.2,  spd:1.10, drop:'+1残章' },
  { hp:1.9,  atk:1.45, def:1.3,  spd:1.15, drop:'+1秘籍', rare:0.02 },
  { hp:2.4,  atk:1.7,  def:1.4,  spd:1.20, drop:'+1秘籍', rare:0.06 },
  { hp:3.0,  atk:2.0,  def:1.5,  spd:1.25, drop:'+1秘籍', rare:0.12 }
];

// ===== 波次 =====
GAME_DATA.WAVE = {
  min: 3, max: 10, nextDelay: 5, eliteEvery: 5,
  eliteEscortMin: 3, eliteEscortMax: 5,
  chaseRange: 200,
  earlyWaves: 3,   // 前 3 波數量減少（新手緩坡）
  earlyMin: 2, earlyMax: 4
};

// ===== 回血 =====
GAME_DATA.HEAL = {
  clearWave: 0.08,
  dodge: 0.02,
  outOfCombatSec: 5,
  outOfCombatPerSec: 0.01,
  killBoss: 0.15
};

// ===== 门派 =====
GAME_DATA.SECTS = [
  {
    id:'shaolin', name:'少林', color:'#ffd54f',
    outerA:[
      {name:'罗汉拳',type:'拳法'}, {name:'韦陀掌',type:'掌法'},
      {name:'般若掌',type:'掌法'}, {name:'大力金刚掌',type:'掌法'},
      {name:'须弥山神掌',type:'掌法'}
    ],
    outerB:[
      {name:'少林棍法',type:'棍法'}, {name:'韦陀棍法',type:'棍法'},
      {name:'疯魔棍法',type:'棍法'}, {name:'普渡杖法',type:'棍法'},
      {name:'罗汉棍阵',type:'棍法'}
    ],
    inner:'易筋经',
    movement:'梅花桩步'
  },
  {
    id:'wudang', name:'武当', color:'#90caf9',
    outerA:[
      {name:'武当长拳',type:'拳法'}, {name:'绵掌',type:'掌法'},
      {name:'虎爪绝户手',type:'拳法'}, {name:'震山掌',type:'掌法'},
      {name:'太极拳',type:'拳法'}
    ],
    outerB:[
      {name:'柔云剑法',type:'剑法'}, {name:'神门十三剑',type:'剑法'},
      {name:'太极剑',type:'剑法'}, {name:'真武剑',type:'剑法'},
      {name:'太极神剑',type:'剑法'}
    ],
    inner:'纯阳无极功',
    movement:'梯云纵'
  },
  {
    id:'huashan', name:'华山', color:'#e0e0e0',
    outerA:[
      {name:'华山剑法',type:'剑法'}, {name:'淑女剑',type:'剑法'},
      {name:'冲灵剑法',type:'剑法'}, {name:'夺命三仙剑',type:'剑法'},
      {name:'独孤九剑',type:'剑法'}
    ],
    outerB:[
      {name:'华山长拳',type:'拳法'}, {name:'劈石拳',type:'拳法'},
      {name:'破玉拳',type:'拳法'}, {name:'混元掌',type:'掌法'},
      {name:'混元霹雳掌',type:'掌法'}
    ],
    inner:'紫霞神功',
    movement:'紫霞凌虚步'
  },
  {
    id:'gaibang', name:'丐帮', color:'#a1887f',
    outerA:[
      {name:'太祖长拳',type:'拳法'}, {name:'莲花掌',type:'掌法'},
      {name:'铜锤手',type:'拳法'}, {name:'缠丝擒拿手',type:'拳法'},
      {name:'降龙十八掌',type:'掌法'}
    ],
    outerB:[
      {name:'丐帮棍法',type:'棍法'}, {name:'三十六路棍',type:'棍法'},
      {name:'疯魔杖法',type:'棍法'}, {name:'缠丝棒法',type:'棍法'},
      {name:'天下无狗',type:'棍法'}
    ],
    inner:'降龙伏虎功',
    movement:'逍遥游'
  },
  {
    id:'gumu', name:'古墓', color:'#ce93d8',
    outerA:[
      {name:'古墓拳法',type:'拳法'}, {name:'素女拳法',type:'拳法'},
      {name:'赤炼神掌',type:'掌法'}, {name:'朝英绝情掌',type:'掌法'},
      {name:'黯然销魂掌',type:'掌法'}
    ],
    outerB:[
      {name:'玉女剑法',type:'剑法'}, {name:'全真剑法',type:'剑法'},
      {name:'玉女素心剑',type:'剑法'}, {name:'玉女清心剑',type:'剑法'},
      {name:'九阴真经剑',type:'剑法'}
    ],
    inner:'玉女心经',
    movement:'天罗地网势'
  }
];

// 生成 招式名 → 类型 查询表
GAME_DATA.SECTS.forEach(s => {
  s.outerA.forEach(o => GAME_DATA.SKILL_TYPE_MAP[o.name] = o.type);
  s.outerB.forEach(o => GAME_DATA.SKILL_TYPE_MAP[o.name] = o.type);
});

// ===== 初始武功 =====
GAME_DATA.STARTER_SKILL = {
  name:'小虾米拳', type:'拳法', branch:'starter', tier:0
};

// ===== 门派大师兄 1-5 级称号 =====
GAME_DATA.MASTER_TITLES = ['记名弟子','入门弟子','亲传弟子','首席弟子','门派大师兄'];

// ===== 跨门派镇派称号 =====
GAME_DATA.ZHEN_TITLES = {
  shaolin:'镇少林', wudang:'镇武当', huashan:'镇华山',
  gaibang:'镇丐帮', gumu:'镇古墓'
};

// ===== 大师兄挑战奖励（按等级） =====
GAME_DATA.MASTER_REWARD = [
  { xp:2000,  money:300,  book:'秘籍', count:1 },
  { xp:4000,  money:600,  book:'秘籍', count:1 },
  { xp:8000,  money:1200, book:'秘籍', count:2 },
  { xp:14000, money:2000, book:'宝典', count:1 },
  { xp:20000, money:3000, book:'宝典', count:3 }
];

// ===== 华山论剑 五绝 =====
GAME_DATA.FIVE_PEAKS = [
  { name:'王重阳', skill:'先天功',   type:'掌法', color:'#ffd54f' },
  { name:'黄药师', skill:'弹指神通', type:'指法', color:'#90caf9' },
  { name:'欧阳锋', skill:'蛤蟆功',   type:'掌法', color:'#9ccc65' },
  { name:'段智兴', skill:'一阳指',   type:'指法', color:'#ffcc80' },
  { name:'洪七公', skill:'降龙十八掌', type:'掌法', color:'#e0e0e0' }
];
GAME_DATA.FIVE_PEAKS_BASE_MUL = 0.7; // 五绝 = 跨门派 5 级 ×0.7
GAME_DATA.HUASHAN_REWARD = {
  title:'独孤求败', pills:10, books:5, money:50000
};
GAME_DATA.HUASHAN_REPEAT_REWARD = { pills:1, books:1, money:5000 };
GAME_DATA.HUASHAN_LEVEL_GROWTH = [
  { maxLv:10, mul:0.08 }, { maxLv:20, mul:0.05 }, { maxLv:999, mul:0.03 }
];
GAME_DATA.HUASHAN_MAX_PLAYER_LOCK = 2; // 最多 2 个 NPC 同时锁定玩家

// ===== 武林至尊奖励 =====
GAME_DATA.WULIN_REWARD = { xp:100000, pills:5 };

// ===== 三场景（障碍矩形，单位：画布像素；装饰纯画不碰撞） =====
GAME_DATA.MAPS = {
  // 场景1：独木桥峡谷 —— 两侧岩壁夹出走廊，中间深渊只有木桥可过
  bridge: {
    name:'独木桥峡谷',
    ground:['#4a3a28','#54432e'],       // 地面渐变色
    wall:['#3a2c1c','#2a1f12'],         // 岩壁色
    chasm:{ y:320, h:120 },             // 深渊带
    bridge:{ x:160, w:80 },               // 木桥（唯一通道）
    obstacles:[
      { x:0,   y:0,   w:110, h:720 },    // 左岩壁
      { x:290, y:0,   w:110, h:720 },    // 右岩壁
      { x:0,   y:320, w:160, h:120 },    // 深渊左段
      { x:240, y:320, w:160, h:120 }     // 深渊右段
    ],
    playerSpawn:{ x:200, y:640 },
    bossPos:{ x:200, y:110 },
    enemyZone:{ x:125, y:80, w:150, h:190 },
    decor:{
      rocks:[{x:130,y:250,s:1},{x:270,y:500,s:0.8},{x:135,y:560,s:0.7},{x:262,y:180,s:0.9}],
      grass:[{x:150,y:200},{x:250,y:240},{x:145,y:480},{x:255,y:580},{x:200,y:180},{x:180,y:520}],
      banners:[{x:160,y:315},{x:240,y:315}]
    }
  },
  // 场景2：密林埋伏 —— 开阔草地，大石卡位，树丛环绕
  forest: {
    name:'密林埋伏',
    ground:['#2e4028','#38502f'],
    wall:null,
    chasm:null,
    bridge:null,
    obstacles:[
      { x:60,  y:210, w:80, h:64, kind:'rock' },
      { x:250, y:390, w:90, h:72, kind:'rock' },
      { x:95,  y:500, w:70, h:56, kind:'rock' }
    ],
    playerSpawn:{ x:200, y:640 },
    bossPos:{ x:320, y:120 },
    enemyZone:{ x:70, y:100, w:260, h:220 },
    decor:{
      trees:[{x:36,y:90,s:1.2},{x:364,y:80,s:1},{x:30,y:330,s:0.9},{x:368,y:330,s:1.1},{x:40,y:620,s:1},{x:360,y:610,s:1.2},{x:120,y:60,s:0.8},{x:290,y:56,s:0.9}],
      grass:[{x:160,y:180},{x:230,y:150},{x:180,y:330},{x:260,y:300},{x:150,y:430},{x:240,y:520},{x:190,y:580},{x:300,y:200},{x:110,y:300}],
      flowers:[{x:170,y:220},{x:250,y:250},{x:140,y:380},{x:280,y:470},{x:200,y:480}]
    }
  },
  // 场景3：断崖回廊 —— 横向深渊拦腰，只余左右窄路可绕行
  cliff: {
    name:'断崖回廊',
    ground:['#463a30','#51443a'],
    wall:null,
    chasm:{ y:330, h:70 },
    bridge:null,
    obstacles:[
      { x:70, y:330, w:260, h:70 }         // 深渊中段（左右留窄路）
    ],
    playerSpawn:{ x:200, y:640 },
    bossPos:{ x:200, y:90 },
    enemyZone:{ x:70, y:80, w:260, h:190 },
    decor:{
      rocks:[{x:60,y:300,s:0.9},{x:330,y:310,s:1},{x:80,y:430,s:0.7},{x:320,y:420,s:0.8},{x:50,y:180,s:0.8},{x:350,y:190,s:0.7}],
      grass:[{x:150,y:260},{x:260,y:280},{x:120,y:470},{x:250,y:460},{x:180,y:560},{x:300,y:560},{x:30,y:480},{x:370,y:470}],
      bones:[{x:180,y:355},{x:230,y:365}]
    }
  }
};

// ===== 传送点 =====
GAME_DATA.TELEPORT = {
  huntZone:  { x:200, y:672 }, // 打怪区下方（去门派区）
  sectZone:  { x:200, y:64  }, // 门派区上方（去打怪区）
  huashanGate:{ x:200, y:640 } // 门派区下方，解锁后出现
};

// ===== 门派区装饰（纯装饰，唔阻路） =====
GAME_DATA.SECT_DECO = {
  ground:['#31402c','#3a4d33'],
  houses:[
    {x:60,  y:170, w:76, h:54, roof:'#5a3a28'},
    {x:264, y:150, w:80, h:56, roof:'#5a3a28'},
    {x:150, y:430, w:96, h:62, roof:'#6a4030'}
  ],
  trees:[{x:40,y:100,s:1.1},{x:360,y:96,s:0.9},{x:36,y:400,s:1},{x:362,y:420,s:1.1}],
  mountains:[{x:70,y:30,s:1},{x:330,y:26,s:0.85}],
  river:{ points:[{x:0,y:585},{x:110,y:560},{x:260,y:600},{x:400,y:570}] },
  lanterns:[{x:120,y:280},{x:280,y:280},{x:200,y:380}],
  path:[{x:200,y:120},{x:200,y:200},{x:200,y:280},{x:200,y:360},{x:200,y:430}]
};

// ===== NPC（门派区；kind 决定火柴人造型） =====
GAME_DATA.SECT_NPCS = [
  { id:'challenge', name:'挑战', x:200, y:170, kind:'challenge', color:'#ef5350', action:'challenge' },
  { id:'master',  name:'掌门',  x:104, y:300, kind:'master',  color:'#ffd54f', action:'join' },
  { id:'trainer', name:'教头',  x:200, y:300, kind:'trainer', color:'#90caf9', action:'upgrade' },
  { id:'crafter', name:'铁匠',  x:294, y:300, kind:'crafter', color:'#bcaaa4', action:'craft' },
  { id:'meditate',name:'修炼',  x:200, y:528, kind:'meditate',color:'#69f0ae', action:'meditate' }
];

window.GAME_DATA = GAME_DATA;
