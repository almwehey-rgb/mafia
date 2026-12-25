const eliminationEffectSeen = new Set();
let eliminationEffectTimer;
const eliminationEffectStorageKey = 'mafia-elimination-effect-seen';
let victoryEffectTimer, victoryReturnFocus;
let victoryBackground=[];
function closeVictoryEffect(){
 clearTimeout(victoryEffectTimer);
 const effect=document.getElementById('victoryEffect');if(!effect)return;
 effect.remove();
 for(const [element,wasInert] of victoryBackground)if(!wasInert)element.removeAttribute('inert');
 victoryBackground=[];
 if(victoryReturnFocus?.isConnected)victoryReturnFocus.focus({preventScroll:true});
 victoryReturnFocus=null;
}
function showVictoryEffect(){
 if(globalThis.deviceTools?.saving() || globalThis.deviceLink?.muted()){closeVictoryEffect();return false;}
 if(game?.phase!=='finished'||!['mafia','village'].includes(game.winner)){closeVictoryEffect();return false;}
 const key=`victory:${game.code}:${game.matchId||game.lifecycleVersion}:${game.winner}`;
 if(hasSeenEliminationEffect(key))return true;
 closeEliminationEffect();closeVictoryEffect();
 const mafia=game.winner==='mafia';
 const title=discussionText(mafia?'فازت المافيا':'فازت القرية',mafia?'MAFIA WINS':'VILLAGE WINS');
 const emblem=mafia?'<path d="m16 30 17 15 17-27 17 27 17-15-9 46H25ZM27 86h46"/>':'<path d="M50 12 20 24v25c0 20 30 39 30 39s30-19 30-39V24Z"/><path d="m34 49 11 11 23-25"/>';
 const effect=document.createElement('div');effect.id='victoryEffect';effect.className=`elimination-effect victory-effect victory-${game.winner}`;
 effect.setAttribute('role','dialog');effect.setAttribute('aria-modal','true');effect.setAttribute('aria-label',title);
 effect.innerHTML=`<div class="exit-atmosphere" aria-hidden="true"><span class="exit-beam"></span><span class="exit-orbit"></span>${Array.from({length:24},(_,i)=>`<i style="--i:${i};--x:${(i*37)%100}%;--drift:${(i%2?1:-1)*(20+i*3)}px;--delay:${(i%6)*.12}s"></i>`).join('')}</div><span class="elimination-effect-ring" aria-hidden="true"></span><div class="exit-cinema-brand" aria-hidden="true">M A F I A ◆ N I G H T</div><div class="elimination-effect-scene"><p class="elimination-effect-kicker">${discussionText('حُسمت المباراة','THE MATCH IS DECIDED')}</p><div class="exit-sigil"><span class="elimination-effect-icon"><svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true">${emblem}</svg></span></div><h2>${title}</h2><div class="exit-cause-line" aria-hidden="true"><span></span>◆<span></span></div><p class="exit-afterword">${discussionText(mafia?'سيطرت المافيا على المدينة':'كشفت القرية الأسرار وحسمت المواجهة',mafia?'The Mafia controls the city':'The village uncovered the truth')}</p></div><footer class="exit-cinema-footer"><button type="button" class="btn elimination-effect-skip" onclick="closeVictoryEffect()">${discussionText('تجاوز وعرض النتائج','Skip to results')} ←</button><span class="elimination-effect-progress" aria-hidden="true"></span></footer>`;
 effect.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeVictoryEffect();}else if(event.key==='Tab'){event.preventDefault();effect.querySelector('button')?.focus();}});
 victoryReturnFocus=document.activeElement;
 victoryBackground=[...document.querySelectorAll('main.shell,.utility-bar,.game-sheet')].map(element=>[element,element.hasAttribute('inert')]);
 victoryBackground.forEach(([element])=>element.setAttribute('inert',''));
 document.body.appendChild(effect);rememberEliminationEffect(key);
 if(!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches&&document.visibilityState==='visible')navigator.vibrate?.([140,70,220,90,300]);
 victoryEffectTimer=setTimeout(closeVictoryEffect,5000);effect.querySelector('button')?.focus({preventScroll:true});
 return true;
}
function eliminationKind(reason) {
  return ({mafia_kill:'mafia',vote_eliminated:'vote',trial_guilty:'vote',serial_kill:'serial',witch_poison:'poison',jailer_executed:'execution',vigilante_kill:'shot',lovers_died:'lovers',host_expelled:'expelled'})[reason] || 'other';
}
// Each symbol is selected from the public cause alone. Unknown causes use the neutral card.
function exitTheme(reason) {
  if(reason==='trial_guilty')return 'trial';
  if(reason==='player_left')return 'left';
  const kind=eliminationKind(reason);
  return typeof kind==='string'?kind:'other';
}
function exitSymbol(theme) {
  const paths={
    mafia:'<path d="M5 25q19-6 38 0M11 22l4-14 9 3 9-3 4 14M13 17q11-3 22 0M13 28l6 3m16-3-6 3M5 42l11-7 8 7 8-7 11 7"/>',
    vote:'<path d="M5 24h38v18H5zM12 30h24M11 24 6 12 29 3l8 21M16 16l5 2 5-8"/>',
    trial:'<path d="M24 5v36m-10 0h20M6 13l18-4 18 4M10 13 3 28h14L10 13m28 0-7 15h14L38 13M3 28q7 10 14 0m14 0q7 10 14 0"/>',
    shot:'<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="7"/><path d="M24 2v11m0 22v11M2 24h11m22 0h11"/><circle cx="24" cy="24" r="1.6" fill="currentColor"/>',
    poison:'<path d="M16 5h16v6H16zM19 11v7Q7 24 9 34q1 9 15 9t15-9q2-10-10-16v-7M10 30q7-4 14 0t14 0"/><circle cx="22" cy="24" r="1"/><circle cx="28" cy="35" r="1"/>',
    serial:'<path d="M24 4Q10 21 10 29a14 14 0 0 0 28 0Q38 21 24 4ZM16 30q1 6 7 7"/>',
    lovers:'<path d="M24 42 6 24C-4 11 13 1 24 13 35 1 52 11 42 24ZM24 13l-4 10 8 1-6 11"/>',
    execution:'<rect x="8" y="20" width="32" height="23" rx="5"/><path d="M15 20v-6a9 9 0 0 1 18 0v6m-9 9v6"/>',
    expelled:'<circle cx="24" cy="24" r="18"/><path d="M11 11l26 26"/>',
    left:'<path d="M22 6H7v36h15M16 24h27M33 14l10 10-10 10"/>',
    save:'<path d="M24 4 7 10v12q0 14 17 22 17-8 17-22V10Z M24 14v17M15.5 22.5h17"/>',
    other:'<path d="m24 4 16 20-16 20L8 24zM19 24h10"/>'
  };
  return `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[theme]}</svg>`;
}
function closeEliminationEffect() {
  clearTimeout(eliminationEffectTimer);
  document.getElementById('eliminationEffect')?.remove();
}
function visibleEliminations() {
  const now=Number(game?.serverTime)||Date.now();
  return (game?.eliminations||[]).filter(p=>{
    if(game.phase==='finished'||(game.phase==='day'&&p.round===game.round))return true;
    const at=Number(p.at);
    return at>0&&now>=at&&now-at<20000;
  });
}
function hasSeenEliminationEffect(key) {
  if(eliminationEffectSeen.has(key))return true;
  try {
    const saved=JSON.parse(localStorage.getItem(eliminationEffectStorageKey)||'[]');
    if(Array.isArray(saved)&&saved.includes(key)){eliminationEffectSeen.add(key);return true;}
  } catch {}
  return false;
}
function rememberEliminationEffect(key) {
  eliminationEffectSeen.add(key);
  try {
    const saved=JSON.parse(localStorage.getItem(eliminationEffectStorageKey)||'[]');
    const keys=Array.isArray(saved)?saved:[];
    localStorage.setItem(eliminationEffectStorageKey,JSON.stringify([...keys.filter(item=>item!==key),key].slice(-60)));
  } catch {}
}
function showEliminationEffect() {
  if(globalThis.deviceTools?.saving() || globalThis.deviceLink?.muted())return;
  if(game?.me?.alive!==false)return;
  const eliminations=visibleEliminations();
  const eliminated=eliminations.find(p=>p.id===game?.me?.id);
  if(!eliminated)return;
  const key=[game.code,game.matchId,eliminated.id,eliminated.at||'legacy'].join(':');
  if(hasSeenEliminationEffect(key))return;
  const kind=exitTheme(eliminated.reason);
  const titles={trial:['حكم الإدانة','Guilty verdict'],left:['مغادرة الغرفة','Left the room'],mafia:['اغتيال في الظلام','Mafia assassination'],vote:['حسم التصويت','Vote decided'],serial:['ضربة القاتل المتسلسل','Serial killer strike'],poison:['سم الساحرة','Witch poison'],execution:['حكم السجّان','Jailer execution'],shot:['الطلقة الأخيرة','Final shot'],lovers:['مصير الحبيبين','Linked fate'],expelled:['استبعاد من المضيف','Host expulsion'],mixed:['أحداث الليلة','Night events'],other:['خرج لاعب من المباراة','A player left the game']};
  const seat=typeof seatNumber==='function'?seatNumber(eliminated.id):'';
  const names=(seat?'<bdi class="exit-seat">'+seat+'</bdi> ':'')+escapeHtml(eliminated.name);
  closeEliminationEffect();
  const effect=document.createElement('div');
  effect.id='eliminationEffect';
  effect.className=`classic-exit effect-${kind}`;
  effect.setAttribute('role','dialog');
  effect.setAttribute('aria-modal','true');
  effect.setAttribute('aria-label',discussionText(...titles[kind]));
  effect.innerHTML=`<span class="classic-exit-flash" aria-hidden="true"></span><span class="classic-exit-ring" aria-hidden="true"></span><div class="classic-exit-scene"><span class="classic-exit-icon" aria-hidden="true">${exitSymbol(kind)}</span><p class="classic-exit-kicker">${discussionText('حدث في المباراة','Game event')}</p><h2>${discussionText(...titles[kind])}</h2><p class="classic-exit-names">${names}</p><span class="classic-exit-progress" aria-hidden="true"></span><button type="button" class="btn classic-exit-skip" onclick="closeEliminationEffect()">${discussionText('تجاوز','Skip')}</button></div>`;
  effect.addEventListener('keydown',event=>{if(event.key==='Escape')closeEliminationEffect();});
  document.body.appendChild(effect);
  rememberEliminationEffect(key);
  if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&document.visibilityState==='visible')navigator.vibrate?.(({mafia:[180,70,260,80,180],vote:[100,80,180,80,250],serial:[240,90,260,80,150],poison:[160,110,190,90,120],execution:[250,100,230],shot:[90,50,290,80,180],lovers:[130,100,180,100,130],expelled:[180,90,220],mixed:[180,90,220],other:[140,80,180]})[kind]);
  eliminationEffectTimer=setTimeout(closeEliminationEffect,5000);
  effect.querySelector('button')?.focus({preventScroll:true});
}
function publicExitLabel(reason) {
  const causes = {
    mafia_kill:['اغتيال المافيا','Killed by Mafia'], vote_eliminated:['الاستبعاد بالتصويت','Voted out'], trial_guilty:['حكم التصويت بالإدانة','Voted guilty'],
    vigilante_kill:['طلقة القناص الأخيرة','Sniper final shot'], serial_kill:['اغتيال القاتل المتسلسل','Killed by Serial Killer'], witch_poison:['سم الساحرة','Witch poison'],
    jailer_executed:['إعدام السجّان','Jailer execution'], lovers_died:['الارتباط بلاعب مستبعد','Linked partner eliminated'], host_expelled:['استبعاد من المضيف','Expelled by host'], player_left:['مغادرة الغرفة','Left the room'], eliminated:['الاستبعاد','Eliminated']
  };
  return Object.hasOwn(causes,reason)?causes[reason]:causes.eliminated;
}
function duelLawyerSave(){
  return game.lastEvent==='lawyer_saved' && game.voteSummary?.duel && game.voteSummary.round===game.round;
}
function duelSaveMessage(){
  return discussionText('المحامي أنقذ أحد المتبارزين. نرجع للنقاش والتصويت العادي بنفس الجولة.','The lawyer saved a duelist. Regular discussion and voting resume this round.');
}
function publicSaves(){
  const labels={
    doctor_saved:game.enabledRoles?.kids_mode?['حمى الحارس لاعبًا','The guardian protected a player']:['أنقذ الطبيب لاعبًا','The doctor saved a player'],
    witch_saved:['أنقذت الساحرة لاعبًا','The witch saved a player'],
    jail_saved:['نجا لاعب داخل السجن','A jailed player was safe'],
    lawyer_saved:['أنقذ المحامي لاعبًا','The lawyer saved a player'],
    judge_tiebreak_saved:['حسم القاضي التعادل ومنعت الحماية الخروج','Protection prevented elimination after a tie-break']
  };
  return [...new Set(String(game.lastEvent||'').split(','))].filter(key=>Object.hasOwn(labels,key)).map(key=>({key,title:key==='lawyer_saved'&&duelLawyerSave()?duelSaveMessage():discussionText(...labels[key])}));
}
function publicExits(){
  const visible=visibleEliminations();
  // Keep the vote result for the following night without replaying the exit effect.
  if(game.phase==='night'&&game.lastDeaths?.length){
    for(const p of game.eliminations||[]){
      if(game.lastDeaths.includes(p.id)&&!visible.includes(p)&&p.round===game.round-1)visible.push(p);
    }
  }
  return visible;
}
function eliminationNotice(excludeId=null) {
  if(['lobby','reveal'].includes(game.phase))return '';
  const saves=publicSaves().map(({title})=>`<article class="elimination-row elimination-save">
    <span class="elimination-mark" aria-hidden="true">${exitSymbol('save')}</span><div><strong>${title}</strong></div>
  </article>`).join('');
  const tie=game.lastEvent==='duel_tie'?`<article class="elimination-row elimination-save">
    <span class="elimination-mark" aria-hidden="true">⚔️</span>
    <div><strong>${discussionText('تعادلت المبارزة وما طلع أحد','Duel tied. Both players stay.')}</strong>
      <p class="elimination-cause">${discussionText('نرجع للنقاش والتصويت العادي بنفس الجولة.','Regular discussion and voting resume this round.')}</p></div>
  </article>`:'';
  const rows=tie+saves+publicExits().filter(p=>!excludeId||p.id!==excludeId).map(p=>{
    const theme=exitTheme(p.reason);
    const label=publicExitLabel(p.reason);
    const number=typeof seatNumber==='function'?seatNumber(p.id):'';
    const detail=theme==='expelled'&&p.detail?'<small>'+escapeHtml(p.detail)+'</small>':'';
    return `<article class="elimination-row elimination-${theme}">
      <span class="elimination-mark" aria-hidden="true">${exitSymbol(theme)}</span>
      <div><p class="elimination-cause">${discussionText(...label)}</p>
        <strong class="eliminated-name">${number?`<b class="seat-id">${number}</b>`:''}<bdi>${escapeHtml(p.name)}</bdi></strong>${detail}
      </div>
    </article>`;
  }).join('');
  return rows?`<section id="eliminationNotice" class="card elimination-notice elimination-card" role="status" aria-label="${discussionText('أحداث الجولة','Round events')}" data-no-translate>${rows}</section>`:'';
}
function renderPendingShot(controller=false) {
  const shot=game?.pendingShot;
  if(!shot || game.phase==='finished')return false;
  document.querySelector('.player-tools')?.remove();
  if(document.querySelector('.game-sheet'))closeSheet();
  if(shot.resolving){$('#app').innerHTML=`<section class="card" data-no-translate><p>${discussionText('جاري تنفيذ الطلقة الأخيرة…','Resolving the final shot…')}</p>${shot.target?`<button class="btn" onclick="takeLastShot(${jsArg(shot.target)})">${discussionText('إعادة المحاولة إذا تأخر التنفيذ','Retry if resolution stalls')}</button>`:''}</section>`;return true;}
  const canShoot=game.me?.id===shot.playerId || (controller&&game.players.find(p=>p.id===shot.playerId)?.isBot);
  $('#app').innerHTML=`<section class="card hero" data-no-translate><h2>${discussionText('🎯 طلقة القناص الأخيرة','🎯 Sniper final shot')}</h2><p>${escapeHtml(nameOf(shot.playerId))}</p>${canShoot?`<p>${discussionText('اختر لاعبًا حيًا لطلقتك الأخيرة، وبعدها تتابع فقط.','Choose a living player for your final shot, then spectate.')}</p>${choiceButtons(alivePlayers(),'takeLastShot',{icon:'🎯'})}`:`<p>${discussionText('بانتظار اختيار القناص قبل مواصلة اللعبة.','Waiting for the sniper before the game continues.')}</p>`}${canShoot||controller?`<button class="btn wide" onclick="takeLastShot('SKIP')">${discussionText('تخطي الطلقة ومواصلة اللعبة','Skip shot and continue')}</button>`:''}</section>`;
  return true;
}
async function takeLastShot(target) {
  const shotId=game?.pendingShot?.id;
  if(!shotId)return;
  const prompt=target==='SKIP'?discussionText('تخطي الطلقة نهائيًا؟','Permanently skip the shot?'):discussionText('تأكيد الطلقة الأخيرة على ','Confirm final shot at ')+nameOf(target)+'؟';
  if(!confirm(prompt))return;
  try {
    game=await withBusy(discussionText('جاري تثبيت الاختيار…','Saving choice…'),()=>api({action:'lastShot',code:game.code,id:playerId,playerToken,hostToken,shotId,target}));
    (hostToken||delegatedHostMode)?renderHost():renderPlayer();
  } catch { alert(discussionText('تعذّر تثبيت الاختيار. حدّث الحالة وحاول مجددًا.','Could not save the choice. Refresh and try again.')); }
}
async function electMafiaLeader(target){
  if(!game.me.leaderElection&&game.me.role==='mafia_boss'&&target!=='RESIGN'&&target!=='FINALIZE'){
    const nominee=(game.me.mafiaTeam||[]).find(player=>player.id===target&&player.alive!==false);
    if(!nominee)return;
    if(!confirm(`تسليم قيادة المافيا إلى ${nominee.name}؟`))return;
  }
  try{game=await api({action:'electMafiaLeader',code:game.code,id:playerId,playerToken,target});closeSheet();renderPlayer();}catch{alert(discussionText('تعذر تسجيل اختيار الزعيم، حاول مرة ثانية.','Could not record your leader vote.'));}
}
async function resignMafiaLeader(){
 const candidates=(game.me.mafiaTeam||[]).filter(player=>player.id!==game.me.id&&player.alive!==false);
 if(!candidates.length)return;
 openSheet('التنازل عن قيادة المافيا',`<p class="muted">اختر عضوًا من المافيا لتسليمه القيادة مباشرة.</p>${choiceButtons(candidates,'electMafiaLeader',{icon:'👑'})}`);
}
async function setBossDiscussionClaim(){
 if(game?.me?.role!=='mafia_boss'||game.me.discussionChoiceLocked)return;
 try{
  game=await withBusy(discussionText('جاري تسجيل قرارك…','Saving your choice…'),()=>api({action:'setDiscussionClaim',code:game.code,id:playerId,playerToken,claim:true}));
  renderPlayer();
 }catch{alert(discussionText('تعذّر تسجيل ادّعاء المحقق المزيف. حدّث الحالة وحاول مرة ثانية.','Could not save the fake detective claim. Refresh and try again.'));}
}
function leaderElectionCard(){
 if(!game?.me?.alive||!roleAcknowledged()||['lobby','finished','paused'].includes(game.phase))return '';
 if(!game.me.leaderElection){
  if(game.me.role!=='mafia_boss')return '';
  const canResign=(game.me.mafiaTeam||[]).some(p=>p.id!==game.me.id&&p.alive!==false);
  const canClaim=game.round===1&&['night','day'].includes(game.phase)&&game.enabledRoles?.discussion_mode==='turns'&&!game.me.discussionChoiceLocked;
  const claimStatus=game.me.discussionClaim?`<p>${discussionText('دخلت قرعة المتحدثين كمحقق مزيف.','You entered the speaker draw as a fake detective.')}</p>`:'';
  if(!canResign&&!canClaim&&!claimStatus)return '';
  return `<section id="leaderElectionCard" class="card" data-no-translate><h2>${discussionText(game.me.promotedBoss?'👑 صرت زعيم المافيا':'👑 زعيم المافيا',game.me.promotedBoss?'👑 You are now Mafia Boss':'👑 Mafia Boss')}</h2><div class="actions">${canResign?`<button class="btn" onclick="resignMafiaLeader()">${discussionText('تنازل عن الزعامة','Hand over leadership')}</button>`:''}${canClaim?`<button class="btn gold" onclick="setBossDiscussionClaim()">${discussionText('ادّعِ أنك محقق مزيف وادخل القرعة','Claim to be a fake detective and enter the draw')}</button>`:''}</div>${claimStatus}</section>`;
 }
 const ended=Date.now()+discussionClockOffset>=game.me.leaderDeadline;
 return `<section id="leaderElectionCard" class="card"><h2>اختيار زعيم المافيا الجديد</h2><p>تصويت سري بعد التنازل. الأكثر أصواتًا يصبح الزعيم، والتعادل بقرعة. تنتهي المهلة خلال 30 ثانية، وتبقى القيادة الحالية حتى حسم البديل.</p>${ended?'<button class="btn gold" onclick="electMafiaLeader(&quot;FINALIZE&quot;)">حسم التصويت وتحديث الكروت</button>':game.me.leaderVote?'<p>تم تسجيل صوتك. بانتظار بقية الفريق.</p>':choiceButtons((game.me.mafiaTeam||[]).filter(p=>p.id!==game.me.leaderFormer&&p.alive!==false),'electMafiaLeader',{icon:'👑'})}</section>`;
}
function voteCountRow(name,count,voters,key) {
  const heading=`<span class="vote-target-name">${escapeHtml(name)}</span><strong class="vote-count-badge">${escapeHtml(count)} ${discussionText('أصوات','votes')}</strong>`;
  if(!game?.enabledRoles?.public_voting || !Array.isArray(voters))return `<div class="vote-count-row">${heading}</div>`;
  return `<details class="vote-count-details" data-disclosure-key="${escapeHtml(key)}"><summary>${heading}<span class="vote-expand-mark" aria-hidden="true">⌄</span></summary><ul class="vote-voter-list">${voters.map(v=>`<li>${escapeHtml(v.name)}</li>`).join('')}</ul></details>`;
}
function voteSummaryCard(expanded=false) {
  if(['vote','nomination','verdict'].includes(game?.phase==='paused'?game.enabledRoles?.paused_phase:game?.phase))return '';
  const summary=game?.voteSummary;
  if(!summary)return '';
  const title=summary.duel?discussionText('نتيجة المبارزة · الجولة','Duel result · Round'):discussionText('نتائج تصويت الجولة','Voting results, round');
  if(!expanded)return `<section id="voteSummaryNotice" class="vote-summary-launch"><button class="btn wide" onclick="openSheet(discussionText('نتائج التصويت','Voting results'),voteSummaryCard(true))">${title} ${escapeHtml(summary.round)} <span aria-hidden="true">⌄</span></button></section>`;
  const label=name=>summary.phase==='verdict'?(name==='GUILTY'?discussionText('مذنب','Guilty'):discussionText('بريء','Innocent')):name;
  const duel=summary.duel?.ids;
  const counts=duel?duel.map(id=>summary.counts.find(row=>row.id===id)||{id,name:nameOf(id),count:0}):summary.counts;
  const heading=duel?title:discussionText('نتائج التصويت — الجولة','Voting results — round');
  const tie=duel&&counts.length===2&&counts[0].count===counts[1].count;
  const outcome = tie ? discussionText('تعادل، بقي اللاعبان.','Tie. Both players stayed.') : duelLawyerSave() ? duelSaveMessage() : '';
  return `<section id="voteSummaryDetail" class="card" data-no-translate data-result-key="${escapeHtml(voteSummaryKey(summary))}"><h3>${heading} ${escapeHtml(summary.round)}</h3>${outcome?`<p>${outcome}</p>`:''}${counts.map(item=>voteCountRow(label(item.name),item.count,item.voters,`result-${voteSummaryKey(summary)}-${item.id||item.name}`)).join('')}${voteCountRow(duel?discussionText('لم يصوّت','Did not vote'):discussionText('امتناع / لم يصوّت','Abstained / did not vote'),summary.abstained,null,'')}</section>`;
}
let votePreviewTimer, voteFoldTimer, votePreviewKey='';
const votePreviewsSeen=new Set();
// A duel and the ordinary ballot may both be 'vote' in the same round.
function voteSummaryKey(summary){
 return summary?[game.code,game.matchId,summary.round,summary.phase,summary.duel?'duel':'regular'].join(':'):'';
}
function voteResultPreviewKey(){
 const summary=game?.voteSummary;
 if(!summary||['vote','nomination','verdict','finished','lobby','paused'].includes(game.phase))return '';
 // The previous vote stays available on demand at dawn without interrupting private results or chat.
 // The inline duel result leaves the new speaker and their clock visible.
 if(game.phase==='day'&&(summary.round<game.round||summary.duel))return '';
 return voteSummaryKey(summary);
}
function queueVoteResultPreview(){
 const key=voteResultPreviewKey();
 if(!key)return;
 if(votePreviewsSeen.has(key)||votePreviewKey===key)return;
 votePreviewKey=key;clearTimeout(votePreviewTimer);
 const show=()=>{
  if(votePreviewKey!==key)return;
  if(voteResultPreviewKey()!==key){votePreviewKey='';return;}
  if(document.getElementById('eliminationEffect')||document.getElementById('victoryEffect')||document.querySelector('.game-sheet')){votePreviewTimer=setTimeout(show,600);return;}
  votePreviewsSeen.add(key);votePreviewKey='';
  openSheet(discussionText('نتائج التصويت','Voting results'),voteSummaryCard(true));
  const sheet=document.querySelector('.game-sheet');
  clearTimeout(voteFoldTimer);voteFoldTimer=setTimeout(()=>{if(sheet?.isConnected)closeSheet();},6000);
  sheet?.addEventListener('pointerdown',()=>clearTimeout(voteFoldTimer),{once:true});
  sheet?.addEventListener('keydown',()=>clearTimeout(voteFoldTimer),{once:true});
 };
 votePreviewTimer=setTimeout(show,350);
}
function publicVotesCard() { return ''; }
function renderWithNotices(content,controller=false) {
  if(typeof trackPublicRounds==='function')trackPublicRounds();
  const openResult=document.querySelector('.game-sheet [data-result-key]');
  if(openResult&&(['vote','nomination','verdict'].includes(game?.phase)||openResult.dataset.resultKey!==voteSummaryKey(game?.voteSummary)))closeSheet();
  const app=$('#app'), focused=document.activeElement;
  const focusPhase=[game?.matchId,game?.phase,game?.round].join('|');
  const changedPhase=app?.dataset?.focusPhase&&app.dataset.focusPhase!==focusPhase;
  const keepFocus=app?.dataset?.focusPhase===focusPhase&&app.contains(focused)&&focused?.matches('button,[role="button"]');
  const focusAttributes=['id','onclick','data-target','aria-label'];
  const focusValues=keepFocus?focusAttributes.map(name=>focused.getAttribute(name)):null;
  const sameControl=element=>element.tagName===focused.tagName&&focusAttributes.every((name,index)=>element.getAttribute(name)===focusValues[index]);
  const focusIndex=keepFocus?[...app.querySelectorAll('button,[role="button"]')].filter(sameControl).indexOf(focused):-1;
  const disclosures = new Map([...app.querySelectorAll('details[data-disclosure-key]')].map(element => [element.dataset.disclosureKey, element.open]));
  try { if(!renderPendingShot(controller))content(); }
  finally {
    for (const element of app.querySelectorAll('details[data-disclosure-key]')) {
      if (disclosures.has(element.dataset.disclosureKey)) element.open = disclosures.get(element.dataset.disclosureKey);
    }
    if(game?.me?.isHost && !controller && !document.getElementById('controllerNotice'))$('#app').insertAdjacentHTML('afterbegin','<section id="controllerNotice" class="status"><p>👑 أنت تدير الغرفة الآن.</p><button class="btn" onclick="toggleDelegatedHost()">فتح تحكم المضيف</button></section>');
    const privateDay=!controller&&game?.phase==='day'&&game.me?.alive;
    if((!privateDay||game?.recruitmentReveal)&&!document.getElementById('recruitmentNotice'))app.insertAdjacentHTML('afterbegin',recruitmentNotice());
    if(!controller&&game?.phase==='night'&&game.me?.role!=='citizen'&&game.me?.recruitmentOffer)app.insertAdjacentHTML('afterbegin',recruitmentOfferCard());
    updateRecruitmentClock();
    if(!privateDay&&!document.getElementById('leaderElectionCard'))$('#app').insertAdjacentHTML('afterbegin',leaderElectionCard());
    if(!document.getElementById('voteSummaryNotice'))$('#app').insertAdjacentHTML('afterbegin',voteSummaryCard());
    if(!document.getElementById('publicVotesNotice'))$('#app').insertAdjacentHTML('beforeend',publicVotesCard());
    for(const element of app.querySelectorAll('.vote-count-details[data-disclosure-key]'))if(disclosures.has(element.dataset.disclosureKey))element.open=disclosures.get(element.dataset.disclosureKey);
    if(!document.getElementById('eliminationNotice'))$('#app').insertAdjacentHTML('afterbegin',eliminationNotice(app.querySelector('.watch-seat')?game.me?.id:null));
    const menu=document.querySelector('.recap-menu');
    if(menu&&(!controller||game?.phase!=='finished'||!game.matchReview||menu.dataset.match!==recapKey()))closeSheet();
    const publicNotice=app.querySelector(':scope > #eliminationNotice');
    const phase=app.querySelector(':scope > .phase-bar');
    if(publicNotice&&phase)phase.after(publicNotice);
    const events=game?.phase==='finished'&&game.matchReview&&app.querySelector('.recap [data-pane-review="events"]');
    if(events){
      const notices=app.querySelectorAll(':scope > #eliminationNotice,:scope > #voteSummaryNotice,:scope > #publicVotesNotice');
      events.prepend(...notices);
      const kicker=app.querySelector('.recap-kicker');
      if(kicker&&publicNotice){
        const headlines=publicExits().map(p=>discussionText(...publicExitLabel(p.reason))+' · '+p.name);
        headlines.push(...publicSaves().map(save=>save.title));
        if(headlines.length)kicker.textContent=headlines[0]+(headlines.length>1?discussionText(' وأحداث أخرى',' and more'):'');
      }
    }
    if(document.getElementById('recapDisplay') || document.getElementById('reviewDetail'))syncRecapDisplay();
    if(!showVictoryEffect())showEliminationEffect();
    if(game?.enabledRoles?.automatic_game&&game.me?.alive&&!game.duel&&!game.duelWindow&&['day','trial'].includes(game.phase)){
      const canReady=game.phase==='day'||game.me.id===game.accusedPlayer;
      if(canReady)app.insertAdjacentHTML('beforeend',`<section class="card auto-ready"><h3>${discussionText('المباراة تلقائية','Automatic game')}</h3><p>${game.enabledRoles.action_deadline===false?discussionText('ننتظر اختيار الجميع بدون مهلة.','Waiting for everyone without a deadline.'):discussionText('ننتقل بعد اختيار الجميع أو انتهاء المهلة.','Advances when everyone is ready or the timer ends.')}</p><button class="btn gold wide" ${game.me.phaseReady?'disabled':''} onclick="readyAutomaticPhase()">${game.me.phaseReady?discussionText('تم التأكيد — بانتظار البقية','Confirmed — waiting for others'):discussionText(game.phase==='trial'?'انتهيت من الدفاع':'انتهيت من النقاش','I am ready')}</button></section>`);
    }
    if(game?.me?.alive && game.me.warnings?.length && !controller && !document.getElementById('hostWarningNotice')){const warning=game.me.warnings.at(-1);$('#app').insertAdjacentHTML('afterbegin',`<section id="hostWarningNotice" class="status wait" role="alert" data-no-translate><b>${discussionText('⚠️ إنذار من المضيف','⚠️ Warning from the host')}</b><p>${escapeHtml(warning.reason)}</p></section>`);}
    if(keepFocus&&!focused.isConnected&&document.activeElement===document.body){
      const replacement=[...app.querySelectorAll('button,[role="button"]')].filter(sameControl)[focusIndex];
      if(replacement&&!replacement.disabled&&!replacement.closest('[inert]')&&replacement.getClientRects().length)replacement.focus({preventScroll:true});
    }
    if(app?.dataset)app.dataset.focusPhase=focusPhase;
    if(changedPhase && !controller && typeof window!=='undefined')window.scrollTo?.({top:0,left:0,behavior:'instant'});
  }
}
async function readyAutomaticPhase(){if(game?.duelWindow||game?.duel)return;try{game=await api({action:'readyPhase',code:game.code,id:playerId,playerToken,hostToken});renderPlayer();}catch{alert('تعذر تأكيد الجاهزية، حاول مجددًا.');}}
let automaticSetupPending=false;
async function setAutomaticGame(value){
 if(automaticSetupPending)return;
 automaticSetupPending=true;
 try{
  if(value&&game?.phase==='lobby'&&!await joinHostSeat())return;
  enabledRoles.automatic_game=value;schedulePreferenceSave();renderHost();
 }finally{automaticSetupPending=false;}
}
function setActionDeadline(value){enabledRoles.action_deadline=value;schedulePreferenceSave();renderHost();}
const mafiaTeamIntroMemory=new Map();
let mafiaTeamIntroTimer;
let mafiaTeamReferenceOpen=false;
function mafiaTeamKey(){
 if(!game?.matchId||!game.me?.alive||!mafiaRoleClient(game.me.role)||!Array.isArray(game.me.mafiaTeam))return '';
 return ['mafia-team-intro',game.code,game.matchId,game.me.id,...game.me.mafiaTeam.map(p=>p.id).sort()].join(':');
}
function mafiaTeamIntroUntil(key){
 if(mafiaTeamIntroMemory.has(key))return mafiaTeamIntroMemory.get(key);
 let saved=null;try{saved=sessionStorage.getItem(key);}catch{}
 const until=saved===null?Date.now()+8000:Number(saved)||0;
 mafiaTeamIntroMemory.set(key,until);try{sessionStorage.setItem(key,String(until));}catch{}
 return until;
}
function dismissMafiaTeamIntro(){
 const key=mafiaTeamKey();if(key){mafiaTeamIntroMemory.set(key,0);try{sessionStorage.setItem(key,'0');}catch{}}
 clearTimeout(mafiaTeamIntroTimer);document.getElementById('mafiaTeamIntro')?.remove();
}
function mafiaTeamPanels(){
 const key=mafiaTeamKey();if(!key||game.phase==='reveal')return '';
 const teammates=game.me.mafiaTeam.filter(p=>p.id!==game.me.id);
 const names=teammates.map(p=>`<li>${escapeHtml(p.name)}${p.alive===false?' — خارج المباراة':''}</li>`).join('')||'<li>أنت عضو المافيا الوحيد</li>';
 let intro='';
 if(game.phase==='night'){
  const until=mafiaTeamIntroUntil(key),remaining=until-Date.now();
  if(remaining>0){
   intro=`<section id="mafiaTeamIntro" class="card mafia-team-intro" role="status" data-no-translate><h2>🤝 أعضاء فريق المافيا</h2><p>هذولا زملاؤك بعد تثبيت الأدوار. احتفظ بالأسماء سرية.</p><ul>${names}</ul><button class="btn" type="button" onclick="dismissMafiaTeamIntro()">فهمت</button></section>`;
   clearTimeout(mafiaTeamIntroTimer);mafiaTeamIntroTimer=setTimeout(()=>document.getElementById('mafiaTeamIntro')?.remove(),remaining);
  }
 }
 return `${intro}<details class="mafia-team-reference" ${mafiaTeamReferenceOpen?'open':''}><summary onclick="mafiaTeamReferenceOpen=!this.parentElement.open">🤝 فريقي — أعضاء المافيا</summary><ul>${names}</ul><small>خاص بفريق المافيا</small></details>`;
}
function renderPlayer(){
  syncSeatSheet();
  if(presentationMatch)setupTableView($('#app'),false);
  // Keep the private role reveal independent of post-reveal Mafia controls.
  // Those controls must never prevent a newly assigned boss from seeing the card.
  const awaitingCard=game?.me?.alive && (!roleAcknowledged() || game.me.inheritedRole?.confirmed===false);
  if(awaitingCard && !['lobby','paused','finished'].includes(game.phase)){
    const covered=disclosedCard!==cardAssignment();
    const active=document.activeElement;
    const selector=active?.matches('.personal-role-card')?'.personal-role-card':
      active?.matches('.duelist-bonus')?'.duelist-bonus':
      active?.matches('[onclick="acknowledgeRole()"]')?'[onclick="acknowledgeRole()"]':
      active?.matches('[onclick="discloseCard()"]')?'[onclick="discloseCard()"]':null;
    if(covered)showCardCover();else roleReveal();
    enhanceJourney(false);
    if(selector)document.querySelector(selector)?.focus({preventScroll:true});
    return;
  }else{
    disclosedCard='';
  }
  renderWithNotices(renderPlayerContent);
  enhanceJourney(false);
  const teamPanels=game?.phase==='day'?'':mafiaTeamPanels();
  if(teamPanels)$('#app').insertAdjacentHTML('afterbegin',teamPanels);
  if(game?.phase!=='day'&&canReadSeatInfo()){
    $('#app .seat-phase')?.insertAdjacentHTML('afterend',privateDayButton());
  }
  if(game?.me?.alive&&!game.pendingShot)mountPlayerTools();
  if(canReadSeatInfo())syncPrivateNotice();
}
function playerStepStatus() {
  const me=game?.me;
  if(!me||!me.alive||['lobby','finished','paused'].includes(game.phase))return '';
  const privateRole=!roleAcknowledged();
  const title=privateRole?discussionText('لا تعرض دورك للآخرين.','Keep your role private.'):game.phase==='trial'?discussionText('التصويت على الحكم بعد الدفاع.','The verdict vote follows the defense.'):'';
  if(!title)return '';
  return `<section class="player-step-status wait" data-no-translate role="status"><span aria-hidden="true">${privateRole?'🔒':'○'}</span><div><strong>${escapeHtml(title)}</strong></div></section>`;
}
function setupSummary(roles){
  const settings=normalizeEnabledRoles({...enabledRoles,phase_seconds:phaseDuration});
  const night=roles.detectives>0?discussionText('الليلة الأولى للمحقق فقط.','Only detectives act on the first night.'):discussionText('ما فيه إجراء ليلي في الليلة الأولى لعدم وجود محقق.','There are no night actions on the first night without a detective.');
  const kill=settings.mafia_kill_start_round===0?discussionText('اغتيال المافيا مغلق.','Mafia kills are disabled.'):discussionText(`يبدأ اغتيال المافيا من الليلة ${settings.mafia_kill_start_round}.`,`Mafia kills start on night ${settings.mafia_kill_start_round}.`);
  const discussion=settings.automatic_game?discussionText('الإدارة التلقائية لا تستخدم مؤقت النقاش المنظم.','Automatic play does not use the structured discussion timer.'):settings.discussion_mode==='turns'?discussionText(`بالدور: ${settings.speaker_seconds} ثانية لكل لاعب، ولكل لاعب تعقيبان مدة كل واحد 15 ثانية طوال المباراة.`,`Turns: ${settings.speaker_seconds} seconds per player, with two 15-second replies per game.`):settings.discussion_mode==='group'?discussionText(`نقاش جماعي لمدة ${settings.discussion_seconds} ثانية.`,`Group discussion lasts ${settings.discussion_seconds} seconds.`):discussionText('بدون مؤقت نقاش منظم.','No structured discussion timer.');
  const voting=settings.full_trial?discussionText('ترشيح، ثم دفاع، ثم تصويت على الحكم.','Nomination, defense, then a verdict vote.'):discussionText('تصويت مباشر على الاستبعاد.','Direct elimination vote.');
  const privacy=settings.public_voting?discussionText('تظهر أسماء المصوّتين بعد النتيجة.','Voter names can be shown after the result.'):discussionText('أسماء المصوّتين مخفية.','Voter names remain private.');
  const timing=settings.automatic_game?(settings.action_deadline?discussionText(`انتقال تلقائي بعد الجاهزية أو انتهاء مهلة المرحلة (${phaseDuration} ثانية).`,`Automatically advances when ready or after the ${phaseDuration}-second phase timer.`):discussionText('انتقال تلقائي بعد الجاهزية، بدون مهلة للإجراءات.','Automatically advances when ready, without an action deadline.')):discussionText(`المضيف يحسم وينقل المراحل؛ انتهاء مهلة ${phaseDuration} ثانية يتيح له المتابعة.`,`The host advances phases; the ${phaseDuration}-second deadline allows the host to continue.`);
  let betrayal=discussionText('ليلة الخيانة مغلقة.','Betrayal Night is disabled.');
  if(settings.mafia_recruitment){
    if(settings.mafia_kill_start_round===0)betrayal=discussionText('مفعّلة، لكن لا يمكن التجنيد لأن اغتيال المافيا مغلق.','Enabled, but recruitment is unavailable because Mafia kills are disabled.');
    else if(settings.mafia_recruit_all_roles)betrayal=discussionText('مرة واحدة بدل الاغتيال لأي دور خارج المافيا غير مسجون؛ لدى الهدف 30 ثانية للقبول أو الرفض، ولا يعود الاغتيال إذا فشلت المحاولة. إذا وافق صاحب دور خاص، تنتقل بطاقته لمواطن عادي حي بالقرعة؛ إذا ما فيه مواطن تختفي البطاقة. يؤكد المستلم دوره وتبدأ قدرته الليلة التالية دون تجديد المستهلك.','Once instead of a kill, any unjailed non-Mafia role has 30 seconds to accept or refuse; a failed attempt still replaces the kill. A special role passes to a random living ordinary citizen or leaves play if none exists. The recipient confirms it; abilities start next night and spent charges stay spent.');
    else betrayal=discussionText('محاولة واحدة بدل الاغتيال؛ المواطن العادي غير المسجون فقط يستطيع قبولها أو رفضها خلال 30 ثانية، ولا يعود الاغتيال إذا فشلت.','Once instead of a kill; only an unjailed ordinary citizen can accept or refuse within 30 seconds, and a failed attempt still replaces the kill.');
  }
  const items=[[discussionText('الليلة الأولى والاغتيال','First night and kills'),`${night} ${kill}`],[discussionText('النقاش','Discussion'),discussion],[discussionText('التصويت والخصوصية','Voting and privacy'),`${voting} ${privacy}`],[discussionText('إدارة المراحل','Phase control'),timing],[discussionText('ليلة الخيانة','Betrayal Night'),betrayal]];
  items.push([discussionText('كشف الأدوار','Role visibility'),settings.reveal_dead_roles?discussionText('دور اللاعب المستبعد يظهر حسب إعداد الغرفة.','Eliminated roles are revealed under this room setting.'):discussionText('دور اللاعب المستبعد مخفي أثناء المباراة.','Eliminated roles remain hidden during the match.')]);
  if(roles.detectives>0)items.push([discussionText('فحص العرّاب','Godfather investigation'),settings.godfather_innocent?discussionText('قد يظهر العرّاب بريئًا للمحقق.','The Godfather may appear innocent to a detective.'):discussionText('يظهر العرّاب مافيا للمحقق.','The Godfather appears as Mafia to a detective.')]);
  if(roles.switcher>0)items.push([discussionText('المبدّل','Switcher'),discussionText('التبديل مرة واحدة أثناء كشف الأدوار قبل أول ليلة، ويؤكد اللاعبان بطاقتيهما.','One swap during role reveal before the first night; both players confirm their cards.')]);
  if(settings.duelist)items.push([discussionText('المبارز · قدرة إضافية','Duelist · Bonus'),game.players.length<3?discussionText('تحتاج إلى ٣ لاعبين على الأقل.','Requires at least 3 players.'):discussionText('لاعب واحد عشوائي من الشعب أو المافيا يقدر يتحدى خصمًا سرًا مرة بالقيم. من الجولة الثانية، عنده ١٠ ثوانٍ بعد إعلان الصباح وقبل النقاش. لكل طرف ٣٠ ثانية للدفاع ثم يصوّت الباقون. إذا تعادلوا أو أنقذ المحامي أحدهم، يبقون الاثنين ونرجع للنقاش والتصويت العادي بنفس الجولة.','One random Village or Mafia player may secretly challenge once per match. Starting in round 2, they have 10 seconds at dawn before discussion. Each side gets 30 seconds to speak, then the others vote. If the vote ties or the lawyer saves a duelist, both stay and regular discussion and voting resume in the same round.')]);
  if(roles.jester>0&&settings.mafia_recruit_all_roles)items.push([discussionText('المهرّج المنتقل','Inherited Jester'),discussionText('يفوز بخروجه بالتصويت بعد تأكيد بطاقته وبدء الليلة التالية.','Can win by vote elimination after confirming the card and the next night begins.')]);
  const phaseLabel=settings.automatic_game&&!settings.action_deadline?discussionText('الإجراءات بدون مهلة','Actions have no deadline'):`${discussionText('مهلة المرحلة','Phase time')}: <b>${phaseDuration}</b> ${discussionText('ثانية','seconds')}`;
  items.unshift([discussionText('كشف البطاقات','Card reveal'),discussionText('يؤكد الجميع أدوارهم قبل بداية اللعب.','Everyone confirms their role before play begins.')]);
  return {items,phaseLabel};
}
function showMatchTools(){
  openSheet(discussionText('إدارة المباراة','Game management'),`<div data-no-translate><button class="btn wide" onclick="showModeration()">${discussionText('اللاعبون والبلاغات','Players and reports')}</button><section class="danger-zone"><h3>${discussionText('إنهاء نهائي','End permanently')}</h3><p>${discussionText('للاستراحة استخدم الإيقاف المؤقت. الإنهاء ينهي المباراة الحالية.','Use Pause for a break. Ending closes the current match.')}</p><button class="btn danger wide" onclick="endGame()">${discussionText('إنهاء المباراة','End match')}</button></section></div>`);
}
function enhanceJourney(controller){
  if(!game)return;
  document.body.classList.toggle('player-day-focus',!controller&&game.phase==='day'&&!!game.me?.alive);
  if(typeof pendingActionConfirmation!=='undefined'&&pendingActionConfirmation&&pendingActionConfirmation.context!==actionContext())cancelSensitiveAction();
  if(!document.querySelector('#app .phase-bar'))$('#app').insertAdjacentHTML('afterbegin',phaseBar());
  const phaseBarElement=document.querySelector('#app .phase-bar');
  if(phaseBarElement){
    if(!controller&&game.me?.alive)phaseBarElement.classList?.add('seat-phase');
    $('#app').prepend(phaseBarElement);
  }
  const elimination=document.getElementById('eliminationNotice');
  if(elimination&&phaseBarElement&&!elimination.closest('.morning-results,.recap'))phaseBarElement.insertAdjacentElement('afterend',elimination);
  const voteSummary=document.getElementById('voteSummaryNotice');
  if(voteSummary&&!voteSummary.closest('.recap'))($('#app .morning-aside')||$('#app')).append(voteSummary);
  if(!controller&&!document.getElementById('playerStepStatus')){
    const statusHtml=playerStepStatus();
    if(statusHtml){const holder=document.createElement('div');holder.innerHTML=statusHtml;const status=holder.firstElementChild;status.id='playerStepStatus';document.querySelector('#app .phase-bar').insertAdjacentElement('afterend',status);}
  }
  paintActionFeedback();updatePhaseTimer();
  queueVoteResultPreview();
}
let presentationMatch='';
function toggleTableView(){
  const app=$('#app');
  presentationMatch=app.classList.contains('table-view')?'':JSON.stringify([game.code,game.matchId]);
  setupTableView(app,true);
}
function setupTableView(app,controller){
  const live=controller&&game&&!['lobby','finished'].includes(game.phase);
  if(!live||presentationMatch!==JSON.stringify([game.code,game.matchId]))presentationMatch='';
  app.classList.toggle('table-view',!!presentationMatch);
  const bar=app.querySelector('.phase-bar');
  if(!live||!bar)return;
  bar.querySelector('.table-toggle')?.remove();
  bar.insertAdjacentHTML('beforeend',`<button type="button" class="table-toggle" data-no-translate aria-pressed="${!!presentationMatch}" onclick="toggleTableView()">${presentationMatch?discussionText('التحكم','Controls'):discussionText('عرض التلفزيون','TV view')}</button>`);
}
function renderHost(){
  const qr=document.querySelector('.room-qr-sheet');if(qr&&(game?.phase!=='lobby'||String(game.code)!==qr.dataset.roomCode))closeSheet();if(game?.enabledRoles?.automatic_game&&game.me&&!['lobby','finished'].includes(game.phase)){renderPlayer();return;}
  const app=$('#app');
  const sameRound=app.dataset.hostRound===JSON.stringify([game.code,game.matchId,game.phase,game.round]);
  const lists=['.morning-roster .players','.morning-history .timeline','.morning-results','.grid>:nth-child(2)'];
  const offsets=sameRound?lists.map(selector=>app.querySelector(selector)?.scrollTop||0):[];
  renderWithNotices(renderHostContent,true);
  enhanceJourney(true);setupTableView(app,true);mountHostProgress();
  refreshStudio();
  app.dataset.hostRound=JSON.stringify([game.code,game.matchId,game.phase,game.round]);
  // Keep compact layout local to the rendered page, never to a later player view.
  if(app.querySelector(':scope > .host-progress')&&['night','reveal','vote','nomination','verdict','trial','paused'].includes(game.phase)){
    app.querySelector('.phase-bar')?.classList.add('desk-phase');
    app.querySelector(':scope > #eliminationNotice')?.setAttribute('tabindex','0');
  }
  offsets.forEach((top,i)=>{const list=app.querySelector(lists[i]);if(top&&list)list.scrollTop=top;});
}
function renderSpectator(){renderWithNotices(renderSpectatorContent);updatePhaseTimer();}

