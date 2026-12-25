let persuasionSending = false;
function matchMomentCard(moment,display=false) {
  if (!moment) return '';
  const t=discussionText;
  const descriptions={
    jester_win:t('المهرّج أقنع الطاولة بإخراجه وفاز.','The jester won by getting voted out.'),
    judge_saved:t('القاضي حسم التعادل، والمحامي أنقذ اللاعب من الخروج.','The judge broke the tie, and the lawyer saved the player.'),
    judge:t('صوت القاضي حسم التعادل.','The judge cast the deciding vote.'),
    save:t('الحماية صدّت هجومًا ليليًا.','Protection stopped a night attack.'),
    lawyer:t('المحامي منع خروج اللاعب بعد التصويت.','The lawyer prevented a vote elimination.'),
    hostile_exit:t('التصويت أخرج واحدًا من خصوم الشعب.','The vote eliminated a village opponent.'),
    vote_exit:t('الطاولة صوّتت وأخرجت لاعبًا.','The table voted a player out.')
  };
  return `<div class="recap-moment"><h3>${t('لحظة المباراة','Match moment')}${display||moment.round!==game.round?` · ${t('الجولة','Round')} ${moment.round}`:''}</h3><strong>${descriptions[moment.kind]}</strong></div>`;
}

function persuasionCard(poll, display) {
  if (!poll) return '';
  const t=discussionText;
  const choices=!display && poll.canVote && !poll.mine ? poll.candidates.filter(p=>p.id!==game.me?.id) : [];
  const options=choices.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('');
  const names=poll.leaders.map(p=>'<bdi>'+escapeHtml(p.name)+'</bdi>').join(t('، ', ', '));
  return `<section class="recap-poll"><h3>${window.mafiaIcons?.svg("trophy") || ""} ${t('أقوى إقناع','Most persuasive')}</h3>
    <p class="poll-leader">${poll.total ? (poll.leaders.length>1?t('تعادل','Tied'):t('المتصدر','Leading'))+' · '+names+' <bdi dir="ltr">'+poll.leaders[0].count+'/'+poll.total+'</bdi>' : t('بانتظار أول صوت','Waiting for the first vote')}</p>
    ${!display && poll.mine ? '<p>'+t('تم تسجيل صوتك','Your vote is recorded')+'</p>' : ''}
    ${options ? `<form onsubmit="submitPersuasion(event)"><label>${t('من أقنعك أكثر؟','Who persuaded you most?')} <select required name="candidate"><option value="">${t('اختر لاعبًا','Choose a player')}</option>${options}</select></label>
    <button class="btn" ${persuasionSending?'disabled':''}>${t('تأكيد صوتي','Confirm my vote')}</button><p class="muted">${t('صوت اختياري واحد لكل لاعب، مستقل عن درجة الأداء.','One optional vote per player, separate from the performance rating.')}</p></form>` : ''}
    <span role="status" data-persuasion-feedback></span></section>`;
}

async function submitPersuasion(event) {
  event.preventDefault();
  const form=event.currentTarget;
  const target=form.elements.candidate.value;
  if (persuasionSending || !target || !game.matchReview?.persuasion?.canVote) return;
  const {code,matchId}=game;
  const seat=playerToken;
  const current=()=>game?.code===code && game.matchId===matchId && game.phase==='finished' && playerToken===seat;
  persuasionSending=true;
  form.querySelector('button').disabled=true;
  try {
    const result=await api({action:'persuasionVote',code,matchId,id:playerId,playerToken:seat,target});
    if (current()) {
      game.matchReview.persuasion=result.poll;
      (hostToken || delegatedHostMode) ? renderHost() : renderPlayer();
    }
  } catch {
    if (current()) {
      const label=document.querySelector('[data-persuasion-feedback]');
      if (label) label.textContent=discussionText('تعذّر تأكيد الصوت. انتظر تحديث النتيجة ثم حاول مجددًا.','Could not confirm your vote. Wait for the result to refresh and try again.');
    }
  } finally {
    persuasionSending=false;
    if (current()) document.querySelector('form[onsubmit="submitPersuasion(event)"] button')?.removeAttribute('disabled');
  }
}

function recapWinner() {
  const titles = {
    village: ['فازت القرية','Village wins'], mafia:['فازت المافيا','Mafia wins'],
    jester:['فاز المهرّج','Jester wins'], serial_killer:['فاز القاتل المتسلسل','Serial killer wins'],
    survivor:['فاز الناجي','Survivor wins'], draw:['تعادل دون ناجين','Draw with no survivors']
  };
  const title = titles[game.winner];
  if (!title) return winnerTitle();
  const winner = ['survivor','jester'].includes(game.winner) && game.winnerPlayer;
  const survivor = game.survivorWinner;
  return `${discussionText(...title)}${winner ? ' · '+escapeHtml(nameOf(winner)) : ''}
    ${survivor ? '<span>'+discussionText('وشاركهم الفوز الناجي ','Survivor also wins · ')+escapeHtml(nameOf(survivor))+'</span>' : ''}`;
}

