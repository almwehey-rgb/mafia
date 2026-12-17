function roleAcknowledged() { return game?.me?.acknowledged === true; }
async function acknowledgeRole() { try{game=await api({action:'acknowledgeRole',code:game.code,id:playerId,playerToken});if(navigator.vibrate)navigator.vibrate(80);renderPlayer()}catch{alert('تعذر تأكيد الدور، حاول مرة ثانية')} }
function roleProperties() {
  return detailedRoleProperties(game.me.role,true);
}
let personalCardState = {key:'',open:false};
let disclosedCard='';
function cardAssignment(){
  const me=game.me;
  return JSON.stringify([game.code,game.matchId,me.id,me.role,me.inheritedRole?.round]);
}
function discloseCard(){
  disclosedCard=cardAssignment();
  renderPlayer();
  document.querySelector('.personal-role-card, [onclick="acknowledgeRole()"]')?.focus();
}
function showCardCover(){
  document.querySelector('.player-tools')?.remove();
  $('#app').innerHTML=`<section class="card hero personal-role-reveal seat-secret" data-no-translate>
    <div class="seat-back" aria-hidden="true"><div class="seat-ornament"><img alt="" src="/assets/mafia-gold-icon.webp"></div></div>
    <div class="seat-invite"><h2>${discussionText('بطاقتك جاهزة','Your card is ready')}</h2>
    <p>${discussionText('تأكد إن محد يشوف شاشتك قبل الكشف.','Make sure only you can see your screen.')}</p></div>
    <button type="button" class="btn gold wide" onclick="discloseCard()">${discussionText('اكشف دوري','Reveal my role')}</button></section>`;
}
function personalRoleCard(compact=false) {
  const role=game?.me?.role;
  if(!Object.prototype.hasOwnProperty.call(roleNames,role))return '';
  const key=[game.code,game.matchId,game.me.id,role,roleAcknowledged()].join(':');
  if(personalCardState.key!==key)personalCardState={key,open:false};
  return interactiveRoleCard(role,{personal:true,compact,open:personalCardState.open});
}
function switcherRevealControls() {
  if (game?.phase !== 'reveal' || game.me?.role !== 'switcher' || game.me?.switcherUsed) return '';
  return `<section class="switcher-reveal"><button type="button" class="btn gold wide" aria-haspopup="dialog" onclick="openSwapTargets()">${discussionText('اختيار لاعب للتبديل','Choose a player to swap with')}</button></section>`;
}
function switchRoleDuringReveal(targetId) { return playerAction('act',targetId); }
function roleReveal() {
  document.querySelector('.player-tools')?.remove();
  const inherited=game.me?.inheritedRole?.confirmed===false;
  const notice=inherited?`<div class="role-swap-notice">${game.me.role==='jester'?discussionText('فوز المهرّج يبدأ بعد التأكيد وبدء الليلة التالية.','Jester wins unlock after confirmation and the next night.'):discussionText('أكّد بطاقتك. تبدأ قدرتك من الليلة التالية.','Confirm your new card. Your ability starts next night.')}</div>`:game.me?.roleSwapNotice?.success?`<div class="role-swap-notice">${discussionText('تم التبديل. أكّد بطاقتك الجديدة.','The exchange is complete. This is your new card; confirm it before night begins.')}</div>`:'';
  const acknowledgeLabel=inherited?discussionText('فهمت دوري الجديد','I understand my new role'):game.me?.role==='switcher'&&!game.me.switcherUsed?discussionText('أبقي بطاقتي','Keep my role'):discussionText('فهمت دوري','I understand my role');
  $('#app').innerHTML=`<section class="card hero personal-role-reveal">${personalRoleCard()} ${notice}${switcherRevealControls()}<div class="role-acknowledge"><small class="seat-flip" data-no-translate>${discussionText('اضغط البطاقة لقلبها','Tap your card to flip it and read your role')}</small><button class="btn red wide" onclick="acknowledgeRole()" data-no-translate>${acknowledgeLabel}</button></div></section>`;
}
function mafiaRoleClient(role){return role==='mafia'||role==='mafia_boss'}
function renderPlayerContent() {
  setRoomTag();
  document.querySelector('.player-tools')?.remove();
  const me = game.me;
  if (game.phase === 'lobby') {
    const roster=game.players.map(player=>`<span class="${player.id===me?.id?'seat-self':''}">${player.connected||player.isBot?'●':'○'} <b class="seat-id">${seatNumber(player.id)}</b><bdi>${escapeHtml(player.name)}</bdi>${player.id===me?.id?' '+discussionText('(أنت)','(You)'):''}</span>`).join('');
    $('#app').innerHTML = `<div class="card hero player-lobby"><div class="seat-welcome"><div class="role-title">${discussionText('✅ أنت داخل الغرفة','✅ You are in the room')}</div><h2>${escapeHtml(me?.name || '')}</h2></div><p data-no-translate>${discussionText('المضيف يجهّز التشكيلة. بتوصلك بطاقتك هنا، ومقعدك محفوظ لو انقطع الاتصال مؤقتًا.','The host is preparing the game. Your role appears here when the match starts, and a brief disconnect keeps your seat.')}</p><div class="counter">${game.players.length}</div><p class="muted" data-no-translate>${discussionText('لاعبون داخل الغرفة','Players in the room')}</p><div class="player-lobby-roster" aria-label="${discussionText('أسماء اللاعبين','Player names')}">${roster}</div>${me?.isHost?'<button class="btn gold" onclick="toggleDelegatedHost()">👑 فتح تحكم المضيف</button>':''}</div>`;
    pageSeatList(document.querySelector('.player-lobby-roster'),':scope > span',innerHeight<=500?6:innerHeight<700?8:12);
    return;
  }
  if (!me) { $('#app').innerHTML = '<div class="card hero"><h2>فقدنا جلسة اللاعب</h2><button class="btn" onclick="home()">دخول من جديد</button></div>'; return; }
  if (!me.alive) { delegatedHostMode=false; if(document.querySelector('.game-sheet'))closeSheet(); renderSpectator(); return; }
  if (game.phase === 'paused') { $('#app').innerHTML = `${phaseBar()}<div class="card hero"><div class="role-title">⏸️ المباراة متوقفة</div><p>المضيف سيكمل المباراة من المرحلة نفسها.</p></div>`; return; }
  if (game.phase === 'finished') {
    $('#app').innerHTML = `${phaseBar()}${matchReviewCard()}<div class="card hero">${game.matchReview ? "" : `<div class="role-title">${winnerTitle()}</div>`}<p>دورك: ${roleNames[me.role]}</p><p class="muted">${me.isHost ? discussionText('افتح تحكم المضيف لإعادة المباراة.','Open host controls to play again.') : discussionText('انتظر المضيف لإعادة المباراة.','Wait for the host to play again.')}</p></div>`;
    return;
  }
  if (!me.alive) { $('#app').innerHTML = `<div class="card hero"><div class="role-title">💀 خرجت من القيم</div><p>تابع بصمت ولا تكشف دورك.</p><p class="muted">دورك: ${roleNames[me.role]}</p></div>`; return; }
  if (game.phase === 'reveal') { if (!roleAcknowledged()) roleReveal(); else $('#app').innerHTML = `${phaseBar()}<div class="card hero"><div class="role-title">✅ جاهز</div><p>انتظر بقية اللاعبين ثم يبدأ الليل.</p><div class="counter">${game.roleReadyCount} / ${game.players.length}</div></div>`; return; }
  if (!roleAcknowledged()) { roleReveal(); return; }
  if (game.phase === 'night') renderNight();
  else if (game.phase === 'day') renderDay();
  else if (game.phase === 'trial') renderTrialPlayer();
  else if (game.phase === 'verdict') renderVerdict();
  else renderVote();
}