function disciplineButtons(player) {
  return `<span class="discipline-actions" data-no-translate><button class="mini-action" aria-label="${discussionText('إنذار اللاعب','Warn player')}" onclick="openDiscipline(${jsArg(player.id)},'warnPlayer')">⚠️${player.warningCount||''}</button><button class="mini-action danger" aria-label="${discussionText('استبعاد اللاعب من القيم','Expel player from match')}" onclick="openDiscipline(${jsArg(player.id)},'expelPlayer')">⛔</button></span>`;
}
function openDiscipline(target,action) {
  const expel=action==='expelPlayer';
  openSheet(discussionText(expel?'⛔ استبعاد لاعب':'⚠️ إنذار لاعب',expel?'⛔ Expel player':'⚠️ Warn player'),`<div data-no-translate><p><b>${escapeHtml(nameOf(target))}</b></p><p>${discussionText(expel?'سيصبح متابعًا فقط. السبب يظهر للمشاركين.':'يظهر الإنذار لهذا اللاعب فقط.',expel?'They will become a spectator. The reason is shown to participants.':'Only this player sees the warning.')}</p><label for="disciplineReason">${discussionText('السبب','Reason')}</label><textarea id="disciplineReason" class="input" maxlength="160"></textarea><button class="btn ${expel?'danger':'gold'} wide" onclick="submitDiscipline(${jsArg(target)},'${action}')">${discussionText(expel?'تأكيد الاستبعاد':'إرسال الإنذار',expel?'Confirm expulsion':'Send warning')}</button><p id="disciplineError" role="status"></p></div>`);
}
async function submitDiscipline(target,action) {
  const reason=$('#disciplineReason')?.value.trim();
  if(!reason){$('#disciplineError').textContent=discussionText('اكتب السبب أولًا.','Enter a reason first.');return;}
  try {
    game=await withBusy(discussionText('جاري تنفيذ القرار…','Applying decision…'),()=>api({action,code:game.code,hostToken,id:playerId,playerToken,target,reason}));
    closeSheet();
    if(!hostToken&&!game.me?.isHost)delegatedHostMode=false;
    (hostToken||delegatedHostMode)?renderHost():renderPlayer();
  } catch { const error=$('#disciplineError');if(error)error.textContent=discussionText('تعذّر تنفيذ القرار؛ قد تكون حالة اللاعب تغيّرت. حاول مجددًا.','Could not apply the decision; the player state may have changed. Please retry.'); }
}