function recapStat(label, hits, total, detail) {
  const percent = total ? Math.round(100*hits/total) : null;
  return `<div class="recap-stat">
    <bdi class="recap-percent" dir="ltr" style="--fill:${percent ?? 0}%">${total ? percent+'%' : '—'}</bdi>
    <div><h3>${label}</h3><span>${total ? '<bdi dir="ltr">'+hits+' / '+total+'</bdi>' : discussionText('لا توجد بيانات','No data')}</span></div>
    <div class="recap-breakdown">${detail}</div>
  </div>`;
}

function ratingIdentity(player) {
  // The finished roster only contains roles this viewer may see.
  const role = game.players.find(p=>p.id===player.id)?.role;
  const name = '<strong><bdi>'+escapeHtml(player.name)+'</bdi></strong>';
  if (!Object.hasOwn(roleNames,role)) {
    const initial=typeof seatNumber==='function'?seatNumber(player.id):'◆';
    return `<span class="rating-initial" aria-hidden="true">${escapeHtml(initial)}</span>${name}`;
  }
  const [ar,en] = roleLabel(role).split(' / ');
  const label = discussionText(ar.replace(/^\S+\s/,''),en || ar);
  return `<img class="rating-portrait" src="${roleCardAsset(role,true,cardsUseKidsMode())}" alt="">
    <div>${name}<span class="rating-role">${escapeHtml(label)}</span></div>`;
}

function ratingCards(players,source=players,page=null) {
  const t=discussionText;
  const metric=(label,value)=>`<div><dt>${label}</dt><dd><bdi dir="ltr">${value}</bdi></dd></div>`;
  const highlights = {
    save:t('إنقاذ من هجوم ليلي','Night save'), judge:t('حسم التعادل','Broke a tie'),
    judge_saved:t('حسم التعادل والمحامي أنقذ الهدف','Broke a tie, target saved by lawyer'),
    lawyer:t('منع خروج لاعب بالتصويت','Prevented a vote elimination')
  };
  const contenders = players.filter(p => p.aimed >= 2 && p.hits);
  const best = Math.max(0,...contenders.map(p => p.hits/p.aimed));
  const rows = players.map((p,index) => {
    const badges = Object.entries(p.highlights).map(([key,count]) => `${highlights[key]} × ${count}`);
    if (p.aimed>=2 && best && p.hits/p.aimed===best) badges.push(t('أدق تصويت','Most accurate voter'));
    const score = p.score === null
      ? '<span class="rating-empty">'+t('ما توفرت فرصة للتقييم','No opportunity to rate')+'</span>'
      : `<bdi class="rating-score" dir="ltr">${p.score}<span>/10</span></bdi>`;
    const participationOnly = !game.matchReview?.weights && p.score!==null && !(p.judged ?? p.assessed) && !p.uses && !p.helped && !p.harmed;
    const open=p.decisions ? `<button class="rating-open" type="button" aria-haspopup="dialog" onclick="openReviewDetail(${source.indexOf(p)})" aria-label="${t('تفاصيل','Details for')} ${escapeHtml(p.name)}">${t('التفاصيل','Details')} <span aria-hidden="true">↗</span></button>` : '';
    const accuracy = p.aimed ? Math.round(100*p.hits/p.aimed)+'% ('+p.hits+'/'+p.aimed+')' : '';
    return `<li class="rating-card"${page!==null&&Math.floor(index/3)!==page?' hidden':''}>
      <div class="rating-title">${ratingIdentity(p)}${score}</div>
      ${p.score!==null ? `<div class="rating-track" aria-hidden="true"><div style="width:${10*p.score}%"></div></div>` : ''}
      <dl class="rating-metrics">
        ${p.opportunities ? metric(t('المشاركة','Participation'),p.participated+'/'+p.opportunities) : ''}
        ${p.aimed ? metric(t('دقّة التصويت مع الشعب','Village vote accuracy'),accuracy) : ''}
        ${p.assessed>p.aimed ? metric(t('التصويت ضد الخصوم','Votes against opponents'),p.aligned+'/'+p.assessed) : ''}
      </dl>
      ${participationOnly ? '<span class="rating-note">'+t('تقييم المشاركة فقط','Participation rating only')+'</span>' : ''}
      ${open || badges.length ? `<div class="rating-footer"><div class="rating-highlights">${badges.slice(0,1).map(label=>'<span>'+label+'</span>').join('')}</div>${open}</div>` : ''}
    </li>`;
  }).join('');
  return `<ul class="player-ratings" role="list">${rows}</ul>`;
}

