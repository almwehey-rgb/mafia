// Settings tabs share the current lobby draft. Step 3 is the existing pre-deal review.
let setupRolePage=0, reviewRolePage=0, setupReturnTab=1;
function setSetupStep(step){
  if(![1,2,3,4,5].includes(step))return;
  if(step===2&&setupStep!==2)setupRolePage=0;
  if(step===3 && setupStep!==3){setupReturnTab=setupStep;reviewRolePage=0;}
  setupStep=step;
  lobbyPane='setup';
  renderHost();
  focusLobbyStep();
}
function focusLobbyStep(){
  const node=lobbyPane==='setup'?document.querySelector('.studio-tabs [aria-pressed=true],.studio-review-title'):document.querySelector('.lobby-pane-tabs [aria-pressed=true]');
  if(node && document.activeElement!==node)node.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
function rosterPageSize(){
  return innerHeight>=950?12:innerHeight>=745?8:innerHeight>=660?6:4;
}
function setupIcon(path){
  return `<svg class="studio-icon" aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
function setupTabs(){
  const t=discussionText;
  const tabs=[
    [1,t('اللعب','Play'),'M3 7h4m4 0h10M3 17h10m4 0h4M7 4v6h4V4zM13 14v6h4v-6z'],
    [2,t('التشكيلة','Roles'),'M8 3h12v15H8zM5 7H3v14h13M14 7l2.5 3.5L14 14l-2.5-3.5z'],
    [4,t('القواعد','Rules'),'M4 5h5l3 2 3-2h5v14h-5l-3 2-3-2H4zM12 7v14'],
    [5,t('التوقيت','Time'),'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2']
  ];
  return `<nav class="studio-tabs" aria-label="${t('إعداد المباراة','Game settings')}">${tabs.map(([n,label,icon])=>
    `<button type="button" aria-pressed="${setupStep===n}" onclick="setSetupStep(${n})">${setupIcon(icon)}${label}</button>`).join('')}</nav>`;
}
function setupSwitch(key,label,value=enabledRoles[key],action="toggleOption('"+key+"')"){
  const t=discussionText;
  return `<button type="button" class="studio-switch" aria-pressed="${!!value}" onclick="${action}"><span>${label}</span><small>${value?t('مفعّل','On'):t('مغلق','Off')}</small><i aria-hidden="true"></i></button>`;
}
function setupChoices(label,choices){
  return `<div class="studio-options" role="group" aria-label="${label}"><b>${label}</b><div>${choices.map(([title,selected,handler])=>
    `<button type="button" aria-pressed="${!!selected}" onclick="${handler}">${title}</button>`).join('')}</div></div>`;
}
function setupBox(...rows){
  return '<section class="studio-box">'+rows.filter(Boolean).join('')+'</section>';
}
function moreLineups(){
  const t=discussionText;
  openSheet(t('تشكيلات جاهزة','Presets'),'<div class="studio-presets" data-no-translate>'+
    [['kids',t('أطفال','Kids'),t('أدوار بسيطة وتصويت مباشر','Simple roles and direct voting')],
     ['pro',t('احترافية','Expert'),t('أدوار إضافية حسب عدد اللاعبين','Extra roles based on player count')],
     ['chaos',t('فوضوية','Chaos'),t('أدوار خاصة متعددة لمجموعة كبيرة','Multiple special roles for a large group')]]
    .map(([key,name,description])=>`<button class="btn wide" onclick="closeSheet();applyPreset('${key}')">${name}<small>${description}</small></button>`).join('')+'</div>');
}
function playSettings(){
  const t=discussionText,e=enabledRoles;
  return `<div class="studio-grid">
    ${setupBox(setupChoices(t('إدارة المباراة','Game control'),[
      [t('يدوي بالمضيف','Host'),!e.automatic_game,'setAutomaticGame(false)'],
      [t('تلقائي','Automatic'),e.automatic_game,'setAutomaticGame(true)']]),
    setupSwitch('kids_mode',t('وضع الأطفال','Kids mode')))}
    ${e.kids_mode?setupBox('<p>'+t('تشكيلة مبسطة للأطفال. التجنيد مغلق.','Simplified lineup. Recruitment is off.')+'</p>'):recruitmentSettings()}
    <section class="studio-box studio-wide">
      <div class="studio-options"><b>${t('تشكيلة جاهزة','Quick presets')}</b><div>
       <button onclick="applyPreset('quick')">${setupIcon('M14 2 4 14h7l-1 8 10-12h-7z')}${t('سريعة','Quick')}</button>
       <button onclick="applyPreset('balanced')">${setupIcon('M12 3 4 12l8 9 8-9zM12 8l-3 4 3 4 3-4z')}${t('كلاسيكية','Classic')}</button>
       <button onclick="moreLineups()">${t('المزيد','More')}${setupIcon('m15 6-6 6 6 6')}</button>
      </div></div>
    </section>
  </div>`;
}
function duelistSetting(){
  if(enabledRoles.kids_mode)return '';
  const t=discussionText;
  const label=game.players.length<3?t('المبارز · ٣ لاعبين فأكثر','Duelist · 3+ players'):t('المبارز · قدرة إضافية','Duelist · Bonus');
  return `<div class="duelist-setting">
    <button type="button" aria-haspopup="dialog" aria-label="${t('شرح قدرة المبارز','About the Duelist bonus')}" onclick="showDuelistCard(false)">
      <img src="${roleCardAsset('duelist',true)}" alt="" width="28" height="42">
    </button>
    ${setupSwitch('duelist',label,enabledRoles.duelist!==false)}
  </div>`;
}
function ruleSettings(){
  const t=discussionText,e=enabledRoles;
  return `<div class="studio-grid">
    ${setupBox(setupChoices(t('المحاكمة','Trial'),[
      [t('تصويت مباشر','Direct vote'),!e.full_trial,"toggleTrial(false)"],[t('محاكمة كاملة','Full trial'),e.full_trial,"toggleTrial(true)"]]),
      setupSwitch('public_voting',t('التصويت العلني','Public ballots'),e.public_voting,'setVotingVisibility('+!e.public_voting+')'),
      setupSwitch('allow_no_vote',t('السماح بالامتناع','Allow abstention')),
      duelistSetting())}
    ${setupBox(setupSwitch('godfather_innocent',t('العرّاب يظهر بريئًا','Godfather appears innocent'),e.godfather_innocent,'toggleGodfatherReveal()'),
      setupSwitch('reveal_dead_roles',t('كشف دور المستبعد','Reveal eliminated roles')),
      setupSwitch('mafia_no_repeat',t('منع تكرار الاغتيال ليلتين','No repeat kill target')),
      setupSwitch('doctor_no_repeat',t('منع تكرار الحماية ليلتين','No repeat protection')))}
  </div>`;
}
function toggleTrial(full){if(!!enabledRoles.full_trial!==full)toggleOption('full_trial');}
function timeSettings(){
  const t=discussionText,e=enabledRoles;
  const round=normalizeEnabledRoles(e).mafia_kill_start_round;
  return `<div class="studio-grid">
    ${setupBox(e.automatic_game&&setupChoices(t('انتقال المراحل','Advance'),[
      [t('بمهلة','Timed'),e.action_deadline!==false,'setActionDeadline(true)'],
      [t('انتظار الجميع','Wait for all'),e.action_deadline===false,'setActionDeadline(false)']]),
      (!e.automatic_game||e.action_deadline!==false)&&setupChoices(t('مهلة المرحلة بالثواني','Phase seconds'),[30,60,90].map(n=>[n,phaseDuration===n,'cycleTimer('+n+')'])),
      e.automatic_game?'<p>'+t('بالنهار يؤكد الجميع انتهاء النقاش.','Everyone confirms the end of discussion.')+'</p>':discussionSettings())}
    ${setupBox(setupCounter(t('أول ليلة اغتيال','First kill night'),round||t('مغلق','Off'),'changeMafiaKillStart(-1)','changeMafiaKillStart(1)',!round,round===10),
      setupSwitch('sound',t('الصوت','Sound'),soundEnabled,'toggleSound()'))}
  </div>`;
}
function setupCounter(label,value,minus,plus,min,max){
  const t=discussionText;
  return `<div class="studio-counter"><span>${label}</span><div dir="ltr"><button aria-label="${t('تقليل','Decrease')} ${label}" ${min?'disabled':''} onclick="${minus}">−</button><b>${value}</b><button aria-label="${t('زيادة','Increase')} ${label}" ${max?'disabled':''} onclick="${plus}">+</button></div></div>`;
}
function settingRow(label,key,value,min,max){
  return setupCounter(label,value,`changeSetting('${key}',-1,${min},${max})`,`changeSetting('${key}',1,${min},${max})`,value<=min,value>=max);
}
function roleNumbers(){
  const t=discussionText;
  openSheet(t('الأعداد والتحقيق','Counts and investigations'),'<div class="studio-numbers" data-no-translate></div>');
  refreshNumbers();
}
function refreshNumbers(){
  const panel=document.querySelector('.studio-numbers');
  if(!panel)return;
  if(game?.phase!=='lobby'||setupStep!==2||lobbyPane!=='setup'){closeSheet();return;}
  const t=discussionText,focus=document.activeElement?.getAttribute('onclick');
  const roles=roleDistribution();
  const html=setupBox(settingRow(t('عدد المافيا','Mafia'),'mafiaCount',mafiaCount,1,8),
    setupSwitch('detective',t('المحقق','Detective'),enabledRoles.detective,"toggleRole('detective')"),
    enabledRoles.detective&&settingRow(t('عدد المحققين','Detectives'),'detectiveCount',detectiveCount,0,8),
    enabledRoles.detective&&detectiveCount>0&&settingRow(t('أسئلة كل محقق','Questions each'),'detectiveQuestions',detectiveQuestions,1,5))+
    '<p role="status">'+t('التوزيع الحالي','Current deal')+' · '+t('مافيا','Mafia')+' '+roles.mafia+' · '+t('محقق','Detective')+' '+roles.detectives+'</p>'+
    (roles.detectives?'<p>'+t('سؤال واحد كل جولة حتى انتهاء العدد.','One per round until used up.')+'</p>':'')+
    '<button class="btn wide" onclick="closeSheet()">'+t('تم','Done')+'</button>';
  if(panel.renderedNumbers===html)return;
  panel.renderedNumbers=html;
  panel.innerHTML=html;
  const target=[...panel.querySelectorAll('button')].find(el=>el.getAttribute('onclick')===focus);
  if(target)(target.disabled?target.parentElement.querySelector('button:enabled'):target)?.focus({preventScroll:true});
}

function studioCards(roles,review){
  const t=discussionText;
  const cards=setupCards(roles);
  const visible=review?cards.filter(item=>item[3]>0).sort((a,b)=>b[3]-a[3]):cards;
  const items=visible.map(([role,icon,name,count,locked])=>{
    const kidsName=enabledRoles.kids_mode&&({doctor:'الحارس',citizen:'الأصدقاء'})[role];
    const label=t(kidsName||name,roleNames[role].split(' / ')[1]||name);
    const inspect=`previewHomeRole('${role}')`;
    const image=`<img src="${roleCardAsset(role,true,enabledRoles.kids_mode)}" alt="" width="38" height="54">`;
    if(review)return `<button class="studio-tile" data-card="${role}" onclick="${inspect}">${image}<span>${label}</span><b dir="ltr">× ${count}</b></button>`;
    const active=!!(locked||enabledRoles[role]);
    const minimum={doctor:4,survivor:4,lawyer:5,switcher:5,jailer:6}[role];
    const note=count?t('ضمن التوزيع','In deal'):!active?t('إضافة','Add'):
      role==='framed_citizen'?t('يلزم ٧ ومحقق','Needs 7 + detective'):
      minimum?t('يلزم '+minimum+' لاعبين','Needs '+minimum+' players'):t('خارج التوزيع','Not dealt');
    return `<div class="studio-tile" data-chosen="${count>0}" data-pending="${active&&!count&&!locked}">
      <button data-role="${role}" aria-pressed="${active}" ${locked?'disabled':`onclick="toggleRole('${role}')"`}>
        ${image}<span>${label}<small>${count?'✓ ':active?'':'+ '}${note} ${count?'× '+count:''}</small></span>
      </button>
      <button class="inspect-role" aria-label="${t('شرح','About')} ${label}" onclick="${inspect}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg></button>
    </div>`;
  }).join('');
  return `<section class="studio-library" data-review="${review}">
    <div class="studio-heading">${review?`<h2 tabindex="-1" class="studio-review-title">${t('الأدوار المختارة','Selected roles')}</h2><button onclick="showSetupRules()">${t('ملخص القواعد','Summary')}</button>`:
      `<h2>${t('بطاقات الأدوار','Role cards')}</h2><button onclick="roleNumbers()">${t('الأعداد والتحقيق','Role counts')} ‹</button>`}</div>
    <div class="studio-list">${items||'<p>'+t('بانتظار اللاعبين','Waiting for players')+'</p>'}</div>
    <nav class="studio-pages"><button onclick="pageStudio(-1)">${t('السابق','Previous')}</button><b dir="ltr" aria-live="polite"></b><button onclick="pageStudio(1)">${t('التالي','Next')}</button></nav>
  </section>`;
}
let studioResize;
function pageStudio(delta=0){
  const list=document.querySelector('.studio-list');
  if(!list?.clientWidth)return;
  const pager=list.nextElementSibling;
  const review=list.parentElement.dataset.review==='true';
  const total=list.children.length;
  let cols=Math.max(1,Math.floor((list.clientWidth+8)/(review?173:202)));
  let rows=Math.max(1,Math.floor((list.clientHeight+8)/74));
  if(!review){
    const usedRows=Math.max(1,Math.min(rows,Math.ceil(total/cols)));
    list.style.setProperty('--used-rows',usedRows);
  }
  if(review){
    // Prefer full cards when they fit. Stack small lineups on narrow phones.
    const tall=list.clientHeight>list.clientWidth*.67;
    const stacked=(list.clientWidth<490||tall)&&total<=5&&list.clientHeight>=total*90;
    const posters=!stacked&&list.clientWidth>=total*145&&list.clientHeight>=185;
    if(stacked||posters){
      cols=stacked?1:total;
      rows=stacked?total:1;
    }else cols=Math.min(cols,total);
    list.dataset.layout=stacked?'stack':posters?'posters':'grid';
    list.style.setProperty('--review-rows',Math.min(rows,Math.ceil(total/cols)));
  }
  const size=cols*rows;
  const pages=Math.max(1,Math.ceil(list.children.length/size));
  const current=Math.min(pages-1,Math.max(0,(review?reviewRolePage:setupRolePage)+delta));
  if(review)reviewRolePage=current;else setupRolePage=current;
  list.style.setProperty('--columns',cols);
  Array.from(list.children).forEach((item,i)=>item.hidden=Math.floor(i/size)!==current);
  pager.querySelector('b').textContent=(current+1)+' / '+pages;
  pager.firstElementChild.disabled=!current;
  pager.lastElementChild.disabled=current===pages-1;
  pager.style.visibility=pages===1?'hidden':'visible';
  list.parentElement.dataset.single=pages===1;
}
function showSetupRules(){
  openSheet(discussionText('ملخص القواعد','Rules summary'),'<div class="studio-summary" data-no-translate></div>');
  refreshStudio();
}
function refreshStudio(){
  studioResize?.disconnect();
  const list=document.querySelector('.studio-list');
  if(list){pageStudio();studioResize=new ResizeObserver(()=>pageStudio());studioResize.observe(list);}
  refreshNumbers();
  const summary=document.querySelector('.studio-summary');
  if(!summary)return;
  if(game?.phase!=='lobby'||setupStep!==3||lobbyPane!=='setup'){closeSheet();return;}
  const saved=localStorage.getItem('mafia-host-preferences-pending');
  const status=saved?discussionText('محفوظة على هذا الجهاز','Saved on this device'):discussionText('الحفظ التلقائي مفعّل','Auto-save on');
  const {items,phaseLabel}=setupSummary(roleDistribution());
  const t=discussionText;
  const html=`<section class="setup-summary" data-no-translate>
    <div class="rule-meta"><span>${t('اللاعبون','Players')} · ${game.players.length}</span><span>${phaseLabel}</span></div>
    <dl class="match-rules"></dl>
    <nav class="rule-pager" aria-label="${t('صفحات القواعد','Rule pages')}">
      <button type="button">${t('السابق','Previous')}</button><b dir="ltr" aria-live="polite"></b>
      <button type="button">${t('التالي','Next')}</button>
    </nav>
    <footer id="prefsStatus" role="status">${status}</footer>
  </section>`;
  const key=html+JSON.stringify(items);
  if(summary.renderedRules===key)return;
  summary.renderedRules=key;
  if(summary.contains(document.activeElement))summary.parentElement.querySelector('.close-sheet').focus({preventScroll:true});
  summary.ruleResize?.disconnect();
  summary.innerHTML=html;
  bindRulePages(summary,items);
}
function bindRulePages(summary,items){
  const grid=summary.querySelector('.match-rules'),nav=summary.querySelector('nav');
  const [previous,next]=nav.querySelectorAll('button');
  let pages=[],page=0;
  function display(index){
    page=Math.max(0,Math.min(index,pages.length-1));
    grid.replaceChildren(...pages[page]);
    const paging=nav.contains(document.activeElement);
    previous.disabled=page===0;
    next.disabled=page===pages.length-1;
    nav.querySelector('b').textContent=(page+1)+' / '+pages.length;
    nav.hidden=pages.length===1;
    if(paging&&(nav.hidden||document.activeElement.disabled||!nav.contains(document.activeElement))){
      (nav.hidden?summary.parentElement.querySelector('.close-sheet'):previous.disabled?next:previous).focus({preventScroll:true});
    }
  }
  function measure(){
    if(!grid.isConnected||!grid.clientWidth)return;
    // Try the whole summary before reserving space for navigation.
    const paging=nav.contains(document.activeElement);
    nav.hidden=true;
    const cards=items.map(([title,description])=>{
      const card=document.createElement('div');
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=title;dd.textContent=description;
      card.append(dt,dd);
      return card;
    });
    const fits=()=>grid.scrollHeight<=grid.clientHeight+1;
    grid.replaceChildren(...cards);
    if(fits()){pages=[cards];display(0);if(paging)summary.parentElement.querySelector('.close-sheet').focus({preventScroll:true});return;}
    nav.hidden=false;
    pages=[];
    grid.replaceChildren();
    const finish=()=>{pages.push([...grid.children]);grid.replaceChildren();};
    for(let card of cards){
      grid.append(card);
      if(fits())continue;
      card.remove();
      if(grid.childElementCount)finish();
      grid.append(card);
      // Long recruitment rules can exceed even one page on short phones.
      while(!fits()){
        const dd=card.lastElementChild,words=dd.textContent.split(' '),rest=[];
        while(words.length>1&&!fits()){
          rest.unshift(words.pop());
          dd.textContent=words.join(' ');
        }
        if(!rest.length)break;
        finish();
        card=card.cloneNode(true);
        card.lastElementChild.textContent=rest.join(' ');
        grid.append(card);
      }
    }
    if(grid.childElementCount)finish();
    display(page);
    if(paging)(next.disabled?previous:next).focus({preventScroll:true});
  }
  previous.onclick=()=>display(page-1);
  next.onclick=()=>display(page+1);
  measure();
  summary.ruleResize=new ResizeObserver(measure);
  summary.ruleResize.observe(summary);
  if(document.fonts.status==='loading')document.fonts.ready.then(measure);
}
function setupPanel(roles){
  const content=setupStep===1?playSettings():setupStep===4?ruleSettings():setupStep===5?timeSettings():studioCards(roles,setupStep===3);
  return `${setupTabs()}<div class="studio-content" data-no-translate>${content}</div>`;
}
function lobbyDock(){
  const t=discussionText,review=setupStep===3&&lobbyPane==='setup',roles=roleDistribution();
  const dock=document.createElement('nav');
  dock.className='host-progress setup-dock';
  dock.setAttribute('data-no-translate','');
  dock.setAttribute('aria-label',t('متابعة الإعداد','Setup actions'));
  dock.innerHTML=`<div class="host-progress-info"><strong id="hostProgressTitle"></strong><span id="hostProgressStatus" role="status"></span></div>
    <div class="host-progress-actions">${review?`<button class="btn host-progress-back" onclick="setSetupStep(${setupReturnTab})">${t('تعديل','Edit')}</button>`:''}
    <button class="btn" data-progress-primary aria-describedby="hostProgressStatus" ${review?`onclick="startGame()" ${game.players.length<2||!roles.valid?'disabled':''}`:'onclick="setSetupStep(3)"'}>${review?t('توزيع الأدوار','Deal roles'):t('مراجعة المباراة','Review')}</button></div>`;
  return dock;
}
