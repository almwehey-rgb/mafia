let phaseAudio=null;
function closePhaseAudio(){
  const context=phaseAudio;
  phaseAudio=null;
  if(context && context.state!=='closed')context.close().catch(()=>{});
}
window.addEventListener('pagehide',closePhaseAudio);
async function signalPhase() {
  phaseStartedAt = Date.now();
  if(window.deviceLink?.muted() || window.deviceTools?.saving())return;
  if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
  if (!soundEnabled) return;
  try {
    if(!phaseAudio || phaseAudio.state==='closed')phaseAudio=new (window.AudioContext || window.webkitAudioContext)();
    const context=phaseAudio;
    if(context.state!=='running'){
      await context.resume();
      if(context!==phaseAudio || !soundEnabled)return;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 620;
    gain.gain.setValueAtTime(.08, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + .28);
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    oscillator.start(); oscillator.stop(context.currentTime + .28);
  } catch {}
}
function phaseIcon(phase = game?.phase) { return ({ lobby: '🎴', reveal: '👁️', night: '🌙', day: '☀️', nomination: '☝️', trial: '⚖️', verdict: '🔨', vote: '🗳️', paused: '⏸️', finished: '🏆' })[phase] || '🎭'; }
function phaseName(phase = game?.phase) { return ({ lobby: 'الانتظار', reveal: 'كشف الأدوار', night: 'الليل', day: 'الصباح', nomination: 'الترشيح', trial: 'المحاكمة', verdict: 'الحكم', vote: 'التصويت', paused: 'متوقفة مؤقتًا', finished: 'النهاية' })[phase] || ''; }
function lobbyIcon(name){const paths={wait:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',admin:'<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z"/><path d="m8 12 3 3 5-6"/>',leave:'<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>',back:'<path d="M5 12h14m-6-6 6 6-6 6"/>'};return '<svg class="lobby-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>'}
function backFromLobby(){pollingEpoch++;clearTimeout(pollTimer);closeSheet();document.querySelector('.player-tools')?.remove();game=null;if(hostAccessToken){renderHostHome();loadHostPreferences();}else renderHostLogin()}
function aliveCounter(){
  if(!game?.players?.length||['lobby','finished'].includes(game.phase))return '';
  const count=alivePlayers().length,total=game.players.length;
  const label=discussionText('الأحياء','Alive');
  return `<button type="button" class="alive-counter" data-no-translate aria-haspopup="dialog" aria-label="${discussionText('عرض اللاعبين، الأحياء '+count+' من '+total,'Show players, '+count+' alive out of '+total)}" onclick="showSeatRoster()"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="9" cy="7" r="3.5"/><path d="M2.5 20v-1a6.5 6.5 0 0 1 13 0v1M16 4a3.5 3.5 0 0 1 0 6.5M18 14q3.5 1 3.5 6"/></svg><span>${label}</span><bdi dir="ltr">${count}/${total}</bdi></button>`;
}
function phaseBar() { const controller=(hostToken||game?.me?.isHost)&&game;const live=controller&&!['lobby','finished'].includes(game.phase);const pause=live?`<button class="phase-pause" aria-label="${discussionText(game.phase==='paused'?'استكمال المباراة':'إيقاف مؤقت',game.phase==='paused'?'Resume game':'Pause game')}" onclick="hostAction('togglePause')">${game.phase==='paused'?'▶️':'⏸️'}</button>`:'';const restart=live?`<button class="phase-pause phase-restart" aria-label="${discussionText('إعادة القيم وتوزيع أدوار جديدة','Restart game and deal new roles')}" title="${discussionText('إعادة القيم','Restart game')}" onclick="restartGame()">↻<span>${discussionText('إعادة القيم','Restart')}</span></button>`:'';const admin=live?`<button class="phase-pause" aria-label="${discussionText('إدارة المباراة','Game management')}" onclick="showMatchTools()">🛡️</button>`:'';const back=delegatedHostMode?'<button class="phase-pause" onclick="toggleDelegatedHost()">👤</button>':'';return `<div class="phase-bar"><span class="phase-symbol">${game?.phase==='lobby'?lobbyIcon('wait'):phaseIcon()}</span><b class="phase-label">${phaseName()}</b>${game?.round ? `<small>الجولة ${game.round}</small>` : ''}${aliveCounter()}${game&&!["lobby","finished"].includes(game.phase)?`<span class="phase-timer" id="phaseTimer" role="timer" aria-label="الوقت المتبقي / Time remaining">—</span>`:''}${game?.phase==='lobby'?`<button class="phase-pause lobby-action lobby-back" onclick="backFromLobby()">${lobbyIcon('back')}<span>${discussionText('الرئيسية','Home')}</span></button>`:''}${restart}${pause}${admin}${hostToken?`<button class="phase-pause lobby-action" onclick="showAdminQR()" aria-label="${discussionText('وضع الأدمن الخاص','Private admin mode')}">${lobbyIcon('admin')}<span>${discussionText('أدمن','Admin')}</span></button>`:''}${back}${!spectatorMode ? `<button class="phase-pause lobby-action lobby-exit" onclick="leaveRoom()" aria-label="مغادرة الغرفة">${lobbyIcon('leave')}<span>${discussionText('مغادرة','Leave')}</span></button>` : ""}</div>`; }
function clientPhaseRemaining() {
  if(game?.enabledRoles?.automatic_game&&game.enabledRoles.action_deadline===false)return Infinity;
  const clock=game?.phaseClock;
  if(!clock||!Number.isFinite(clock.startedAt))return Infinity;
  return Math.max(0,clock.startedAt+clock.seconds*1000-(clock.pausedAt||Date.now()+discussionClockOffset));
}
function firstNightWithoutDetective(){return game?.phase==='night'&&game.round===1&&game.detectiveCount===0&&game.nightReady===true}
function phaseTimeExpired(){return game?.phase!=='paused'&&clientPhaseRemaining()===0;}
function eligibleVoteCount(){
  if(Number.isInteger(game.voteEligibleCount))return game.voteEligibleCount;
  const excluded=game.phase==='verdict'?[game.accusedPlayer]:game.phase==='vote'?game.duel?.ids:[];
  return alivePlayers().filter(p=>!excluded?.includes(p.id)).length;
}
function canAnnounceMorning() {
  return !game.nightResolutionBlocked && (game.nightReady || phaseTimeExpired());
}
function hostNightStatus() {
  if (firstNightWithoutDetective()) return discussionText('لا يوجد محقق؛ لا توجد اختيارات هذه الليلة. أعلن الصباح الآن.','There is no detective, so there are no choices tonight. Announce morning now.');
  if (game.nightReady) return discussionText('اكتملت اختيارات الليل ✅','Night choices are complete ✅');
  if (canAnnounceMorning()) return discussionText('انتهت المهلة. تقدر تعلن الصباح الآن','Time is up. You can announce morning now.');
  return discussionText('بانتظار اختيارات الليل أو انتهاء المهلة…','Waiting for night choices or the timer…');
}
let phaseTick;
function updatePhaseTimer() {
  clearTimeout(phaseTick);
  if(!game)return;
  // Tick at the next server countdown boundary, independent of page load time.
  const now=Date.now()+discussionClockOffset;
  const phaseLeft=clientPhaseRemaining();
  const discussion=clientDiscussion(now);
  const offer=game.me?.recruitmentOffer;
  const clocks=[phaseLeft];
  if(discussion.status==='active'||discussion.status==='duel_window')clocks.push(discussion.remainingMs);
  if(offer?.open)clocks.push(offer.deadline-now);
  let delay=1000;
  if(game.phase!=='paused'){
    for(const ms of clocks){
      if(Number.isFinite(ms)&&ms>0)delay=Math.min(delay,Math.ceil(ms%1000||1000));
    }
  }
  phaseTick=setTimeout(updatePhaseTimer,delay);
  const nightStatus=document.querySelector('[data-host-night-status]');
  if (nightStatus && game?.phase==='night') {
    const message=hostNightStatus();
    if (nightStatus.textContent!==message) nightStatus.textContent=message;
    nightStatus.classList.toggle('wait',!canAnnounceMorning());
  }
  for(const button of document.querySelectorAll('[data-timeout-action]')) {
    const action=button.dataset.timeoutAction;
    if (action==='resolveNight') button.disabled=!canAnnounceMorning();
    else button.disabled=!(game?.voteCount>=eligibleVoteCount()||phaseTimeExpired());
  }
  updateRecruitmentClock();
  updateDiscussionClocks();
  updateHostProgress();
  const el = $('#phaseTimer');
  if (!el) return;
  const discussionDay = game?.phase === 'day' || (game?.phase === 'paused' && game.enabledRoles?.paused_phase === 'day');
  if (discussionDay && discussion.status !== 'off') {
    el.textContent = discussion.status === 'waiting' ? '—' : formatDiscussionTime(discussion.remainingMs || 0);
    el.classList.toggle('urgent', discussion.status === 'active' && discussion.remainingMs <= 10000);
    return;
  }
  const left=Number.isFinite(phaseLeft)?Math.ceil(phaseLeft/1000):null;
  el.textContent=left===null?'—':left;
  el.classList.toggle('urgent', left !== null && left <= 10);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updatePhaseTimer()});
window.addEventListener('pageshow',updatePhaseTimer);
function toggleSound(){soundEnabled=!soundEnabled;localStorage.setItem('mafia-sound',soundEnabled?'on':'off');schedulePreferenceSave();renderHost()}
function cycleTimer(seconds){phaseDuration=[30,60,90].includes(seconds)?seconds:phaseDuration===30?60:phaseDuration===60?90:30;localStorage.setItem('mafia-phase-seconds',String(phaseDuration));phaseStartedAt=Date.now();enabledRoles.phase_seconds=phaseDuration;schedulePreferenceSave();renderHost()}
function copyText(value){if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(value);const area=document.createElement('textarea');area.value=value;document.body.append(area);area.select();document.execCommand('copy');area.remove();return Promise.resolve()}
async function shareRoom(){const url=`${location.origin}/game.html?room=${game.code}`;try{if(navigator.share)await navigator.share({title:'لعبة مافيا',text:`ادخل غرفة ${game.code}`,url});else{await copyText(url);alert('تم نسخ رابط الغرفة ✅')}}catch{}}
async function shareResult(){const text=`${winnerTitle().replace(/<[^>]*>/g,'')} — غرفة ${game.code}`;try{if(navigator.share)await navigator.share({title:'نتيجة لعبة مافيا',text,url:location.origin});else{await copyText(text);alert('تم نسخ النتيجة ✅')}}catch{}}