function recapHistory(review) {
  const t=discussionText;
  const choices = {SKIP:t('امتناع','Abstained'), TIMEOUT:t('انتهت المهلة','Timed out'), GUILTY:t('مذنب','Guilty'), INNOCENT:t('بريء','Innocent')};
  const phases = {duel:t('مبارزة','Duel'),vote:t('تصويت','Vote'),nomination:t('ترشيح','Nomination'),verdict:t('حكم','Verdict')};
  const personal = review.personal.map(v => {
    const name = id => escapeHtml(game.players.find(p => p.id===id)?.name || t('لاعب غادر','Former player'));
    const choice = Object.hasOwn(choices,v.choice) ? choices[v.choice] : (v.targetName ? escapeHtml(v.targetName) : name(v.choice));
    return `<li>${t('جولة','Round')} ${v.round} · ${phases[v.phase]} · ${choice}${v.accused ? ' ('+(v.accusedName ? escapeHtml(v.accusedName) : name(v.accused))+')' : ''}</li>`;
  }).join('');
  return personal ? '<details data-disclosure-key="recap-history"><summary>'+t('تفاصيل أصواتي','My ballot history')+'</summary><ol>'+personal+'</ol></details>' : '';
}

let resultPage={};
function recapKey(){
  return JSON.stringify([game.code,game.matchId,game.me?.id,!!game.canControl]);
}
function selectRecapTab(button){
  const recap=button.closest('.recap');
  if(!recap||game?.phase!=='finished')return;
  const page=button.dataset.section;
  resultPage={key:recapKey(),page};
  for(const b of recap.querySelectorAll('[data-section]'))b.setAttribute('aria-pressed',String(b===button));
  for(const section of recap.querySelectorAll('[data-pane-review]'))section.hidden=section.dataset.paneReview!==page;
}
function scoringPodium(ranked){
  const t=discussionText;
  const top=ranked.filter(p=>Number.isFinite(p.score)).slice(0,3);
  if(!top.length)return '';
  return `<section class="score-podium" aria-label="${t('أعلى التقييمات','Top scores')}">${top.map((p,i)=>{
    const place=1+top.findIndex(x=>x.score===p.score);
    return `<div data-place="${place}"><span>${t('المركز','Rank')} ${place}</span><bdi>${escapeHtml(p.name)}</bdi><strong dir="ltr">${p.score}<small>/10</small></strong></div>`;
  }).join('')}</section>`;
}
function recapRounds(review){
  const t=discussionText;
  const rounds=new Map();
  for(const p of review.players)for(const d of p.decisions||[]){
    if(!Number.isInteger(d.round)||d.round<1)continue;
    const phases=rounds.get(d.round)||new Set();
    phases.add(d.phase);rounds.set(d.round,phases);
  }
  const phases={night:t('الليل','Night'),duel:t('المبارزة','Duel'),vote:t('التصويت','Voting'),nomination:t('الترشيح','Nomination'),verdict:t('الحكم','Verdict'),shot:t('الطلقة الأخيرة','Final shot'),outcome:t('النهاية','Result')};
  return [...rounds].sort(([a],[b])=>a-b).map(([round,seen])=>`<li><b>${t('الجولة','Round')} ${round}</b>${Object.keys(phases).filter(key=>seen.has(key)).map(key=>phases[key]).join(' · ')}</li>`).join('');
}
function recapControls(){
  if(game?.phase!=='finished'||!document.querySelector('#app .recap-host-tools'))return;
  const t=discussionText;
  openSheet(t('تحكّم بالمباراة','Match controls'),`<div class="recap-menu" data-no-translate>
    <button class="btn wide" onclick="closeSheet();returnToLobby()">${t('العودة للردهة وتغيير اللاعبين','Lobby and players')}</button>
    <button class="btn wide" onclick="closeSheet();openRecapDisplay()">${t('وضع العرض','Presentation view')}</button>
    <button class="btn wide" onclick="closeSheet();shareResult()">${t('مشاركة النتيجة','Share result')}</button>
    ${delegatedHostMode?'<button class="btn wide" onclick="closeSheet();toggleDelegatedHost()">'+t('العودة لمقعدي','Back to my seat')+'</button>':''}
    <button class="btn wide" onclick="closeSheet();home()">${t('الرئيسية','Home')}</button>
  </div>`);
  document.querySelector('.recap-menu').dataset.match=recapKey();
}