let hostProgressObserver;
function mountHostProgress() {
  hostProgressObserver?.disconnect();
  const app = document.querySelector('#app');
  const lobby = game?.phase === 'lobby';
  if(lobby){
    app.append(lobbyDock());updateHostProgress();
    return;
  }
  const actions = {reveal:'beginNight',night:'resolveNight',day:'startVote',nomination:'resolveVote',trial:'advanceVerdict',verdict:'resolveVote',vote:'resolveVote',paused:'togglePause'};
  const handler = actions[game?.phase] ? "hostAction('" + actions[game.phase] + "')" : '';
  const scope = app.querySelector('.hero');
  const primary = [...(scope?.querySelectorAll('button') || [])].find(button => button.getAttribute('onclick') === handler);
  if (!primary) return;
  const dock = document.createElement('nav');
  dock.className = 'host-progress';
  dock.setAttribute('aria-label', discussionText('متابعة إعداد ومراحل المباراة','Game setup and phase controls'));
  dock.innerHTML = '<div class="host-progress-info" data-no-translate><strong id="hostProgressTitle"></strong><span id="hostProgressStatus" role="status"></span></div><div class="host-progress-actions"></div>';
  const controls = dock.querySelector('.host-progress-actions');
  primary.dataset.progressPrimary = '';
  primary.setAttribute('aria-describedby','hostProgressStatus');
  controls.append(primary);
  (app.querySelector('.morning-footer') || app).append(dock);
  const measure = () => document.documentElement.style.setProperty('--host-progress-height', Math.ceil(dock.getBoundingClientRect().height) + 'px');
  hostProgressObserver = new ResizeObserver(measure);hostProgressObserver.observe(dock);
  updateHostProgress();measure();
}
function updateHostProgress() {
  const dock = document.querySelector('.host-progress');
  if (!dock || !game) return;
  const button = dock.querySelector('[data-progress-primary]');
  let title = phaseName(), status = '';
  if(game.phase==='day')title=discussionText('التصويت','Voting');
  if(game.duel&&['day','vote'].includes(game.phase))title=discussionText('تصويت المبارزة','Duel vote');
  if (game.phase === 'lobby') {
    const roles=roleDistribution(), count=game.players.length, t=discussionText;
    title=t('اللاعبون','Players')+' · '+count;
    status=count<2?t('بانتظار لاعبين','Need two players'):!roles.valid?t('قلّل الأدوار بمقدار ','Remove roles: ')+(roles.selectedTotal-count):
      t('مافيا ','Mafia ')+roles.mafia+' · '+t('محقق ','Detective ')+roles.detectives;
  } else if (game.phase === 'reveal') {
    status = discussionText('أكد دوره ' + (game.roleReadyCount || 0) + ' من ' + game.players.length,(game.roleReadyCount || 0) + ' of ' + game.players.length + ' roles confirmed');
  } else if (game.phase === 'paused') {
    status = discussionText('استكمل من المرحلة نفسها.','Resume from the same phase.');
  } else if (game.phase==='day'&&game.duelWindow) {
    title=discussionText('قبل النقاش','Before discussion');
    status=discussionText('بانتظار انتهاء مهلة المبارزة.','Waiting for the challenge window to close.');
  } else if (!button.disabled) {
    status = discussionText('جاهز للمتابعة','Ready to continue');
  } else if (game.phase === 'night') {
    status = firstNightWithoutDetective()?discussionText('لا توجد اختيارات؛ أعلن الصباح الآن.','No choices are needed; announce morning now.'):discussionText('بانتظار اختيارات الليل أو انتهاء المهلة.','Waiting for night choices or the timer.');
  } else if (game.phase === 'day') {
    status = game.duel ? discussionText('بانتظار انتهاء الدفاع.','Waiting for both defenses.') : !clientDiscussion().complete ? discussionText('بانتظار انتهاء النقاش.','Waiting for discussion to finish.') : discussionText('بانتظار قدرات النهار أو انتهاء المهلة.','Waiting for day abilities or the timer.');
  } else {
    const total = eligibleVoteCount();
    status = discussionText('صوّت ' + (game.voteCount || 0) + ' من ' + total + ' · بانتظار البقية أو المهلة',(game.voteCount || 0) + ' of ' + total + ' voted · Waiting for votes or timer');
  }
  for (const [selector,value] of [['#hostProgressTitle',title],['#hostProgressStatus',status]]) {
    const element = dock.querySelector(selector);
    if (element.textContent !== value) element.textContent = value;
  }
}
// Initialize only after every client module has loaded.
home();
