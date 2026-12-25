// Only the active player's phone layout is paged. The host and spectator use their own controls.
const compactSeat=window.matchMedia?.('(max-width:760px), (max-height:500px) and (max-width:950px)')||{matches:false};
let lastBuzzTurn='', seatFrame=0;
let seatState={};
function signalPlayerTurn(view){
  if(!view.id||view.status!=='active'||view.speakerId!==playerId||openingDrawActive(view))return;
  const turn=[game.code,game.matchId,game.round,playerId,view.id,view.index].join(':');
  if(lastBuzzTurn===turn)return;
  lastBuzzTurn=turn;
  if(document.visibilityState==='visible'&&navigator.vibrate&&localStorage.getItem('mafia-turn-buzz')==='1'
    &&!window.deviceLink?.muted()&&!window.deviceTools?.saving()&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)navigator.vibrate(90);
}
function seatSheetKey(){
  return JSON.stringify([actionContext(),game?.me?.role,game?.me?.acknowledged,game?.me?.alive,mafiaTeamKey()]);
}
function syncSeatSheet(){
  const sheet=document.querySelector('.game-sheet[data-seat-context]');
  if(!sheet)return;
  if(sheet.seatContext!==seatSheetKey()||game?.pendingShot){closeSheet();return;}
  if(sheet.querySelector('[data-private-duel-clock]')&&!updatePrivateDuelClock())return;
  const box=sheet.querySelector('.private-day');
  if(box)fillPrivateInfo(box);
}
function seatSheet(title,contents){
  openSheet(title,contents);
  const sheet=document.querySelector('.game-sheet');
  sheet.dataset.seatContext='';
  sheet.seatContext=seatSheetKey();
}
function pageSeatList(list,selector,limit){
  if(!list||!compactSeat.matches&&!list.closest('.private-day'))return;
  const rows=[...list.querySelectorAll(selector)];
  if(rows.length<=limit)return;
  const t=discussionText,pager=document.createElement('nav');
  pager.className='seat-pager';
  pager.setAttribute('data-no-translate','');
  pager.innerHTML='<button type="button">'+t('السابق','Previous')+'</button><bdi role="status"></bdi><button type="button">'+t('التالي','Next')+'</button>';
  list.after(pager);
  const pages=Math.ceil(rows.length/limit);
  let page=0;
  function select(index){
    page=index;
    rows.forEach((row,i)=>row.hidden=Math.floor(i/limit)!==page);
    pager.firstElementChild.disabled=page===0;
    pager.lastElementChild.disabled=page===pages-1;
    pager.children[1].textContent=t(`صفحة ${page+1} من ${pages}`,`Page ${page+1} of ${pages}`);
  }
  pager.firstElementChild.onclick=()=>select(page-1);
  pager.lastElementChild.onclick=()=>select(page+1);
  select(0);
}
function hideSeatSecrets(){
  if(document.querySelector('.game-sheet[data-seat-context]'))closeSheet();
  if(disclosedCard&&document.querySelector('.personal-role-reveal .personal-role-card')){
    disclosedCard='';
    renderPlayer();
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hideSeatSecrets()});
window.addEventListener('pagehide',hideSeatSecrets);
// The server owns read status. Keep only opaque pending IDs while offline.
const pendingPrivateReceipts=new Map();
const sendingPrivateReceipts=new Set();
const seenPrivateNotices=new Set();
function privateNoticeKeys(){
  const me=game.me, keys=[], last=game.round-(game.phase==='night'?1:0);
  const add=(kind,round=0)=>{
    if(round<0||round>last)return;
    const key=JSON.stringify([game.code,game.matchId,me.id,me.inheritedRole?.round,kind,round]);
    let hash=0;
    for(const ch of key)hash=(Math.imul(hash,31)+ch.charCodeAt(0))>>>0;
    keys.push('mafia-read-'+hash.toString(36));
  };
  if(me.role==='detective'||me.role==='tracker'){
    for(const entry of privateFindings())add(me.role,entry.round);
  }
  if(me.role==='revealer'&&me.mafiaCountResult)add('count',me.mafiaCountResult.round);
  if(me.role==='judge'&&me.judgeUsed)add('judge');
  if(me.role==='witch'){
    if(me.charges?.life===false)add('life');
    if(me.charges?.poison===false)add('poison');
  }
  if(me.roleSwapNotice)add('swap',me.roleSwapNotice.round);
  if(me.inheritedRole?.confirmed)add('inherit',me.inheritedRole.round);
  if(me.recruitment?.outcome||me.recruitmentResult)add('recruitment');
  if(me.role==='mafia_boss'&&me.promotedBoss)add('promoted');
  return keys;
}
function hasNewPrivateNotice(){
  if(Array.isArray(game.me.unreadNoticeIds))
    return game.me.unreadNoticeIds.some(id=>!seenPrivateNotices.has(id)&&!pendingPrivateReceipts.has(id));
  return privateNoticeKeys().some(key=>{
    if(seenPrivateNotices.has(key))return false;
    try{return !sessionStorage.getItem(key)}catch{return true}
  });
}
function confirmPrivateReceipt(id){
  if(seenPrivateNotices.has(id))return;
  seenPrivateNotices.add(id);
  pendingPrivateReceipts.delete(id);
  try{localStorage.removeItem('mafia-pending-read-'+id)}catch{}
}
function syncReadReceipts(opened){
  const {code,matchId,me}=game;
  if(!Array.isArray(me.unreadNoticeIds)||me.id!==playerId||!matchId)return;
  for(const id of me.noticeIds||[]){
    if(!me.unreadNoticeIds.includes(id))confirmPrivateReceipt(id);
  }
  const now=Date.now(),ids=[];
  for(const id of me.unreadNoticeIds){
    if(seenPrivateNotices.has(id)||sendingPrivateReceipts.has(id))continue;
    const key='mafia-pending-read-'+id;
    let queued=pendingPrivateReceipts.has(id);
    try{queued=queued||localStorage.getItem(key)==='1'}catch{}
    if(!opened&&!queued)continue;
    if(now<(pendingPrivateReceipts.get(id)||0))continue;
    pendingPrivateReceipts.set(id,now+3000);
    try{localStorage.setItem(key,'1')}catch{}
    ids.push(id);
  }
  if(!ids.length)return;
  ids.forEach(id=>sendingPrivateReceipts.add(id));
  api({action:'readNotices',code,matchId,id:playerId,playerToken,noticeIds:ids}).then(reply=>{
    if(reply?.ok!==true)return;
    ids.forEach(confirmPrivateReceipt);
  }).catch(()=>{}).finally(()=>ids.forEach(id=>sendingPrivateReceipts.delete(id)));
}
function markPrivateNoticesRead(){
  for(const key of privateNoticeKeys()){
    seenPrivateNotices.add(key);
    try{sessionStorage.setItem(key,'1')}catch{}
  }
}
function syncPrivateNotice(){
  const button=document.querySelector('#app .seat-private');
  if(!button)return;
  const opened=!document.hidden&&!!document.querySelector('.game-sheet .private-day');
  syncReadReceipts(opened);
  if(opened)markPrivateNoticesRead();
  updateSeatChat();
  const unread=hasNewPrivateNotice();
  if(unread!==button.classList.contains('new-result'))button.outerHTML=privateDayButton(false);
}
function privateDayButton(withChat=true){
  const unread=hasNewPrivateNotice();
  // Keep the public-facing button identical for holders and other seats.
  const label=unread&&!game.duelWindow?discussionText('وصلتك نتيجة · عرض','New result · View'):discussionText('معلوماتي الخاصة','My private info');
  const info=`<button class="seat-private${unread?' new-result':''}" data-no-translate type="button" aria-haspopup="dialog" onclick="openSeatPrivate()"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>${label}</button>`;
  if(!withChat||!chatAllowed())return info;
  return `<div class="seat-inbox">${info}<button class="seat-chat-shortcut" type="button" data-no-translate aria-haspopup="dialog" aria-label="${discussionText('المحادثة','Chat')}" onclick="openChat()"><svg width="23" height="23" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M8 19H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7l-5 3Z"/><path d="M7 9h10M7 13h6"/></svg><i hidden></i></button></div>`;
}
function fillPrivateInfo(box){
  const swap=game.phase==='reveal';
  const html=swap?'<div class="private-status"></div>'+choiceButtons(alivePlayers().filter(p=>p.id!==game.me.id),'switchRoleDuringReveal'):privateDayContent();
  const limit=innerHeight<=500?4:innerHeight<700?6:10;
  if(box.html===html&&box.limit===limit)return;
  box.html=html;
  box.limit=limit;
  box.innerHTML=html;
  for(const grid of box.querySelectorAll('.seat-grid')){
    // Keep all eleven possible opponents on one page on tall phones.
    const duel=grid.closest('.private-duel');
    pageSeatList(grid,'.pick',duel&&innerHeight>=700?12:limit);
  }
  if(box.querySelector('[data-private-duel-clock]'))updatePrivateDuelClock();
  pageSeatList(box.querySelector('.private-result'),'.private-verdict',limit===4?1:limit===6?2:4);
  if(swap||game.phase==='day')paintActionFeedback();
}
window.addEventListener('resize',()=>{
  const box=document.querySelector('.private-day');
  if(box)syncSeatSheet();
});
function canReadSeatInfo(){
  return game?.me?.alive&&roleAcknowledged()&&game.me.inheritedRole?.confirmed!==false&&!game.pendingShot&&
    ['day','vote','nomination','trial','verdict','night'].includes(game.phase);
}
function openSeatPrivate(){
  if(!canReadSeatInfo())return;
  seatSheet(discussionText('معلوماتي الخاصة','My private info'),'<div class="private-day" data-no-translate></div>');
  syncSeatSheet();
  const close=document.querySelector('.game-sheet .close-sheet');
  if(close){
    close.textContent=discussionText('إخفاء','Hide');
    close.setAttribute('aria-label',close.textContent);
    close.classList.add('hide-private');
  }
  syncPrivateNotice();
}
function openSwapTargets(){
  if(game?.phase!=='reveal'||game.me?.role!=='switcher'||game.me.switcherUsed||disclosedCard!==cardAssignment())return;
  seatSheet(discussionText('تبديل البطاقة مرة واحدة','One-time swap'),'<div class="private-day" data-no-translate></div>');
  syncSeatSheet();
}
function canChooseDuel(target){
  const windowInfo=game?.duelWindow;
  return game?.phase==='day'&&game.round>=2&&game.me?.alive&&game.me.duelist&&game.me.canDuel&&
    !game.duel&&!game.pendingShot&&windowInfo?.pausedAt==null&&windowInfo?.endsAt>Date.now()+discussionClockOffset&&
    (target===undefined||(target!==game.me.id&&alivePlayers().some(p=>p.id===target)));
}
function privateDuelClock(){
  return '<bdi role="timer" dir="ltr" data-private-duel-clock aria-label="'+discussionText('مهلة المبارزة','Duel time remaining')+'"></bdi>';
}
function updatePrivateDuelClock(){
  const timer=document.querySelector('.game-sheet [data-private-duel-clock]');
  if(!timer)return false;
  const target=timer.closest('.action-confirmation')?pendingActionConfirmation?.target:undefined;
  if(!canChooseDuel(target)){
    // Never replace a timed-out target grid with a lawyer or jailer grid under a tap.
    cancelSensitiveAction();
    return false;
  }
  timer.textContent=formatDiscussionTime(game.duelWindow.endsAt-Date.now()-discussionClockOffset);
  return true;
}
function duelTargetsContent(){
  if(!canChooseDuel())return '';
  return '<section class="private-duel"><h3>⚔️ '+discussionText('اختر خصمك قبل النقاش','Choose an opponent before discussion')+' · '+privateDuelClock()+'</h3>'+
    choiceButtons(alivePlayers().filter(p=>p.id!==game.me.id),'confirmDuel',{icon:'⚔️'})+'</section>';
}
function viewSeatCard(){
  if(!game?.me?.alive||!roleAcknowledged())return;
  seatSheet(discussionText('بطاقتي','My card'),'<div class="seat-card-view">'+personalRoleCard(true)+'</div>');
}
function viewSeatTeam(){
  if(!mafiaTeamKey())return;
  const t=discussionText;
  const members=game.me.mafiaTeam.filter(p=>p.id!==playerId).map(p=>'<p><bdi>'+escapeHtml(p.name)+'</bdi>'+(p.alive===false?t(' · خارج المباراة',' · Out'):'')+'</p>').join('');
  seatSheet(t('فريقي','My team'),'<div class="seat-menu" data-no-translate>'+ (members||t('أنت عضو المافيا الوحيد','You are the only Mafia member'))+
    (chatAllowed()?'<button class="btn gold" onclick="openChat()">'+t('محادثة الفريق','Team chat')+'</button>':'')+'</div>');
}
function viewSeatMenu(){
  const t=discussionText;
  seatSheet(t('المزيد','More'),`<div class="seat-menu" data-no-translate>
    ${game.me.isHost?'<button class="btn" onclick="toggleDelegatedHost()">'+t('إدارة الغرفة','Host controls')+'</button>':''}
    <button class="btn" onclick="openWill()">${t('وصيتي','My will')}</button>
    <button class="btn" onclick="openReport()">${t('إبلاغ المضيف','Report to host')}</button>
    ${navigator.vibrate?`<label><input type="checkbox" onchange="localStorage.setItem('mafia-turn-buzz',this.checked?'1':'0')" ${localStorage.getItem('mafia-turn-buzz')==='1'?'checked':''}> ${t('اهتزاز عند دوري بالكلام','Vibrate on my turn')}</label>`:''}
  </div>`);
}
function updateSeatChat(){
  const chat=document.querySelector('.seat-chat-shortcut');
  if(chat){
    const unread=chatHasUnread();
    chat.classList.toggle('new-message',unread);
    chat.querySelector('i').hidden=!unread;
    chat.setAttribute('aria-label',unread?discussionText('رسالة جديدة · فتح المحادثة','New message · Open chat'):discussionText('المحادثة','Chat'));
  }
  const dot=document.querySelector('.seat-unread');
  if(dot)dot.hidden=!chatHasUnread();
}
function mountCompactSeat(){
  const app=$('#app'),t=discussionText;
  const key=seatSheetKey();
  if(seatState.key!==key)seatState={key,offset:0,pane:0};
  const tools=document.createElement('div');
  tools.className='player-tools seat-nav';
  const team=mafiaTeamKey();
  const count=alivePlayers().length;
  tools.innerHTML=`<button type="button" class="seat-roster-button" onclick="showSeatRoster()">👤 ${t('اللاعبون','Players')} ${count}</button>
    ${game.phase!=='day'&&(team||chatAllowed())?`<button type="button" onclick="${team?'viewSeatTeam()':'openChat()'}">💬 ${team?t('فريقي','Team'):t('محادثة','Chat')}<i class="seat-unread" aria-label="${t('رسائل جديدة','New messages')}" hidden></i></button>`:''}
    <button type="button" onclick="viewSeatMenu()"><span aria-hidden="true">•••</span>${t('المزيد','More')}</button>`;
  app.querySelector(':scope > .mafia-team-reference')?.remove();
  app.append(tools);
  updateSeatChat();
  // Keep the one-time introduction separate from the target list.
  const intro=app.querySelector('#mafiaTeamIntro');
  if(intro){
    if(!document.querySelector('.game-sheet')){
      const dialog=document.createElement('dialog');
      dialog.id=intro.id;
      dialog.className=intro.className;
      dialog.setAttribute('data-no-translate','');
      dialog.innerHTML=intro.innerHTML;
      intro.replaceWith(dialog);
      dialog.oncancel=dismissMafiaTeamIntro;
      dialog.showModal();
    }else intro.remove();
  }
  const ballot=app.querySelector('.seat-ballot');
  const main=app.querySelector(':scope > .card:has(>.seat-grid):not(#leaderElectionCard)')||ballot;
  if(main){
    main.classList.add('seat-targets');
    const grids=[...main.querySelectorAll(':scope > .seat-grid')];
    if(grids.length>1)seatTabs(main,grids,grids.map(grid=>grid.previousElementSibling.textContent),true);
    for(const grid of grids)installSeatPager(grid);
  }
  collectSeatNotes(app);
  app.scrollTop=0;
  scheduleSeatLayout();
}
function seatTabs(parent,panes,labels,replaceTitles=false){
  const tabs=document.createElement('div');
  tabs.className='seat-switch';
  if(replaceTitles)for(const pane of panes)pane.previousElementSibling.remove();
  parent.insertBefore(tabs,panes[0]);
  const select=i=>{
    seatState.pane=i;
    panes.forEach((pane,j)=>{
      (pane.classList.contains('discussion-panel')?parent.querySelector('.discussion-panel'):pane)?.classList.toggle('seat-inactive',i!==j);
      tabs.children[j].setAttribute('aria-pressed',String(i===j));
    });
    scheduleSeatLayout();
  };
  labels.forEach((label,i)=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>select(i);
    tabs.append(button);
  });
  select(Math.min(seatState.pane,panes.length-1));
}
function collectSeatNotes(app){
  const t=discussionText;
  const actions=document.createElement('div');
  actions.className='seat-notes';
  function add(node,label){
    if(!node)return;
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.onclick=()=>seatSheet(label,node.innerHTML);
    actions.append(button);
    node.remove();
  }
  const events=app.querySelector(':scope > #eliminationNotice');
  if(events)pageSeatList(events,':scope > .elimination-row',innerHeight<740?1:2);
  add(app.querySelector('.player-day-status.hero'),t('أحداث الصباح','Morning events'));
  const leader=app.querySelector('#leaderElectionCard');
  if(leader&&!game.me.leaderElection&&!leader.querySelector('[onclick="setBossDiscussionClaim()"]'))add(leader,t('الزعامة','Leadership'));
  const recruit=app.querySelector('[onclick="openRecruitmentTargets()"]')?.closest('.card');
  add(recruit,t('ليلة الخيانة','Recruit'));
  const summary=app.querySelector('#voteSummaryNotice button');
  if(summary){
    const button=document.createElement('button');
    button.textContent=t('نتائج التصويت','Results');
    button.onclick=()=>openSheet(t('نتائج التصويت','Voting results'),voteSummaryCard(true));
    actions.append(button);
    summary.parentElement.remove();
  }
  if(actions.childElementCount)app.querySelector('.seat-nav').before(actions);
}
function installSeatPager(grid){
  const t=discussionText;
  const nav=document.createElement('div');
  nav.className='seat-pager';
  nav.setAttribute('data-no-translate','');
  nav.innerHTML=`<button type="button">${t('السابق','Previous')}</button><bdi role="status"></bdi><button type="button">${t('التالي','Next')}</button>`;
  grid.append(nav);
  const [prev,next]=nav.querySelectorAll('button');
  const shift=dir=>{
    seatState.offset=(grid.page+dir)*grid.capacity;
    showSeatPage(grid);
    if(document.activeElement===document.body)(dir>0?prev:next).focus({preventScroll:true});
  };
  prev.onclick=()=>shift(-1);
  next.onclick=()=>shift(1);
}
function showSeatPage(grid){
  const picks=grid.querySelectorAll('.pick'),size=grid.capacity;
  const pages=Math.ceil(picks.length/size);
  const page=grid.page=Math.min(Math.floor(seatState.offset/size),pages-1);
  picks.forEach((b,i)=>b.hidden=Math.floor(i/size)!==page);
  const nav=grid.querySelector('.seat-pager');
  nav.hidden=pages<=1;
  nav.firstElementChild.disabled=page===0;
  nav.lastElementChild.disabled=page===pages-1;
  nav.children[1].textContent=discussionText(`صفحة ${page+1} من ${pages}`,`Page ${page+1} of ${pages}`);
}
function scheduleSeatLayout(){
  if(seatFrame)return;
  seatFrame=requestAnimationFrame(()=>{
    seatFrame=0;
    const app=document.querySelector('#app:has(>.seat-nav)');
    if(!app)return;
    const preview=app.querySelector('.discussion-panel:not(.seat-inactive) .turn-preview');
    if(preview){
      preview.hidden=false;
      if(app.scrollHeight>app.clientHeight+1)preview.hidden=true;
    }
    const grid=[...app.querySelectorAll('.seat-targets .seat-grid')].find(g=>g.offsetWidth);
    if(!grid)return;
    const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const picks=[...grid.querySelectorAll('.pick')];
    if(!picks.length)return;
    grid.capacity=picks.length;
    showSeatPage(grid);
    // Reserve space for the pager and measure real rendered rows, including wrapped names.
    if(app.scrollHeight>app.clientHeight+1){
      const rowGap=parseFloat(getComputedStyle(grid).rowGap)||0;
      const available=grid.offsetHeight-(app.scrollHeight-app.clientHeight)-46;
      const rows=[];
      for(let i=0;i<picks.length;i+=columns)rows.push(picks[i].offsetHeight+rowGap);
      let count=rows.length-1;
      while(count>1){
        let fits=true;
        for(let i=0;i<rows.length;i+=count){
          if(rows.slice(i,i+count).reduce((a,b)=>a+b,0)>available){fits=false;break;}
        }
        if(fits)break;
        count--;
      }
      grid.capacity=columns*Math.max(1,count);
      showSeatPage(grid);
    }
  });
}
compactSeat.addEventListener?.('change',()=>{
  if(document.querySelector('#app > .seat-phase ~ .player-tools, #app > .player-lobby'))renderPlayer();
});
window.addEventListener('resize',scheduleSeatLayout);
document.fonts?.ready?.then(scheduleSeatLayout);