let recapLogPage={};
function recapLog(step=0){
  const t=discussionText,key=recapKey(),limit=3;
  const page=key===recapLogPage.key?Math.max(0,recapLogPage.page+step):0;
  const rows=historyCards(page*limit,limit);
  if(!rows&&page){recapLogPage={};return recapLog();}
  recapLogPage={key,page};
  if(!rows)return '';
  const pages=Math.ceil(localHistory.length/limit);
  return `<div class="recap-log-title"><h3>${t('سجل المباراة','Match log')}</h3>
    ${pages>1?`<button type="button" onclick="turnRecapLog(-1)" ${page?'':'disabled'}>${t('أحدث','Newer')}</button>
      <bdi dir="ltr" role="status">${page+1} / ${pages}</bdi>
      <button type="button" onclick="turnRecapLog(1)" ${page+1<pages?'':'disabled'}>${t('أقدم','Older')}</button>`:''}</div>
    <div class="timeline">${rows}</div>`;
}
function turnRecapLog(step){
  const log=document.querySelector('#app .recap-log');
  if(!log||game?.phase!=='finished'||recapLogPage.key!==recapKey())return;
  log.innerHTML=recapLog(step);
  const buttons=log.querySelectorAll('button');
  const next=buttons[step>0?1:0];
  (next?.disabled?buttons[step>0?0:1]:next)?.focus({preventScroll:true});
}
let scorePage={};
function scoreControls(count){
  const key=recapKey(),pages=Math.ceil(count/3),t=discussionText;
  if(scorePage.key!==key||scorePage.page>=pages)scorePage={key,page:0};
  if(pages<=1)return '';
  return `<div class="recap-pages" data-score-pages>
    <button type="button" onclick="turnScores(-1)">${t('السابق','Previous')}</button>
    <bdi dir="ltr" role="status">${scorePage.page+1} / ${pages}</bdi>
    <button type="button" onclick="turnScores(1)">${t('التالي','Next')}</button>
  </div>`;
}
function turnScores(step){
  const pane=document.querySelector('#app [data-pane-review="scores"]');
  if(!pane||game?.phase!=='finished'||scorePage.key!==recapKey())return;
  const cards=pane.querySelectorAll('.rating-card');
  const pages=Math.ceil(cards.length/3);
  if(pages<2)return;
  scorePage.page=(scorePage.page+step+pages)%pages;
  cards.forEach((card,i)=>card.hidden=Math.floor(i/3)!==scorePage.page);
  pane.querySelector('[data-score-pages] [role=status]').textContent=(scorePage.page+1)+' / '+pages;
}
function matchReviewCard(display=false,controller=false) {
  const review=game.matchReview;
  if (game.phase!=='finished' || !review) return '';
  const {votes,exits,players}=review;
  const t=discussionText;
  const voting=recapStat(t('دقّة تصويت الشعب','Village voting accuracy'),votes.mafia+votes.serial,votes.total,
    `<span>${t('مافيا','Mafia')} <b>${votes.mafia}</b></span>
     <span>${t('قاتل متسلسل','Serial killer')} <b>${votes.serial}</b></span>
     <span>${t('امتناع أو انتهاء مهلة','Abstentions or timeouts')} <b>${votes.abstained}</b></span>`);
  const eliminations=recapStat(t('إقصاء الخصوم بالتصويت والحكم','Opponents among vote or trial exits'),exits.mafia+exits.serial,exits.total,
    `<span>${t('مافيا','Mafia')} <b>${exits.mafia}</b></span>
     <span>${t('قاتل متسلسل','Serial killer')} <b>${exits.serial}</b></span>
     <span>${t('مهرّج','Jester')} <b>${exits.jester}</b></span>`);
  const ranked=[...players].sort((a,b)=>(b.score??-1)-(a.score??-1));
  const current=resultPage.key===recapKey()?resultPage.page:'result';
  const pane=id=>'data-pane-review="'+id+'"'+(current===id?'':' hidden');
  const tabs=[['result',t('النتيجة','Result')],['scores',t('التقييم','Ratings')],['stats',t('الإحصائيات','Stats')],['events',t('الأحداث','Events')]];
  const log=controller&&!display?recapLog():'';
  const events=display?'':(typeof watchTimeline==='function'?watchTimeline():'');
  const phases=display?'':recapRounds(review);
  const mine=game.me&&!game.canControl?players.find(p=>p.id===game.me.id):null;
  return `<section class="recap" data-no-translate>
    <div class="recap-banner">
      <div class="recap-outcome">
        <div class="recap-kicker">${t('ملخص المباراة','Match recap')} · ${t('الجولة','Round')} ${game.round}</div>
        <h2>${recapWinner()}</h2>
      </div>
      ${matchMomentCard(review.moment,display)}
      ${controller?`<div class="recap-host-tools">
        <button class="btn red" type="button" onclick="startGame()">↻ ${t('إعادة مباراة','Play again')}</button>
        <button class="btn" type="button" aria-haspopup="dialog" onclick="recapControls()">${t('تحكّم','Controls')} <span aria-hidden="true">⌄</span></button>
      </div>`:display ? '' : `<button class="recap-expand" onclick="openRecapDisplay()">${window.mafiaIcons?.svg("expand") || ""} ${t('وضع العرض','Presentation view')}</button>`}
    </div>
    ${display?`<div class="recap-overview">${voting}${eliminations}${persuasionCard(review.persuasion,true)}</div>`:`
      <nav class="recap-tabs" aria-label="${t('ملخص المباراة','Match recap')}">${tabs.map(([key,label])=>`<button type="button" data-section="${key}" onclick="selectRecapTab(this)" aria-pressed="${current===key}">${label}</button>`).join('')}</nav>
      <section ${pane('result')}>
        ${scoringPodium(ranked)}
        ${persuasionCard(review.persuasion,false)}
        ${mine?.decisions?`<button type="button" class="btn my-review" onclick="openReviewDetail(${players.indexOf(mine)})">${t('شوف تحليل أدائك','Review your decisions')} ↗</button>`:''}
      </section>
      <section ${pane('stats')}><div class="recap-overview">${voting}${eliminations}</div></section>
      <section ${pane('events')}>
        ${!window.matchStudio?'':`<button class="btn recap-replay" type="button" onclick="deviceTools.menu('studio')">${t('إعادة الجولات وبطاقات النتائج','Replay & result cards')}</button>`}
        ${recapHistory(review)}
        ${log?`<section class="recap-log">${log}</section>`:events||(phases?'<ol class="watch-timeline">'+phases+'</ol>':'<p>'+t('ما في أحداث مسجلة','No events recorded')+'</p>')}
      </section>
      <section ${pane('scores')}>`}

    <div class="rating-heading">
      <h3>${t('تقييم كل لاعب','Player ratings')}</h3>
      ${review.awards?.length ? `<button class="award-open" type="button" onclick="openReviewDetail(-1)" aria-haspopup="dialog">${window.mafiaIcons?.svg("trophy") || ""} ${t('جوائز المباراة','Match awards')}</button>` : ''}
      ${display?'':scoreControls(players.length)}
      ${display && players.length>6 ? `<div class="recap-pages">
        <button type="button" onclick="changeRecapPage(-1)">${t('السابق','Previous')}</button>
        <bdi dir="ltr" role="status"></bdi>
        <button type="button" onclick="changeRecapPage(1)">${t('التالي','Next')}</button>
      </div>` : ''}
      ${display ? '' : `<details class="rating-guide" data-disclosure-key="recap-guide"><summary>${t('شلون نحسب التقييم؟','How are ratings calculated?')}</summary><p class="muted">${review.awards ? ratingRules() : t('الدرجة من ١٠. نحسب المشاركة في التصويت والقرارات الليلية المسجّلة. عند اختيار أهداف مع الشعب أو المافيا، نصف الدرجة للمشاركة ونصفها لاختيار خصم. هدف الشعب المافيا أو القاتل، وهدف المافيا لاعب خارج فريقها. يُحسب الفريق وقت التصويت. الامتناع المتعمّد يُحسب مشاركة.','Out of 10. Participation counts votes and recorded night decisions. When voting as village or Mafia, participation and targeting opponents each count half. Village targets Mafia or serial killers. Mafia targets non-Mafia players. An explicit abstention counts as participation.')}</p></details>`}
    </div>
    ${ratingCards(display?players:ranked,players,display?null:scorePage.page)}
    ${display ? '' : '</section>'}
  </section>`;
}

