/* ============================================================
   ui.js — HUD、人物面板、背包、修炼、加点、合成、挑战、称号
   ============================================================ */

const UI = {
  lastSkillRender: '',

  // ===== 弹窗 =====
  openModal(id){ document.getElementById(id).classList.add('show'); },
  closeModal(id){ document.getElementById(id).classList.remove('show'); },

  // 绑定底部按钮（由 main.js init 调用一次）
  bindButtons(){
    document.getElementById('btn-bag').onclick = () => { this.openBag(); if(window.SFX) SFX.play('ui'); };
    document.getElementById('btn-char').onclick = () => { this.openCharPanel(); if(window.SFX) SFX.play('ui'); };
    const muteBtn = document.getElementById('btn-mute');
    if(muteBtn){
      muteBtn.onclick = () => {
        const muted = SFX.toggleMute();
        muteBtn.querySelector('.icon').textContent = muted ? '🔇' : '🔊';
        if(!muted) SFX.play('ui');
      };
      muteBtn.querySelector('.icon').textContent = SFX.muted ? '🔇' : '🔊';
    }
    document.querySelectorAll('[data-close]').forEach(el => {
      el.onclick = () => this.closeModal(el.dataset.close);
    });
  },

  showToast(msg, dur){
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(()=>t.classList.remove('show'), dur||1800);
  },

  showTeleportHint(){
    const h = document.getElementById('tp-hint');
    h.style.display = 'block';
    setTimeout(()=>h.style.display='none', 600);
  },

  // ===== HUD =====
  updateHUD(){
    const d = Player.data;
    // 学点条
    const pct = Math.min(100, d.xp / d.maxXp * 100);
    document.getElementById('xp-bar').style.width = pct + '%';
    document.getElementById('xp-text').textContent =
      Math.floor(d.xp).toLocaleString() + ' / 100,000';
    // 铜钱
    document.getElementById('money').textContent = '💰 ' + d.money.toLocaleString();
    // 门派
    const sect = Player.getSect();
    document.getElementById('sect-name').textContent = sect ? sect.name : '无门派';
    // 背包满
    const bagBtn = document.getElementById('btn-bag');
    if(Player.isBagFull()) bagBtn.classList.add('bag-full');
    else bagBtn.classList.remove('bag-full');
    // 武功框
    this.renderSkillBox();
  },

  renderSkillBox(){
    const d = Player.data;
    const box = document.getElementById('skill-box');
    const sect = Player.getSect();
    let cells = [];

    if(!sect){
      // 未拜师：小虾米拳
      const sk = d.skills['小虾米拳'];
      if(sk) cells.push({ char:'小', tier: sk.tier, cd: this.getSkillCd(sk.name), passive:false });
    } else {
      // 四个勾选外功（逐招独立冷却显示）
      const battle = Player.getBattleSkills();
      for(let i=0;i<4;i++){
        const sk = battle[i];
        if(sk){
          cells.push({ char: sk.name[0], tier: sk.tier, cd: this.getSkillCd(sk.name), passive:false });
        } else {
          cells.push({ char:'—', tier:0, cd:0, passive:false, empty:true });
        }
      }
      // 内功、身法（被动）
      const inner = d.skills[sect.inner];
      const move = d.skills[sect.movement];
      if(inner) cells.push({ char: sect.inner[0], tier: inner.tier, passive:true });
      if(move) cells.push({ char: sect.movement[0], tier: move.tier, passive:true });
    }

    // 简单 diff，避免每帧重建
    const key = JSON.stringify(cells.map(c => c.char + c.tier + (c.cd>0?Math.ceil(c.cd*10):'')));
    if(key === this.lastSkillRender) return;
    this.lastSkillRender = key;

    box.innerHTML = '';
    cells.forEach(c => {
      const div = document.createElement('div');
      div.className = 'skill-cell' + (c.cd > 0 ? ' cooling' : '') + (c.passive ? ' passive' : '');
      if(c.tier > 0 && !c.passive) div.classList.add('tier' + Math.min(5, c.tier));
      if(c.empty) div.style.opacity = '0.3';
      let html = '';
      if(c.cd > 0) html += `<div class="cd-text">${c.cd.toFixed(1)}</div>`;
      html += `<div class="skill-char">${c.char}</div>`;
      if(c.passive) html += `<div class="passive-tag">被动</div>`;
      else if(c.tier > 0) html += `<div class="tier-tag">${c.tier}</div>`;
      div.innerHTML = html;
      box.appendChild(div);
    });
  },

  getSkillCd(name){
    if(!window.Combat) return 0;
    return Combat.getSkillCd(name);
  },

  // ===== 人物面板 =====
  openCharPanel(){
    const d = Player.data;
       d.equipped = d.equipped.filter(n => Player.getSkillCap(n) > 0); // 👈 加呢行
  document.getElementById('char-name').textContent = d.name;
    const titleEl = document.getElementById('char-title');
    titleEl.textContent = '称号：' + (d.currentTitle || '无') + '（点击切换）';
    titleEl.onclick = () => this.openTitlePanel();

    // 属性
    const statList = document.getElementById('stat-list');
    statList.innerHTML = '';
    GAME_DATA.ATTRS.forEach(a => {
      const row = document.createElement('div');
      row.className = 'stat-row';
      row.innerHTML = `<span>${a.name}</span><span class="val">${d.attrs[a.key]} / 100</span>`;
      statList.appendChild(row);
    });
    // 自由点
    if(d.freePoints > 0){
      const row = document.createElement('div');
      row.className = 'stat-row';
      row.innerHTML = `<span style="color:#69f0ae">自由属性点</span><span class="val">${d.freePoints}</span>`;
      statList.appendChild(row);
    }
    // 血 / 铜钱
    const row2 = document.createElement('div');
    row2.className = 'stat-row';
    row2.innerHTML = `<span>血量</span><span class="val">${Math.round(d.hp)} / ${d.maxHp}</span>`;
    statList.appendChild(row2);

    // 武功列表
    const list = document.getElementById('skill-manage-list');
    list.innerHTML = '';
    const skills = Object.values(d.skills);
    if(skills.length === 0){
      list.innerHTML = '<div style="color:#90a4ae;font-size:12px">未学武功</div>';
    }
    skills.forEach(sk => {
      const item = document.createElement('div');
      item.className = 'skill-item';
      const isOuter = sk.type !== '内功' && sk.type !== '身法';
      const equipped = d.equipped.includes(sk.name);
      const cap = Player.getSkillCap(sk.name);
      const locked = cap === 0 && sk.tier === 0;

      let chkHtml = '';
      if(isOuter){
        chkHtml = `<div class="chk ${equipped?'on':''} ${locked?'disabled':''}" data-skill="${sk.name}">${equipped?'✓':''}</div>`;
      } else {
        chkHtml = `<div class="chk disabled" style="border-style:dashed"></div>`;
      }

      item.innerHTML = `${chkHtml}
        <span class="sname">${sk.name}</span>
        <span class="sinfo">${sk.type} · ${sk.tier}级 ${locked?'(未解锁)':''}</span>`;
      list.appendChild(item);
    });

    // 绑定勾选
    list.querySelectorAll('.chk[data-skill]').forEach(el => {
      el.onclick = (e) => {
        e.stopPropagation();
        const name = el.dataset.skill;
        if(el.classList.contains('disabled')) return;
        if(d.equipped.includes(name)) Player.unequipSkill(name);
        else {
          const r = Player.equipSkill(name);
          if(!r.ok) this.showToast(r.msg);
        }
        this.openCharPanel();
        this.updateHUD();
      };
    });

    this.openModal('modal-char');
  },

  // ===== 称号面板 =====
  openTitlePanel(){
    const d = Player.data;
    const list = document.getElementById('title-list');
    list.innerHTML = '';
    if(d.titles.length === 0){
      list.innerHTML = '<div style="color:#90a4ae;font-size:12px">未有称号</div>';
    }
    d.titles.forEach(t => {
      const row = document.createElement('div');
      row.className = 'challenge-row' + (t === d.currentTitle ? ' done' : '');
      row.innerHTML = `<span class="lvl">${t}</span>`;
      const btn = document.createElement('button');
      btn.textContent = t === d.currentTitle ? '使用中' : '切换';
      btn.disabled = t === d.currentTitle;
      btn.onclick = () => { Player.setTitle(t); this.openTitlePanel(); this.openCharPanel(); };
      row.appendChild(btn);
      list.appendChild(row);
    });
    this.openModal('modal-title');
  },

  // ===== 背包 =====
  openBag(){
    const d = Player.data;
    const cap = Player.getBagCapacity();
    const used = Player.getBagUsed();
    document.getElementById('bag-info').textContent =
      `容量 ${used} / ${cap}（+${GAME_DATA.BAG_TEMP}临时格）`;

    const list = document.getElementById('bag-list');
    list.innerHTML = '';
    const entries = Object.entries(d.bag).filter(([k,v]) => v > 0);
    if(entries.length === 0){
      list.innerHTML = '<div style="color:#90a4ae;font-size:12px;grid-column:1/3">背包空</div>';
    }
    entries.forEach(([name, cnt]) => {
  const div = document.createElement('div');
  div.className = 'bag-item';
  const isPill = name === '属性丹';
  const isBook = name.includes('残章') || name.includes('秘籍') || name.includes('宝典');
  if(isPill || isBook) div.classList.add('pill');
  div.innerHTML = `<span class="name">${name}</span><span class="cnt">×${cnt}</span>`;
  
  if(isPill){
    div.onclick = () => this.openAttrPillDialog();
  } else if(isBook){
    div.onclick = () => {
       const cat = name.replace('残章','').replace('秘籍','').replace('宝典','');
       const kind = name.replace(cat,'');
       const r = Player.useBook(cat, kind);
       UI.showToast(r.msg);
       this.openBag();
       UI.updateHUD();
    };
  }
  list.appendChild(div);
});

    // 背包满提示
    document.getElementById('bag-full-tip').style.display =
      Player.isBagFull() ? 'block' : 'none';

    this.openModal('modal-bag');
  },

  // ===== 属性丹使用 =====
  openAttrPillDialog(){
    if(window.GameMap.currentZone !== 'sect'){
      this.showToast('属性丹要喺门派区先用得');
      return;
    }
    const body = document.getElementById('sect-modal-body');
    document.getElementById('sect-modal-title').textContent = '使用属性丹（+1）';
    body.innerHTML = '';
    GAME_DATA.ATTRS.forEach(a => {
      const row = document.createElement('div');
      row.className = 'up-item';
      row.innerHTML = `<span class="sname">${a.name}</span><span style="color:#90a4ae">${Player.data.attrs[a.key]}/100</span>`;
      const btn = document.createElement('button');
      btn.textContent = '+1';
      btn.disabled = Player.data.attrs[a.key] >= 100;
      btn.onclick = () => {
        const r = Player.useAttrPill(a.key);
        this.showToast(r.msg);
        if(r.ok){ this.openAttrPillDialog(); this.updateHUD(); }
      };
      row.appendChild(btn);
      body.appendChild(row);
    });
    this.closeModal('modal-bag');
    this.openModal('modal-sect');
  },

  // ===== 门派 NPC 总入口 =====
  openSectNPC(action){
    const body = document.getElementById('sect-modal-body');
    const title = document.getElementById('sect-modal-title');
    const d = Player.data;
    const sect = Player.getSect();

    if(action === 'join'){
      title.textContent = '掌门 · 拜师';
      body.innerHTML = '';
      if(d.sect){
        body.innerHTML = `<div style="color:#90a4ae">你已拜入 ${sect.name}。</div>`;
      } else {
        let hasAny = false;
        GAME_DATA.SECTS.forEach(s => {
          const tn = s.name + '拜师帖';
          const cnt = d.bag[tn] || 0;
          if(cnt > 0) hasAny = true;
          const row = document.createElement('div');
          row.className = 'challenge-row';
          row.innerHTML = `<span class="lvl">${s.name}拜师帖 ×${cnt}</span>`;
          const btn = document.createElement('button');
          btn.textContent = '拜师';
          btn.disabled = cnt <= 0;
          btn.onclick = () => {
            if(!confirm('拜入'+s.name+'？其他门派帖会消失。')) return;
            const r = Player.joinSect(s.id);
            this.showToast(r.msg);
            if(r.ok){ this.closeModal('modal-sect'); this.updateHUD(); }
          };
          row.appendChild(btn);
          body.appendChild(row);
        });
        if(!hasAny) body.innerHTML += '<div style="color:#90a4ae;font-size:12px;margin-top:8px">冇拜师帖，去打怪区打小怪掉落。</div>';
      }
    } else if(action === 'upgrade'){
      title.textContent = '教头 · 学点升武功';
      body.innerHTML = '';
      if(!d.sect){ body.innerHTML = '<div style="color:#90a4ae">未拜师</div>'; }
      else {
        Object.values(d.skills).forEach(sk => {
          if(sk.tier >= 5) return;
          const need = Player.getSkillNeed(sk.name);
          const row = document.createElement('div');
          row.className = 'up-item';
          if(need === null){
            row.innerHTML = `<span class="sname">${sk.name}</span><span style="color:#666">未解锁/满级</span>`;
          } else {
            const costXp = Math.ceil(need * (1 - d.attrs.wit*0.0025));
            const money = Player.getSkillMoney(sk.name);
            row.innerHTML = `<span class="sname">${sk.name}</span><span style="color:#90a4ae">${sk.tier}级 需${costXp}学点${sk.tier>0?'+'+money+'钱':''}</span>`;
            const btn = document.createElement('button');
            btn.textContent = '升';
            btn.onclick = () => {
              const r = Player.useXpToLevel(sk.name, 0);
              this.showToast(r.msg);
              if(r.ok){ this.openSectNPC('upgrade'); this.updateHUD(); }
            };
            row.appendChild(btn);
          }
          body.appendChild(row);
        });
      }
    } else if(action === 'craft'){
      title.textContent = '铁匠 · 合成 / 背包';
      body.innerHTML = '';
      // 合成按钮
      const craftBtn = document.createElement('button');
      craftBtn.className = 'med-btn';
      craftBtn.textContent = '批量合成（5残章→1秘籍，5秘籍→1宝典）';
      craftBtn.onclick = () => {
        const r = Player.craftAll();
        this.showToast('合成咗 '+r.made+' 次');
        this.openSectNPC('craft');
        this.updateHUD();
      };
      body.appendChild(craftBtn);
      // 背包扩充
      const upBtn = document.createElement('button');
      upBtn.className = 'med-btn';
      upBtn.style.background = '#1565c0';
      upBtn.textContent = '扩充背包 +1 格（当前 '+d.bagExtra+'/40）';
      upBtn.onclick = () => {
        const r = Player.upgradeBag();
        this.showToast(r.msg);
        if(r.ok){ this.openSectNPC('craft'); this.updateHUD(); }
      };
      body.appendChild(upBtn);
      // 洗点
      const washTitle = document.createElement('div');
      washTitle.style.cssText = 'color:#b0bec5;font-size:12px;margin-top:14px;margin-bottom:6px';
      washTitle.textContent = '洗点（退1点变自由点）';
      body.appendChild(washTitle);
      GAME_DATA.ATTRS.forEach(a => {
        const row = document.createElement('div');
        row.className = 'up-item';
        row.innerHTML = `<span class="sname">${a.name}</span><span style="color:#90a4ae">${d.attrs[a.key]}点 · 洗1点${Player.getWashCost(d.washedCount)}钱</span>`;
        const btn = document.createElement('button');
        btn.textContent = '洗1点';
        btn.disabled = d.attrs[a.key] <= 0;
        btn.onclick = () => {
          const r = Player.washAttr(a.key);
          this.showToast(r.msg);
          if(r.ok){ this.openSectNPC('craft'); this.updateHUD(); }
        };
        row.appendChild(btn);
        body.appendChild(row);
      });
      // 用自由点
      if(d.freePoints > 0){
        const freeTitle = document.createElement('div');
        freeTitle.style.cssText = 'color:#69f0ae;font-size:12px;margin-top:14px;margin-bottom:6px';
        freeTitle.textContent = '自由点分配（剩 '+d.freePoints+'）';
        body.appendChild(freeTitle);
        GAME_DATA.ATTRS.forEach(a => {
          const row = document.createElement('div');
          row.className = 'up-item';
          row.innerHTML = `<span class="sname">${a.name}</span>`;
          const btn = document.createElement('button');
          btn.textContent = '+1';
          btn.disabled = d.attrs[a.key] >= 100;
          btn.onclick = () => {
            const r = Player.useFreePoint(a.key);
            if(r.ok){ this.openSectNPC('craft'); this.updateHUD(); }
            else this.showToast(r.msg);
          };
          row.appendChild(btn);
          body.appendChild(row);
        });
      }
    } else if(action === 'meditate'){
      this.openMeditatePanel();
      return;
    } else if(action === 'challenge'){
      this.openChallengePanel();
      return;
    }
    this.openModal('modal-sect');
  },

  // ===== 修炼 =====
  openMeditatePanel(){
    if(window.GameMap.currentZone !== 'sect'){
      this.showToast('修炼要喺门派区先做得');
      return;
    }
    if(window.Game.meditating){
      this.showToast('修炼紧……');
      return;
    }
    const d = Player.data;
    const body = document.getElementById('sect-modal-body');
    document.getElementById('sect-modal-title').textContent = '打坐修炼（1分钟，每秒+1）';
    body.innerHTML = '';

    const chosen = [];
    Object.values(d.skills).forEach(sk => {
      if(sk.tier >= 5) return;
      const row = document.createElement('div');
      row.className = 'med-row';
      const chk = document.createElement('div');
      chk.className = 'chk';
      chk.textContent = '';
      chk.onclick = () => {
        if(chosen.includes(sk.name)){
          chosen.splice(chosen.indexOf(sk.name), 1);
          chk.classList.remove('on'); chk.textContent = '';
        } else if(chosen.length < 2){
          chosen.push(sk.name);
          chk.classList.add('on'); chk.textContent = '✓';
        } else {
          this.showToast('最多拣2种');
        }
      };
      row.appendChild(chk);
      const nm = document.createElement('span');
      nm.className = 'sname';
      nm.textContent = sk.name + '（'+sk.tier+'级）';
      row.appendChild(nm);
      body.appendChild(row);
    });

    const btn = document.createElement('button');
    btn.className = 'med-btn';
    btn.textContent = '开始修炼';
    btn.onclick = () => {
      if(chosen.length === 0){ this.showToast('拣至少1种武功'); return; }
      this.closeModal('modal-sect');
      window.Game.startMeditation(chosen);
    };
    body.appendChild(btn);
    this.openModal('modal-sect');
  },

  // ===== 挑战 =====
  openChallengePanel(){
    const d = Player.data;
    const body = document.getElementById('sect-modal-body');
    document.getElementById('sect-modal-title').textContent = '挑战';
    body.innerHTML = '';

    if(!d.sect){ body.innerHTML = '<div style="color:#90a4ae">未拜师</div>'; this.openModal('modal-sect'); return; }
    const sect = Player.getSect();
    const cleared = d.masterLevel[d.sect] || 0;
    const nextLv = cleared + 1;

    // 本门大师兄
    const title = document.createElement('div');
    title.style.cssText = 'color:#ffd54f;font-size:13px;margin-bottom:6px';
    title.textContent = sect.name + ' · 门派大师兄';
    body.appendChild(title);

    for(let lv=1; lv<=5; lv++){
      const row = document.createElement('div');
      row.className = 'challenge-row' + (lv <= cleared ? ' done' : '');
      row.innerHTML = `<span class="lvl">第${lv}级 · ${GAME_DATA.MASTER_TITLES[lv-1]}</span>`;
      const btn = document.createElement('button');
      if(lv <= cleared){ btn.textContent='已打赢'; btn.disabled = true; }
      else if(lv > cleared + 1){ btn.textContent='未解锁'; btn.disabled = true; }
      else {
        btn.textContent = '挑战';
        btn.onclick = () => {
          this.closeModal('modal-sect');
          window.Game.startMasterChallenge(lv);
        };
      }
      row.appendChild(btn);
      body.appendChild(row);
    }

    // 跨门派
    if(cleared >= 5){
      const t2 = document.createElement('div');
      t2.style.cssText = 'color:#ff1744;font-size:13px;margin:14px 0 6px';
      t2.textContent = '跨门派挑战（每派一次）';
      body.appendChild(t2);
      GAME_DATA.SECTS.forEach(s => {
        if(s.id === d.sect) return;
        const row = document.createElement('div');
        row.className = 'challenge-row' + (d.zhenTitles.includes(s.id) ? ' done' : '');
        const got = d.zhenTitles.includes(s.id);
        row.innerHTML = `<span class="lvl">${GAME_DATA.ZHEN_TITLES[s.id]} · ${s.name}</span>`;
        const btn = document.createElement('button');
        btn.textContent = got ? '已打赢' : '挑战';
        btn.disabled = got;
        btn.onclick = () => {
          this.closeModal('modal-sect');
          window.Game.startZhenChallenge(s.id);
        };
        row.appendChild(btn);
        body.appendChild(row);
      });
    }

    this.openModal('modal-sect');
  }
};

window.UI = UI;
