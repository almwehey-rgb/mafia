function spectatorForm() {
  setRoomTag('👁️');
  $('#app').innerHTML = `<div class="card hero join-card"><h1>👁️ دخول متفرج</h1><label for="roomCode">كود الغرفة</label><input class="input" id="roomCode" inputmode="numeric" maxlength="4"><label for="spectatorName">اسمك</label><input class="input" id="spectatorName" maxlength="20"><button class="btn red wide" onclick="joinSpectator()">مشاهدة اللعبة</button><button class="btn" onclick="home()">رجوع</button></div>`;
}
async function joinSpectator() {
  try {
    spectatorId = crypto.randomUUID();
    game = await api({ action:'joinSpectator', code:$('#roomCode').value.trim(), id:spectatorId, name:$('#spectatorName').value.trim() });
    spectatorToken = game.spectatorToken; spectatorMode = true; hostToken = ''; playerToken = '';
    localStorage.setItem('mafia-session',JSON.stringify({code:game.code,spectator:true,spectatorId,spectatorToken}));
    renderSpectator(); startSpectatorPolling();
  } catch { alert('تأكد من كود الغرفة والاسم'); }
}
// Keep only public events received by this tab, scoped to the current seat and match.
let watchState={};
function trackPublicRounds(){
  if(!game||game.phase==='lobby'){watchState={};return;}
  const key=JSON.stringify([game.code,game.matchId,game.me?.id]);
  if(watchState.key!==key){
    watchState={key,events:[]};
    try{
      const cached=JSON.parse(sessionStorage.getItem('mafia-watch'));
      if(game.matchId&&cached?.key===key&&Array.isArray(cached.events))watchState=cached;
    }catch{}
  }
  if(game.phase==='finished')return;
  const exit=game.eliminations?.find(p=>p.id===game.me?.id);
  if(exit&&game.me?.alive===false)watchState.exit={round:exit.round,reason:exit.reason};
  const events=String(game.lastEvent||'').split(',').filter(e=>Object.hasOwn(eventText,e)&&e!=='detective_only_night');
  const item={round:game.round,events};
  if(events.length&&JSON.stringify(watchState.events.at(-1))!==JSON.stringify(item)){
    watchState.events.push(item);watchState.events=watchState.events.slice(-30);
  }
  savePublicRounds();
}
function savePublicRounds(){
  if(game.matchId)try{sessionStorage.setItem('mafia-watch',JSON.stringify(watchState));}catch{}
}
function predictWinner(button){
  if(!button.isConnected||game?.me?.alive!==false||game.phase==='finished')return;
  watchState.pick=button.dataset.pick;
  savePublicRounds();
  for(const option of button.parentNode.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));
}
function watchTimeline(){
  const t=discussionText;
  const rows=(watchState.events||[]).slice().reverse().map(item=>{
    if(!Array.isArray(item?.events))return '';
    const lines=item.events.filter(e=>Object.hasOwn(eventText,e)).map(e=>escapeHtml(eventText[e].split(' / ')[0]));
    return `<li><b>${t('الجولة','Round')} ${Number(item.round)||1}</b><span>${lines.join(' · ')}</span></li>`;
  }).join('');
  return rows?`<ol class="watch-timeline">${rows}</ol>`:'';
}
function watchSeat(){
  const t=discussionText,me=game.me,exit=watchState.exit,alive=alivePlayers().length;
  const options=[['village',t('القرية','Village')],['mafia',t('المافيا','Mafia')],['solo',t('مستقل','Independent')]];
  return `<section class="watch-seat" data-no-translate>
    <div class="watch-pass elimination-${exitTheme(exit?.reason)}">
      <div class="watch-seal">${exitSymbol(exitTheme(exit?.reason))}</div>
      <div><small>${t('خارج اللعبة','Eliminated')}${exit?.round?' · '+t('الجولة ','Round ')+Number(exit.round):''}</small>
      <h2><b class="seat-id">${seatNumber(me.id)}</b> <bdi>${escapeHtml(me.name)}</bdi></h2>
      ${exit?'<strong>'+t(...publicExitLabel(exit.reason))+'</strong>':''}</div>
    </div>
    <p>${t('تابع بصمت من دون تصويت أو استخدام قدرات.','Watch quietly without voting or using abilities.')}</p>
    <div class="watch-count"><b>${alive} ${t('أحياء','alive')}</b><b>${game.players.length-alive} ${t('مستبعدين','eliminated')}</b></div>
    ${game.phase==='day'?discussionPanel(false):publicDuelBallot()}
    <div class="watch-poll"><h3>${t('من تتوقّع يفوز؟','Who will win?')}</h3>
    <div>${options.map(([key,label])=>`<button type="button" data-pick="${key}" aria-pressed="${watchState.pick===key}" onclick="predictWinner(this)">${label}</button>`).join('')}</div>
    <small>${t('توقّع خاص على جهازك، ما يأثر على النتيجة.','Private prediction on this device only.')}</small></div>
    <details ${compactSeat.matches&&innerHeight<780?'':'open'} data-disclosure-key="watch-events"><summary>${t('الأحداث المعلنة','Public events')}</summary>${watchTimeline()||eventCards()||t('بانتظار الحدث التالي','Waiting for the next event')}</details>
    <details data-disclosure-key="watch-players"><summary>${t('اللاعبون','Players')} (${game.players.length})</summary><div class="players">${playerList()}</div></details>
  </section>`;
}
function publicDuelBallot(){
  return game.phase==='vote'&&game.duel?`<p data-no-translate>${discussionText('تصويت المبارزة','Duel vote')} · <strong>${duelMatchup()}</strong></p>`:'';
}
function renderSpectatorContent() {
  document.querySelector('.player-tools')?.remove();
  setRoomTag(`👁️ ${game.code}`);
  if(game.me?.alive===false&&game.phase!=='finished'&&game.phase!=='lobby'){
    $('#app').innerHTML=phaseBar()+watchSeat();
    return;
  }
  if(game.phase==='finished' && game.matchReview){
    $('#app').innerHTML = `${phaseBar()}${matchReviewCard()}
      <div class="card">${eventCards()}<h2>اللاعبون (${game.players.length})</h2><div class="players">${playerList()}</div></div>`;
    return;
  }
  $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">${phaseIcon()}</div><h1>${phaseName()}</h1><p class="muted" data-no-translate>${discussionText(game.me?.alive===false?'خرجت من المباراة. تتابع فقط، بدون كلام أو تصويت أو قدرات.':'متابعة الأحداث العامة فقط، بدون كشف الأدوار السرية.','Watch public events only. No talking, voting or role actions.')}</p>${game.phase==='finished'?`<h2>${winnerTitle()}</h2>`:''}${eventCards()}${game.phase==='day'?discussionPanel(false):publicDuelBallot()}</div><div class="card"><h2>اللاعبون (${game.players.length})</h2><div class="players">${playerList()}</div></div></div>`;
}
function startSpectatorPolling(){clearTimeout(pollTimer);const epoch=++pollingEpoch;let reading=false;const tick=async()=>{if(reading||epoch!==pollingEpoch||!game)return;reading=true;try{const next=await api({action:'spectatorState',code:game.code,id:spectatorId,spectatorToken});if(epoch!==pollingEpoch)return;const changed=renderStateKey(next)!==renderStateKey(game);game=next;$('#reconnect').classList.remove('show');if(changed)renderSpectator()}catch{if(epoch===pollingEpoch)$('#reconnect').classList.add('show')}finally{reading=false;if(epoch===pollingEpoch)pollTimer=setTimeout(tick,globalThis.deviceLink?.interval()||2000)}};globalThis.refreshRoomNow=()=>{if(epoch===pollingEpoch){clearTimeout(pollTimer);tick();}};pollTimer=setTimeout(tick,700)}
function replacementForm() {
  setRoomTag('🔄');
  $('#app').innerHTML = `<div class="card hero join-card"><h1>🔄 استبدال لاعب</h1><p>خذ رمز الاستبدال من المضيف.</p><input class="input" id="roomCode" inputmode="numeric" maxlength="4" placeholder="كود الغرفة"><input class="input" id="replacementCode" maxlength="8" placeholder="رمز الاستبدال"><input class="input" id="playerName" maxlength="20" placeholder="اسم اللاعب الجديد"><button class="btn red wide" onclick="claimSeat()">استلام مكان اللاعب</button><button class="btn" onclick="home()">رجوع</button></div>`;
}
async function claimSeat(){spectatorMode=false;delegatedHostMode=false;hostToken='';try{game=await api({action:'claimSeat',code:$('#roomCode').value.trim(),replacementCode:$('#replacementCode').value.trim(),name:$('#playerName').value.trim(),profileToken});playerId=game.playerId;playerToken=game.playerToken;profileToken=game.profileToken||profileToken;saveSession(false);renderPlayer();startPolling(false)}catch{alert('رمز الاستبدال غير صحيح أو انتهت مدته')}}
function recoveryForm(){setRoomTag('🔑');$('#app').innerHTML=`<div class="card hero join-card"><h1>🔑 استرجاع الحساب</h1><p>أدخل رمز الاسترجاع الموجود في ملفك.</p><input class="input" id="recoveryCode" maxlength="12" placeholder="رمز الاسترجاع"><button class="btn red wide" onclick="recoverProfile()">استرجاع</button><button class="btn" onclick="home()">رجوع</button></div>`}
async function recoverProfile(){try{const result=await api({action:'recoverProfile',recoveryCode:$('#recoveryCode').value.trim()});profileToken=result.profileToken;localStorage.setItem('mafia-profile-token',profileToken);alert(`تم استرجاع حساب ${result.nickname} ✅`);showProfile()}catch{alert('رمز الاسترجاع غير صحيح')}}