function openRecapDisplay() {
  const dialog=document.createElement('dialog');
  dialog.id='recapDisplay';
  dialog.dataset.match=game.matchId;
  dialog.setAttribute('aria-label',discussionText('عرض ملخص المباراة','Match recap presentation'));
  dialog.innerHTML=matchReviewCard(true);
  const close=document.createElement('button');
  close.className='recap-close';
  close.textContent=discussionText('إغلاق العرض','Exit presentation');
  close.onclick=()=>dialog.close();
  dialog.querySelector('.recap-banner').append(close);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  changeRecapPage(0);
}

function changeRecapPage(step) {
  const display=document.getElementById('recapDisplay');
  const controls=display.querySelector('.recap-pages');
  if (!controls) return;
  const cards=display.querySelectorAll('.rating-card');
  const pages=Math.ceil(cards.length/6);
  const page=(Number(controls.dataset.page || 0)+step+pages)%pages;
  controls.dataset.page=page;
  controls.querySelector('[role=status]').textContent=(page+1)+' / '+pages;
  cards.forEach((card,index)=>{card.hidden=Math.floor(index/6)!==page;});
}

function syncRecapDisplay() {
  const dialog=document.getElementById('recapDisplay');
  const detail=document.getElementById('reviewDetail');
  if(detail) {
    if(game?.phase!=='finished' || !game.matchReview || detail.dataset.match!==String(game.matchId) ||
       detail.dataset.viewer!==String(game.me?.id) || detail.dataset.control!==String(game.canControl) ||
       (detail.dataset.player && game.matchReview.players[Number(detail.dataset.index)]?.id!==detail.dataset.player)) detail.close();
    else if(detail.dataset.player) {
      const count=detail.querySelector('[data-received]');
      if(count) count.textContent=game.matchReview.persuasion?.received?.[detail.dataset.player] ?? 0;
    }
  }
  if(!dialog) return;
  if(game?.phase!=='finished' || !game.matchReview || dialog.dataset.match!==String(game.matchId)){
    dialog.close();
    return;
  }
  const poll=dialog.querySelector('.recap-poll');
  if(poll)poll.outerHTML=persuasionCard(game.matchReview.persuasion,true);
}

