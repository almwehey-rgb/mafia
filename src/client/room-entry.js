async function createRoom() {
  spectatorMode=false;delegatedHostMode=false;playerId='';playerToken='';
  try {
    game = await withBusy('جاري إنشاء الغرفة… / Creating room…', () => api({ action: 'create', hostAccessToken, mafiaCount, detectiveCount, detectiveQuestions, enabledRoles }));
    hostToken = game.hostToken;
    setupStep=1; lobbyPane='setup'; lobbyPlayerPage=0;
    enabledRoles = normalizeEnabledRoles(game.enabledRoles);
    saveSession(true);
    renderHost();
    startPolling(true);
  } catch (error) { if (error.code === 'UNAUTHORIZED') { logoutHost(); alert('انتهت جلسة المضيف. سجّل الدخول من جديد.'); } else alert(hostCodeError(error)||'تعذر إنشاء الغرفة / Could not create room'); }
}
async function joinHostSeat() {
 if(playerId&&game.players.some(p=>p.id===playerId))return true;
 const code=game.code, owner=hostToken, epoch=pollingEpoch;
 const key='mafia-pending-host-seat-'+code;
 const saved=savedSeat(key);
 const pending=saved?.owner===owner ? saved : null;
 const name=pending?.name || (prompt('اسمك داخل المباراة — ستشارك كلاعب')||'').trim().slice(0,20);
 if(!name)return false;
 const seat=pending || {playerId:crypto.randomUUID(),playerToken:crypto.randomUUID(),name,owner};
 const current=()=>game?.code===code && owner===hostToken && epoch===pollingEpoch;
 try{
   localStorage.setItem(key,JSON.stringify(seat));
   const joined=await api({action:'join',code,id:seat.playerId,playerToken:seat.playerToken,profileToken,name,hostToken:owner});
   if(!current())return false;
   game=joined;playerId=seat.playerId;playerToken=joined.playerToken||seat.playerToken;
   saveSession(true);localStorage.removeItem(key);renderHost();return true;
 }catch(error){
   if(!current())return false;
   if(['NAME_TAKEN','ROOM_FULL','SESSION_INVALID','GAME_STARTED'].includes(error.code)){
     localStorage.removeItem(key);alert(joinErrorMessage(error));
   }else alert('تعذّر تأكيد المقعد. اضغط الانضمام مجددًا لاستعادته بنفس الاسم.');
   return false;
 }
}
async function createSoloRoom() {
  spectatorMode=false;delegatedHostMode=false;playerId='';playerToken='';
  const soloName = (window.prompt('اكتب اسمك في اللعبة / Enter your name', 'أنت') || '').trim().slice(0,20);
  if (!soloName) return;
  const chosenDifficulty = (window.prompt('اختر الصعوبة: easy أو balanced أو hard', 'balanced') || 'balanced').trim().toLowerCase();
  const soloDifficulty = ['easy','balanced','hard'].includes(chosenDifficulty) ? chosenDifficulty : 'balanced';
  try {
    game = await withBusy('جاري تجهيز لعبة فردية… / Preparing solo game…', () => api({ action: 'create', hostAccessToken, mafiaCount: 2, detectiveCount: 1, detectiveQuestions: 3, enabledRoles: { ...enabledRoles, solo_mode: true, solo_difficulty: soloDifficulty } }));
    hostToken = game.hostToken;
    enabledRoles = normalizeEnabledRoles(game.enabledRoles);
    saveSession(true);
    while (game.players.length < 8) {
      const before = game.players.length;
      game = await api({ action: 'addBot', code: game.code, hostToken, id: playerId, playerToken });
      if (game.players.length <= before) break;
    }
    playerId = crypto.randomUUID();
    playerToken = crypto.randomUUID();
    game = await api({ action: 'join', code: game.code, id: playerId, playerToken, profileToken, name: soloName });
    saveSession(false);
    renderPlayer();
    startPolling(false);
  } catch (error) {
    if (error.code === 'UNAUTHORIZED') logoutHost();
    else alert('تعذر تجهيز اللعبة الفردية / Could not prepare solo game');
  }
}
function joinForm(prefill = '') {
  spectatorMode=false;delegatedHostMode=false;
  hostToken = '';
  const code = normalizeEntryDigits(prefill).replace(/\D/g, '').slice(0, 4);
  const directJoin = code.length === 4;
  setRoomTag(directJoin ? `غرفة ${code} / Room ${code}` : 'دخول لاعب / Player join');
  $('#app').innerHTML = `<div class="card hero join-card seat-join"><div class="role-badge">${directJoin ? 'دعوة للعب / Game invitation' : 'دخول لاعب / Player join'}</div><h2>${directJoin ? 'انضم للطاولة / Join the table' : 'دخول الغرفة / Join room'}</h2>${directJoin ? `<input type="hidden" id="roomCode" value="${escapeHtml(code)}">` : `<label for="roomCode">كود الغرفة / Room code</label><input class="input" id="roomCode" inputmode="numeric" maxlength="4" autocomplete="one-time-code" dir="ltr" enterkeyhint="next" aria-describedby="joinHint"><p id="joinHint" class="entry-hint">اطلب الكود المكوّن من 4 أرقام من المضيف / Ask the host for the 4-digit code</p>`}<label for="playerName">اسمك / Your name</label><input class="input" id="playerName" maxlength="20" autocomplete="name" enterkeyhint="go" placeholder="اكتب اسمك / Enter your name"><p id="joinFeedback" class="entry-feedback" role="alert" hidden></p><button class="btn red wide" onclick="joinRoom()">دخول اللعبة / Join game</button><button class="btn wide entry-back" onclick="backFromJoin()">رجوع / Back</button></div>`;
  const nameInput = $('#playerName');
  const codeField=$('#roomCode');if(codeField.type!=='hidden')codeField.outerHTML=`<div class="room-entry-actions">${codeField.outerHTML}${cameraJoinButton()}</div>`;
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) joinRoom();
  });
  const codeInput = $('#roomCode');
  codeInput.addEventListener('input', () => { codeInput.value=normalizeEntryDigits(codeInput.value).replace(/\D/g,'').slice(0,4); });
  codeInput.addEventListener('keydown', event => { if(event.key==='Enter'&&!event.isComposing){event.preventDefault();nameInput.focus();} });
  for(const input of [codeInput,nameInput]) input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');$('#joinFeedback').hidden=true;});
  (directJoin ? nameInput : codeInput).focus();
}
function backFromJoin() {
  const url=new URL(location.href);
  if(url.searchParams.has('room')){
    url.searchParams.delete('room');
    history.replaceState(history.state,'',url);
  }
  home();
}
function normalizeEntryDigits(value) {
 return String(value).trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) - (digit <= '٩' ? 1632 : 1776)));
}
function showJoinFeedback(message, field) {
 const feedback = $('#joinFeedback'); feedback.textContent=message; feedback.hidden=false;
 if(field){field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','joinFeedback');field.focus();}
}
function joinErrorMessage(error) {
  if(['NETWORK_ERROR','RECONNECTING','REQUEST_TIMEOUT','INVALID_RESPONSE'].includes(error?.code)||error?.status>=500)
    return discussionText('تعذّر تأكيد الدخول. تأكد من اتصالك، ثم أعد المحاولة بنفس الاسم.','Could not confirm your seat. Check your connection and try again with the same name.');
  if(error?.code==='ROOM_NOT_FOUND')return discussionText('لم نجد الغرفة. تحقّق من الكود مع المضيف.','Room not found. Check the code with the host.');
  return ({GAME_STARTED:'المباراة بدأت. انتظر عودة الغرفة للردهة لتدخل المباراة التالية، أو ادخل كمتفرج.',ROOM_FULL:'الغرفة مكتملة؛ الحد الأقصى 20 لاعبًا.',NAME_TAKEN:'هذا الاسم مستخدم في الغرفة. اختر اسمًا آخر.'})[error?.code] || 'تأكد من الكود والاسم / Check the code and name';
}
async function joinRoom() {
  const card=$('.join-card');
  if(!card || card.getAttribute('aria-busy')==='true')return;
  const code = normalizeEntryDigits($('#roomCode').value);
  const name = $('#playerName').value.trim();
  if(!/^\d{4}$/.test(code)){showJoinFeedback(discussionText('أدخل كود الغرفة المكوّن من 4 أرقام.','Enter the 4-digit room code.'),$('#roomCode'));return;}
  if(!name){showJoinFeedback(discussionText('اكتب اسمك ليعرفك اللاعبون.','Enter your name so players can recognize you.'),$('#playerName'));return;}
  const pendingKey='mafia-pending-join-'+code;
  const stored = savedSeat(sessionKey(code)) || savedSeat(pendingKey) ||
    (readSessionRecord('mafia-session')?.code===code ? savedSeat('mafia-session') : null);
  let seat={playerId:stored?.playerId||crypto.randomUUID(),playerToken:stored?.playerToken||crypto.randomUUID()};
  const epoch=pollingEpoch;
  const current=()=>card.isConnected && epoch===pollingEpoch;
  const button=card.querySelector('[onclick="joinRoom()"]');
  const fields=card.querySelectorAll('input');
  card.setAttribute('aria-busy','true');button.disabled=true;
  for(const field of fields)field.readOnly=true;
  $('#joinFeedback').hidden=true;
  const submit=()=>{
    localStorage.setItem(pendingKey,JSON.stringify(seat));
    return withBusy('جاري دخول الغرفة… / Joining room…',()=>api({action:'join',code,id:seat.playerId,playerToken:seat.playerToken,profileToken,name}));
  };
  let joined;
  try {
    try { joined=await submit(); }
    catch(error){
      if(!current() || error.code!=='SESSION_INVALID')throw error;
      seat={playerId:crypto.randomUUID(),playerToken:crypto.randomUUID()};
      joined=await submit();
    }
  } catch (error) {
    if(current())showJoinFeedback(joinErrorMessage(error));
    return;
  } finally {
    card.removeAttribute('aria-busy');button.disabled=false;
    for(const field of fields)field.readOnly=false;
  }
  if(!current())return;
  game=joined;
  playerId=seat.playerId;
  playerToken=game.playerToken;
  profileToken=game.profileToken || profileToken;
  localStorage.setItem('mafia-profile-token', profileToken);
  saveSession(false);
  localStorage.removeItem(pendingKey);
  renderPlayer();
  startPolling(false);
}
async function resumeGame(code='',button=null) {
  if(button){
    const card=button.closest('.return-home');
    if(!card || card.getAttribute('aria-busy')==='true')return;
    card.setAttribute('aria-busy','true');
    for(const action of card.querySelectorAll('.return-options button'))action.disabled=true;
    button.querySelector('span').textContent=discussionText('جاري الاتصال…','Connecting…');
  }
  const session=readSavedSession(code);
  const epoch=++pollingEpoch;
  try {
    spectatorMode=false;delegatedHostMode=false;hostToken='';playerToken='';playerId='';
    if (!session?.code) throw new Error('NO_SESSION');
    if(session.spectator){
      spectatorMode=true;spectatorId=session.spectatorId;spectatorToken=session.spectatorToken;
      const next=await api({action:'spectatorState',code:session.code,id:spectatorId,spectatorToken});
      if(epoch!==pollingEpoch)return;
      game=next;renderSpectator();startSpectatorPolling();return;
    }
    hostToken = session.hostToken || '';
    playerToken = session.playerToken || '';
    playerId = session.playerId || '';
    profileToken = session.profileToken || profileToken;
    const next = await api({ action: 'state', code: session.code, id: playerId, playerToken, hostToken });
    if(epoch!==pollingEpoch)return;
    game=next;
    if (!session.host && !game.me) throw new Error('SESSION_EXPIRED');
    mafiaCount = game.mafiaCount || 1;
    detectiveCount = game.detectiveCount ?? 1;
    detectiveQuestions = detectiveQuestionCount(game.detectiveQuestions);
    // Room state can contain settings from when the room was first created.
    // Prefer the latest saved host configuration when resuming setup.
    if(session.host && game.phase==='lobby') {
      const local=JSON.parse(localStorage.getItem('mafia-host-preferences')||'null');
      if(local)applyHostPreferences(local);
      else enabledRoles=normalizeEnabledRoles(game.enabledRoles);
      if(localStorage.getItem('mafia-host-preferences-pending'))schedulePreferenceSave();
    } else enabledRoles=normalizeEnabledRoles(game.enabledRoles);
    session.host ? renderHost() : renderPlayer();
    saveSession(Boolean(session.host));
    startPolling(Boolean(session.host));
  } catch (error) {
    if(epoch!==pollingEpoch)return;
    if(['UNAUTHORIZED','SESSION_EXPIRED','ROOM_NOT_FOUND','NO_SESSION'].includes(error.code||error.message)){
      discardSavedSession(session);
      alert(discussionText('الجلسة غير صالحة؛ ادخل الغرفة مجددًا.','Session is invalid. Join the room again.'));home();
    }else if(session)renderResumeCard(session,true);
  }
}
