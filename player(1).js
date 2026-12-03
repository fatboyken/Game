/* ============================================================
   player.js — 玩家状态、属性、武功、背包、存档、升级、洗点、合成
   ============================================================ */

const Player = {
  data: null,

  // ===== 初始化 / 读档 =====
  init(){
    const saved = this.load();
    if(saved){
      this.data = saved;
      this.migrate();
    } else {
      this.data = this.fresh();
      this.save();
    }
  },

  fresh(){
    const attrs = {};
    GAME_DATA.ATTRS.forEach(a => attrs[a.key] = 0);
    const skills = {};
    const s = GAME_DATA.STARTER_SKILL;
    skills[s.name] = {
      name: s.name, type: s.type, branch: s.branch,
      tier: 0, prof: 0
    };
    return {
      version: 1,
      name: '江湖小虾米',
      sect: null,              // 门派 id 或 null
      attrs,
      freePoints: 0,           // 洗点退返嚟嘅自由点
      washedCount: 0,          // 已洗点数（计价用）
      skills,                  // { 武功名: {name,type,branch,tier,prof} }
      equipped: ['小虾米拳'],   // 勾选出战嘅外功名（最多4）；小虾米拳默认出战
      hp: 100, maxHp: 100,
      xp: 0, maxXp: 100000,
      money: 0,
      bag: {},                 // { '拳法残章': 数量, ... }
      bagExtra: 0,             // 用铜钱买嘅额外格数（0-40）
      titles: [],              // 已获得称号
      currentTitle: null,
      masterLevel: {},         // { 门派id: 已打赢到第几级 }
      zhenTitles: [],          // 已打赢嘅跨门派 id
      wulin: false,            // 有冇拎武林至尊
      huashanUnlocked: false,
      huashanLevel: 0,         // 五绝等级
      huashanFirstClear: false,
      killCount: 0,
      bossStreak: 0,
      waveCount: 0,
      ticketPity: 0,             // 拜师帖保底计数（未拜师）
      meditating: false
    };
  },

  // 兼容旧档
  migrate(){
    const d = this.data;
    if(!d.titles) d.titles = [];
    if(!d.masterLevel) d.masterLevel = {};
    if(!d.zhenTitles) d.zhenTitles = [];
    if(!d.bag) d.bag = {};
    if(!d.bagExtra) d.bagExtra = 0;
    if(typeof d.huashanLevel !== 'number') d.huashanLevel = 0;
    if(typeof d.washedCount !== 'number') d.washedCount = 0;
    if(typeof d.freePoints !== 'number') d.freePoints = 0;
    if(typeof d.ticketPity !== 'number') d.ticketPity = 0;
    if(!Array.isArray(d.equipped) || d.equipped.length === 0){
      d.equipped = ['小虾米拳'];
    }
  },

  save(){
    try{
      localStorage.setItem('jinyong_save_v1', JSON.stringify(this.data));
    }catch(e){}
  },

  load(){
    try{
      const raw = localStorage.getItem('jinyong_save_v1');
      if(!raw) return null;
      return JSON.parse(raw);
    }catch(e){ return null; }
  },

  reset(){
    localStorage.removeItem('jinyong_save_v1');
    this.data = this.fresh();
    this.save();
  },

  // ===== 门派 =====
  getSect(){
    if(!this.data.sect) return null;
    return GAME_DATA.SECTS.find(s => s.id === this.data.sect) || null;
  },

  // 拜师：消耗帖，其他帖消失
  joinSect(sectId){
    const d = this.data;
    if(d.sect) return { ok:false, msg:'已经拜入 '+this.getSect().name };
    const sect = GAME_DATA.SECTS.find(s => s.id === sectId);
    if(!sect) return { ok:false, msg:'门派不存在' };
    const ticketName = sect.name + '拜师帖';
    if((d.bag[ticketName] || 0) <= 0) return { ok:false, msg:'冇'+ticketName };

    d.sect = sectId;
    // 消耗该帖 + 其他门派帖消失
    GAME_DATA.SECTS.forEach(s => {
      const tn = s.name + '拜师帖';
      if(s.id === sectId) d.bag[tn] = (d.bag[tn] || 0) - 1;
      else delete d.bag[tn];
    });
    this.cleanBag();

    // 四招加入武功列表，全部 0 级
    sect.outerA.forEach(o => this.addSkill(o.name, o.type, 'A'));
    sect.outerB.forEach(o => this.addSkill(o.name, o.type, 'B'));
    this.addSkill(sect.inner, '内功', 'inner');
    this.addSkill(sect.movement, '身法', 'move');

    // 默认勾选前两招外功（如果未满4）
    this.autoEquipFirsts();

    this.recalcMaxHp();
    d.hp = d.maxHp;
    this.save();
    return { ok:true, msg:'拜入'+sect.name+'成功！' };
  },

  addSkill(name, type, branch){
    const d = this.data;
    if(d.skills[name]) return;
    d.skills[name] = { name, type, branch, tier:0, prof:0 };
  },

  autoEquipFirsts(){
    const d = this.data;
    if(!d.sect) return;
    const sect = this.getSect();
    const pool = [...sect.outerA, ...sect.outerB];
    const equipped = d.equipped.filter(n => d.skills[n]);
    for(const o of pool){
      if(equipped.length >= 4) break;
      if(d.skills[o.name] && !equipped.includes(o.name)) equipped.push(o.name);
    }
    d.equipped = equipped.slice(0, 4);
  },

  // ===== 武功 =====
  getSkill(name){ return this.data.skills[name] || null; },

  // 该武功「可练到嘅上限等级」：逐招解锁
  getSkillCap(name){
    const d = this.data;
    const sk = d.skills[name];
    if(!sk) return 0;
    if(sk.branch === 'starter' || sk.branch === 'inner' || sk.branch === 'move'){
      return 5;
    }
    const sect = this.getSect();
    if(!sect) return 0;
    const branchList = sk.branch === 'A' ? sect.outerA : sect.outerB;
    const idx = branchList.findIndex(o => o.name === name);
    if(idx <= 0) return 5; // 第一招随时练到5
    // 前一招要满5级
    const prev = branchList[idx - 1];
    const prevSk = d.skills[prev.name];
    if(!prevSk) return 0;
    return prevSk.tier >= 5 ? 5 : 0; // 未解锁就练唔到（=0级封顶）
  },

  // 当前武功等级（0-5）
  getSkillTier(name){
    const sk = this.data.skills[name];
    return sk ? sk.tier : 0;
  },

  // 升阶门槛（返回当前级升下一级要几多熟练度；满级返回 null）
  getSkillNeed(name){
    const sk = this.data.skills[name];
    if(!sk || sk.tier >= 5) return null;
    const cap = this.getSkillCap(name);
    if(sk.tier >= cap) return null; // 被前一招锁住
    let need = GAME_DATA.SKILL_THRESHOLD[sk.tier];
    if(sk.branch === 'starter') need = Math.round(need * GAME_DATA.XIAOXIAMI_COEF);
    return need;
  },

  // 升阶铜钱
  getSkillMoney(name){
    const sk = this.data.skills[name];
    if(!sk || sk.tier >= 5) return null;
    return GAME_DATA.SKILL_MONEY[sk.tier];
  },

  // 加熟练度（出招 / 残章 / 修炼）
  addProf(name, amount){
    const d = this.data;
    const sk = d.skills[name];
    if(!sk || sk.tier >= 5) return;
    const cap = this.getSkillCap(name);
    if(sk.tier >= cap) return;

    sk.prof += amount;
    // 自动升阶（唔使钱嗰级 0→1 就自动；1→2 以上要钱，钱够先自动升）
    this.tryAutoLevel(name);
  },

  tryAutoLevel(name){
    const d = this.data;
    const sk = d.skills[name];
    if(!sk || sk.tier >= 5) return false;
    const cap = this.getSkillCap(name);
    if(sk.tier >= cap) return false;

    let leveled = false;
    while(true){
      const need = this.getSkillNeed(name);
      if(need === null) break;
      if(sk.prof < need) break;
      const moneyNeed = this.getSkillMoney(name);
      // 0→1 唔使钱；其余够钱先升
      if(sk.tier > 0 && d.money < moneyNeed) break;
      if(sk.tier > 0) d.money -= moneyNeed;
      sk.prof -= need;
      sk.tier++;
      leveled = true;
      // 升阶后重新检查 cap（可能解锁下一招嘅 cap，但唔影响自己）
      if(sk.tier >= 5) break;
      if(sk.tier >= this.getSkillCap(name)) break;
    }
    if(leveled){
      this.recalcMaxHp();
      this.save();
    }
    return leveled;
  },

  // 手动加学点（门派加点）
  useXpToLevel(name, xpAmount){
    const d = this.data;
    const sk = d.skills[name];
    if(!sk) return { ok:false, msg:'未学此武功' };
    const need = this.getSkillNeed(name);
    if(need === null) return { ok:false, msg:'已达上限或未解锁' };

    const discount = 1 - d.attrs.wit * 0.0025;
    const costXp = Math.ceil(need * discount);
    if(d.xp < costXp) return { ok:false, msg:'学点不足（需 '+costXp+'）' };

    const moneyNeed = this.getSkillMoney(name);
    if(sk.tier > 0 && d.money < moneyNeed){
      return { ok:false, msg:'铜钱不足（需 '+moneyNeed+'）' };
    }

    d.xp -= costXp;
    if(sk.tier > 0) d.money -= moneyNeed;
    sk.tier++;
    sk.prof = 0;
    this.recalcMaxHp();
    this.save();
    return { ok:true, msg:name+' 升至第'+sk.tier+'级' };
  },

  // 被击中 +0.2 内功熟练度
  addProfInner(amount){
    const d = this.data;
    const sect = this.getSect();
    if(!sect) return;
    const sk = d.skills[sect.inner];
    if(sk) this.addProf(sect.inner, amount);
  },

  // 闪避 +0.2 身法熟练度
  addProfMove(amount){
    const d = this.data;
    const sect = this.getSect();
    if(!sect) return;
    const sk = d.skills[sect.movement];
    if(sk) this.addProf(sect.movement, amount);
  },

  // ===== 装备（勾选） =====
  equipSkill(name){
    const d = this.data;
    const sk = d.skills[name];
    if(!sk) return { ok:false, msg:'未学' };
    if(sk.type === '内功' || sk.type === '身法'){
      return { ok:false, msg:'内功身法被动，唔使勾选' };
    }
    if(d.equipped.includes(name)) return { ok:false, msg:'已勾选' };
    if(d.equipped.length >= 4) return { ok:false, msg:'最多勾选4招' };
    d.equipped.push(name);
    this.save();
    return { ok:true };
  },

  unequipSkill(name){
    const d = this.data;
    const idx = d.equipped.indexOf(name);
    if(idx < 0) return;
    d.equipped.splice(idx, 1);
    this.save();
  },

  // 出战外功列表（有勾选、已学、cap 够）
  getBattleSkills(){
    const d = this.data;
    return d.equipped
      .map(n => d.skills[n])
      .filter(sk => sk && this.getSkillCap(sk.name) > 0);
  },

  // ===== 属性 =====
  addAttr(key, amount){
    const d = this.data;
    if(d.attrs[key] >= GAME_DATA.ATTR_MAX) return false;
    d.attrs[key] = Math.min(GAME_DATA.ATTR_MAX, d.attrs[key] + amount);
    this.recalcMaxHp();
    this.save();
    return true;
  },

  useAttrPill(key){
    const d = this.data;
    if((d.bag['属性丹'] || 0) <= 0) return { ok:false, msg:'冇属性丹' };
    if(d.attrs[key] >= GAME_DATA.ATTR_MAX) return { ok:false, msg:'该属性已满' };
    d.bag['属性丹']--;
    this.cleanBag();
    d.attrs[key]++;
    this.recalcMaxHp();
    this.save();
    return { ok:true, msg:GAME_DATA.ATTRS.find(a=>a.key===key).name+' +1' };
  },

  // 洗点：退1点变自由点
  washAttr(key){
    const d = this.data;
    if(d.attrs[key] <= 0) return { ok:false, msg:'该属性为0' };
    const cost = this.getWashCost(d.washedCount);
    if(d.money < cost) return { ok:false, msg:'铜钱不足（需 '+cost+'）' };
    d.money -= cost;
    d.attrs[key]--;
    d.freePoints++;
    d.washedCount++;
    this.recalcMaxHp();
    this.save();
    return { ok:true, msg:'退回1点，可自由分配' };
  },

  getWashCost(washed){
    if(washed < 20) return GAME_DATA.WASH_COST[0];
    if(washed < 50) return GAME_DATA.WASH_COST[1];
    return GAME_DATA.WASH_COST[2];
  },

  // 用自由点加属性
  useFreePoint(key){
    const d = this.data;
    if(d.freePoints <= 0) return { ok:false, msg:'冇自由点' };
    if(d.attrs[key] >= GAME_DATA.ATTR_MAX) return { ok:false, msg:'已满' };
    d.freePoints--;
    d.attrs[key]++;
    this.recalcMaxHp();
    this.save();
    return { ok:true };
  },

  // ===== 血量 =====
  recalcMaxHp(){
    const d = this.data;
    const sect = this.getSect();
    let innerBonus = 0;
    if(sect){
      const sk = d.skills[sect.inner];
      if(sk) innerBonus = [0,0.08,0.18,0.32,0.50,0.75][sk.tier] || 0;
    }
    const boneBonus = d.attrs.bone * 0.004;
    const base = 100;
    const newMax = Math.round(base * (1 + boneBonus + innerBonus));
    const ratio = d.maxHp > 0 ? d.hp / d.maxHp : 1;
    d.maxHp = newMax;
    d.hp = Math.min(newMax, Math.round(newMax * ratio));
    if(d.hp <= 0) d.hp = 0;
  },

  // ===== 背包 =====
  getBagCapacity(){
    const d = this.data;
    return GAME_DATA.BAG_BASE + d.attrs.arm + d.bagExtra;
  },

  getBagUsed(){
    return Object.keys(this.data.bag).filter(k => this.data.bag[k] > 0).length;
  },

  isBagFull(){
    return this.getBagUsed() >= this.getBagCapacity();
  },

  addItem(name, count){
    const d = this.data;
    count = count || 1;
    // 已有该类就叠加（唔占新格）
    if(d.bag[name] !== undefined){
      d.bag[name] += count;
      return { ok:true, overflow:false };
    }
    // 新物品，睇有冇格（容量 + 3临时格）
    if(this.getBagUsed() < this.getBagCapacity() + GAME_DATA.BAG_TEMP){
      d.bag[name] = count;
      return { ok:true, overflow:this.getBagUsed() > this.getBagCapacity() };
    }
    return { ok:false, overflow:true };
  },

  cleanBag(){
    const b = this.data.bag;
    Object.keys(b).forEach(k => { if(b[k] <= 0) delete b[k]; });
  },

  upgradeBag(){
    const d = this.data;
    if(d.bagExtra >= GAME_DATA.BAG_UP_MAX - GAME_DATA.BAG_BASE) return { ok:false, msg:'已满级' };
    const tier = Math.floor(d.bagExtra / 10);
    const cost = GAME_DATA.BAG_UP_COST[Math.min(tier, 3)];
    if(d.money < cost) return { ok:false, msg:'铜钱不足（需 '+cost+'）' };
    d.money -= cost;
    d.bagExtra++;
    this.save();
    return { ok:true, msg:'背包 +1 格' };
  },

  // ===== 合成：5残章→1秘籍，5秘籍→1宝典，批量自动 =====
  craftAll(){
    const d = this.data;
    let made = 0;
    GAME_DATA.BOOK_CATEGORIES.forEach(cat => {
      // 残章→秘籍
      let r = d.bag[cat+'残章'] || 0;
      if(r >= 5){
        const n = Math.floor(r / 5);
        d.bag[cat+'残章'] = r - n*5;
        d.bag[cat+'秘籍'] = (d.bag[cat+'秘籍'] || 0) + n;
        made += n;
      }
      // 秘籍→宝典
      let m = d.bag[cat+'秘籍'] || 0;
      if(m >= 5){
        const n = Math.floor(m / 5);
        d.bag[cat+'秘籍'] = m - n*5;
        d.bag[cat+'宝典'] = (d.bag[cat+'宝典'] || 0) + n;
        made += n;
      }
    });
    this.cleanBag();
    this.save();
    return { ok:true, made };
  },

  // 用残章/秘籍/宝典加熟练度
  useBook(cat, kind){
    const d = this.data;
    const key = cat + kind;
    if((d.bag[key] || 0) <= 0) return { ok:false, msg:'冇'+key };
    // 搵该类所有已学武功，加熟练度
    const targets = Object.values(d.skills).filter(sk => sk.type === cat && sk.tier < 5);
    if(targets.length === 0) return { ok:false, msg:'冇可练嘅'+cat+'武功' };
    d.bag[key]--;
    this.cleanBag();
    const prof = GAME_DATA.BOOK_PROF[kind];
    targets.forEach(sk => this.addProf(sk.name, prof));
    this.save();
    return { ok:true, msg:key+' 已用，'+cat+'武功熟练度 +'+prof };
  },

  // ===== 掉落 =====
  rollDrop(isElite, bossStreak){
    const d = this.data;
    const luckMul = 1 + d.attrs.luck * 0.0025;
    const results = [];

    // 拜师帖（未拜师先掉；8% + 保底：最多 10 杀必掉）
    if(!d.sect){
      d.ticketPity++;
      const hit = Math.random() < GAME_DATA.JOIN_TICKET_DROP_RATE * luckMul
               || d.ticketPity >= GAME_DATA.JOIN_TICKET_PITY;
      if(hit){
        d.ticketPity = 0;
        const sect = GAME_DATA.SECTS[Math.floor(Math.random()*GAME_DATA.SECTS.length)];
        results.push({ name: sect.name+'拜师帖', count:1 });
      }
    }

    // 残章/秘籍/宝典
    const roll = Math.random() * GAME_DATA.DROP_TOTAL_WEIGHT;
    let acc = 0, kind = null;
    for(const k of ['残章','秘籍','宝典']){
      acc += GAME_DATA.DROP[k].totalWeight * luckMul;
      if(roll < acc){ kind = k; break; }
    }
    if(kind){
      const inner = GAME_DATA.DROP[kind].inner;
      const total = Object.values(inner).reduce((a,b)=>a+b,0);
      let r2 = Math.random() * total;
      let cat = null;
      for(const c in inner){ r2 -= inner[c]; if(r2 <= 0){ cat = c; break; } }
      if(cat) results.push({ name: cat+kind, count:1 });
    }

    // 精英额外
    if(isElite){
      // 必掉残章
      const cat = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)]; // 前7类
      results.push({ name: cat+'残章', count:1 });
      // 较高几率秘籍/宝典
      if(Math.random() < 0.35){
        const c2 = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)];
        results.push({ name: c2+'秘籍', count:1 });
      }
      if(Math.random() < 0.10){
        const c3 = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)];
        results.push({ name: c3+'宝典', count:1 });
      }
      // 极微属性丹
      if(Math.random() < 0.02) results.push({ name:'属性丹', count:1 });
    }

    // Boss 连杀阶段额外
    if(bossStreak !== undefined && bossStreak >= 2){
      const st = GAME_DATA.BOSS_STREAK[bossStreak];
      if(st.drop === '+1残章'){
        const c = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)];
        results.push({ name:c+'残章', count:1 });
      } else if(st.drop === '+1秘籍'){
        const c = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)];
        results.push({ name:c+'秘籍', count:1 });
      }
      if(st.rare && Math.random() < st.rare){
        const c = GAME_DATA.BOOK_CATEGORIES[Math.floor(Math.random()*7)];
        results.push({ name:c+'宝典', count:1 });
      }
      if(st.rare && Math.random() < st.rare * 0.3){
        results.push({ name:'属性丹', count:1 });
      }
    }

    return results;
  },

  // ===== 称号 =====
  addTitle(t){
    const d = this.data;
    if(!d.titles.includes(t)) d.titles.push(t);
    if(!d.currentTitle) d.currentTitle = t;
    this.save();
  },

  setTitle(t){
    const d = this.data;
    if(d.titles.includes(t)){ d.currentTitle = t; this.save(); }
  },

  // ===== 学点 =====
  addXp(n){
    const d = this.data;
    d.xp = Math.min(d.maxXp, d.xp + n);
    this.save();
  },

  loseXpPercent(p){
    const d = this.data;
    d.xp = Math.max(0, Math.floor(d.xp * (1 - p)));
    this.save();
  },

  // ===== 死亡惩罚 =====
  applyDeathPenalty(){
    const d = this.data;
    // 随机抽一门未满级武功扣 3% 当前熟练度
    const candidates = Object.values(d.skills).filter(sk => sk.tier < 5 && sk.prof > 0);
    if(candidates.length > 0){
      const sk = candidates[Math.floor(Math.random()*candidates.length)];
      const lost = Math.floor(sk.prof * 0.03);
      sk.prof = Math.max(0, sk.prof - lost);
    }
    this.loseXpPercent(0.05);
    this.save();
  },

  // ===== 战斗属性计算 =====
  getDamageMul(){
    const d = this.data;
    return 1 + d.attrs.arm * 0.003;
  },
  getDefReduce(){
    const d = this.data;
    const sect = this.getSect();
    let innerDef = 0;
    if(sect){
      const sk = d.skills[sect.inner];
      if(sk) innerDef = [0,0.03,0.07,0.13,0.20,0.30][sk.tier] || 0;
    }
    return Math.min(0.5, d.attrs.bone * 0.002 + innerDef);
  },
  getDodge(){
    const d = this.data;
    const sect = this.getSect();
    let moveDodge = 0;
    if(sect){
      const sk = d.skills[sect.movement];
      if(sk) moveDodge = [0,0.05,0.11,0.19,0.29,0.42][sk.tier] || 0;
    }
    return Math.min(0.75, 0.05 + d.attrs.agi * 0.003 + moveDodge);
  },
  getHitRate(){
    const d = this.data;
    return Math.min(0.95, 0.9 + d.attrs.agi * 0.002);
  },
  getCdReduce(){
    const d = this.data;
    const sect = this.getSect();
    let moveCd = 0;
    if(sect){
      const sk = d.skills[sect.movement];
      if(sk) moveCd = [0,0.02,0.05,0.09,0.14,0.20][sk.tier] || 0;
    }
    return Math.min(0.4, d.attrs.agi * 0.001 + moveCd);
  },
  getMoveSpeed(){
    const d = this.data;
    const sect = this.getSect();
    let moveSpd = 0;
    if(sect){
      const sk = d.skills[sect.movement];
      if(sk) moveSpd = [0,0.03,0.07,0.12,0.18,0.25][sk.tier] || 0;
    }
    return 90 * (1 + moveSpd);
  },
  getOutOfCombatHealRate(){
    const d = this.data;
    const sect = this.getSect();
    let innerHeal = 0;
    if(sect){
      const sk = d.skills[sect.inner];
      if(sk) innerHeal = [0,0.013,0.018,0.025,0.035,0.05][sk.tier] || 0;
    }
    return 0.01 + innerHeal;
  }
};

window.Player = Player;