function ratingRules(review=game.matchReview) {
  if(!review?.weights)return discussionText('التقييم السابق يعتمد على دقة القرارات والقدرة والمشاركة والأثر.','Legacy ratings use accuracy, ability, participation and impact.');
  return discussionText(
    'دقّة القرار ٢٥٪، فاعلية القدرة ٢٠٪، الأثر ٢٠٪، تحقيق الهدف ٢٠٪، المشاركة ١٠٪، ومهارة الدور ٥٪. نحسب كل قرار حسب فريقك وقتها والهدف حسب دورك الأخير. الأثر يقيس الإنقاذ والإقصاء ووصول ترشيحك للمحاكمة. مهارة الدور تشمل كشف الخصوم أو تفادي الشبهات أو تحقيق المهمة الخاصة. نستبعد البند اللي ما له فرصة ونقرّب لأقرب عدد. الدرجة الكاملة تحتاج قرارين قابلين للتقييم على الأقل. الامتناع مشاركة، والغياب عن كل الفرص صفر. تصويت الإقناع منفصل.',
    'Accuracy 25%, ability 20%, impact 20%, objective 20%, participation 10%, role skill 5%. Decisions follow your team at the time. The objective follows your final role. Impact includes saves, eliminations and successful nominations. Skill reflects detection, evasion or your special task. Unavailable criteria are excluded before rounding. A 10 requires two assessed decisions. Abstaining counts, missing every opportunity scores zero. Persuasion votes are separate.'
  );
}

function gradeBreakdown(review,p,t,personal){
  const detail=(personal||game.canControl)&&review.breakdown?.[p.id];
  if(!detail)return '<p class="grade-private">'+t('تفصيل الدرجة متاح لصاحب البطاقة والمضيف.','The player and host can see the score breakdown.')+'</p>';
  if(p.score===null)return '<p class="grade-private">'+t('ما توفرت فرصة للتقييم.','No opportunity to rate.')+'</p>';
  const role=game.me?.id===p.id?game.me.role:game.players.find(x=>x.id===p.id)?.role;
  const hidden=['mafia_boss','mafia','serial_killer'].includes(role);
  const mixed=p.decisions.some(d=>d.event==='recruit')||!role;
  const skill=mixed?t('مهارة الدور','Role skill'):hidden?t('التخفّي','Stealth'):
    role==='survivor'?t('البقاء','Survival'):role==='jester'?t('جذب التصويت','Drawing votes'):t('كشف الخصوم','Detection');
  const onlyNomination=p.decisions.length===1&&p.decisions[0].phase==='nomination';
  const labels=[t('دقّة القرار','Accuracy'),t('فاعلية القدرة','Ability'),t('المشاركة','Participation'),
    t('الأثر الفعلي','Impact'),t('تحقيق الهدف','Objective'),skill];
  let earned=0,possible=0;
  const bars=detail.axes.map(([hit,n],i)=>{
    const weight=review.weights[i],points=n?weight*hit/n:0;
    if(n){earned+=points;possible+=weight;}
    const amount=n?'<bdi dir="ltr">'+Number(points.toFixed(1))+' / '+weight+'</bdi>':'';
    const note=!n?t('خارج الحساب','Not rated'):i===4?(hit?t('تحقّق','Achieved'):t('لم يتحقّق','Not achieved')):
      i===5&&hidden&&!mixed&&n===1?(hit?t('تجنّب الشبهات','Avoided suspicion'):t('تعرّض للشبهة','Suspected')):
      i===3&&onlyNomination&&!hit?t('لم يمرّ الترشيح','Nomination fell short'):
      i===3?t('نتائج مؤثرة','Effective outcomes')+' '+hit+' '+t('من','of')+' '+n:
      hit+' '+t('من','of')+' '+n;
    return `<div class="review-axis" data-grade="${!n?'na':hit===n?'full':hit?'some':'zero'}">
      <div>${labels[i]}${amount}</div><div class="rating-track" aria-hidden="true"><div style="width:${n?100*hit/n:0}%"></div></div>
      <small>${note}</small></div>`;
  }).join('');
  const absent=!p.participated&&!p.helped;
  const note=absent?t('فاتت كل فرص المشاركة.','All opportunities missed.'):detail.capped?
    t('الحد الأعلى ٩ حتى يتوفر قراران قابلان للتقييم.','Capped at 9 until two decisions can be assessed.'):
    t('بعد استبعاد البنود غير المتاحة والتقريب.','After excluding unavailable criteria and rounding.');
  return `<div class="grade-total"><strong>${t('حصيلة النقاط','Points')} <bdi dir="ltr">${Number(earned.toFixed(1))} / ${possible}</bdi></strong>
      <span>${note}</span></div><div class="review-axes">${bars}</div>`;
}

function reviewAwards(review) {
  const t=discussionText;
  const labels={
    mvp:[t('نجم المباراة','MVP'),t('أعلى درجة (٧ فأكثر) مع قرارين وأثر إيجابي','Top score of 7+ with two rated decisions and net positive impact')],
    insight:[t('عقل المباراة','Mastermind'),t('أعضاء مافيا كشفهم الفحص','Distinct Mafia found')],
    stealth:[t('الأقل إثارة للشك','Under the radar'),t('أصوات الشعب ضدّه خلال تصويتين أو أكثر مع المافيا','Village votes received over 2+ Mafia ballots')],
    guardian:[t('حامي القرية','Village guardian'),t('إنقاذات لأعضاء القرية','Villagers saved')],
    impact:[t('صانع الفارق','Game changer'),t('الآثار المفيدة بعد خصم الضارّة','Helpful effects minus costly ones')],
    suspected:[t('مظلوم الطاولة','Wrongly suspected'),t('أصوات من الشعب ضدّه وهو من الشعب','Village votes received as a villager')],
    changes:[t('الأكثر تغييرًا لرأيه','Most changes'),t('تعديلات على الصوت قبل الحسم','Ballot changes before resolution')],
    missed:[t('فرص فاتت','Missed chances'),t('فرص انتهت بلا رد','Opportunities without a response')],
    costly:[t('قرارات مكلفة','Costly decisions'),t('قرارات ساهمت بنتيجة ضد الفريق','Actions contributing to an adverse outcome')],
    accuracy:[t('أدق تصويت','Sharpest voter'),t('دقّة التصويت مع الشعب من اختيارين أو أكثر','Village accuracy on 2+ targets')]
  };
  return '<div class="review-awards">'+review.awards.map(a=>{
    const label=labels[a.kind];
    if(!label) return '';
    const names=a.ids.map(id=>'<bdi>'+escapeHtml(review.players.find(p=>p.id===id)?.name || '')+'</bdi>').join(t('، ', ', '));
    const value=a.kind==='accuracy'?Math.round(a.value*100)+'%':a.kind==='mvp'?a.value+'/10':a.value;
    const note=['costly','missed','changes','suspected'].includes(a.kind);
    return `<article class="award-tile ${note?'review-note':''}"><header><h3>${label[0]}</h3><bdi dir="ltr">${value}</bdi></header><strong>${names}</strong><p>${label[1]}</p></article>`;
  }).join('')+'</div>';
}

function reviewPlayer(review,p,personal) {
  const t=discussionText;
  const events={
    block:t('عطّل قدرة','Blocked an ability'),swap:t('بدّل البطاقة','Swapped cards'),count:t('كشف عدد المافيا','Counted Mafia'),bond:t('ربط لاعبين','Linked two players'),
    pick:t('اختار هدفًا','Selected a target'),exit:t('ساهم في خروج لاعب','Voted for an eliminated player'),
    ballot:t('تصويت سرّي','Private ballot'),guilty:t('صوّت بالإدانة','Voted guilty'),innocent:t('صوّت بالبراءة','Voted innocent'),
    misled:t('فحص مضلّل · بلا خصم','Misleading check · no penalty'),found:t('كشف المافيا','Identified Mafia'),
    clear:t('فحص بلا كشف جديد','No new detection'),repeat:t('تأكيد فحص سابق','Repeat check'),
    skip:t('امتنع باختياره','Chose to abstain'),missed:t('فاتت الفرصة','No response'),
    protect:t('صدّ هجومًا','Stopped an attack'),strike:t('أخرج لاعبًا','Eliminated a player'),
    recruit:t('نجح التجنيد','Recruited a player'),attempt:t('محاولة تجنيد','Recruitment attempt'),
    ability:t('قرار خاص بالدور','Role decision'),defend:t('منع خروج لاعب','Prevented an elimination'),
    trace:t('رصد استخدام قدرة هجومية','Detected an attack'),win:t('حقّق شرط الفوز','Met the win condition')
  };
  const phases={reveal:t('كشف البطاقات','Reveal'),night:t('الليل','Night'),duel:t('المبارزة','Duel'),vote:t('التصويت','Vote'),nomination:t('الترشيح','Nomination'),
    verdict:t('الحكم','Verdict'),shot:t('الطلقة الأخيرة','Last shot'),outcome:t('النتيجة','Result')};
  const metrics=review.weights?[]:[
    [t('دقّة القرارات','Decision accuracy'),p.correct,p.judged,35],
    [t('فاعلية القدرة','Ability effectiveness'),p.goodUses,p.uses,30],
    [t('المشاركة','Participation'),p.participated,p.opportunities,20],
    [t('الأثر الإيجابي','Positive impact'),p.helped,p.helped+p.harmed,15]
  ];
  const total=metrics.reduce((sum,[,,n,w])=>sum+(n?w:0),0);
  const bars=metrics.map(([label,hit,n,w])=>`<div class="review-axis"><div>${label}<bdi dir="ltr">${n?hit+' / '+n:'—'}</bdi></div>
    <div class="rating-track"><div style="width:${n?100*hit/n:0}%"></div></div>
    <small>${n? t('وزن البند ','Weight ')+'<bdi dir="ltr">'+Math.round(100*w/total)+'%</bdi>':t('خارج التقييم','Not rated')}</small></div>`).join('');
  const stat=(label,n)=>`<div><dt>${label}</dt><dd>${n}</dd></div>`;
  const found=review.investigations?.[p.id];
  const facts=stat(t('أصوات ضد أبرياء','Votes against villagers'),p.innocents)+stat(t('تغيير الصوت','Ballot changes'),p.changes)
    +stat(t('فرص فاتت','Missed'),p.opportunities-p.participated)+stat(t('أصوات الإقناع','Persuasion votes'),'<span data-received>'+(review.persuasion?.received?.[p.id] ?? 0)+'</span>')
    +(found?stat(t('كشف مافيا','Mafia found'),found):'')+stat(t('نتائج مفيدة','Helpful outcomes'),p.helped)+stat(t('نتائج مكلفة','Costly outcomes'),p.harmed);
  const log=personal && review.myDecisions?.length ? review.myDecisions : p.decisions.map((d,i)=>({
    ...d,event:review.hostEvents?.[p.id]?.[i] || d.event
  }));
  const describe=d=>`${events[d.event] || phases[d.phase]}${d.targetName?' · <bdi>'+escapeHtml(d.targetName)+'</bdi>':''}`;
  const round=d=>t('جولة ','Round ')+d.round;
  const notable=[1,-1].map(sign=>{
    const rated=log.filter(d=>d.value===sign);
    const d=rated.find(x=>['protect','exit','strike','recruit','defend','win'].includes(x.event)) || rated[0];
    return d?`<div class="decision-focus" data-value="${sign}"><b>${sign>0?t('أبرز قرار موفّق','Top positive decision'):t('أبرز قرار مكلف','Costly decision')} · ${round(d)}</b><span>${describe(d)}</span>${d.event==='exit'?'<small>'+ (sign<0?t('خرج لاعب من فريقك','A teammate was voted out'):t('خرج لاعب من الفريق الخصم','An opponent was voted out'))+'</small>':''}</div>`:'';
  }).join('');
  const list=log.map(d=>`<li data-value="${d.value}"><small>${round(d)} · ${phases[d.phase]}${d.changes?' · '+t('تغييرات ','Changes ')+d.changes:''}</small><strong>${describe(d)}</strong>
    <span>${d.value>0?t('موفّق','Helpful'):d.value<0?t('ضد الفريق','Costly'):d.event==='ballot'?t('خاص','Private'):d.event==='missed'?t('لم يشارك','Missed'):t('محايد','Neutral')}</span></li>`).join('');
  return `<div class="rating-title">${ratingIdentity(p)}${p.score===null?'':`<bdi class="rating-score" dir="ltr">${p.score}<span>/10</span></bdi>`}</div>
    ${review.weights?gradeBreakdown(review,p,t,personal):'<div class="review-axes">'+bars+'</div>'}
    ${notable?'<div class="decision-pair">'+notable+'</div>':''}
    <details class="grade-facts"><summary>${t('إحصائيات إضافية','More stats')}</summary><dl class="review-facts">${facts}</dl></details>
    <h3>${t('سجل الجولات','Round history')}</h3>
    ${list?'<ol class="review-log">'+list+'</ol>':'<p>'+t('ما توفرت فرصة للتقييم','No opportunity to rate')+'</p>'}
    <details><summary>${t('شلون نحسب التقييم؟','How are ratings calculated?')}</summary><p>${ratingRules()}</p></details>`;
}

function openReviewDetail(index) {
  const review=game.matchReview, p=review?.players[index];
  if(game.phase!=='finished' || !review || (index!==-1 && !p?.decisions) || document.getElementById('reviewDetail')) return;
  const t=discussionText;
  const dialog=document.createElement('dialog');
  dialog.id='reviewDetail';
  Object.assign(dialog.dataset,{match:game.matchId,index,player:p?.id || '',viewer:game.me?.id,control:game.canControl});
  const privateView=p && game.me?.id===p.id && !document.getElementById('recapDisplay') && !game.canControl;
  const title=p?t('تحليل أداء اللاعب','Player analysis'):t('جوائز المباراة','Match awards');
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML=`<section class="recap review-sheet" data-no-translate>
    <header><h3>${title}</h3><button type="button" class="recap-close">${t('إغلاق','Close')}</button></header>
    ${p ? reviewPlayer(review,p,privateView) : reviewAwards(review)}</section>`;
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
}
