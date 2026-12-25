const API = 'https://unsxzbrpqvppecjnirqx.supabase.co/functions/v1/mafia-room?forceFunctionRegion=ap-southeast-1';
const $ = (selector) => document.querySelector(selector);
let game = null;
let hostToken = '';
let hostAccessToken = localStorage.getItem('mafia-host-access-token') || '';
let playerToken = '';
let playerId = '';
let mafiaCount = 3;
let detectiveCount = 1;
let detectiveQuestions = 3;
const detectiveQuestionCount = (value) => Number.isFinite(Number(value)) && value != null ? Math.max(1, Math.min(5, Math.round(Number(value)))) : 3;
let enabledRoles = { doctor: true, detective: true, lawyer: true, jailer: true, vigilante: false, witch: false, serial_killer: false, jester: false, cupid: false, escort: false, framed_citizen: false, tracker: false, survivor: false, judge: false, switcher: false, godfather_innocent: true, mafia_kill_start_round: 2, mafia_kill_mode: 'always', mafia_kill_enabled: true, mafia_no_repeat: false, doctor_no_repeat: true, reveal_dead_roles: false, allow_no_vote: true, public_voting: false, full_trial: true, kids_mode: false };
let spectatorToken = '';
Object.assign(enabledRoles, { duelist: true, discussion_mode: 'turns', discussion_seconds: 180, speaker_seconds: 30 });
let spectatorId = '';
let spectatorMode = false;
let delegatedHostMode = false;
let profileToken = localStorage.getItem('mafia-profile-token') || crypto.randomUUID();
localStorage.setItem('mafia-profile-token', profileToken);
let pollTimer;
let pollingEpoch = 0;
let busyCount = 0;
let apiWarmed = false;
let setupStep = 1;
let lobbyPane = 'setup';
let lobbyPlayerPage = 0;
let phaseStartedAt = Date.now();
let phaseDuration = Number(localStorage.getItem('mafia-phase-seconds')) || 60;
let soundEnabled = localStorage.getItem('mafia-sound') !== 'off';
let localHistory = [];
let preferenceSaveTimer;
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
function warmApi() {
  if (apiWarmed) return;
  apiWarmed = true;
  // The first real request establishes the connection. An extra OPTIONS probe
  // duplicates browser-managed preflight and can keep startup network-idle open.
}
function setBusy(active, message = 'جاري التحميل… / Loading…') {
  busyCount = Math.max(0, busyCount + (active ? 1 : -1));
  let overlay = document.getElementById('busyOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'busyOverlay';
    overlay.className = 'busy-overlay';
    overlay.innerHTML = '<div class="busy-box" role="status" aria-live="polite"><span class="spinner" aria-hidden="true"></span><strong></strong><small>لا تغلق الصفحة / Keep this page open</small></div>';
    document.body.appendChild(overlay);
  }
  overlay.querySelector('strong').textContent = message;
  overlay.classList.toggle('show', busyCount > 0);
}

async function withBusy(message, task) {
  setBusy(true, message);
  try { return await task(); }
  finally { setBusy(false); }
}
const roleNames = {
  mafia_boss: '👑 العرّاب (زعيم المافيا) / Godfather',
  mafia: '🔪 فرد المافيا / Mafioso',
  doctor: '🩺 الطبيب / Doctor',
  detective: '🕵️ المحقق / Detective',
  jailer: '🔐 السجّان / Jailer',
  lawyer: '⚖️ المحامي / Lawyer',
  vigilante: '🎯 القناص / Vigilante',
  witch: '🧪 الساحرة / Witch',
  serial_killer: '🩸 القاتل المتسلسل / Serial Killer',
  jester: '🃏 المهرج / Jester',
  revealer: '📡 الكاشف / Revealer',
  cupid: '💘 كيوبيد / Cupid',
  escort: '🚫 المعطّل / Escort',
  citizen: '🏘️ المواطن / Citizen',
  framed_citizen: '🕶️ المواطن المشبوه / Framed Citizen',
  tracker: '🦉 المتعقّب / Tracker',
  survivor: '🛡️ الناجي / Survivor',
  judge: '⚖️ القاضي / Judge',
  switcher: '🔄 المبدّل / Switcher',
};
const roleDescriptions = {
  mafia_boss: ['فريق المافيا', 'اختر هدف الاغتيال أو تخطَّ الليلة. قرارك هو النهائي.'],
  mafia: ['فريق المافيا', 'صوّت على هدف الاغتيال أو تخطَّ الليلة.'],
  doctor: ['فريق القرية', 'تحمي لاعبًا كل ليلة من الليلة الثانية حتى نهاية القيم، بدون حد للاستخدامات. تقدر تحمي نفسك، وتكرار حماية نفس اللاعب يعتمد على إعدادات الغرفة. / Protect one player each night from night two. Consecutive protection depends on room settings.'],
  detective: ['فريق القرية', 'افحص لاعبًا واحدًا كل جولة، بعدد جولات يحدده المضيف، واعرف سرًا إن كان مافيا أو بريئًا. / Investigate one player per round for the number of rounds set by the host. Results are private.'],
  jailer: ['فريق القرية', 'اختر سجينًا نهارًا، ثم قرر ليلًا إطلاقه أو إعدامه. لديك 3 إعدامات.'],
  lawyer: ['فريق القرية', 'احمِ أي لاعب من نتيجة التصويت في كل جولة.'],
  vigilante: ['فريق القرية', 'عند خروجك بالتصويت أو اغتيال المافيا، لك طلقة أخيرة على لاعب حي، ثم تتابع فقط. / If voted out or killed by Mafia, take one final shot at a living player, then spectate.'],
  witch: ['فريق القرية', 'لديك جرعة حياة وجرعة سم، وكل جرعة تُستخدم مرة واحدة.'],
  serial_killer: ['دور مستقل', 'اقتل لاعبًا كل ليلة؛ تفوز بعد زوال المافيا عندما تساوي بقية الأحياء أو تتفوق عليهم عددًا.'],
  jester: ['دور مستقل', 'تفوز وحدك إذا صوّت اللاعبون على استبعادك.'],
  revealer: ['فريق القرية', 'تكشف عدد المافيا الأحياء مرة واحدة بالقيم بدون أسماء. اختر الليلة من الليلة الثانية، وتظهر النتيجة بالصباح. / Reveal the surviving Mafia count once per game without names. Choose a night from night two; the result arrives in the morning.'],
  cupid: ['فريق القرية', 'في الليلة الثانية اربط لاعبين؛ موت أحدهما يميت الآخر.'],
  escort: ['فريق القرية', 'عطّل قدرة لاعب واحد خلال هذه الليلة.'],
  citizen: ['فريق القرية', 'راقب وصوّت لكشف المافيا.'],
  framed_citizen: ['فريق القرية', 'أنت من الشعب، لكن نتيجة فحص المحقق عليك تظهر «مافيا».'],
  tracker: ['فريق القرية', 'راقب لاعبًا حيًا كل ليلة، واعرف صباحًا هل اختار قدرة ليلية هجومية.'],
  survivor: ['دور مستقل', 'لا تنضم لأي فريق. إذا فازت المافيا أو القرية وأنت حي، تشاركهم الفوز.'],
  judge: ['فريق القرية', 'مرة واحدة في المباراة، احسم تعادل التصويت إذا كان صوتك على أحد المتعادلين.'],
  switcher: ['فريق القرية', 'من 5 لاعبين فأكثر، بدّل بطاقتك مرة واحدة مع لاعب حي أثناء كشف الأدوار وقبل بدء الليل. تتغير بطاقتك وبطاقة اللاعب الذي اخترته، ثم يؤكد كل منكما دوره الجديد.'],
};
const detailedRoleRules = {
 mafia_boss: ['فريق المافيا','تقود اختيار هدف الاغتيال وتتعاون سرًا مع أعضاء فريقك.','اختر لاعبًا حيًا من خارج المافيا أو تخطَّ الاغتيال. اختيار الزعيم القادر على العمل يتقدم على اختيارات بقية المافيا.','الليلة الأولى للمحقق فقط؛ بدء الاغتيال وتوفره لاحقًا يتبعان إعدادات الغرفة. ظهورك بريئًا للمحقق يعتمد على تفعيل تمويه العرّاب.'],
 mafia: ['فريق المافيا','تعاون مع فريقك سرًا، وناقش نهارًا لإبعاد الشك عنكم.','اختر هدفًا حيًا من خارج المافيا أو تخطَّ. يُعتمد اختيار الزعيم المتاح؛ وفي غيابه تُستخدم اختيارات الأعضاء لتحديد الهدف.','لا تستطيع استهداف عضو من المافيا. الاغتيال غير متاح في الليلة الأولى، ويتبع بعد ذلك إعدادات الغرفة.'],
 doctor: ['فريق القرية','تحمي لاعبًا من هجمات الليل، وقد تنقذ نفسك أو أحد أفراد القرية.','ابتداءً من الليلة الثانية اختر لاعبًا حيًا كل ليلة. الاستخدامات غير محدودة، ويمكنك اختيار نفسك.','تكرار حماية نفس اللاعب ليلتين متتاليتين يتبع إعدادات الغرفة. الحماية تمنع هجمات المافيا والقاتل والسم، لكنها لا تمنع إعدام السجّان أو الموت بسبب الربط.'],
 detective: ['فريق القرية','تجمع نتائج سرية تساعدك على كشف المافيا أثناء النقاش.','اختر لاعبًا حيًا غير نفسك لفحصه مرة واحدة في الجولة. تبدأ الفحوص من الليلة الأولى، ولعدد الجولات الذي يحدده المضيف. تظهر النتائج بعد حسم الليل.','الفحوص الفائتة لا تتراكم. «بريء» تعني أن الفحص لم يكشف مافيا؛ لا تضمن أن اللاعب من القرية، وقد يظهر العرّاب بريئًا عند تفعيل التمويه.'],
 jailer: ['فريق القرية','تحتجز مشتبهًا به وتقرر إن كان يستحق الإعدام.','اختر نهارًا لاعبًا حيًا غير نفسك ليسجن في الليل التالي. تواصل معه في قناة السجن، ثم اختر العفو أو الإعدام.','لديك 3 إعدامات طوال المباراة. السجين لا ينفذ قدرته الليلية ويحتمي من الهجمات المعتادة؛ إعدامك يتجاوز تلك الحماية.'],
 lawyer: ['فريق القرية','تمنع إقصاء لاعب تختاره بنتيجة تصويت الجولة.','اختر أثناء النهار لاعبًا حيًا لحمايته، ويمكنك اختيار نفسك. تُلغى نتيجة الإقصاء إذا وقعت على اللاعب المحمي.','الحماية خاصة بالتصويت، ولا تحمي من هجمات الليل. اختر من جديد في الجولة التالية؛ الحماية لا تكشف لك دور اللاعب.'],
 vigilante: ['فريق القرية','تملك فرصة أخيرة للتأثير في المباراة عند إقصائك.','إذا أُقصيت بالتصويت أو باغتيال المافيا، تظهر لك طلقة أخيرة لاختيار لاعب حي. ينتظر حسم الفوز انتهاء هذه الفرصة.','لديك طلقة واحدة وليست قدرة ليلية عادية. بعد حسمها تتابع كمشاهد؛ وقد ينهي المضيف فرصة الطلقة بالتخطي.'],
 witch: ['فريق القرية','توازن بين إنقاذ لاعب واستهداف لاعب بجرعة السم.','من الليلة الثانية اختر جرعة حياة لحماية لاعب حي أو جرعة سم لاستهدافه. كل جرعة تُستهلك مرة واحدة عند تنفيذها، وتختار جرعة واحدة في الليلة.','يمكن استخدام الحياة على نفسك، ولا يمكن تسميم نفسك. الحماية قد تنقذ هدف السم. الساحرة محسوبة مع القرية في قواعد هذه النسخة.'],
 serial_killer: ['دور مستقل','تسعى لإخراج منافسيك والفوز بعيدًا عن فريقي القرية والمافيا.','من الليلة الثانية اختر لاعبًا حيًا غير نفسك لاستهدافه كل ليلة. هجومك مستقل عن اختيار المافيا.','الحماية قد تمنع هجومك، والسجن أو التعطيل قد يمنع تنفيذ قدرتك. نتيجة فحصك لدى المحقق تظهر «بريء»، لأنها تفحص انتماء المافيا.'],
 jester: ['دور مستقل','حاول إقناع اللاعبين بإقصائك عن طريق التصويت.','شارك في النقاش والتصويت مثل الآخرين، لكن هدفك أن تكون أنت اللاعب الذي ينتهي التصويت بإقصائه.','لا توجد قدرة ليلية. الموت باغتيال أو قدرة أخرى لا يحقق فوزك؛ يجب تنفيذ إقصائك بالتصويت فعلًا، دون أن تمنعه حماية المحامي.'],
 revealer: ['فريق القرية','تحصل على عدد المافيا الأحياء لتقدير الخطر دون معرفة أسمائهم.','من الليلة الثانية اختر ليلة لاستخدام الكشف، أو تخطَّ لتحتفظ به. تُعرض النتيجة الخاصة بك صباحًا بعد حسم الليل.','الكشف مرة واحدة خلال المباراة. النتيجة تخص الجولة التي استُخدمت فيها ولا تتجدد كل صباح، ولا تكشف أسماء المافيا أو هوياتهم.'],
 cupid: ['فريق القرية','تربط مصير لاعبين معًا، فيصبح موت أحدهما خطرًا على الآخر.','في الليلة الثانية فقط اختر لاعبين مختلفين وأحياء، ولا يمكنك اختيار نفسك. يجب اكتمال الاختيارين لتنفيذ الربط.','إذا مات أحد المرتبطين يموت الآخر تبعًا له. الربط لا يغيّر الأدوار أو يمنح فوزًا مستقلًا، وقد يضر القرية إذا أُسيء اختياره.'],
 escort: ['فريق القرية','تعطّل قدرة لاعب مشتبه به خلال الليل.','ابتداءً من الليلة الثانية اختر لاعبًا حيًا غير نفسك. يمنع التعطيل تنفيذ قدرته الليلية في تلك الليلة.','التعطيل لا يكشف دور الهدف ولا يقصيه. اختيار لاعب من القرية قد يمنع حمايته أو فحصه، لذلك استند إلى النقاش والنتائج المتاحة.'],
 citizen: ['فريق القرية','تعتمد على النقاش والملاحظة والتصويت لاكتشاف أصحاب الأدوار المعادية.','راقب الأقوال والنتائج، وقارن الادعاءات، ثم رشّح وصوّت وفق الأدلة. لا تحتاج إلى اختيار قدرة أثناء الليل.','لا توجد لك قدرة كشف أو حماية سرية. لا تعتبر الاتهام دليلًا قاطعًا، ولا تفترض أن نتيجة «بريء» تكشف الدور الكامل.'],
 framed_citizen: ['فريق القرية','أنت من فريق القرية، لكن فحص المحقق عليك يظهر نتيجة «مافيا».','لا تملك قدرة ليلية خاصة. شارك في النقاش والتصويت مثل بقية المواطنين.','نتيجة المحقق المضللة لا تغيّر فريقك: لا تعرف أعضاء المافيا، ولا تنضم إليهم، وتفوز مع القرية.'],
 switcher: ['فريق القرية','تغيّر توزيع الأدوار قبل بدء اللعب من غير كشف أسماء فريق المافيا.','أثناء كشف الأدوار، مرة واحدة، اختر لاعبًا حيًا غير نفسك لتبديل البطاقتين. يتأكد كل منكما من بطاقته الجديدة قبل بدء الليل.','بعد التبديل تظهر أسماء فريق المافيا الجديد لأعضائه عند بدء الليل. من غادر المافيا لا تصله أسماء الفريق، ولا يمكن استخدام التبديل بعد بدء القيم. إذا لم تبدّل، فتأكيد بطاقتك يثبت دورك الحالي ويستهلك القدرة. الدور الذي تأخذه يغيّر فريقك.'],
 tracker: ['فريق القرية','تتبع لاعبًا مشتبهًا به لمعرفة إن استخدم قدرة هجومية ليلية.','من الليلة الثانية اختر لاعبًا حيًا غير نفسك؛ تظهر لك النتيجة سرًا صباحًا.','تعرف فقط نعم أو لا. لا يكشف دور اللاعب أو هدفه. التعطيل والسجن يمنعان الهجوم؛ والحماية لا تمنع رصد الهجوم. في المافيا يُحسب صاحب الاختيار النهائي وحده.'],
 survivor: ['دور مستقل','حافظ على حياتك حتى نهاية القيم.','لا تملك قدرة ليلية؛ اعتمد على النقاش والتصويت بحذر.','إذا فازت المافيا أو القرية وأنت حي، تشارك الفريق الفائز الانتصار. إذا فاز القاتل المتسلسل أو المهرج فلا تفوز معهم.'],
 judge: ['فريق القرية','احتفظ بقدرتك لحسم تعادل التصويت العادي.','مرة واحدة في المباراة، إذا تعادل التصويت على لاعبين أو أكثر وكان صوتك لأحدهم، يُقصى هدفك.','لا تعمل في الترشيح أو المحاكمة، ولا عند تعادل الامتناع. حماية المحامي تنقذ الهدف لكنها تستهلك قدرتك.']
};
// Timing and one action on the card. The complete room rules stay in the guide.
function roleBrief(role, personal){
 const me=personal?game?.me:null;
 const settings=personal?game?.enabledRoles:null;
 const start=settings?.mafia_kill_start_round;
 const night=start>1?'من الليلة '+start:'عند فتح الاغتيال';
 const brief={
  mafia_boss:[night,'اختر هدف الفريق. قرارك له الأولوية.'],
  mafia:[night,'رشّح هدفًا من خارج فريقك. الأولوية للزعيم.'],
  doctor:['من الليلة الثانية','احمِ لاعبًا من الهجوم. تقدر تحمي نفسك.'],
  detective:['من الليلة الأولى','افحص لاعبًا كل ليلة متاحة. النتيجة صباحًا.'],
  jailer:['نهارًا ثم ليلًا','اختر سجينًا بالنهار. بالليل اعفُ عنه أو أعدمه.'],
  lawyer:['قبل التصويت','احمِ لاعبًا من الإقصاء بالتصويت، حتى لو كان أنت.'],
  vigilante:['عند الإقصاء','لك طلقة أخيرة إذا خرجت بالتصويت أو باغتيال المافيا.'],
  witch:['من الليلة الثانية','أنقذ لاعبًا أو سمّمه. لكل جرعة استخدام واحد.'],
  serial_killer:['من الليلة الثانية','هاجم لاعبًا كل ليلة بشكل مستقل.'],
  jester:['أثناء النقاش','خلّهم يصوّتون لإخراجك. الاغتيال ما يفيدك.'],
  revealer:['مرة من الليلة الثانية','اكشف عدد المافيا الأحياء. يصلك العدد صباحًا.'],
  cupid:[me?.inheritedRole?'بعد تفعيل البطاقة':'الليلة الثانية فقط','اربط لاعبين غيرك. إذا خرج أحدهما يخرج الثاني.'],
  escort:['من الليلة الثانية','عطّل قدرة لاعب واحد لهذه الليلة.'],
  citizen:['نهارًا','راقب التناقضات وصوّت للمشتبه فيه.'],
  framed_citizen:['نهارًا','أنت من القرية لكن فحصك يظهر «مافيا».'],
  switcher:[me?.switcherUsed?'انتهى التبديل':'قبل أول ليلة',me?.switcherUsed?'بطاقتك ثابتة. شارك بالنقاش والتصويت.':'بدّل بطاقتك مرة مع لاعب آخر أو احتفظ بها.'],
  tracker:['من الليلة الثانية','تتبّع لاعبًا. تعرف صباحًا إذا نفّذ هجومًا.'],
  survivor:['طوال المباراة','حافظ على حياتك حتى النهاية.'],
  judge:[me?.judgeUsed?'استُخدمت قدرتك':'مرة في التصويت العادي',me?.judgeUsed?'صوتك عادي لباقي المباراة.':'صوتك يحسم التعادل إذا اخترت أحد المتعادلين.']
 };
 const [timing,action]=brief[role]||['',''];
 const win=({serial_killer:'أخرج المافيا وعادل بقية الأحياء أو تفوّق عليهم.',jester:'يُقصيك اللاعبون بالتصويت.',survivor:'ابقَ حيًا عند فوز القرية أو المافيا.',switcher:'تفوز مع فريق بطاقتك النهائية.'})[role]||
  (mafiaRoleClient(role)?'أخرجوا القاتل المتسلسل وبلغوا نصف الأحياء على الأقل.':'أخرجوا كل المافيا والقتلة المتسلسلين.');
 return {timing,action,win};
}
function detailedRoleProperties(role, personal=false) {
 const rule=detailedRoleRules[role];
 if(!rule)return '';
 const title=role==='mafia_boss'?'زعيم المافيا':roleLabel(role).split(' / ')[0];
 const win=role==='switcher'?'تفوز مع القرية إذا بقيت ضمن فريقها عند نهاية المباراة.':role==='survivor'?'تشارك المافيا أو القرية الفوز إذا كنت حيًا عند حسم المباراة.':mafiaRoleClient(role)?'يفوز فريق المافيا عندما لا يبقى قاتل متسلسل، ويصبح عدد المافيا مساويًا لبقية الأحياء أو أكبر منهم.':role==='serial_killer'?'تفوز عند عدم بقاء أي مافيا، ووصول عدد القتلة المتسلسلين إلى عدد بقية الأحياء أو تجاوزه.':role==='jester'?'تفوز وحدك بمجرد إقصائك فعليًا بنتيجة التصويت.':'تفوز القرية بعد خروج جميع أفراد المافيا والقتلة المتسلسلين.';
 const sections=[['مهمتك',rule[1]],['استخدام القدرة',rule[2]],['القيود المهمة',rule[3]],['شرط الفوز',win]];
 if(personal&&role==='mafia_boss')sections.push(['إعداد غرفتك',game.enabledRoles?.godfather_innocent?'تمويه العرّاب مفعّل: تظهر بريئًا في فحص المحقق.':'تمويه العرّاب غير مفعّل: يكشفك فحص المحقق كعضو مافيا.']);
 if(personal&&mafiaRoleClient(role))sections.push(['تكرار الاغتيال',game.enabledRoles?.mafia_no_repeat?'ممنوع اختيار هدف الاغتيال نفسه في ليلتين متتاليتين.':'تستطيع المافيا تكرار هدف الاغتيال في ليلتين متتاليتين.']);
 if(personal&&role==='doctor')sections.push(['تكرار الحماية',game.enabledRoles?.doctor_no_repeat?'ممنوع حماية نفس اللاعب في ليلتين متتاليتين.':'تستطيع حماية نفس اللاعب في ليلتين متتاليتين.']);
 if(personal&&role==='detective')sections.push(['إعداد غرفتك',`عدد جولات الفحص المحدد: ${detectiveQuestionCount(game.detectiveQuestions ?? game.detective_questions)}. فحص واحد في كل جولة مؤهلة.`]);
 if(personal&&role==='detective'&&game.enabledRoles?.framed_citizen)sections.push(['تنبيه', 'المواطن المشبوه موجود في التشكيلة؛ نتيجة «مافيا» ليست دليلًا قاطعًا.']);
 if(personal&&role==='judge')sections.push(['حالة قدرتك',game.me?.judgeUsed?'استُخدمت قدرتك على حسم التعادل.':'قدرة حسم التعادل متاحة مرة واحدة.']);
 if(personal&&role==='cupid'&&game.me?.inheritedRole)sections.push(['البطاقة المنتقلة','إذا لم يُستخدم ربط البطاقة، تقدر تختار لاعبين مرة واحدة من الليلة التالية بعد تأكيد دورك.']);
 return `${personal?`<header class="private-role-heading"><small>خصائص دورك</small><h2>${escapeHtml(title)}</h2></header>`:''}<div class="role-rule-sections">${sections.map(([heading,text])=>`<section class="role-rule-item"><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(text)}</p></section>`).join('')}</div>`;
}
function roleLabel(role){
  if(role==='duelist')return discussionText('المبارز · قدرة إضافية','Duelist · Bonus ability');
  if(!game?.enabledRoles?.kids_mode)return roleNames[role]||role;
  return ({mafia_boss:'🕵️ قائد الفريق الغامض',mafia:'🕵️ الفريق الغامض',doctor:'🛡️ الحارس',detective:'🔎 المحقق',citizen:'🙂 الأصدقاء',framed_citizen:'🙂 المواطن المشبوه'})[role]||roleNames[role]||role;
}
const eventText = {
  game_started: 'بدأ القيم / Game started',
  mafia_locked: '🔒 تعطّل اغتيال المافيا لأن أحد أفرادها كان مسجونًا.',
  mafia_skipped: '🌙 قررت المافيا تخطي الاغتيال هذه الليلة.',
  mafia_disabled: '🌙 قرر المضيف أن تكون هذه الليلة بدون اغتيال مافيا.',
  mafia_delayed: '🌙 الليلة الأولى بدون اغتيال. يبدأ اغتيال المافيا من الليلة الثانية.',
  doctor_saved: '🩺 أنقذ الطبيب لاعبًا.',
  jail_saved: '🔐 نجا لاعب داخل السجن.',
  recruitment_attempted: '🤝 الليلة تمت محاولة تجنيد.',
  mafia_kill: '🔪 نفذت المافيا اغتيالها.',
  jailer_executed: '⚖️ نفّذ السجّان حكم الإعدام.',
  lawyer_saved: '⚖️ أنقذ المحامي اللاعب من نتيجة التصويت.',
  vote_eliminated: '🗳️ تم استبعاد اللاعب صاحب أعلى تصويت.',
  vote_tie: '🤝 تعادل التصويت ولم يُستبعد أحد.',
  get duel_tie() { return discussionText('⚔️ تعادلت المبارزة. رجعنا للنقاش والتصويت العادي.','⚔️ Duel tied. Regular discussion and voting resume.'); },
  judge_tiebreak: '⚖️ حُسم التعادل وأُقصي أحد المتعادلين.',
  judge_tiebreak_saved: '⚖️ حُسم التعادل، لكن حماية أوقفت الاستبعاد.',
  serial_kill: '🩸 نفّذ القاتل المتسلسل جريمته.',
  vigilante_kill: '🎯 أطلق القناص طلقته الأخيرة. / The sniper took their final shot.',
  vigilante_skipped: '🎯 تم تخطي طلقة القناص. / The final shot was skipped.',
  witch_poison: '☠️ استخدمت الساحرة جرعة السم.',
  witch_saved: '🧪 أنقذت الساحرة لاعباً بجرعة الحياة.',
  escort_blocked: '🚫 عطّل المعطّل قدرة لاعب هذه الليلة.',
  lovers_died: '💔 مات الحبيبان معاً.',
  jester_won: '🃏 نجح المهرج في خداع الجميع.',
  player_accused: '⚖️ تم اختيار متهم للمحاكمة.',
  nomination_tie: '🤝 لم يتفق اللاعبون على متهم.',
  trial_guilty: '🔨 صدر الحكم بالإدانة.',
  trial_innocent: '🕊️ صدر الحكم بالبراءة.',
  host_ended: '⛔ أنهى المضيف المباراة.',
  host_expelled: '⛔ استبعد المضيف لاعبًا. / The host expelled a player.',
  detective_only_night: '🔎 الليلة الأولى للمحقق فقط؛ لا اغتيال ولا قدرات أخرى. / First night: detective only. No kills or other role actions.',
};

const pendingReads=new Map();
let clockSamples=[];
function sampleServerTime(server,started,now){
  const delay=now-started;
  if(!Number.isFinite(server)||delay<0||delay>5000)return;
  // Estimate the clock at the request midpoint. Favour recent low-latency reads.
  const offset=server-started-delay/2;
  if(clockSamples.length && Math.abs(offset-discussionClockOffset)>10000)clockSamples=[];
  clockSamples=clockSamples.filter(s=>now-s.at<45000).slice(-7);
  clockSamples.push({at:now,offset,delay});
  const best=clockSamples.slice().sort((a,b)=>a.delay-b.delay).slice(0,3).sort((a,b)=>a.offset-b.offset);
  discussionClockOffset=best[Math.floor(best.length/2)].offset;
}
function requestError(code,status=0) {const error=new Error(code);error.code=code;error.status=status;return error;}
async function api(payload,locked=false) {
  const reading=['state','spectatorState','adminState','messages','moderationLog','listSnapshots','systemStatus'];
  if(payload.code && game?.code===payload.code && !reading.includes(payload.action) && globalThis.deviceLink?.muted())
    throw requestError('RECONNECTING');
  const reconnecting=document.getElementById('reconnect')?.classList.contains('show');
  if(payload.code && game?.code===payload.code && !reading.includes(payload.action) && (navigator.onLine===false || reconnecting)) {
    const error=new Error('انتظر استعادة الاتصال قبل إرسال اختيارك / Wait for reconnection');error.code='RECONNECTING';throw error;
  }
  if (payload.code && game?.code === payload.code && payload.lifecycleVersion === undefined) {
    payload = {...payload,lifecycleVersion:game.lifecycleVersion};
  }
  if(!locked&&navigator.locks?.request&&payload.code&&game?.code===payload.code&&!reading.includes(payload.action)){
    const seat=game.me?.id||'host';
    return navigator.locks.request('mafia-write/'+payload.code+'/'+seat+'/'+payload.action,{ifAvailable:true},lock=>{
      if(!lock||game?.code!==payload.code||(game.me?.id||'host')!==seat)throw requestError('RECONNECTING');
      return api(payload,true);
    });
  }
  const key=reading.includes(payload.action)?JSON.stringify(payload):null;
  if(key&&pendingReads.has(key))return structuredClone(await pendingReads.get(key));
  const task=(async()=>{
  const started=Date.now();
  let response;
  try {response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });}catch(error){globalThis.liveTools?.error('network');throw requestError(error.name==='TimeoutError'?'REQUEST_TIMEOUT':'NETWORK_ERROR');}
  let data;
  try {data=await response.json();}catch{throw requestError('INVALID_RESPONSE',response.status);}
  if (Number.isFinite(data.serverTime)) {
    if(response.ok&&(!payload.code||!game||game.code===payload.code))sampleServerTime(data.serverTime,started,Date.now());
    delete data.serverTime;
  }
  if (!response.ok) {
    throw requestError(data.error || 'REQUEST_FAILED',response.status);
  }
  if(!reading.includes(payload.action))globalThis.deviceLink?.changed();
  if(['state','spectatorState'].includes(payload.action) && game?.code===payload.code)
    {const rtt=Date.now()-started;globalThis.deviceTools?.latency(rtt);globalThis.liveTools?.latency(rtt);}
  return data;
  })();
  if(key)pendingReads.set(key,task);
  try{return await task;}finally{if(key)pendingReads.delete(key);}
}
function setRoomTag(text = game?.code ? `غرفة ${game.code} / Room ${game.code}` : 'جاهز / Ready') {
  $('#roomTag').textContent = text;
}
function sessionKey(code) { return `mafia-session-${code}`; }
function readSessionRecord(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}
function savedSeat(key) {
  const seat=readSessionRecord(key);
  return typeof seat?.playerId==='string' && seat.playerId.trim() &&
    typeof seat.playerToken==='string' && seat.playerToken.trim() ? seat : null;
}
function saveSession(host) {
  const session = { code: game.code, host, hostToken, playerToken, playerId, profileToken };
  localStorage.setItem('mafia-session', JSON.stringify(session));
  localStorage.setItem(sessionKey(game.code), JSON.stringify(session));
}
function clearSession() {
  localStorage.removeItem('mafia-session');
}
function discardSavedSession(session){
  if(!session?.code)return;
  for(const key of [sessionKey(session.code),'mafia-session']){
    const saved=readSessionRecord(key);
    const identity=['code','playerId','playerToken','hostToken','spectatorId','spectatorToken'];
    if(saved && identity.every(field=>(saved[field]||'')===(session[field]||'')))localStorage.removeItem(key);
  }
}
function nameOf(id) { return game?.players.find((player) => player.id === id)?.name || 'لاعب'; }
function alivePlayers() { return game.players.filter((player) => player.alive); }
function choiceButtons(players, action, options = {}) {
  const picks=players.map((player) => `<button class="pick" aria-label="${seatNumber(player.id)} ${escapeHtml(player.name)}${player.id===playerId?discussionText(' (أنت)',' (You)'):''}" data-seat="${seatNumber(player.id)}" data-target="${escapeHtml(player.id)}" aria-pressed="${options.selected===player.id}" onclick="${action}(${jsArg(player.id)})">${options.icon || '👤'} ${escapeHtml(player.name)}${player.id === playerId ? ' (أنت / You)' : ''}</button>`).join('');
  return action==='castVote'||!picks?picks:`<div class="seat-grid">${picks}</div>`;
}
// The server returns the full room in join order, including eliminated seats.
function seatNumber(id) {
  const roster=typeof game==='undefined'?null:game?.players;
  const index=roster?.findIndex(p=>p.id===id)??-1;
  return index<0?'':String(index+1);
}
function jsArg(value) { return escapeHtml(JSON.stringify(String(value))); }
function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}
function normalizeEnabledRoles(value = {}) {
  const legacyRound = value.mafia_kill_mode === 'disabled' || value.mafia_kill_enabled === false ? 0 : value.mafia_kill_mode === 'after_first' ? 2 : 1;
  let killStartRound = Number.isFinite(+value.mafia_kill_start_round) ? Math.max(0, Math.min(10, Math.round(+value.mafia_kill_start_round))) : legacyRound;
  if (killStartRound === 1) killStartRound = 2;
  return {
    doctor: value.doctor !== false,
    detective: value.detective !== false,
    lawyer: value.lawyer !== false,
    jailer: value.jailer !== false,
    vigilante: value.vigilante === true,
    witch: value.witch === true,
    serial_killer: value.serial_killer === true,
    jester: value.jester === true,
    cupid: value.cupid === true,
    revealer: value.revealer === true,
    escort: value.escort === true,
    framed_citizen: value.framed_citizen === true,
    tracker: value.tracker === true,
    survivor: value.survivor === true,
    judge: value.judge === true,
    switcher: value.switcher === true,
    duelist: value.duelist !== false && value.kids_mode !== true,
    godfather_innocent: value.godfather_innocent !== false,
    mafia_kill_start_round: killStartRound,
    mafia_kill_mode: killStartRound === 0 ? 'disabled' : killStartRound === 1 ? 'always' : killStartRound === 2 ? 'after_first' : 'scheduled',
    mafia_kill_enabled: killStartRound > 0,
    mafia_no_repeat: value.mafia_no_repeat === true,
    mafia_recruitment: value.mafia_recruitment === true && value.kids_mode !== true,
    mafia_recruit_all_roles: value.mafia_recruitment === true && value.mafia_recruit_all_roles === true && value.kids_mode !== true,
    doctor_no_repeat: value.doctor_no_repeat !== false,
    reveal_dead_roles: value.reveal_dead_roles === true,
    allow_no_vote: value.allow_no_vote !== false,
    public_voting: value.public_voting === true,
    automatic_game: value.automatic_game === true,
    action_deadline: value.action_deadline !== false,
    full_trial: value.full_trial !== false,
    kids_mode: value.kids_mode === true,
    phase_seconds: [30,60,90].includes(+value.phase_seconds) ? +value.phase_seconds : 60,
    discussion_mode: ['off', 'group', 'turns'].includes(value.discussion_mode) ? value.discussion_mode : 'turns',
    discussion_seconds: [30, 60, 120, 180, 300, 600, 900, 1800, 3600].includes(+value.discussion_seconds) ? +value.discussion_seconds : 180,
    speaker_seconds: [15, 30, 45, 60, 90, 120].includes(+value.speaker_seconds) ? +value.speaker_seconds : 30,
    paused_phase: value.paused_phase || null,
  };
}

function currentPreferences() {
  return { mafiaCount, detectiveCount, detectiveQuestions, enabledRoles: normalizeEnabledRoles(enabledRoles), phaseDuration, soundEnabled };
}
function applyHostPreferences(value = {}) {
  mafiaCount = Math.max(1, Math.min(8, Math.round(Number(value.mafiaCount) || mafiaCount)));
  detectiveCount = Math.max(0, Math.min(8, Math.round(Number.isFinite(+value.detectiveCount) ? +value.detectiveCount : detectiveCount)));
  detectiveQuestions = detectiveQuestionCount(value.detectiveQuestions);
  enabledRoles = normalizeEnabledRoles(value.enabledRoles || enabledRoles);
  phaseDuration = [30, 60, 90].includes(+value.phaseDuration) ? +value.phaseDuration : phaseDuration;
  soundEnabled = value.soundEnabled !== false;
  localStorage.setItem('mafia-phase-seconds', String(phaseDuration));
  localStorage.setItem('mafia-sound', soundEnabled ? 'on' : 'off');
  localStorage.setItem('mafia-host-preferences', JSON.stringify(currentPreferences()));
}
let preferenceSaveQueue=Promise.resolve();
let preferenceRevision=0;
function restorePendingPreferences() {
  try {
    const pending=JSON.parse(localStorage.getItem('mafia-host-preferences-pending')||'null');
    if(pending?.settings) { applyHostPreferences(pending.settings); return true; }
  } catch {}
  return false;
}
function schedulePreferenceSave() {
  const settings=currentPreferences(), revision=++preferenceRevision;
  localStorage.setItem('mafia-host-preferences',JSON.stringify(settings));
  localStorage.setItem('mafia-host-preferences-pending',JSON.stringify({settings,revision}));
  const status=$('#prefsStatus');
  if(status)status.textContent='جاري حفظ الإعدادات…';
  clearTimeout(preferenceSaveTimer);
  // Keep the local copy immediately, including if the tab refreshes before the request.
  preferenceSaveTimer=setTimeout(()=>{
    preferenceSaveQueue=preferenceSaveQueue.catch(()=>{}).then(async()=>{
      if(!hostAccessToken)return;
      try {
        const result=await api({action:'hostPreferences',hostAccessToken,settings});
        if(!result.saved)throw Error('SETTINGS_NOT_SAVED');
        if(revision===preferenceRevision) {
          localStorage.removeItem('mafia-host-preferences-pending');
          if($('#prefsStatus'))$('#prefsStatus').textContent='تم حفظ الإعدادات ✓';
        }
      } catch {
        if(revision===preferenceRevision&&$('#prefsStatus'))$('#prefsStatus').textContent='محفوظة على جهازك — تعذر مزامنتها مع السيرفر';
      }
    });
  },100);
}
let hostAccessInfo=null;
function renderPublicEntry() {
 setRoomTag();$('#app').removeAttribute('data-login-shell');
 $('#app').innerHTML = `<section class="public-entry night-entry">
  <header><div class="admin-entry-bar"><a class="admin-entry-link" href="/game?admin=1">🔐 دخول الأدمن</a></div></header>
  <div class="night-welcome"><p class="resume-eyebrow">M A F I A　◆　N I G H T</p><h1>ليلتك تبدأ هنا</h1>${homeCharacters()}</div>
  <div class="card">
    <button class="btn gold wide" onclick="joinForm()">دخول برقم الغرفة</button>
    <details class="entry-host" name="entry-panel"><summary>إنشاء غرفة</summary><label for="hostPassCode">رمز الاستضافة</label><input class="input" id="hostPassCode" maxlength="24" dir="ltr" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX"><button class="btn gold wide" onclick="loginHostPass()">دخول برمز الاستضافة</button></details>
    <details class="entry-account" name="entry-panel"><summary>خيارات الحساب</summary><button class="btn wide" onclick="recoveryForm()">استرجاع حسابي</button></details>
  </div></section>`;
 $('#hostPassCode').addEventListener('keydown',event=>{if(event.key==='Enter')loginHostPass();});
 const joinButton=document.querySelector('.public-entry button[onclick="joinForm()"]');joinButton.outerHTML=`<div class="room-entry-actions">${joinButton.outerHTML}${cameraJoinButton().replace('</button>','<span>مسح الباركود</span></button>')}</div>`;
}
function hostCodeError(error) {
 return ({ACCESS_CODE_EXHAUSTED:'انتهى رصيد المباريات. تواصل مع صاحب اللعبة لزيادته.',ACCESS_CODE_DISABLED:'تم إيقاف رمز الاستضافة. تواصل مع صاحب اللعبة.',ACCESS_CODE_BOUND:'هذا الرمز مرتبط بحساب آخر. استخدم نفس الجهاز أو استرجع حسابك أولًا.',INVALID_ACCESS_CODE:'رمز الاستضافة غير صحيح أو موقوف.',LOGIN_RATE_LIMITED:'محاولات كثيرة. انتظر 15 دقيقة.'})[error?.code];
}
function renderHostLogin() {
  if(new URLSearchParams(location.search).get('admin')!=='1'){renderPublicEntry();return;}
  setRoomTag('🔒');
  if ($('#app').hasAttribute('data-login-shell') && $('#hostPin')) {
    $('#app').removeAttribute('data-login-shell');
    $('#app').querySelectorAll('button[disabled]').forEach(button=>button.disabled=false);
    $('#app').insertAdjacentHTML('beforeend',homeCharacters());
  } else {
  $('#app').removeAttribute('data-login-shell');
  $('#app').innerHTML = `<section class="noir-entry"><div class="noir-content"><p class="noir-kicker">MAFIA · مافيا الليل</p><h2 class="noir-heading">كل وجه يخفي سرًّا</h2><p class="noir-intro">ليلة من الشك، ولعبة تكشف الحقيقة.<br>اجمع أصحابك… واكتشف من يقف خلف القناع.</p><div class="card hero join-card auth-card"><h1>دخول المضيف</h1><p class="muted">أدخل الرمز السري لفتح الصفحة الرئيسية وإنشاء الألعاب.</p><label for="hostPin">الرمز السري</label><input class="input auth-pin" id="hostPin" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" enterkeyhint="go"><button class="btn red wide" onclick="loginHost()">الدخول إلى اللعبة ←</button></div><div class="noir-links"><button class="btn" onclick="joinForm()">دخول لاعب</button><button class="btn" onclick="spectatorForm()">دخول متفرج</button></div><p class="noir-caption">◆ لا تثق بأحد… راقب الجميع ◆</p></div><aside class="home-emblem" aria-hidden="true"><img src="/assets/mafia-gold-icon.webp" alt="" width="220" height="220"><span>◆ MAFIA NIGHT ◆</span><p>لا تثق بأحد… راقب الجميع</p></aside></section>${homeCharacters()}`;
  }
  const input = $('#hostPin');
  $('#app .auth-card').insertAdjacentHTML('beforeend',`<details class="host-pass-login"><summary>عندي رمز استضافة</summary><p class="muted">الرمز يرتبط بحسابك الحالي عند أول استخدام. يُخصم رصيد عند بدء كل مباراة، بما فيها إعادة توزيع الأدوار.</p><label for="hostPassCode">رمز الاستضافة</label><input class="input" id="hostPassCode" maxlength="24" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"><button class="btn wide" onclick="loginHostPass()">دخول برمز الاستضافة</button></details>`);
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') loginHost(); });
  $('#hostPassCode').addEventListener('keydown',event=>{if(event.key==='Enter')loginHostPass();});
  $('#app .host-pass-login').insertAdjacentHTML('beforeend','<button class="btn wide" onclick="recoveryForm()">استرجاع حسابي على جهاز آخر</button>');
  input.focus({ preventScroll: true });
}
async function loginHost() {
  const pin = normalizeEntryDigits($('#hostPin')?.value || '');
  if (!/^\d{8}$/.test(pin || '')) { alert('أدخل الرمز المكوّن من 8 أرقام'); return; }
  try {
    const result = await withBusy('جاري تسجيل الدخول…', () => api({ action: 'hostLogin', pin }));
    hostAccessToken = result.hostAccessToken;
    hostAccessInfo=result.hostAccess;
    localStorage.setItem('mafia-host-access-token', hostAccessToken);
    if(!restorePendingPreferences())applyHostPreferences(result.preferences || {});else schedulePreferenceSave();
    renderHostHome();
  } catch (error) {
    alert(error.code === 'LOGIN_RATE_LIMITED' ? 'محاولات كثيرة. انتظر 15 دقيقة.' : 'الرمز السري غير صحيح');
  }
}
async function logoutHost() {
  const rooms = [];
  for (let i=0;i<localStorage.length;i++) {
    const key=localStorage.key(i);
    if(key==='mafia-session'||key.startsWith('mafia-session-')) {
      try { const session=JSON.parse(localStorage.getItem(key));if(session?.hostToken)rooms.push({code:session.code,hostToken:session.hostToken}); } catch {}
    }
  }
  try { await api({action:'hostLogout',hostAccessToken,rooms}); }
  catch { alert(discussionText('تعذر إلغاء الجلسات، حاول تسجيل الخروج مرة ثانية.','Could not revoke sessions. Please try logging out again.')); return; }
  pollingEpoch++; clearTimeout(pollTimer);closeSheet();
  hostAccessToken='';hostToken='';playerToken='';playerId='';game=null;delegatedHostMode=false;
  const keys=[];for(let i=0;i<localStorage.length;i++)keys.push(localStorage.key(i));
  for(const key of keys)if(key==='mafia-host-access-token'||key==='mafia-session'||key.startsWith('mafia-session-')||key.startsWith('mafia-pending-host-seat-'))localStorage.removeItem(key);
  document.querySelector('.player-tools')?.remove();renderHostLogin();
}
function renderHostHome() {
 setRoomTag();
 const saved=localStorage.getItem('mafia-session');
 $('#app').innerHTML=`<section class="cinema-home"><header class="cinema-brand"><img src="/assets/mafia-gold-icon.webp" alt="" width="100" height="100"><h1>مافيا</h1><p>كل وجه يخفي سرًّا</p></header>${homeCharacters()}<div class="cinema-actions"><button class="btn cinema-create" onclick="createRoom()">⊕ إنشاء غرفة</button>${saved?'<button class="btn cinema-resume" onclick="resumeGame()">مواصلة اللعبة</button>':''}<div><button class="btn" onclick="joinForm()">دخول لاعب</button><button class="btn" onclick="spectatorForm()">مشاهدة</button></div></div><nav class="cinema-tools" aria-label="أدوات اللعبة"><button onclick="showGuide()"><span aria-hidden="true">♧</span>الأدوار والقواعد</button><button onclick="showTrainingHelp()"><span aria-hidden="true">◇</span>التدريب</button><button onclick="showLeaderboard()"><span aria-hidden="true">♛</span>الترتيب</button><button onclick="showProfile()"><span aria-hidden="true">◎</span>ملفي</button></nav><details class="cinema-more"><summary>خيارات إضافية</summary><div><button class="btn" onclick="replacementForm()">استبدال لاعب</button><button class="btn" onclick="recoveryForm()">استرجاع الحساب</button><button class="btn" onclick="logoutHost()">تسجيل الخروج</button></div></details><p class="cinema-footer">ليلة واحدة. أسرار كثيرة.</p></section>`;
 renderHostAccessTools();
}
async function loadHostPreferences() {
  const token=hostAccessToken;
  const screen=document.querySelector('.cinema-home');
  const current=()=>token===hostAccessToken && screen?.isConnected && !game;
  try {
    const result = await api({ action: 'hostPreferences', hostAccessToken:token });
    if(!current())return;
    hostAccessInfo=result.hostAccess;
    if(!restorePendingPreferences())applyHostPreferences(result.preferences || {});else schedulePreferenceSave();
    renderHostHome();
  } catch (error) {
    if(!current())return;
    if(error.code!=='UNAUTHORIZED') {
      if(navigator.onLine===false) window.addEventListener('online',()=>{
        if(current())loadHostPreferences();
      },{once:true});
      return;
    }
    hostAccessToken = '';
    localStorage.removeItem('mafia-host-access-token');
    renderHostLogin();
  }
}
function renderHostAccessTools() {
 if(hostAccessInfo?.isOwner)$('#app .cinema-tools')?.insertAdjacentHTML('afterbegin','<button onclick="showHostCodes()"><span aria-hidden="true">🔑</span>إدارة رموز الاستضافة</button>');
 else if(hostAccessInfo)$('#app .cinema-actions')?.insertAdjacentHTML('afterbegin',`<div class="status" role="status">رصيدك: <b>${Number(hostAccessInfo.remaining)||0}</b> مباريات<p class="muted">تُحسب عند بدء المباراة أو إعادة توزيع الأدوار.</p></div>`);
}
async function loginHostPass() {
 const accessCode=($('#hostPassCode')?.value||'').trim();
 if(!accessCode){alert('أدخل رمز الاستضافة');return;}
 try {
  const result=await withBusy('جاري تفعيل رمز الاستضافة…',()=>api({action:'hostLogin',accessCode,profileToken}));
  hostAccessToken=result.hostAccessToken;hostAccessInfo=result.hostAccess;
  localStorage.setItem('mafia-host-access-token',hostAccessToken);
  applyHostPreferences(result.preferences||{});renderHostHome();
 } catch(error){alert(hostCodeError(error)||'تعذر الدخول، حاول مرة أخرى.');}
}
let hostCodesBusy=false;
async function showHostCodes() {
 try {
  const result=await withBusy('جاري تحميل الرموز…',()=>api({action:'hostCodes',hostAccessToken}));
  setRoomTag('🔑');
  $('#app').innerHTML=`<section class="card host-code-manager"><div class="toolbar"><h1>رموز الاستضافة</h1><button class="btn" onclick="renderHostHome();loadHostPreferences()">رجوع</button></div><p>كل رمز يرتبط بأول حساب يستخدمه. اللاعبون يدخلون الغرف مجانًا. يُخصم استخدام عند بدء المباراة أو إعادة توزيع الأدوار.</p><form onsubmit="event.preventDefault();createHostCode()"><label for="codeLabel">اسم الشخص / ملاحظة</label><input id="codeLabel" class="input" maxlength="80" required placeholder="مثال: أحمد"><label for="codeGames">عدد المباريات</label><input id="codeGames" class="input" type="number" min="1" max="10000" value="5" required><button class="btn red" type="submit">إنشاء رمز</button></form><h2>الرموز — أحدث 200 رمز</h2><div class="host-code-list">${result.codes.map(c=>`<article class="host-code-item"><div class="toolbar"><b>${escapeHtml(c.label||'بدون اسم')}</b><span>${c.active?(c.remaining?'نشط':'نفد الرصيد'):'موقوف'}</span></div><code dir="ltr">${escapeHtml(c.code.match(/.{1,4}/g).join('-'))}</code><p>المتبقي: <b>${c.remaining}</b> · المستخدم: ${c.used} · ${c.claimed_at?'مرتبط بحساب':'لم يُستخدم بعد'}</p><div class="actions"><button class="btn" onclick="copyHostCode(${jsArg(c.code)})">نسخ</button><button class="btn" onclick="addHostCodeGames(${jsArg(c.id)})">زيادة الرصيد</button><button class="btn" onclick="changeHostCode(${jsArg(c.id)},0,${!c.active})">${c.active?'إيقاف':'تفعيل'}</button></div></article>`).join('')||'<p class="muted">ما عندك رموز حتى الآن.</p>'}</div></section>`;
 }catch(error){alert(error.code==='UNAUTHORIZED'?'إدارة الرموز متاحة لصاحب الرمز الرئيسي فقط.':'تعذر تحميل الرموز. حاول مجددًا.');}
}
async function createHostCode() {
 if(hostCodesBusy)return;
 const label=$('#codeLabel').value.trim(),games=Number($('#codeGames').value);
 if(!label||!Number.isSafeInteger(games)||games<1||games>10000){alert('اكتب الاسم وعددًا من 1 إلى 10000.');return;}
 hostCodesBusy=true;
 try {await withBusy('جاري إنشاء الرمز…',()=>api({action:'hostCodes',operation:'create',hostAccessToken,label,games}));await showHostCodes();}
 catch{alert('تعذر تأكيد إنشاء الرمز. حدّث قائمة الرموز قبل إعادة المحاولة.');}
 finally{hostCodesBusy=false;}
}
async function copyHostCode(code) {
 try{await navigator.clipboard.writeText(code.match(/.{1,4}/g).join('-'));alert('تم نسخ رمز الاستضافة');}
 catch{window.prompt('انسخ الرمز:',code.match(/.{1,4}/g).join('-'));}
}
function addHostCodeGames(id) {
 const answer=window.prompt('كم مباراة تبي تضيف؟','5');if(answer===null)return;
 const games=Number(answer);if(!Number.isSafeInteger(games)||games<1||games>10000){alert('اكتب عددًا من 1 إلى 10000.');return;}
 changeHostCode(id,games);
}
async function changeHostCode(codeId,addGames,active) {
 if(hostCodesBusy)return;
 hostCodesBusy=true;
 try{await withBusy('جاري تحديث الرمز…',()=>api({action:'hostCodes',operation:'update',hostAccessToken,codeId,addGames,active}));await showHostCodes();}
 catch{alert('تعذر تأكيد التحديث. حدّث القائمة قبل إعادة المحاولة.');}
 finally{hostCodesBusy=false;}
}
function readSavedSession(code='') {
  for(const key of code?[sessionKey(code),'mafia-session']:['mafia-session']){
    const session=readSessionRecord(key);
    if(/^\d{4}$/.test(session?.code||'') && (!code||session.code===code))return session;
  }
  return null;
}
function renderResumeCard(session,offline=false) {
  const t=discussionText;
  const icon=path=>`<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const status=session.spectator?t('جلسة مشاهدة','Spectator'):session.host?t('جلسة المضيف','Host session'):t('مكانك محفوظ','Saved seat');
  const scan=cameraJoinButton().replace('</button>','<span>'+t('مسح الباركود','Scan QR')+'</span></button>');
  setRoomTag();
  $('#app').removeAttribute('data-login-shell');
  $('#app').innerHTML=`<section class="resume-card return-home" data-no-translate aria-labelledby="resumeTitle">
    <div class="return-scene">
      <div class="return-seat">${icon('M6 3h12v18l-6-4-6 4V3Zm3 7 2 2 4-4')}${status}</div>
      <h1 id="resumeTitle">${session.spectator?t('نكمل المشاهدة؟','Keep watching?'):t('نكمل اللعب؟','Ready to return?')}</h1>
      <div class="resume-room"><span>${t('رقم الغرفة','Room code')}</span><strong dir="ltr">${escapeHtml(session.code)}</strong></div>
    </div>
    <div class="return-options">
      ${offline?`<p class="resume-offline" role="status">${t('تعذّر الاتصال. جلستك محفوظة، جرّب مرة ثانية.','Could not connect. Your session is saved. Try again.')}</p>`:''}
      <button type="button" class="btn resume-primary" onclick="resumeGame(${jsArg(session.code)},this)">
        <span>${offline?t('إعادة المحاولة','Retry'):session.spectator?t('مواصلة المشاهدة','Resume watching'):t('مواصلة المباراة','Resume game')}</span>
        ${icon('M20 12H4m7 7-7-7 7-7')}
      </button>
      <div class="resume-secondary">
        <button type="button" class="btn" onclick="joinForm()">${icon('M5 9h14M5 15h14M10 4 7 20M17 4l-3 16')}<span>${t('دخول غرفة أخرى','Another room')}</span></button>
        ${scan}
      </div>
      <button type="button" class="btn return-host" onclick="openHostFromResume()">${icon('M3 5l5 5 4-7 4 7 5-5-2 12H5L3 5Zm3 16h12')}<span>${t('دخول المضيف','Host login')}</span></button>
    </div>
  </section>`;
}
function openHostFromResume(){
  if(hostAccessToken){renderHostHome();loadHostPreferences();return;}
  renderHostLogin();
  const pass=document.querySelector('.public-entry .entry-host');
  if(pass){pass.open=true;pass.querySelector('input')?.focus();}
}
function home() {
  disclosedCard='';
  pollingEpoch++;
  warmApi();
  clearTimeout(pollTimer);
  document.querySelector('.player-tools')?.remove();
  closeSheet();
  game = null;
  if(new URLSearchParams(location.search).get('admin')==='1'&&!hostAccessToken){renderHostLogin();return;}
  const roomCode = new URLSearchParams(location.search).get('room');
  const session=readSavedSession(/^\d{4}$/.test(roomCode||'')?roomCode:'');
  if(session){renderResumeCard(session);return;}
  if (/^\d{4}$/.test(roomCode || '')) { joinForm(roomCode); return; }
  const local = JSON.parse(localStorage.getItem('mafia-host-preferences') || 'null');
  if (local) applyHostPreferences(local);
  if (!hostAccessToken) { renderHostLogin(); return; }
  renderHostHome();
  loadHostPreferences();
}
function achievements(profile) {
  if (!profile) return [];
  return [
    { icon: '🎴', name: 'أول مباراة', on: profile.games >= 1 },
    { icon: '🏆', name: 'أول فوز', on: profile.wins >= 1 },
    { icon: '🔥', name: 'مخضرم', on: profile.games >= 10 },
    { icon: '👑', name: 'خمسة انتصارات', on: profile.wins >= 5 },
    { icon: '🏘️', name: 'بطل القرية', on: profile.village_wins >= 3 },
    { icon: '🔪', name: 'سيد المافيا', on: profile.mafia_wins >= 3 },
  ];
}
async function showProfile() {
  setRoomTag('🏅');
  const result = await withBusy('جاري تحميل الملف…', () => api({ action: 'profile', profileToken }));
  const p = result.profile;
  if (!p) { $('#app').innerHTML = `<div class="card hero"><div class="role-title">🏅 ملف اللاعب</div><p>العب أول مباراة حتى تبدأ إحصائياتك.</p><button class="btn" onclick="home()">رجوع</button></div>`; return; }
  const rate = p.games ? Math.round(p.wins / p.games * 100) : 0;
  $('#app').innerHTML = `<div class="card"><div class="toolbar"><div><div class="role-badge">ملف اللاعب</div><h1>${escapeHtml(p.nickname)}</h1></div><button class="btn" onclick="home()">رجوع</button></div><div class="stat-grid"><div><b>${p.games}</b><span>مباراة</span></div><div><b>${p.wins}</b><span>فوز</span></div><div><b>${rate}%</b><span>نسبة الفوز</span></div></div><div class="season-card"><b>الموسم ${escapeHtml(p.season||'')}</b><span>${p.season_wins||0} فوز من ${p.season_games||0} مباراة</span></div><div class="status wait">🔑 رمز نقل الحساب: <b>${escapeHtml(p.recovery_code||'—')}</b><br><small>احتفظ به لاسترجاع حسابك على جهاز آخر.</small></div><h2>الإنجازات</h2><div class="achievement-grid">${achievements(p).map((a) => `<div class="achievement ${a.on?'unlocked':'locked'}"><span>${a.icon}</span><b>${a.name}</b><small>${a.on?'مفتوح':'مغلق'}</small></div>`).join('')}</div></div>`;
}
async function showLeaderboard() {
  setRoomTag('🏆');
  const result = await withBusy('جاري تحميل الترتيب…', () => api({ action: 'leaderboard' }));
  const rows=(items)=>items.map((p,i)=>`<div class="leader-row"><b>${i+1}</b><span>${escapeHtml(p.nickname)}</span><strong>${p.wins} فوز</strong><small>${p.games} مباراة</small></div>`).join('')||'<p class="muted">لا توجد نتائج بعد.</p>';
  $('#app').innerHTML = `<div class="card"><div class="toolbar"><h1>🏆 الترتيب</h1><button class="btn" onclick="home()">رجوع</button></div><h2>الموسم ${escapeHtml(result.season||'')}</h2><div class="leaderboard">${rows(result.seasonLeaderboard||[])}</div><h2>الترتيب العام</h2><div class="leaderboard">${rows(result.leaderboard||[])}</div></div>`;
}
function showTrainingHelp() {
  setRoomTag('🤖');
  $('#app').innerHTML = `<div class="card hero"><div class="role-title">🤖 التدريب واللعب الفردي</div><p>ابدأ مباراة فردية مع ثمانية مقاعد من البوتات، أو أنشئ غرفة عادية واختر عدد اللاعبين بنفسك.</p><button class="btn red" onclick="createSoloRoom()">العب وحدك مع البوتات</button><button class="btn" onclick="createRoom()">إنشاء غرفة عادية</button><button class="btn" onclick="home()">رجوع</button></div>`;
}
const reviewCardViews = new Map();
const mafiaTeamViews = new Map();
const kidsCardRoles = new Set(['mafia_boss','mafia','detective','doctor','citizen']);
function roleCardAsset(role,thumbnail=false,kids=false){const assetRole=role;return `/assets/${kids&&kidsCardRoles.has(role)?'role-cards-kids':'role-cards-v3'}/${assetRole}${thumbnail?'-thumb':''}.webp`;}
function selectRoleView(card,open){
 card=card.closest('.role-reader');
 card.dataset.view=open?'details':'image';
 card.setAttribute('aria-pressed',String(open));
 card.querySelector('.role-image-view').setAttribute('aria-hidden',String(open));
 card.querySelector('.role-details-view').setAttribute('aria-hidden',String(!open));
 if(card.classList.contains('personal-role-card'))personalCardState.open=open;
 if(card.dataset.reviewRole)reviewCardViews.set(card.dataset.reviewRole,open);
}
function showRoleGuide(role,personal){
 if(!Object.hasOwn(roleNames,role)||personal&&game?.me?.role!==role)return;
 const title=escapeHtml(roleLabel(role).split(' / ')[0]);
 const body='<div class="role-guide">'+detailedRoleProperties(role,personal)+'</div>';
 if(personal)seatSheet(title,body);else openSheet(title,body);
}
function cardsUseKidsMode(){
 return game?.phase==='lobby' ? enabledRoles.kids_mode===true : game?.enabledRoles?.kids_mode===true;
}
function roleArtReady(img){
 const reader=img.closest('.role-reader');
 if(!reader||!img.isConnected)return;
 reader.style.setProperty('--role-art','url("'+img.currentSrc+'")');
 reader.classList.add('art-ready');
 // Keep the thumbnail in place until the larger copy has decoded.
 const scale=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
 if(img.dataset.full&&scale>1.2&&!navigator.connection?.saveData){
   const large=new Image();
   large.fetchPriority='low';
   large.src=img.dataset.full;
   large.decode().then(()=>{
     if(img.isConnected&&img.dataset.full===large.getAttribute('src')){
       delete img.dataset.full;
       img.src=large.src;
     }
   }).catch(()=>{});
 }
}
function retryRoleArt(img){
 if(!img.dataset.full)return;
 const fallback=img.dataset.full;
 delete img.dataset.full;
 img.src=fallback;
}
// The Duelist is a private extra card. It never enters the main role list or count.
function duelistCardButton(personal=true){
 const t=discussionText;
 const label=personal&&game.me.duelUsed?t('المبارز · استُخدمت','Duelist · Used'):t('المبارز · قدرة إضافية','Duelist · Bonus');
 return `<button type="button" class="duelist-bonus" aria-haspopup="dialog" onclick="showDuelistCard(${personal})" data-no-translate>
   <img src="${roleCardAsset('duelist',true)}" alt="" width="24" height="36">
   <span>${label}</span><span aria-hidden="true">${t('‹','›')}</span>
 </button>`;
}
function showDuelistCard(personal){
 if(personal){
   if(!game?.me?.alive||!game.me.duelist||(!roleAcknowledged()&&disclosedCard!==cardAssignment()))return;
 }else if(cardsUseKidsMode())return;
 const t=discussionText;
 const status=personal?(game.me.duelUsed?t('استُخدمت قدرتك','Bonus used'):t('لك مبارزة واحدة','One duel available')):t('من ٣ لاعبين فأكثر','3 or more players');
 const ability=personal?t('بطاقتك الأساسية وفريقك ما يتغيرون بالمبارزة. القدرة تظل معاك حتى لو تبدّل دورك.','The duel leaves your role and team unchanged. You keep the bonus even if your role changes.'):t('تُسحب للاعب بشري واحد عشوائيًا من الشعب أو المافيا فوق دوره الأساسي.','One randomly chosen Village or Mafia player gets this bonus alongside their main card. Bots and independents cannot receive it.');
 const use=personal?t('من الجولة الثانية، عندك ١٠ ثواني عقب نتائج الليل. افتح «معلوماتي الخاصة»، اختر خصمك وأكّد. تبدأ المبارزة فورًا قبل النقاش، ويشوفون الاسمين بدون ما يعرفون منو طلبها.','From round 2, you have 10 seconds after the night results. Open “My private info”, pick an opponent and confirm. The duel starts immediately before discussion. Both names appear without identifying the challenger.'):t('مرة بالقيم، من الجولة الثانية، يقدر المبارز يختار خصمه خلال ١٠ ثواني عقب نتائج الليل. تبدأ المبارزة فورًا قبل النقاش، ويشوف الكل الاسمين بدون ما يعرفون منو طلبها.','Once per match from round 2, the holder has 10 seconds after the night results to challenge someone. The duel starts immediately before discussion. Everyone sees both names, with the challenger kept secret.');
 const ballot=t('لكل طرف ٣٠ ثانية، والباقي يصوّتون لاستبعاد أحدهم. إذا تعادلوا أو أنقذ المحامي أحدهم، يبقون الاثنين ونرجع للنقاش والتصويت العادي بنفس الجولة.','Each gets 30 seconds to speak. The others vote one out. If the vote ties or the lawyer saves a duelist, both stay and regular discussion and voting resume in the same round.');
 const body=`<div class="duelist-details" data-no-translate>
   <img src="${roleCardAsset('duelist')}" alt="${t('بطاقة المبارز','Duelist card')}" width="512" height="768" onerror="this.onerror=null;this.src='${roleCardAsset('duelist',true)}'">
   <div><strong>${status}</strong><p>${ability}</p>${personal&&game.me.duelUsed?'':'<p>'+use+'</p>'}<p>${ballot}</p></div>
 </div>`;
 (personal?seatSheet:openSheet)(t('المبارز · قدرة إضافية','Duelist · Bonus ability'),body);
}
function interactiveRoleCard(role, {personal=false, compact=false, image='', open=false, review=false, count=0}={}) {
 if(review)open=reviewCardViews.get(role)===true;
 const label=escapeHtml(roleLabel(role));
 const kids=(personal?game?.enabledRoles?.kids_mode===true:cardsUseKidsMode())&&kidsCardRoles.has(role);
 const art=roleCardAsset(role,false,kids);
 image = kids?art:(!image||image.includes('/role-cards-kids/')?art:image);
 // Kids artwork is already under 81 KB. Avoid a second download.
 const preview=!kids&&image===art?roleCardAsset(role,true):image;
 const reveal=personal&&!compact;
 const title=kids?({mafia_boss:'قائد الفريق الغامض',mafia:'الفريق الغامض',doctor:'الطبيب',detective:'المحقق',citizen:'المواطن'}[role]):role==='mafia_boss'?'زعيم المافيا':roleLabel(role).split(' / ')[0];
 const teammates=personal&&mafiaRoleClient(role)?(game.me.mafiaTeam||[]).filter(p=>p.id!==game.me.id):[];
 const teamKey=escapeHtml(`mafia-team-${game?.code}-${game?.matchId}-${game?.me?.id}`);
 const team=personal&&game?.phase!=='reveal'&&game?.phase!=='day'&&mafiaRoleClient(role)&&Array.isArray(game.me.mafiaTeam)?`<details class="role-allies" data-disclosure-key="${teamKey}" ${mafiaTeamViews.get(teamKey)!==false?'open':''} ontoggle="mafiaTeamViews.set(this.dataset.disclosureKey,this.open)"><summary>زملاؤك في المافيا <small>خاص بفريقك · إظهار / إخفاء</small></summary><div>${teammates.map(p=>`<span>${escapeHtml(p.name)}</span>`).join('')||'<p>أنت عضو المافيا الوحيد</p>'}</div></details>`:'';
 const teamName=role==='serial_killer'||role==='jester'?'الفريق المستقل':detailedRoleRules[role]?.[0]||'';
 const teamCapsule=personal?`<span class="personal-team-capsule">${escapeHtml(teamName)}</span>`:'';
 const identity=`<header class="role-identity"><h2>${escapeHtml(title)}</h2><span>${escapeHtml(detailedRoleRules[role]?.[0]||'')}</span>${review?`<span class="review-role-count" data-no-translate aria-label="${discussionText('عدد اللاعبين','Player count')}">× ${count}</span>`:''}</header>`;
 const {timing,action,win}=roleBrief(role,personal);
 const brief=`<div class="personal-card-properties role-brief"><div class="brief-portrait" style="background-image:url('${roleCardAsset(role,!kids,kids)}')"></div><div class="brief-identity"><strong>${escapeHtml(title.replace(/^[^\p{L}]+/u,''))}</strong><span>${escapeHtml(kids&&mafiaRoleClient(role)?'الفريق الغامض':teamName)}</span></div><div class="brief-action"><b>${escapeHtml(timing)}</b><span>${escapeHtml(action)}</span></div><div class="brief-win"><b>الفوز</b><span>${escapeHtml(win)}</span></div></div>`;
 const details=`<button type="button" class="brief-guide" aria-haspopup="dialog" onclick="showRoleGuide('${role}',${personal})">التفاصيل</button>`;
 const guide=personal&&game.me?.duelist?`<div class="duelist-actions">${duelistCardButton()}${details}</div>`:details;
 const article=`<article class="role-reader turning-role ${kids?'kids-role-card':''} ${personal?'personal-role-card':''} ${compact?'compact':''}" ${review?`data-review-role="${role}"`:''} data-view="${open?'details':'image'}" style="--role-art:none" role="button" tabindex="0" aria-label="${label}، اضغط لقلب الكرت" aria-pressed="${open}" onclick="selectRoleView(this,this.dataset.view!=='details')" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();selectRoleView(this,this.dataset.view!=='details')}"><div class="role-turn-inner"><div class="role-image-view" aria-hidden="${open}"><img src="${preview}" ${preview===image?'':`data-full="${image}"`} alt="${label}" width="512" height="768" loading="${reveal?'eager':'lazy'}" fetchpriority="${reveal?'high':'auto'}" decoding="async" onload="roleArtReady(this)" onerror="retryRoleArt(this)"><span class="role-art-label" aria-hidden="true">${escapeHtml(title)}</span>${teamCapsule}${personal?'':'<span class="role-turn-hint">اضغط الكرت لقراءة الدور ↻</span>'}</div><div class="role-details-view" aria-hidden="${!open}">${brief}</div></div></article>${guide}`;
 return `<section class="role-presentation ${review?'review-role-presentation':''}">${personal?article+team:identity+team+article}</section>`;
}
let homeGalleryObserver;
function mountHomeCharacters() {
 homeGalleryObserver?.disconnect();
 const gallery=document.querySelector('.home-role-gallery');
 if(!gallery || gallery.childElementCount)return;
 const populate=()=>{if(gallery.isConnected&&!gallery.childElementCount)gallery.innerHTML=Object.keys(roleNames).map(role=>interactiveRoleCard(role)).join('');};
 if(!('IntersectionObserver' in window)){populate();return;}
 homeGalleryObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){homeGalleryObserver.disconnect();populate();}},{rootMargin:'0px'});
 homeGalleryObserver.observe(gallery);
}
let homeCardIndex=0, homeCardPointer=null, homeCardWheelAt=0;
const homeCardRoles=['mafia_boss','detective','mafia','duelist','citizen','framed_citizen','jailer','lawyer','vigilante','revealer','witch','cupid','escort','serial_killer','jester','doctor'];
function homeCardOffset(index,position){
 const count=homeCardRoles.length;
 return ((index-position+count*1.5)%count+count)%count-count/2;
}
function homeCharacters() {
 return `<section class="home-carousel" aria-label="شخصيات اللعبة — اسحب للتنقل أو استخدم الأسهم" tabindex="0" onkeydown="if(event.key==='ArrowLeft'){event.preventDefault();moveHomeCard(1)}if(event.key==='ArrowRight'){event.preventDefault();moveHomeCard(-1)}"><div class="home-carousel-stage" onpointerdown="startHomeCardDrag(event)" onpointermove="dragHomeCard(event)" onpointerup="endHomeCardDrag(event)" onpointercancel="endHomeCardDrag(event,true)" onlostpointercapture="if(homeCardPointer)endHomeCardDrag(event,true)" onwheel="wheelHomeCard(event)">${homeCardRoles.map((role,i)=>`<figure class="carousel-card" style="${homeCardStyle(i,homeCardIndex)}" aria-hidden="${i!==homeCardIndex}"><img ${Math.abs(homeCardOffset(i,homeCardIndex))<2?'src':'data-src'}="${roleCardAsset(role,true)}" alt="${escapeHtml(roleLabel(role))}" width="512" height="768" draggable="false"></figure>`).join('')}</div><span class="home-carousel-announcement" aria-live="polite">${escapeHtml(roleLabel(homeCardRoles[homeCardIndex]))}</span></section>`;
}
function homeCardStyle(index,position){
 const offset=homeCardOffset(index,position), distance=Math.abs(offset);
 return `transform:translateX(${ -50+offset*73 }%) translateY(${Math.min(distance,2)*8}%) rotate(${offset*10}deg) scale(${Math.max(.7,1-distance*.12)});opacity:${Math.max(0,Math.min(1,2-distance))};z-index:${Math.round(100-distance*10)}`;
}
function paintHomeCards(position){
 document.querySelectorAll('.home-carousel .carousel-card').forEach((card,i)=>{
   const img=card.querySelector('img[data-src]');
   if(img&&Math.abs(homeCardOffset(i,position))<2){img.src=img.dataset.src;delete img.dataset.src;}
   card.style.cssText=homeCardStyle(i,position);card.setAttribute('aria-hidden',String(i!==homeCardIndex));});
}
function moveHomeCard(step) {
 homeCardIndex=((homeCardIndex+step)%homeCardRoles.length+homeCardRoles.length)%homeCardRoles.length;
 paintHomeCards(homeCardIndex);
 const announcement=document.querySelector('.home-carousel-announcement');if(announcement)announcement.textContent=roleLabel(homeCardRoles[homeCardIndex]);
}
function startHomeCardDrag(event){
 if(!event.isPrimary||event.button!==0)return;
 homeCardPointer={id:event.pointerId,x:event.clientX,y:event.clientY,delta:0,stage:event.currentTarget,active:false};
 event.currentTarget.setPointerCapture(event.pointerId);
}
function dragHomeCard(event){
 const drag=homeCardPointer;if(!drag||drag.id!==event.pointerId)return;
 const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
 if(!drag.active&&Math.abs(dx)<Math.max(6,Math.abs(dy)))return;
 drag.active=true;drag.stage.classList.add('is-dragging');
 drag.delta=-dx/Math.max(65,drag.stage.clientWidth*.25);
 paintHomeCards(homeCardIndex+drag.delta);
}
function endHomeCardDrag(event,cancel=false){
 const drag=homeCardPointer;if(!drag||drag.id!==event.pointerId)return;
 homeCardPointer=null;drag.stage.classList.remove('is-dragging');
 if(drag.stage.hasPointerCapture(event.pointerId))drag.stage.releasePointerCapture(event.pointerId);
 moveHomeCard(cancel?0:Math.round(drag.delta));
}
function wheelHomeCard(event){
 if(event.ctrlKey||homeCardPointer)return;
 const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
 if(Math.abs(delta)<3)return;
 event.preventDefault();
 if(Date.now()-homeCardWheelAt<350)return;
 homeCardWheelAt=Date.now();moveHomeCard(delta>0?1:-1);
}
function previewHomeRole(role){openSheet('شرح الشخصية',interactiveRoleCard(role,{open:true}));}
function showGuide() {
  setRoomTag('📖');
  const roles = (cardsUseKidsMode()?[...kidsCardRoles]:Object.keys(roleNames)).map(key => interactiveRoleCard(key)).join('');
  $('#app').innerHTML = `<div class="card"><div class="toolbar"><h1>📖 الأدوار والقواعد</h1><button class="btn" onclick="home()">رجوع</button></div>${cardsUseKidsMode()?'':duelistCardButton(false)}<div class="role-gallery">${roles}</div><div class="status">🌙 ليل: القدرات السرية · ☀️ نهار: نقاش وتصويت · 🏆 القرية تفوز بإخراج المافيا، والمافيا تفوز عند مساواة بقية الأحياء.</div></div>`;
}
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
function startSpectatorPolling(){clearTimeout(pollTimer);const epoch=++pollingEpoch;let reading=false;const tick=async()=>{if(reading||epoch!==pollingEpoch||!game)return;reading=true;try{const next=await api({action:'spectatorState',code:game.code,id:spectatorId,spectatorToken});if(epoch!==pollingEpoch)return;const changed=renderStateKey(next)!==renderStateKey(game);game=next;$('#reconnect').classList.remove('show');if(changed)renderSpectator()}catch{if(epoch===pollingEpoch)$('#reconnect').classList.add('show')}finally{reading=false;if(epoch===pollingEpoch)pollTimer=setTimeout(tick,roomPollDelay(2000))}};globalThis.refreshRoomNow=()=>{if(epoch===pollingEpoch){clearTimeout(pollTimer);tick();}};pollTimer=setTimeout(tick,700)}
function replacementForm() {
  setRoomTag('🔄');
  $('#app').innerHTML = `<div class="card hero join-card"><h1>🔄 استبدال لاعب</h1><p>خذ رمز الاستبدال من المضيف.</p><input class="input" id="roomCode" inputmode="numeric" maxlength="4" placeholder="كود الغرفة"><input class="input" id="replacementCode" maxlength="8" placeholder="رمز الاستبدال"><input class="input" id="playerName" maxlength="20" placeholder="اسم اللاعب الجديد"><button class="btn red wide" onclick="claimSeat()">استلام مكان اللاعب</button><button class="btn" onclick="home()">رجوع</button></div>`;
}
async function claimSeat(){spectatorMode=false;delegatedHostMode=false;hostToken='';try{game=await api({action:'claimSeat',code:$('#roomCode').value.trim(),replacementCode:$('#replacementCode').value.trim(),name:$('#playerName').value.trim(),profileToken});playerId=game.playerId;playerToken=game.playerToken;profileToken=game.profileToken||profileToken;saveSession(false);renderPlayer();startPolling(false)}catch{alert('رمز الاستبدال غير صحيح أو انتهت مدته')}}
function recoveryForm(){setRoomTag('🔑');$('#app').innerHTML=`<div class="card hero join-card"><h1>🔑 استرجاع الحساب</h1><p>أدخل رمز الاسترجاع الموجود في ملفك.</p><input class="input" id="recoveryCode" maxlength="12" placeholder="رمز الاسترجاع"><button class="btn red wide" onclick="recoverProfile()">استرجاع</button><button class="btn" onclick="home()">رجوع</button></div>`}
async function recoverProfile(){try{const result=await api({action:'recoverProfile',recoveryCode:$('#recoveryCode').value.trim()});profileToken=result.profileToken;localStorage.setItem('mafia-profile-token',profileToken);alert(`تم استرجاع حساب ${result.nickname} ✅`);showProfile()}catch{alert('رمز الاسترجاع غير صحيح')}}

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
let roomScanner=null;
function cameraJoinButton(){return '<button class="btn camera-join" type="button" onclick="openRoomScanner()" aria-label="مسح باركود الغرفة بالكاميرا" title="مسح باركود الغرفة بالكاميرا"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg></button>';}
function scannedRoomCode(value){
 const text=String(value||'').trim();if(/^\d{4}$/.test(text))return text;
 try{const url=new URL(text);return url.origin===location.origin&&['/','/game','/game.html'].includes(url.pathname)&&/^\d{4}$/.test(url.searchParams.get('room')||'')?url.searchParams.get('room'):null;}catch{return null;}
}
function stopRoomScanner(){
 const scanner=roomScanner;roomScanner=null;if(!scanner)return;
 clearTimeout(scanner.timer);scanner.stream?.getTracks().forEach(track=>track.stop());
 if(scanner.video)scanner.video.srcObject=null;
}
async function openRoomScanner(){
 openSheet('مسح باركود الغرفة',`<div class="room-scanner"><video id="roomScanVideo" autoplay muted playsinline aria-label="معاينة الكاميرا"></video><p id="roomScanStatus" role="status">جاري فتح الكاميرا…</p><p class="muted">وجّه الكاميرا نحو باركود الغرفة. الصور تُقرأ على جهازك ولا تُرفع.</p><button class="btn wide" onclick="closeSheet();joinForm()">إدخال رقم الغرفة يدويًا</button></div>`);
 const scanner={video:document.getElementById('roomScanVideo'),stream:null,timer:null};roomScanner=scanner;
 const status=document.getElementById('roomScanStatus');
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('CAMERA_UNAVAILABLE');
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  if(roomScanner!==scanner){stream.getTracks().forEach(track=>track.stop());return;}
  scanner.stream=stream;scanner.video.srcObject=stream;await scanner.video.play();
  let detector=null;
  if(window.BarcodeDetector){try{detector=new window.BarcodeDetector({formats:['qr_code']});}catch{}}
  if(!detector){await loadFeatureScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js');if(typeof window.jsQR!=='function')throw Error('DECODER_UNAVAILABLE');}
  if(roomScanner!==scanner)return;
  status.textContent='ضع الباركود داخل إطار الكاميرا';
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
  async function scan(){
   if(roomScanner!==scanner)return;
   try{
    let value='';
    if(scanner.video.readyState>=2){
     if(detector)value=(await detector.detect(scanner.video))[0]?.rawValue||'';
     else{const scale=Math.min(1,640/scanner.video.videoWidth);canvas.width=Math.round(scanner.video.videoWidth*scale);canvas.height=Math.round(scanner.video.videoHeight*scale);context.drawImage(scanner.video,0,0,canvas.width,canvas.height);const pixels=context.getImageData(0,0,canvas.width,canvas.height);value=window.jsQR(pixels.data,canvas.width,canvas.height)?.data||'';}
    }
    if(roomScanner!==scanner)return;
    const code=scannedRoomCode(value);
    if(code){closeSheet();joinForm(code);return;}
    if(value)status.textContent='هذا ليس باركود غرفة من موقع اللعبة';
   }catch{if(roomScanner===scanner)status.textContent='تعذرت قراءة الباركود، قرّب الكاميرا وحاول مجددًا';}
   if(roomScanner===scanner)scanner.timer=setTimeout(scan,180);
  }
  scan();
 }catch(error){
  if(roomScanner!==scanner)return;stopRoomScanner();
  status.textContent=error.name==='NotAllowedError'?'اسمح باستخدام الكاميرا من إعدادات المتصفح، أو أدخل رقم الغرفة يدويًا.':'تعذر تشغيل الماسح. تأكد من الكاميرا والاتصال أو أدخل رقم الغرفة يدويًا.';
 }
}
window.addEventListener('pagehide',stopRoomScanner);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&roomScanner)closeSheet();});
function renderStateKey(state) {
  if (!state) return '';
  const { serverTime, discussion, ...view } = state;
  // The existing clock updater derives these fields without rebuilding the page.
  const clockFields = new Set(['remainingMs','deadline','index','speakerId','status','complete']);
  const stableDiscussion = discussion?.id ? Object.fromEntries(Object.entries(discussion).filter(([key]) => !clockFields.has(key))) : discussion;
  return JSON.stringify({ ...view, discussion: stableDiscussion });
}

// A quiet room may have no realtime event when a challenge expires.
// Read the server again at that boundary rather than losing a polling interval.
function roomPollDelay(fallback) {
  const normal=globalThis.deviceLink?.interval() || fallback;
  const dawn=game?.duelWindow;
  if(!dawn||game.phase!=='day'||dawn.pausedAt!=null)return normal;
  const left=dawn.endsAt-(Date.now()+discussionClockOffset);
  return left < -500 ? normal : Math.min(normal,Math.max(200,left+60));
}
function startPolling(host) {
  clearTimeout(pollTimer);
  const epoch=++pollingEpoch;
  let reading=false,again=false;
  const tick = async () => {
    if(epoch!==pollingEpoch || !game)return;
    if(reading){again=true;return;}
    reading=true;
    const request = { action:'state', code:game.code, id:playerId, playerToken, hostToken };
    const current = () => epoch===pollingEpoch && game?.code===request.code &&
      playerId===request.id && playerToken===request.playerToken && hostToken===request.hostToken;
    try {
      const next = await api(request);
      if(!current())return;
      $('#reconnect').classList.remove('show');
      const previousPhase = game?.phase;
      const duelStarted=next.phase==='day'&&next.duel&&!game?.duel;
      const previousChatKey=chatReadKey();
      const changed = renderStateKey(next) !== renderStateKey(game);
      if (host && next.canControl === false) { host=false;hostToken='';saveSession(false); }
      game = next;
      if(previousChatKey!==chatReadKey()){unreadChat=false;if(document.querySelector('.chat-list'))closeSheet();}
      if (previousPhase && (previousPhase !== next.phase||duelStarted)) signalPhase();
      if (document.querySelector('.chat-list') && !chatAllowed()) closeSheet();
      if (host) rememberEvent();
      if(!game.me?.isHost)delegatedHostMode=false;
      if (changed) (host || delegatedHostMode) ? renderHost() : renderPlayer();
      if(!changed&&!host&&!delegatedHostMode&&canReadSeatInfo())syncReadReceipts(false);
      pollChatNotification();
    } catch (error) {
      if(!current())return;
      if (error.code === 'UNAUTHORIZED') {
        pollingEpoch++;clearTimeout(pollTimer);
        discardSavedSession({...request,playerId:request.id});
        hostToken='';delegatedHostMode=false;
        alert('انتهت صلاحية هذه الجلسة أو انتقلت إدارة الغرفة إلى لاعب آخر.');
        home();return;
      }
      $('#reconnect').classList.add('show');
    } finally {
      reading=false;
      if(epoch===pollingEpoch){
        pollTimer=setTimeout(tick,again?120:roomPollDelay(game?.phase==='lobby'?1500:2000));
        again=false;
      }
    }
  };
  globalThis.refreshRoomNow=()=>{if(epoch===pollingEpoch){clearTimeout(pollTimer);tick();}};
  pollTimer = setTimeout(tick, game?.phase === 'lobby' ? 250 : 500);
}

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
function syncHistoryMatch() {
  if(!game?.matchId)return;
  const key=`mafia-history-match-${game.code}`;
  if(localStorage.getItem(key)!==game.matchId){
    localHistory=[];localStorage.removeItem(`mafia-history-${game.code}`);
    localStorage.setItem(key,game.matchId);
  }
}
function rememberEvent() {
  syncHistoryMatch();
  if (game?.phase === 'lobby' || !game?.lastEvent || game.lastEvent === localHistory.at(-1)?.event && game.round === localHistory.at(-1)?.round) return;
  localHistory.push({ round: game.round, phase: game.phase, event: game.lastEvent, deaths: [...(game.lastDeaths || [])] });
  localHistory = localHistory.slice(-30);
  localStorage.setItem(`mafia-history-${game.code}`, JSON.stringify(localHistory));
}
function historyCards(offset=0,limit=Infinity) {
  syncHistoryMatch();
  if (!localHistory.length) localHistory = JSON.parse(localStorage.getItem(`mafia-history-${game.code}`) || '[]');
  return localHistory.slice().reverse().slice(offset,offset+limit).map((item) => `<div class="timeline-item"><b>${phaseIcon(item.phase)} الجولة ${item.round || 1}</b><span>${String(item.event || '').split(',').map((e) => eventText[e] || e).join(' • ')}</span></div>`).join('');
}

function roleDistribution() {
  const count = game.players.length;
  const mafia = count < 4 ? Math.min(1, count) : Math.min(Math.floor((count - 1) / 2), Math.max(1, mafiaCount));
  const doctor = enabledRoles.doctor && count >= 4 ? 1 : 0;
  const lawyer = enabledRoles.lawyer && count >= 5 ? 1 : 0;
  const jailer = enabledRoles.jailer && count >= 6 ? 1 : 0;
  const vigilante = enabledRoles.vigilante ? 1 : 0;
  const witch = enabledRoles.witch ? 1 : 0;
  const serialKiller = enabledRoles.serial_killer ? 1 : 0;
  const jester = enabledRoles.jester ? 1 : 0;
  const cupid = enabledRoles.cupid ? 1 : 0;
  const escort = enabledRoles.escort ? 1 : 0;
  const revealer = enabledRoles.revealer ? 1 : 0;
  const tracker = enabledRoles.tracker ? 1 : 0;
  const survivor = enabledRoles.survivor && count >= 4 ? 1 : 0;
  const judge = enabledRoles.judge ? 1 : 0;
  const switcher = enabledRoles.switcher && count >= 5 ? 1 : 0;
  const fixedBase = doctor + lawyer + jailer + vigilante + witch + serialKiller + jester + cupid + escort + revealer + tracker + survivor + judge + switcher;
  const reserveFramedCitizen = enabledRoles.framed_citizen && enabledRoles.detective && count >= 7 ? 1 : 0;
  const maxDetectives = count < 3 ? 0 : Math.max(0, count - mafia - fixedBase - reserveFramedCitizen);
  const detectives = enabledRoles.detective ? Math.min(maxDetectives, detectiveCount) : 0;
  const framedCitizen = detectives > 0 ? reserveFramedCitizen : 0;
  const fixed = fixedBase + framedCitizen;
  const selectedTotal = mafia + fixed + (enabledRoles.detective ? detectiveCount : 0);
  return { mafia, doctor, lawyer, jailer, detectives, vigilante, witch, serialKiller, jester, cupid, escort, revealer, tracker, survivor, judge, switcher, framedCitizen, selectedTotal, valid: selectedTotal <= count, citizens: Math.max(0, count - mafia - fixed - detectives) };
}
function playerList(showConnection = true, allowKick = false, players = game.players) {
  return players.map((player) => `<div class="player ${player.alive ? '' : 'dead'}">${showConnection ? `<span title="${player.connected||player.isBot?discussionText('متصل','Online'):discussionText('غير متصل','Offline')}" class="dot ${player.connected||player.isBot ? 'on' : ''}"></span>` : ''}<span><b class="seat-id">${seatNumber(player.id)}</b> ${player.isBot?'🤖':player.alive?'👤':'☠️'} ${escapeHtml(player.name)}${showConnection&&player.connected===false&&!player.isBot&&player.alive?'<small>'+discussionText('غير متصل','Offline')+'</small>':''}${player.role?`<small>${roleLabel(player.role)}</small>`:''}${player.will?`<small>📜 ${escapeHtml(player.will)}</small>`:''}</span>${(hostToken||game.me?.isHost)&&player.alive&&!['lobby','finished'].includes(game.phase)?disciplineButtons(player):''}${allowKick?`<details class="player-management"><summary data-no-translate>${discussionText('إدارة','Manage')}</summary><button class="kick" aria-label="${discussionText('طرد','Remove')} ${escapeHtml(player.name)}" onclick="kickPlayer(${jsArg(player.id)})">${discussionText('طرد','Remove')}</button></details>`:''}${(hostToken||game.me?.isHost)&&game.phase!=='lobby'&&!player.isBot?`<button aria-label="${discussionText(player.muted?'إلغاء كتم':'كتم',player.muted?'Unmute':'Mute')} ${escapeHtml(player.name)}" aria-pressed="${!!player.muted}" class="mute-btn ${player.muted?'on':''}" onclick="mutePlayer(${jsArg(player.id)},${!player.muted})">${player.muted?'🔇':'🔊'}</button>`:''}</div>`).join('');
}

function setLobbyPane(pane) {
  if (!['room', 'setup', 'players'].includes(pane)) return;
  lobbyPane = pane;
  renderHost();
  focusLobbyStep();
}
function changeLobbyPlayerPage(amount) {
  lobbyPlayerPage = Math.max(0, lobbyPlayerPage + amount);
  renderHost();
}
function lobbyPlayers() {
  const perPage = rosterPageSize();
  const pages = Math.max(1, Math.ceil(game.players.length / perPage));
  lobbyPlayerPage = Math.min(lobbyPlayerPage, pages - 1);
  const players = game.players.slice(lobbyPlayerPage * perPage, (lobbyPlayerPage + 1) * perPage);
  const en = (localStorage.getItem('mafia-lang') || 'ar') === 'en';
  return `<div class="players lobby-roster">${playerList(true, true, players) || `<p class="muted lobby-empty" data-no-translate>${en ? 'Waiting for players to join' : 'بانتظار دخول اللاعبين'}</p>`}</div>${pages > 1 ? `<nav class="roster-pages" aria-label="${en ? 'Player pages' : 'صفحات اللاعبين'}" data-no-translate><button type="button" ${lobbyPlayerPage === 0 ? 'disabled' : ''} onclick="changeLobbyPlayerPage(-1)">${en ? 'Previous' : 'السابق'}</button><span>${lobbyPlayerPage + 1} / ${pages}</span><button type="button" ${lobbyPlayerPage === pages - 1 ? 'disabled' : ''} onclick="changeLobbyPlayerPage(1)">${en ? 'Next' : 'التالي'}</button></nav>` : ''}`;
}
function lobbyPaneTabs() {
  const en = (localStorage.getItem('mafia-lang') || 'ar') === 'en';
  return `<nav class="lobby-pane-tabs" aria-label="${en ? 'Lobby sections' : 'أقسام الغرفة'}" data-no-translate>${[['room', en ? 'Room' : 'الغرفة'], ['setup', en ? 'Setup' : 'الإعداد'], ['players', en ? 'Players' : 'اللاعبون']].map(([pane, label]) => `<button type="button" aria-pressed="${lobbyPane === pane}" onclick="setLobbyPane('${pane}')">${label}${pane === 'players' ? ` (${game.players.length})` : ''}</button>`).join('')}</nav>`;
}
function eventCards() {
  const detailedCauses=new Set([...publicExits().map(player=>player.reason),...publicSaves().map(save=>save.key)]);
  const events = String(game.lastEvent || '').split(',').filter(event=>event&&event!=='detective_only_night'&&event!=='duel_tie'&&!detailedCauses.has(event));
  const kids={mafia_kill:'🌙 اختار الفريق الغامض لاعبًا للخروج.',mafia_skipped:'🌙 لم يختر الفريق الغامض أحدًا.',mafia_disabled:'🌙 هذه اللعبة بدون اختيار ليلي للفريق الغامض.',mafia_delayed:'🌙 تبدأ اختيارات الفريق الغامض من الليلة الثانية.',doctor_saved:'🛡️ حمى الحارس اللاعب.',vote_eliminated:'🗳️ خرج اللاعب باختيار المجموعة.'};
  return events.map((event) => { const delayed = event === 'mafia_delayed' ? `🌙 لا يوجد اغتيال مافيا هذه الليلة. يبدأ من الليلة ${game.enabledRoles?.mafia_kill_start_round || 1}.` : null; return `<div class="event announcement-event ${event.endsWith('saved')?'announcement-saved':''}" role="status">${delayed || (game.enabledRoles?.kids_mode&&(kids[event])?kids[event]:(eventText[event] || escapeHtml(event)))}</div>`; }).join('');
}

function applyPreset(kind) {
  const simpleRules = { lawyer: false, jailer: false, vigilante: false, witch: false, serial_killer: false, jester: false, cupid: false, revealer: false, escort: false, framed_citizen: false, tracker: false, survivor: false, judge: false, switcher: false };
  const standardRules = { kids_mode: false, reveal_dead_roles: false, allow_no_vote: true, full_trial: true, godfather_innocent: true, mafia_kill_start_round: 2, mafia_kill_mode: 'after_first', mafia_kill_enabled: true };
  const presets = {
    quick: { mafia: Math.max(1, Math.round(game.players.length / 4)), detective: 1, roles: { ...simpleRules, ...standardRules, doctor: true, detective: true } },
    balanced: { mafia: Math.max(1, Math.round(game.players.length / 3)), detective: 1, roles: { ...simpleRules, ...standardRules, doctor: true, detective: true, lawyer: game.players.length >= 7, jailer: game.players.length >= 6 } },
    pro: { mafia: Math.max(1, Math.round(game.players.length / 3)), detective: 1, roles: { ...simpleRules, ...standardRules, doctor: true, detective: true, lawyer: true, jailer: true, vigilante: game.players.length >= 9, jester: game.players.length >= 10, escort: game.players.length >= 11 } },
    chaos: { mafia: Math.max(1, Math.round(game.players.length / 3)), detective: 1, roles: { ...simpleRules, ...standardRules, doctor: true, detective: true, jailer: true, vigilante: true, witch: true, serial_killer: true, jester: true, cupid: true, revealer: true, escort: true } },
    kids: { mafia: Math.min(2, Math.max(1, Math.round(game.players.length / 4))), detective: 1, roles: { ...simpleRules, kids_mode:true, doctor: game.players.length >= 5, detective: game.players.length >= 4, reveal_dead_roles:true, allow_no_vote:true, full_trial:false, godfather_innocent:false, mafia_kill_start_round:2, mafia_kill_mode:'after_first', mafia_kill_enabled:true } },
  };
  const preset = presets[kind]; if (!preset) return;
  mafiaCount = preset.mafia; detectiveCount = preset.detective;
  enabledRoles = normalizeEnabledRoles({ ...enabledRoles, ...preset.roles, kids_mode: kind === 'kids' });
  schedulePreferenceSave(); setSetupStep(3);
}
function toggleOption(key){if(key==='kids_mode'&&!enabledRoles.kids_mode){applyPreset('kids');setupStep=3;return}enabledRoles[key]=!enabledRoles[key];schedulePreferenceSave();renderHost()}
function changeMafiaKillStart(amount){const rounds=[0,2,3,4,5,6,7,8,9,10];const current=normalizeEnabledRoles(enabledRoles).mafia_kill_start_round;enabledRoles.mafia_kill_start_round=rounds[Math.max(0,Math.min(rounds.length-1,rounds.indexOf(current)+amount))];enabledRoles=normalizeEnabledRoles(enabledRoles);schedulePreferenceSave();renderHost()}
function setupCards(roles) {
  return [['mafia_boss','👑',enabledRoles.kids_mode?'قائد الفريق الغامض':'زعيم المافيا',Math.min(1,roles.mafia),true],
    ['mafia','◆',enabledRoles.kids_mode?'الفريق الغامض':'فرد المافيا',Math.max(0,roles.mafia-1),true],
    ['doctor','🩺','الطبيب',roles.doctor],
    ['detective','🕵️','المحقق',roles.detectives],
    ['framed_citizen','🕶️','المواطن المشبوه',roles.framedCitizen],
    ['tracker','🦉','المتعقّب',roles.tracker],
    ['survivor','🛡️','الناجي',roles.survivor],
    ['judge','⚖️','القاضي',roles.judge],
    ['switcher','🔄','المبدّل',roles.switcher],
    ['lawyer','⚖️','المحامي',roles.lawyer],
    ['jailer','🔐','السجّان',roles.jailer],
    ['vigilante','🎯','القناص',roles.vigilante],
    ['witch','🧪','الساحرة',roles.witch],
    ['serial_killer','🩸','القاتل المتسلسل',roles.serialKiller],
    ['jester','🃏','المهرج',roles.jester],
    ['revealer','📡','الكاشف',roles.revealer],
    ['cupid','💘','كيوبيد',roles.cupid],
    ['escort','🚫','المعطّل',roles.escort],
    ['citizen','🏘️','المواطن',roles.citizens,true]];
}

// Keep the QR local and reuse it across lobby updates.
let roomQrUrl = '', roomQrImage = '';
function roomQrSource(url) {
  if(typeof qrcode!=='function') {
    loadFeatureScript('/qrcode.js').then(()=>{
      if(game?.phase!=='lobby')return;
      const currentUrl=`${location.origin}/game.html?room=${game.code}`;
      document.querySelectorAll('.host-lobby img.qr').forEach(image=>image.src=roomQrSource(currentUrl));
    }).catch(()=>{});
    return 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  }
  if (roomQrUrl !== url) {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    roomQrImage = qr.createDataURL(5, 20);
    roomQrUrl = url;
  }
  return roomQrImage;
}

async function openRoomQr() {
  if(game?.phase!=='lobby'||!/^\d{4}$/.test(String(game.code||'')))return;
  const code=String(game.code),url=`${location.origin}/game.html?room=${code}`;
  openSheet(discussionText('باركود دخول الغرفة','Room join QR code'),`<div class="room-qr-content" data-no-translate><p class="room-qr-status" role="status">${discussionText('جاري تجهيز الباركود…','Preparing the QR code…')}</p><button type="button" class="room-qr-dismiss" aria-label="${discussionText('إغلاق باركود الغرفة','Close room QR code')}" onclick="closeSheet()"><img class="room-qr-large" hidden alt=""></button></div>`);
  const sheet=document.querySelector('.game-sheet');if(!sheet)return;sheet.classList.add('room-qr-sheet');sheet.dataset.roomCode=code;
  sheet.querySelector('.room-qr-dismiss').focus({preventScroll:true});
  try{
    if(typeof qrcode!=='function')await loadFeatureScript('/qrcode.js');
    if(!sheet.isConnected||game?.phase!=='lobby'||String(game.code)!==code)return;
    if(typeof qrcode!=='function')throw Error('QR unavailable');
    const image=sheet.querySelector('.room-qr-large');image.src=roomQrSource(url);image.hidden=false;
    sheet.querySelector('.room-qr-status').textContent='';
  }catch{
    if(sheet.isConnected)sheet.querySelector('.room-qr-status').textContent=discussionText('تعذر تجهيز الباركود. أغلق الشاشة وحاول مرة ثانية.','Could not prepare the QR code. Close and try again.');
  }
}

function morningRoster(players) {
  return players.map(p=>{
    const name=escapeHtml(p.name);
    const number=seatNumber(p.id);
    const info=[p.connected===false&&!p.isBot?discussionText('غير متصل','Offline'):'',p.isBot?discussionText('بوت','Bot'):'',p.muted?discussionText('مكتوم','Muted'):'',p.warningCount?'⚠️ '+Number(p.warningCount):''].filter(Boolean);
    return `<div class="morning-seat" data-offline="${p.connected===false&&!p.isBot}" data-seat="${number}" data-no-translate>
      <span class="seat-number">${number}</span>
      <div><bdi>${name}</bdi>${info.length?'<small>'+info.join(' · ')+'</small>':''}</div>
      <button type="button" aria-label="${discussionText('إدارة','Manage')} ${name}" onclick="openMorningPlayer(${jsArg(p.id)})">⋯</button>
    </div>`;
  }).join('');
}
function openDeskList(event){
  if(!window.matchMedia('(max-width:760px)').matches)return;
  event.preventDefault();
  const source=event.currentTarget.parentElement;
  const list=source.querySelector('.players,.timeline');
  openSheet(escapeHtml(event.currentTarget.innerText),`<div class="desk-list" data-no-translate>${list.innerHTML}</div>`);
  document.querySelector('.desk-list').dataset.context=actionContext();
}
function openMorningPlayer(id){
  const player=game?.players.find(p=>p.id===id&&p.alive);
  if(!player||game.phase!=='day'||!(hostToken||game.me?.isHost))return;
  const t=discussionText,target=jsArg(id);
  openSheet(escapeHtml(player.name),`<div class="morning-actions" data-no-translate>
    ${player.isBot?'':`<button class="btn wide" onclick="closeSheet();mutePlayer(${target},${!player.muted})">🔊 ${player.muted?t('إلغاء الكتم','Unmute'):t('كتم اللاعب','Mute player')}</button>`}
    <button class="btn wide" onclick="openDiscipline(${target},'warnPlayer')">⚠️ ${t('إنذار اللاعب','Warn player')}</button>
    <button class="btn danger wide" onclick="openDiscipline(${target},'expelPlayer')">⛔ ${t('استبعاد اللاعب','Expel player')}</button>
  </div>`);
  const actions=document.querySelector('.morning-actions');
  actions.dataset.player=id;
  actions.dataset.context=actionContext();
  actions.dataset.muted=String(!!player.muted);
}
function renderHostContent() {
  const list=document.querySelector('.desk-list');
  if(list&&list.dataset.context!==actionContext())closeSheet();
  const actions=document.querySelector('.morning-actions');
  if(actions){
    const current=game.players.find(p=>p.id===actions.dataset.player);
    if(!current?.alive||actionContext()!==actions.dataset.context||String(!!current.muted)!==actions.dataset.muted)closeSheet();
  }
  setRoomTag();
  if (game.phase === 'lobby') {
    const roles = roleDistribution();
    const joinUrl = `${location.origin}/game.html?room=${game.code}`;
    $('#app').innerHTML = `${phaseBar()}${lobbyPaneTabs()}<div class="grid host-lobby" data-pane="${lobbyPane}"><aside class="lobby-side"><div class="card hero lobby-join"><div class="lobby-join-details"><span class="resume-eyebrow">دعوة إلى المباراة</span><div class="code">${game.code}</div><p class="muted">امسح الباركود للدخول مباشرة</p></div><button class="room-qr-trigger" type="button" onclick="openRoomQr()" aria-label="${discussionText('تكبير باركود دخول الغرفة','Enlarge room join QR code')}"><img class="qr" width="240" height="240" src="${roomQrSource(joinUrl)}" alt="" aria-hidden="true"><span>${discussionText('اضغط لتكبير الباركود','Tap to enlarge the QR code')}</span></button><div class="actions center"><button class="btn" onclick="shareRoom()">↗ مشاركة الغرفة</button><button class="btn" onclick="joinHostSeat()">العب مع أصحابك</button><button class="btn" onclick="fillBots()">🤖 إضافة بوتات</button><button class="btn" onclick="showModeration()">🛡️ الإدارة</button>${delegatedHostMode?'<button class="btn" onclick="toggleDelegatedHost()">👤 العودة لدوري</button>':''}</div></div><div class="card lobby-players"><div class="toolbar"><h2>اللاعبون (${game.players.length})</h2><span class="connection-count">${game.players.filter((p)=>p.connected||p.isBot).length} جاهز</span></div>${lobbyPlayers()}</div></aside><section class="studio" data-no-translate data-step="${setupStep}">${setupPanel(roles)}</section></div>`;
    return;
  }
  if (game.phase === 'paused') {
    $('#app').innerHTML = `${phaseBar()}<div class="card hero"><div class="role-title">⏸️ المباراة متوقفة</div><p>يمكن متابعة المباراة من المرحلة نفسها.</p><button class="btn red" onclick="hostAction('togglePause')">▶️ متابعة المباراة</button></div>`;
    return;
  }
  if (game.phase === 'reveal') {
    const ready = game.roleReadyCount || 0, total = game.players.length;
    $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">👁️ تأكيد الأدوار</div><div class="counter">${ready} / ${total}</div><p>كل لاعب يشاهد دوره سرًا ثم يضغط «فهمت دوري».</p><div class="progress"><span style="width:${total?ready/total*100:0}%"></span></div><button class="btn red wide" ${ready<total?'disabled':''} onclick="hostAction('beginNight')">🌙 بدء الليلة الأولى</button></div><div class="card"><h2>حالة اللاعبين</h2><div class="players">${playerList()}</div></div></div>`;
    return;
  }
  if (game.phase === 'night') {
    const morningAvailable=canAnnounceMorning();
    $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">🌙 الليلة ${game.round}</div><p data-no-translate>${discussionText('الجميع يثبت اختياره سرًا. بعد المهلة يمكن إعلان الصباح دون اختيارات المتأخرين.','Everyone makes a private choice. After the timer, morning can be announced without late choices.')}</p><div class="status ${morningAvailable?'':'wait'}" role="status" data-host-night-status data-no-translate>${hostNightStatus()}</div><button class="btn red wide" ${morningAvailable ? '' : 'disabled'} data-timeout-action="resolveNight" onclick="hostAction('resolveNight')">${discussionText('إعلان الصباح','Announce morning')}</button></div><div><div class="card">${eventCards()}<h2>حالة اللاعبين</h2><div class="players">${playerList()}</div></div></div></div>`;
    return;
  }
  if (game.phase === 'day') {
    const hasLawyer=game.players.some(player=>player.alive&&player.role==='lawyer'),hasJailer=game.players.some(player=>player.alive&&player.role==='jailer');
    const ready = !game.duelWindow && (game.duel || (game.lawyerReady && game.jailerReady) || phaseTimeExpired()) && clientDiscussion().complete;
    const listed=new Set(visibleEliminations().map(p=>p.id));
    const deaths = (game.lastDeaths || []).filter(id=>!listed.has(id)).map((id) => `<div class="event danger-text">☠️ ${escapeHtml(nameOf(id))}</div>`).join('');
    const lawyerState=hasLawyer?`<div class="status ${game.lawyerReady ? '' : 'wait'}">${game.lawyerReady ? 'المحامي جاهز ✅' : 'بانتظار حماية المحامي…'}</div>`:'';
    const jailerState=hasJailer?`<div class="status ${game.jailerReady ? '' : 'wait'}">${game.jailerReady ? 'السجّان اختار السجين ✅' : 'بانتظار اختيار السجّان…'}</div>`:'';
    const living=alivePlayers(), t=discussionText;
    const key=escapeHtml(JSON.stringify([game.code,game.matchId,game.round]));
    const calm=game.lastEvent!=='duel_tie'&&!listed.size&&!deaths&&!publicSaves().length?'<div class="status calm-night">🛡️ '+t('لم يُستبعد أحد هذه الليلة','No one was eliminated tonight')+'</div>':'';
    $('#app').innerHTML = `${phaseBar()}<section class="card hero morning-host">
      <div class="morning-content">
        <div class="morning-main">
          <section class="morning-results" tabindex="0" aria-label="${game.lastEvent==='duel_tie'||duelLawyerSave()?t('نتيجة المبارزة','Duel result'):t('نتيجة الليل','Night results')}">
            ${game.duel?`<div class="status" data-no-translate><strong>${duelMatchup()}</strong> · ${t('٣٠ ثانية لكل طرف','30 seconds each')}</div>`:''}
            ${eliminationNotice()}${deaths}${game.duel?'':calm+eventCards()}
            ${!game.duel&&!game.duelWindow&&(lawyerState||jailerState)?`<div class="morning-role-status">${lawyerState}${jailerState}</div>`:''}
          </section>
          <div class="morning-discussion">${discussionPanel(true)}</div>
          <footer class="morning-footer"><button class="btn gold wide" data-discussion-vote ${ready?'':'disabled'} onclick="hostAction('startVote')">${game.duel?t('تصويت المبارزة','Duel vote'):t('بدء التصويت','Start voting')}</button></footer>
        </div>
        <aside class="morning-aside">
          <details class="morning-roster" ${window.matchMedia?.('(min-width:761px)').matches?'open':''} data-disclosure-key="roster-${key}">
            <summary onclick="openDeskList(event)" data-no-translate><h2>${t('الأحياء','Alive')} <b dir="ltr">${living.length} / ${game.players.length}</b></h2></summary>
            <div class="players" tabindex="0" aria-label="${t('اللاعبون الأحياء','Living players')}">${morningRoster(living)}</div>
          </details>
          <details class="morning-history" data-disclosure-key="history-${key}">
            <summary onclick="openDeskList(event)"><h2>${t('سجل الأحداث','Event history')}</h2></summary>
            <div class="timeline" tabindex="0" aria-label="${t('سجل الأحداث','Event history')}">${historyCards() || '<p class="muted">ستظهر أحداث المباراة هنا.</p>'}</div>
          </details>
        </aside>
      </div>
    </section>`;
    return;
  }
  if (game.phase === 'nomination') {
    const alive = alivePlayers().length;
    $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">☝️ ترشيح متهم</div><div class="counter">${game.voteCount} / ${alive}</div><p>${game.enabledRoles?.public_voting?'الترشيح علني: يظهر من صوّت لمن.':'كل لاعب يرشّح شخصًا سرًا.'} بعد المهلة يُحسب غير المصوّت ممتنعًا.</p><button class="btn red wide" ${game.voteCount<alive&&!phaseTimeExpired()?'disabled':''} data-timeout-action="resolveVote" onclick="hostAction('resolveVote')">اختيار المتهم</button></div><div class="card"><h2>الأحياء</h2><div class="players">${playerList(false, false, alivePlayers())}</div></div></div>`;
    return;
  }
  if (game.phase === 'trial') {
    $('#app').innerHTML = `${phaseBar()}<div class="card hero trial-stage"><div class="role-title">⚖️ المتهم</div><div class="accused-name">${escapeHtml(nameOf(game.accusedPlayer))}</div><p>وقت الدفاع. المتهم يتحدث والبقية يستمعون.</p><button class="btn gold wide" onclick="hostAction('advanceVerdict')">الانتقال إلى الحكم</button></div>`;
    return;
  }
  if (game.phase === 'verdict') {
    const alive = Math.max(0,alivePlayers().length-1);
    $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">🔨 الحكم</div><h1>${escapeHtml(nameOf(game.accusedPlayer))}</h1><div class="counter">${game.voteCount} / ${alive}</div><p>إدانة أو براءة؟ بعد المهلة يُحسب غير المصوّت ممتنعًا.</p><button class="btn red wide" ${game.voteCount<alive&&!phaseTimeExpired()?'disabled':''} data-timeout-action="resolveVote" onclick="hostAction('resolveVote')">إعلان الحكم</button></div><div class="card"><h2>حالة المصوتين</h2><div class="players">${playerList(false)}</div></div></div>`;
    return;
  }
  if (game.phase === 'vote') {
    const alive = eligibleVoteCount();
    if(game.duel){
      const t=discussionText;
      $('#app').innerHTML=`${phaseBar()}<div class="grid">
        <div class="card hero" data-no-translate>
          <div class="role-title">${t('تصويت المبارزة','Duel vote')}</div>
          <h2>${duelMatchup()}</h2>
          <div class="counter"><bdi dir="ltr">${game.voteCount} / ${alive}</bdi></div>
          <p>${t('يصوّت باقي الأحياء. إذا تعادلوا أو أنقذ المحامي أحدهم، نرجع للنقاش والتصويت العادي.','Only the other living players vote. A tie or a lawyer save brings everyone back to regular discussion and voting.')}</p>
          <button class="btn red wide" ${game.voteCount<alive&&!phaseTimeExpired()?'disabled':''} data-timeout-action="resolveVote" onclick="hostAction('resolveVote')">${t('كشف النتيجة','Reveal result')}</button>
        </div>
        <div class="card"><h2 data-no-translate>${t('اللاعبون','Players')}</h2><div class="players">${playerList(false)}</div></div>
      </div>`;
      return;
    }
    $('#app').innerHTML = `${phaseBar()}<div class="grid"><div class="card hero"><div class="role-title">${game.enabledRoles?.public_voting?'🗳️ التصويت العلني':'🗳️ التصويت السري'}</div><div class="counter">${game.voteCount} / ${alive}</div><p>بعد انتهاء المهلة يستطيع المضيف كشف النتيجة؛ غير المصوّت يُحسب ممتنعًا.</p><button class="btn red wide" ${game.voteCount < alive && !phaseTimeExpired() ? 'disabled' : ''} data-timeout-action="resolveVote" onclick="hostAction('resolveVote')">كشف النتيجة</button></div><div class="card"><h2>اللاعبون</h2><div class="players">${playerList(false)}</div></div></div>`;
    return;
  }
  if(game.phase==='finished'&&game.matchReview){
    $('#app').innerHTML=phaseBar()+matchReviewCard(false,true);
    return;
  }
  const fallback = game.matchReview ? '' : `<div class="card hero"><div class="role-title">${winnerTitle()}</div>
    <div class="players final-roles">${game.players.map(player=>`<div class="player"><span>${escapeHtml(player.name)} — ${roleNames[player.role] || ''}</span></div>`).join('')}</div></div>`;
  $('#app').innerHTML = `${phaseBar()}${fallback}${matchReviewCard()}
    <div class="actions center"><button class="btn red" onclick="startGame()">🔄 إعادة مباراة</button><button class="btn" onclick="returnToLobby()">👥 العودة للردهة وتغيير اللاعبين</button><button class="btn" onclick="shareResult()">↗ مشاركة النتيجة</button><button class="btn" onclick="home()">الرئيسية</button></div>
    <div class="card"><h2>سجل المباراة</h2><div class="timeline">${historyCards()||'<p class="muted">ستظهر أحداث المباراة هنا.</p>'}</div></div>`;
}
function winnerTitle() {
  if (game.winner === 'draw') return discussionText('⚖️ تعادل — لم يبقَ أحد حيًا','⚖️ Draw — no survivors');
  if (game.winner === 'cancelled') return '⛔ انتهت المباراة بدون نتيجة';
  if (game.winner === 'mafia') return `🔴 فازت المافيا${game.survivorWinner?` · 🛡️ وفاز الناجي ${escapeHtml(nameOf(game.survivorWinner))} معها`:''}`;
  if (game.winner === 'jester') return `🃏 فاز المهرج${game.winnerPlayer ? `: ${escapeHtml(nameOf(game.winnerPlayer))}` : ''}`;
  if (game.winner === 'serial_killer') return '🩸 فاز القاتل المتسلسل';
  if (game.winner === 'survivor') return `🛡️ فاز الناجي${game.winnerPlayer ? `: ${escapeHtml(nameOf(game.winnerPlayer))}` : ''}`;
  return `🏘️ فازت القرية${game.survivorWinner?` · 🛡️ وفاز الناجي ${escapeHtml(nameOf(game.survivorWinner))} معها`:''}`;
}
function changeSetting(key, amount, min, max) {
  if (key === 'mafiaCount') mafiaCount = Math.min(max, Math.max(min, mafiaCount + amount));
  if (key === 'detectiveCount') detectiveCount = Math.min(max, Math.max(min, detectiveCount + amount));
  if (key === 'detectiveQuestions') detectiveQuestions = detectiveQuestionCount(detectiveQuestions + amount);
  schedulePreferenceSave(); renderHost();
}
function toggleRole(role) {
  if (!Object.prototype.hasOwnProperty.call(enabledRoles, role)) return;
  enabledRoles[role] = !enabledRoles[role];
  schedulePreferenceSave(); renderHost();
}
function toggleGodfatherReveal() {
  enabledRoles.godfather_innocent = !enabledRoles.godfather_innocent;
  schedulePreferenceSave(); renderHost();
}

function setVotingVisibility(value) { enabledRoles.public_voting = value === true; schedulePreferenceSave(); renderHost(); }
let lifecycleRequestPending = false;
async function leaveRoom() {
  if (lifecycleRequestPending || !game) return;
  if (!confirm('مغادرة الغرفة نهائيًا؟ ستفقد مقعدك في هذه المباراة. إغلاق الصفحة مؤقتًا يحفظ مقعدك.')) return;
  lifecycleRequestPending = true;
  try {
    const code = game.code;
    await withBusy('جاري مغادرة الغرفة…', () => api({action:'leave',code,
      lifecycleVersion:game.lifecycleVersion,hostToken,id:playerId,playerToken}));
    pollingEpoch++;
    clearTimeout(pollTimer);
    localStorage.removeItem(sessionKey(code));
    clearSession();
    hostToken='';playerToken='';playerId='';delegatedHostMode=false;
    home();
  } catch {
    alert('لم تتأكد المغادرة. جلستك محفوظة؛ أعد المحاولة بعد عودة الاتصال.');
  } finally { lifecycleRequestPending = false; }
}
async function returnToLobby() {
  if (lifecycleRequestPending || !game || game.phase === 'lobby') return;
  if (!confirm('ترجع كل اللاعبين للوبي؟ سيتم إلغاء القيم الحالي ومسح الأدوار والاختيارات، مع بقاء اللاعبين في الغرفة.')) return;
  lifecycleRequestPending = true;
  try {
    if(game.phase!=='finished')game=await api({action:'endGame',code:game.code,lifecycleVersion:game.lifecycleVersion,hostToken,id:playerId,playerToken});
    const next = await withBusy('جاري تجهيز ردهة الانتظار…', () => api({
      action:'returnToLobby', code:game.code, lifecycleVersion:game.lifecycleVersion,
      hostToken, id:playerId, playerToken
    }));
    game = next;
    localHistory = [];
    localStorage.removeItem(`mafia-history-${game.code}`);
    setupStep = 1;
    renderHost();
  } catch (error) {
    alert(error.code === 'STALE_GAME' ? 'تغيّرت حالة الغرفة. انتظر تحديث الشاشة.' : 'تعذر الرجوع للردهة، حاول مجددًا.');
  } finally { lifecycleRequestPending = false; }
}
async function startGame() {
  if (lifecycleRequestPending) return;
  lifecycleRequestPending = true;
  enabledRoles.phase_seconds=phaseDuration;
  try {
    if(enabledRoles.automatic_game&&!await joinHostSeat())return;
    game = await withBusy('جاري توزيع الأدوار… / Dealing roles…', () => api({ action: 'start', code: game.code, lifecycleVersion:game.lifecycleVersion, hostToken, id:playerId, playerToken, mafiaCount, detectiveCount, detectiveQuestions, enabledRoles }));
    // Start responses are host-oriented; fetch this player's private role before rendering.
    if(game.enabledRoles?.automatic_game&&playerId)game=await api({action:'state',code:game.code,id:playerId,playerToken,hostToken});
    localHistory = []; localStorage.removeItem(`mafia-history-${game.code}`);
    signalPhase(); rememberEvent();
    renderHost();
  } catch (error) { alert(hostCodeError(error)||(error.code === 'STALE_GAME' ? 'تغيّرت حالة الغرفة. انتظر تحديث الشاشة ثم حاول مجددًا.' : 'تأكد من وجود لاعبين كافين / Check player count')); }
  finally { lifecycleRequestPending = false; }
}
async function restartGame() {
  if (lifecycleRequestPending || !game || ['lobby','finished'].includes(game.phase)) return;
  if (!confirm(discussionText('إعادة القيم الآن؟ ستُلغى الجولة الحالية وتتوزع أدوار جديدة على نفس اللاعبين.','Restart now? Current progress will be lost and new roles will be dealt to the same players.'))) return;
  lifecycleRequestPending = true;
  try {
    game = await withBusy('جاري إعادة القيم وتوزيع الأدوار…', () => api({
      action:'restart', code:game.code, lifecycleVersion:game.lifecycleVersion,
      hostToken, id:playerId, playerToken, mafiaCount:game.mafiaCount,
      detectiveCount:game.detectiveCount, detectiveQuestions:game.detectiveQuestions,
      enabledRoles:normalizeEnabledRoles(game.enabledRoles)
    }));
    localHistory = []; localStorage.removeItem(`mafia-history-${game.code}`);
    closeSheet(); signalPhase(); rememberEvent(); renderHost();
  } catch (error) {
    alert(hostCodeError(error)||(error.code === 'STALE_GAME' ? 'تغيّرت حالة الغرفة. انتظر تحديث الشاشة ثم حاول مجددًا.' : 'تعذرت إعادة القيم، حاول مجددًا.'));
  } finally { lifecycleRequestPending = false; }
}
async function hostAction(action) {
  try { const previous=game; game = await api({ action, code: game.code, hostToken, id:playerId, playerToken }); if(previous.phase!==game.phase||(!previous.duel&&game.duel&&game.phase==='day'))signalPhase(); rememberEvent(); renderHost(); }
  catch (error) { alert(error.code === 'STALE_GAME' ? 'تغيّرت حالة الغرفة أثناء الطلب. انتظر تحديث الشاشة ثم حاول مجددًا.' : error.code === 'WAITING_ACTIONS' ? 'بانتظار بقية اختيارات الليل' : 'بانتظار بقية اللاعبين'); }
}
async function kickPlayer(target){if(!confirm(discussionText('طرد اللاعب ','Remove player ')+nameOf(target)+discussionText(' من الغرفة؟ سيحتاج إلى الدخول مجددًا.',' from the room? They will need to rejoin.')))return;try{game=await api({action:'kick',code:game.code,hostToken,id:playerId,playerToken,target});renderHost()}catch{alert('تعذر طرد اللاعب')}}
async function addBot(){try{game=await api({action:'addBot',code:game.code,hostToken,id:playerId,playerToken});renderHost()}catch{alert('تعذر إضافة البوت')}}
async function fillBots(target){const chosen=target===undefined?prompt(discussionText('كم عدد اللاعبين الإجمالي؟ (2 إلى 20)','How many total players? (2 to 20)'),String(Math.max(8,game.players.length))):target;const desired=Math.max(2,Math.min(20,Number(chosen)||8));if(desired<game.players.length){alert(discussionText('العدد المطلوب أقل من عدد الموجودين. غادر بعض اللاعبين أولًا.','The requested total is below the current player count. Remove players first.'));return;}while(game.players.length<desired){const before=game.players.length;await addBot();if(game.players.length<=before)break;}renderHost()}
async function mutePlayer(target,muted){try{game=await api({action:'mute',code:game.code,hostToken,id:playerId,playerToken,target,muted});renderHost()}catch{alert('تعذر تعديل الكتم')}}
async function endGame(){if(!confirm(discussionText('إنهاء المباراة نهائيًا؟ لن تتمكن من استكمال هذه الجولة. للإيقاف المؤقت استخدم زر الإيقاف.','End this match permanently? This round cannot be resumed. Use Pause for a temporary break.')))return;try{game=await api({action:'endGame',code:game.code,hostToken,id:playerId,playerToken});closeSheet();renderHost()}catch{alert('تعذر إنهاء المباراة')}}
async function transferHost(target){if(!confirm('تسليم تحكم المضيف لهذا اللاعب؟'))return;try{game=await api({action:'transferHost',code:game.code,hostToken,id:playerId,playerToken,target});alert('تم تسليم التحكم ✅');renderHost()}catch{alert('تعذر نقل التحكم')}}
async function createReplacement(target){try{const result=await api({action:'createReplacement',code:game.code,hostToken,id:playerId,playerToken,target});await copyText(result.replacementCode);alert(`رمز استبدال ${result.target.name}: ${result.replacementCode}\nصالح 15 دقيقة وتم نسخه.`)}catch{alert('تعذر إنشاء رمز الاستبدال')}}
async function restoreSnapshot(snapshotId){if(!confirm('استعادة هذه المرحلة؟ سيتم حفظ الوضع الحالي أولًا.'))return;try{game=await api({action:'restoreSnapshot',code:game.code,hostToken,id:playerId,playerToken,snapshotId});renderHost()}catch{alert('تعذر استعادة النسخة')}}
async function showModeration(){try{const auth={code:game.code,hostToken,id:playerId,playerToken};const [log,status,saved]=await Promise.all([api({action:'moderationLog',...auth}),api({action:'systemStatus',...auth}),api({action:'listSnapshots',...auth})]);const reports=log.reports||[],snapshots=saved.snapshots||[];closeSheet();$('#app').innerHTML=`${phaseBar()}<div class="card"><div class="toolbar"><h1>🛡️ إدارة اللعبة</h1><button class="btn" onclick="renderHost()">رجوع</button></div><div class="stat-grid"><div><b>${status.spectators}</b><span>متفرج</span></div><div><b>${status.snapshots}</b><span>نسخة</span></div><div><b>${status.averageMs}</b><span>ms</span></div></div><h2>اللاعبون</h2><div class="admin-list">${game.players.filter(p=>!p.isBot).map(p=>`<div class="player"><span>${p.connected?'🟢':'⚪'} ${escapeHtml(p.name)}</span>${p.alive&&!['lobby','finished'].includes(game.phase)?disciplineButtons(p):''}<button class="mini-action" aria-label="${discussionText('نقل الاستضافة إلى','Transfer hosting to')} ${escapeHtml(p.name)}" onclick="transferHost(${jsArg(p.id)})">👑</button><button class="mini-action" aria-label="${discussionText('استبدال اللاعب','Replace player')} ${escapeHtml(p.name)}" onclick="createReplacement(${jsArg(p.id)})">🔄</button></div>`).join('')}</div><h2>النسخ التلقائية</h2>${snapshots.map(s=>`<div class="report"><b>${phaseIcon(s.phase)} الجولة ${s.round}</b><span>${new Date(s.created_at).toLocaleTimeString()}</span><button class="btn" onclick="restoreSnapshot(${s.id})">استعادة</button></div>`).join('')||'<p class="muted">ستُحفظ نسخة قبل نتائج الليل والتصويت.</p>'}<h2>البلاغات</h2>${reports.map(r=>`<div class="report"><b>${escapeHtml(nameOf(r.reporter_id))} ← ${escapeHtml(nameOf(r.target_id))}</b><p>${escapeHtml(r.reason)}</p></div>`).join('')||'<p class="muted">لا توجد بلاغات.</p>'}</div>`}catch{alert('تعذر تحميل لوحة الإدارة')}}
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
// VisualViewport follows mobile keyboards that do not resize the layout viewport.
function syncVisibleViewport(){
 const viewport=window.visualViewport;
 document.documentElement.style.setProperty('--visible-height',`${viewport?.height||innerHeight}px`);
 document.documentElement.style.setProperty('--visible-top',`${viewport?.offsetTop||0}px`);
 const focused=document.activeElement;
 if(focused?.matches('input,textarea,select')&&focused.closest('.game-sheet'))requestAnimationFrame(()=>focused.scrollIntoView({block:'nearest'}));
}
window.visualViewport?.addEventListener('resize',syncVisibleViewport);
window.visualViewport?.addEventListener('scroll',syncVisibleViewport);
window.addEventListener('resize',syncVisibleViewport);
syncVisibleViewport();
function mountPlayerTools(){
  if(!game?.me?.alive||['lobby','reveal','finished'].includes(game.phase)||document.querySelector('.player-tools'))return;
  if(document.querySelector('#app > .seat-phase') && compactSeat.matches){
    mountCompactSeat();
    return;
  }
  const canChat=game.phase!=='day'&&chatAllowed();
  const tools=document.createElement('div');tools.className='player-tools';tools.innerHTML=`${game.me.isHost?'<button type="button" onclick="toggleDelegatedHost()">👑 إدارة الغرفة / Host controls</button>':''}<button type="button" class="seat-roster-button" onclick="showSeatRoster()">👤 اللاعبون / Players</button><button type="button" onclick="openWill()">📜 وصيتي / My will</button>${canChat?`<button type="button" data-chat-button onclick="openChat()">💬 محادثة / Chat ${chatHasUnread()?' 🔴':''}</button>`:''}<button type="button" onclick="openReport()">🚩 إبلاغ المضيف / Report to host</button>`;document.querySelector('#app').appendChild(tools);
}
function showSeatRoster(){
  if(!game?.players?.length)return;
  const t=discussionText,players=game.players;
  openSheet(t('اللاعبون','Players'),`<section class="seat-roster" data-no-translate>
    <p>${t('داخل اللعب','Still playing')} <bdi dir="ltr">${players.filter(p=>p.alive).length} / ${players.length}</bdi></p>
    ${players.map(p=>`<div><bdi><span class="seat-id">${seatNumber(p.id)}</span> ${escapeHtml(p.name)}${p.id===game.me?.id?t(' (أنت)',' (You)'):''}</bdi><span>${!p.alive?t('خارج اللعب','Out'):p.connected||p.isBot?t('متصل','Online'):t('غير متصل','Offline')}</span></div>`).join('')}
  </section>`);
  pageSeatList(document.querySelector('.seat-roster'),':scope > div',Math.max(2,Math.floor((innerHeight-235)/58)));
}
function toggleDelegatedHost(){if(document.querySelector('.game-sheet'))closeSheet();delegatedHostMode=!delegatedHostMode;document.querySelector('.player-tools')?.remove();delegatedHostMode?renderHost():renderPlayer()}
let sheetReturnFocus=null;
function closeSheet(){stopRoomScanner();stopChatPolling();const sheet=document.querySelector('.game-sheet');if(!sheet)return;sheet.querySelector('.studio-summary')?.ruleResize?.disconnect();const qrRoom=sheet.classList.contains('room-qr-sheet')?sheet.dataset.roomCode:null;sheet.remove();document.querySelector('.shell')?.removeAttribute('inert');document.querySelector('.utility-bar')?.removeAttribute('inert');const qrTrigger=qrRoom&&game?.phase==='lobby'&&String(game.code)===qrRoom?document.querySelector('.room-qr-trigger'):null;if(qrTrigger)qrTrigger.focus();else if(sheetReturnFocus?.isConnected)sheetReturnFocus.focus();sheetReturnFocus=null;}
function openSheet(title,body){closeSheet();sheetReturnFocus=document.activeElement;const sheet=document.createElement('div');sheet.className='game-sheet';sheet.innerHTML=`<div class="sheet-card" role="dialog" aria-modal="true" aria-labelledby="sheetTitle"><div class="toolbar"><h2 id="sheetTitle">${title}</h2><button aria-label="إغلاق / Close" class="close-sheet" onclick="closeSheet()">×</button></div>${body}</div>`;document.body.appendChild(sheet);document.querySelector('.shell')?.setAttribute('inert','');document.querySelector('.utility-bar')?.setAttribute('inert','');sheet.querySelector('.close-sheet').focus();
 sheet.addEventListener('focusin',event=>requestAnimationFrame(()=>event.target?.scrollIntoView?.({block:'nearest'})));
 sheet.addEventListener('keydown',event=>{
 if(event.key==='Escape'){event.preventDefault();closeSheet();return;}
 if(event.key!=='Tab')return;
 const items=[...sheet.querySelectorAll('button,input,textarea,select,a[href],[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
 const first=items[0],last=items.at(-1);
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
 });}
function openWill(){openSheet('📜 وصيتي',`<p class="muted">اكتب ملاحظاتك. تظهر وصيتك بعد موتك إذا كان كشف الأدوار مفعّلًا.</p><label for="willText">${discussionText('وصيتك','Your will')}</label><textarea class="input will-input" id="willText" maxlength="500">${escapeHtml(game.me.willText||'')}</textarea><button class="btn red wide" onclick="saveWill()">حفظ الوصية</button>`)}
async function saveWill(){try{game=await api({action:'saveWill',code:game.code,id:playerId,playerToken,text:$('#willText').value});closeSheet();renderPlayer()}catch{alert('تعذر حفظ الوصية')}}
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
let unreadChat=false,chatNoticeAt=0,chatNoticePending=false;
function chatReadKey(){return `mafia-chat-read-${game?.code}-${game?.matchId}-${playerId}-${game?.round}-${'mafia'}`;}
function chatHasUnread(){return unreadChat&&chatAllowed();}
function markChatRead(messages){const latest=messages?.at(-1);if(latest)localStorage.setItem(chatReadKey(),String(latest.id));unreadChat=false;updateSeatChat();document.querySelector('[data-chat-button]')?.replaceChildren(document.createTextNode('💬 محادثة / Chat'));}
async function pollChatNotification(){
 if(!chatAllowed()||document.querySelector('.chat-list')||chatNoticePending||Date.now()-chatNoticeAt<5000)return;
 chatNoticeAt=Date.now();chatNoticePending=true;const key=chatReadKey(),epoch=pollingEpoch;
 try{const result=await api({action:'messages',code:game.code,id:playerId,playerToken});
  if(epoch!==pollingEpoch||key!==chatReadKey()||!chatAllowed()||document.querySelector('.chat-list'))return;
  const seen=Number(localStorage.getItem(key)||0);
  unreadChat=(result.messages||[]).some(m=>Number(m.id)>seen&&m.author_id!==playerId);
  updateSeatChat();
  const button=document.querySelector('[data-chat-button]');if(button)button.textContent=unreadChat?'💬 محادثة / Chat •':'💬 محادثة / Chat';
 }catch{}finally{chatNoticePending=false;}
}
let chatCache=[],chatOlderCursor=null,chatHasOlder=false,chatLoadingOlder=false;
let chatTimer;
let chatEpoch = 0;
let chatSending = false;
let chatRevision = 0;
function stopChatPolling(){clearTimeout(chatTimer);chatEpoch++;}
function chatAllowed(){return Boolean(game?.me?.alive && (!game.me.recruited||Array.isArray(game.me.mafiaTeam)) && ['mafia','mafia_boss'].includes(game.me.role) && (game.phase==='day' || game.phase==='night' || (game.phase==='paused' && ['day','night'].includes(game.enabledRoles?.paused_phase))));}
function stopChatSpeech(){if('speechSynthesis' in window)window.speechSynthesis.cancel()}
function speakChatMessage(text){if(!('speechSynthesis' in window))return;stopChatSpeech();const utterance=new SpeechSynthesisUtterance(String(text));utterance.lang='ar-SA';utterance.rate=.95;window.speechSynthesis.speak(utterance)}
function chatMessageHtml(messages){return messages.map(m=>{const bot=game?.players?.some(p=>p.id===m.author_id&&p.isBot);return `<div class="chat-message"><b data-no-translate>${escapeHtml(m.author_name)}${bot?` <button class="chat-speak" type="button" aria-label="${discussionText('استماع لرسالة البوت','Listen to bot message')}" onclick="speakChatMessage(${jsArg(m.content)})">🔊</button>`:''}</b><span data-no-translate>${escapeHtml(m.content)}</span></div>`}).join('')||`<p>${discussionText('ابدأ المحادثة.','Start the conversation.')}</p>`;}
function updateChatMessages(result,older=false){
 const list=document.querySelector('.chat-list');if(!list)return;
 const merged=new Map(chatCache.map(m=>[String(m.id),m]));
 for(const message of result.messages||[])merged.set(String(message.id),message);
 chatCache=[...merged.values()].sort((a,b)=>Number(a.id)-Number(b.id));
 if(older||chatOlderCursor===null){chatOlderCursor=result.nextCursor;chatHasOlder=result.hasMore===true;}
 const more=document.querySelector('[data-chat-older]');if(more)more.hidden=!chatHasOlder;
 if(!older)markChatRead(result.messages);
 const signature=JSON.stringify(chatCache);if(list.dataset.messages===signature)return;
 const atBottom=list.scrollHeight-list.scrollTop-list.clientHeight<60;
 list.innerHTML=chatMessageHtml(chatCache);list.dataset.messages=signature;
 if(atBottom)list.scrollTop=list.scrollHeight;
}
function startChatPolling(){
 const epoch=chatEpoch;
 let reading=false;
 const tick=async()=>{
  if(reading)return;
  if(epoch!==chatEpoch||!document.querySelector('.chat-list'))return;
  if(!chatAllowed()){closeSheet();return;}
  const revision=chatRevision;
  reading=true;
  try{
   if(!chatSending){
    const result=await api({action:'messages',code:game.code,id:playerId,playerToken});
    if(epoch!==chatEpoch||revision!==chatRevision)return;
    updateChatMessages(result);
    const status=document.querySelector('.chat-status');if(status)status.textContent='';
   }
  }catch(error){
   if(epoch!==chatEpoch)return;
   if(['UNAUTHORIZED','INVALID_ACTION'].includes(error.code)){closeSheet();return;}
   const status=document.querySelector('.chat-status');if(status)status.textContent=discussionText('انقطع الاتصال، نحاول نرجع…','Reconnecting…');
  }finally{reading=false;if(epoch===chatEpoch&&document.querySelector('.chat-list'))chatTimer=setTimeout(tick,globalThis.deviceLink?.chatReady()?4000:1000);}
 };
 globalThis.refreshOpenChat=()=>{if(epoch===chatEpoch&&!reading){clearTimeout(chatTimer);tick();}};
 chatTimer=setTimeout(tick,1000);
}
async function openChat(){
 if(!chatAllowed())return;
 stopChatPolling();const epoch=chatEpoch,key=chatReadKey();
 try{const result=await api({action:'messages',code:game.code,id:playerId,playerToken});if(epoch===chatEpoch&&key===chatReadKey()&&chatAllowed()&&!document.hidden)renderChatSheet(result)}catch{alert(discussionText('المحادثة غير متاحة الآن','Chat is unavailable right now'))}
}
function renderChatSheet(result){
 chatCache=[];chatOlderCursor=null;chatHasOlder=false;
 const label=discussionText('🔪 محادثة المافيا الخاصة','🔪 Private Mafia chat');
 seatSheet(label,`<div class="chat-toolbar"><button class="btn" data-chat-older data-no-translate onclick="loadOlderChat()">${discussionText('رسائل أقدم','Older messages')}</button><button class="btn" type="button" onclick="stopChatSpeech()">🔇 ${discussionText('إيقاف الصوت','Stop voice')}</button></div><div class="chat-list" tabindex="0" role="region" aria-label="${discussionText('رسائل المحادثة','Chat messages')}" aria-live="polite"></div><p class="chat-status" data-no-translate role="status"></p>${game.me.muted?`<div class="status wait">${discussionText('تم كتمك بواسطة المضيف','You were muted by the host')}</div>`:`<div class="chat-compose"><input class="input" id="chatText" maxlength="240" placeholder="${discussionText('اكتب رسالة','Write a message')}"><button class="btn red" id="chatSend" onclick="sendChat()">${discussionText('إرسال','Send')}</button></div>`}`);
 updateChatMessages(result);const list=document.querySelector('.chat-list');list.scrollTop=list.scrollHeight;
 document.querySelector('#chatText')?.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();sendChat();}});
 startChatPolling();
}
async function loadOlderChat(){
 if(chatLoadingOlder||!chatHasOlder||!chatOlderCursor)return;
 chatLoadingOlder=true;const epoch=chatEpoch;const button=document.querySelector('[data-chat-older]');if(button)button.disabled=true;
 try{const result=await api({action:'messages',code:game.code,id:playerId,playerToken,beforeId:chatOlderCursor});
 if(epoch!==chatEpoch)return;const list=document.querySelector('.chat-list');const height=list?.scrollHeight||0,top=list?.scrollTop||0;
 updateChatMessages(result,true);if(list)list.scrollTop=top+list.scrollHeight-height;
 }catch{if(epoch===chatEpoch)alert(discussionText('تعذر تحميل الرسائل القديمة.','Could not load older messages.'));}
 finally{chatLoadingOlder=false;if(button)button.disabled=false;}
}
async function sendChat(){
 const input=$('#chatText'),text=input?.value.trim();if(!text||chatSending)return;
 chatSending=true;chatRevision++;const epoch=chatEpoch;const button=$('#chatSend');if(button)button.disabled=true;
 try{
  const result=await api({action:'sendMessage',code:game.code,id:playerId,playerToken,text});
  if(epoch!==chatEpoch)return;
  chatRevision++;updateChatMessages(result);if(input.value.trim()===text)input.value='';
  const list=document.querySelector('.chat-list');if(list)list.scrollTop=list.scrollHeight;
 }catch(error){if(epoch===chatEpoch)alert(error.code==='MUTED'?discussionText('تم كتمك بواسطة المضيف','You were muted by the host'):error.code==='RATE_LIMITED'?discussionText('انتظر لحظة وأعد الإرسال','Wait a moment and send again'):discussionText('تعذر إرسال الرسالة','Could not send the message'))}
 finally{chatSending=false;if(button)button.disabled=false;}
}
function openReport(){const targets=game.players.filter((p)=>p.id!==playerId);openSheet('🚩 إبلاغ المضيف',`<label for="reportTarget">${discussionText('اللاعب المعني','Player concerned')}</label><select class="input" id="reportTarget"><option value="">بلاغ عام</option>${targets.map((p)=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')}</select><label for="reportReason">${discussionText('سبب البلاغ','Report reason')}</label><textarea class="input" id="reportReason" maxlength="160" placeholder="اكتب سبب البلاغ"></textarea><button class="btn danger wide" onclick="sendReport()">إرسال البلاغ</button>`)}
async function sendReport(){try{await api({action:'report',code:game.code,id:playerId,playerToken,target:$('#reportTarget').value,reason:$('#reportReason').value});closeSheet();alert('تم إرسال البلاغ للمضيف')}catch{alert('اكتب سببًا واضحًا للبلاغ')}}

function renderTrialPlayer(){
  const accused=game.accusedPlayer===playerId;
  $('#app').innerHTML=`${phaseBar()}<div class="card hero trial-stage"><div class="role-title">⚖️ المحاكمة</div><div class="accused-name">${escapeHtml(nameOf(game.accusedPlayer))}</div><p>${accused?'أنت المتهم. دافع عن نفسك الآن.':'استمع إلى دفاع المتهم ثم قرر حكمك.'}</p></div>`;
}
function renderVerdict(){
  const accused=game.accusedPlayer===playerId;
  const options=`<div class="verdict-grid"><button class="pick execute" data-target="GUILTY" aria-pressed="false" onclick="castVote('GUILTY')">🔨 مذنب</button><button class="pick innocent" data-target="INNOCENT" aria-pressed="false" onclick="castVote('INNOCENT')">🕊️ بريء</button></div>`;
  $('#app').innerHTML=`${phaseBar()}<div class="card hero"><div class="role-title">🔨 الحكم</div><h1>${escapeHtml(nameOf(game.accusedPlayer))}</h1>${accused?'<div class="status wait">أنت المتهم ولا تصوّت على حكمك.</div>':(game.me.voted?'<div class="status">تم تسجيل حكمك ويمكنك تغييره.</div>':'')+options}</div>`;
}

function recruitmentSettings(){
  const t=discussionText,e=enabledRoles,active=!!e.mafia_recruitment;
  const note=e.mafia_kill_start_round===0?t('التجنيد يتطلب تفعيل الاغتيال.','Enable kills for recruitment.'):
    e.mafia_recruit_all_roles?t('الدور ينتقل بالقرعة لمواطن حي من الليلة التالية.','Role passes to a random living citizen next night, or disappears if none remain.'):
    t('المواطن العادي فقط.','Ordinary citizens only.');
  return setupBox(setupSwitch('mafia_recruitment',t('ليلة الخيانة','Betrayal Night')),
    active&&setupSwitch('mafia_recruit_all_roles',t('تجنيد كل الأدوار','Recruit all roles')),
    !active&&'<p>'+t('فعّلها ليقدر زعيم المافيا يعرض التجنيد بدل الاغتيال مرة واحدة في المباراة.','Allow the Mafia boss to offer recruitment instead of a kill once per match.')+'</p>',
    active&&'<p>'+note+' '+t('عرض بدل الاغتيال لمرة، والرد خلال 30 ثانية.','One offer replaces a kill. Reply within 30 seconds.')+'</p>');
}
function recruitmentOfferCard(){
  const offer=game.me.recruitmentOffer;
  const pending=offer.response==='pending'&&offer.open;
  return `<section class="card hero" data-no-translate><h2>${discussionText('🤝 عرض سرّي من المافيا','🤝 A private Mafia offer')}</h2>${pending?`<p>${discussionText('إذا وافقت وبقيت حيًا، تنضم للمافيا صباحًا وتفوز معهم وتفقد دورك القديم. إذا رفضت تبقى بدورك وفريقك. قرارك نهائي وسرّي.','If you accept and survive, you join the Mafia at dawn and lose your old role. Refusing keeps your role and team. Your decision is final and private.')}</p><p>${discussionText('المهلة المتبقية','Time remaining')}: <b id="recruitmentTimer" role="timer"></b></p><div class="actions"><button class="btn gold" data-recruitment-answer onclick="confirmSensitiveAction('answerRecruitment','ACCEPT','joinMafia')">${discussionText('أقبل وأنضم للمافيا','Accept and join Mafia')}</button><button class="btn" data-recruitment-answer onclick="confirmSensitiveAction('answerRecruitment','DECLINE','declineMafia')">${discussionText('أرفض وأبقى بدوري','Refuse and keep my role')}</button></div>`:`<p>${discussionText(offer.response==='accept'?'تم تسجيل قبولك. انتظر نتيجة الصباح.':offer.response==='decline'?'رفضت العرض وتبقى بدورك.':'انتهت مهلة العرض؛ تبقى بدورك.',offer.response==='accept'?'Acceptance recorded. Wait for dawn.':offer.response==='decline'?'You refused and keep your role.':'The offer expired; you keep your role.')}</p>`}</section>`;
}
function openRecruitmentTargets(){
  if(!game.me?.recruitment?.canOffer)return;
  const team=new Set((game.me.mafiaTeam||[]).map(p=>p.id));
  seatSheet(discussionText('اختيار هدف التجنيد','Choose recruitment target'),`<p data-no-translate>${game.enabledRoles?.mafia_recruit_all_roles?discussionText('كل الأدوار خارج المافيا قابلة للتجنيد إذا لم تكن مسجونة.','All non-Mafia roles can be recruited if not jailed.'):discussionText('اختيار صاحب دور خاص يفشل ويستهلك المحاولة بدون كشف دوره.','Choosing a special role spends the attempt without revealing their role.')}</p>${choiceButtons(alivePlayers().filter(p=>!team.has(p.id)),'confirmRecruitmentTarget',{icon:'🤝'})}`);
  const grid=document.querySelector('.game-sheet .seat-grid');
  pageSeatList(grid,'.pick',innerHeight<500?4:innerHeight<700?6:10);
}
function confirmRecruitmentTarget(target){confirmSensitiveAction('offerRecruitment',target,'recruit')}
function updateRecruitmentClock(){
  const offer=game?.me?.recruitmentOffer;
  if(!offer)return;
  const remaining=Math.max(0,Math.ceil((offer.deadline-(Date.now()+discussionClockOffset))/1000));
  const el=document.getElementById('recruitmentTimer');if(el)el.textContent=remaining;
  for(const button of document.querySelectorAll('[data-recruitment-answer]'))button.disabled=!offer.open||remaining===0||playerActionPending;
}
function recruitmentNotice(){
  const reveal=game?.recruitmentReveal;
  if(reveal){const labels={joined:['انضم للمافيا','Joined Mafia'],declined:['رفض العرض','Refused'],timeout:['انتهت مهلة الرد','Response timed out'],unavailable:['الهدف غير قابل للتجنيد','Ineligible target'],blocked:['تعطلت المحاولة','Attempt blocked'],target_eliminated:['خرج الهدف قبل الانضمام','Target eliminated before joining'],unfinished:['انتهى القيم قبل اكتمال المحاولة','Match ended before resolution']};return `<section id="recruitmentNotice" class="card" data-no-translate><h3>${discussionText('كشف ليلة الخيانة','Betrayal Night revealed')}</h3><p>${discussionText('الليلة','Night')} ${escapeHtml(reveal.round)} · ${discussionText('الرئيس','Boss')}: ${escapeHtml(reveal.bossName)} · ${discussionText('المستهدف','Target')}: ${escapeHtml(reveal.targetName)}</p><p>${discussionText(...(labels[reveal.outcome]||labels.unfinished))}</p></section>`;}
  if(game?.enabledRoles?.mafia_recruitment&&game.phase==='reveal')return `<section id="recruitmentNotice" class="status" data-no-translate><b>${discussionText('قانون الغرفة: ليلة الخيانة مفعّلة','Room rule: Betrayal Night enabled')}</b><p>${game.enabledRoles.mafia_recruit_all_roles?discussionText('كل الأدوار خارج المافيا قابلة للتجنيد؛ ينتقل دور المتجنّد لمواطن عادي حي بالقرعة، وتبدأ قدرته الليلة التالية.','All non-Mafia roles can be recruited; their role passes to a random living citizen and activates next night.'):discussionText('المواطن العادي فقط يقدر يقبل عرض التجنيد أو يرفضه خلال 30 ثانية.','Only an ordinary citizen may accept or refuse the recruitment offer within 30 seconds.')}</p></section>`;
  if(game?.phase==='day'&&game.me?.recruitmentResult&&!game.me.recruitmentResult.joined)return `<section id="recruitmentNotice" class="status" data-no-translate>${discussionText('لم تكتمل محاولة التجنيد؛ بقيت بدورك وفريقك.','Recruitment did not complete; you kept your role and team.')}</section>`;
  const result=game?.me?.recruitment;
  if(result?.outcome&&game.phase==='day')return `<section id="recruitmentNotice" class="status" data-no-translate><b>${discussionText(result.outcome==='joined'?'انضم عضو جديد للمافيا':'لم ينضم الهدف للمافيا',result.outcome==='joined'?'A new member joined the Mafia':'The target did not join the Mafia')}</b><p>${escapeHtml(result.targetName)}</p>${game.me.recruited?`<p>${discussionText('أنت الآن مع المافيا، وفوزك معهم.','You are now Mafia and win with them.')}</p>`:''}</section>`;
  return '';
}
function renderNight() {
  const me = game.me;
  if(me.recruitmentOffer&&me.role==='citizen'){$('#app').innerHTML=recruitmentOfferCard();return;}
  if (game.round === 1 && me.role !== 'detective') {
    $('#app').innerHTML = `<div class="card" data-no-translate><h2>${discussionText('🔎 الليلة الأولى للمحقق فقط','🔎 First night: detective only')}</h2><p>${discussionText('لا اغتيال ولا حماية ولا قدرات أخرى هذه الليلة. انتظر الصباح.','No kills, protection, or other role actions tonight. Wait for morning.')}</p></div>`;
    return;
  }
  if (me.jailed) {
    $('#app').innerHTML = `<div class="card hero"><div class="role-title">🔒 أنت مسجون</div><p>قدرتك الليلية متوقفة. السجّان يقرر مصيرك هذه الليلة.</p></div>`;
    return;
  }
  if ((me.role === 'mafia' || me.role === 'mafia_boss') && me.mafiaLocked) {
    $('#app').innerHTML = `<div class="card hero"><div class="role-title">🔐 المافيا متوقفة</div><p>أحد أفراد المافيا مسجون، لذلك لا يوجد اغتيال هذه الليلة.</p></div>`;
    return;
  }
  if ((me.role === 'mafia' || me.role === 'mafia_boss') && game.enabledRoles?.mafia_kill_enabled === false) {
    const start=Number(game.enabledRoles?.mafia_kill_start_round)||0, delayed=start>game.round;
    $('#app').innerHTML = `<div class="card hero"><div class="role-title">🌙 ${delayed?'ليلة هادئة':'بدون اغتيال'}</div><p>${delayed?`يبدأ اغتيال المافيا من الليلة ${start}.`:'قرر المضيف أن هذه اللعبة لا تحتوي على اغتيال للمافيا.'}</p></div>`;
    return;
  }
  if (me.role === 'mafia' || me.role === 'mafia_boss') {
    if(me.recruitment?.active){$('#app').innerHTML=`<section class="card" data-no-translate><h2>${discussionText('🤝 تم اختيار التجنيد','🤝 Recruitment selected')}</h2><p>${escapeHtml(me.recruitment.targetName)}</p><p>${discussionText('ما فيه اغتيال للمافيا هذه الليلة. نتيجة المحاولة تظهر بالصباح.','There is no Mafia kill tonight. The result arrives at dawn.')}</p></section>`;return;}
    const teamIds = new Set((me.mafiaTeam || []).map((x) => x.id));
    const targets = alivePlayers().filter((player) => !teamIds.has(player.id) && (!game.enabledRoles?.mafia_no_repeat || player.id !== me.mafiaLastTarget));
    $('#app').innerHTML = `<div class="card" data-choice="kill"><div class="role-title">${roleNames[me.role]}</div><div class="status wait seat-allies">فريقك: ${(me.mafiaTeam || []).map((x) => escapeHtml(x.name)).join('، ')}</div>${me.acted ? '<h2 class="ok">تم تسجيل اختيارك ✅</h2>' : `<h2>اختر هدف الاغتيال</h2>${choiceButtons(targets, 'confirmNightTarget', { icon: '🔪' })}<button class="pick skip" onclick="nightAction('SKIP')">⏭️ تخطي الاغتيال / Skip kill</button>`}<p class="muted">${game.enabledRoles?.mafia_no_repeat ? 'لا يمكن تكرار هدف الليلة الماضية. ' : ''}اختيار زعيم المافيا هو النهائي عند الاختلاف.</p></div>`;
    if(me.recruitment?.canOffer)$('#app').insertAdjacentHTML('beforeend',`<section class="card" data-no-translate><h3>${discussionText('أو اختر ليلة الخيانة','Or choose Betrayal Night')}</h3><p>${game.enabledRoles?.mafia_recruit_all_roles?discussionText('محاولة واحدة بدل الاغتيال لتجنيد أي دور خارج المافيا غير المسجون؛ يحتاج موافقة الهدف، ولا يوجد اغتيال حتى لو فشلت.','One attempt instead of a kill to recruit any unjailed non-Mafia role; the target must accept, and there is no kill if it fails.'):discussionText('محاولة واحدة بالقيم بدل الاغتيال. تنجح فقط على مواطن عادي يوافق، وبدون اغتيال حتى لو رفض.','One attempt per match instead of the kill. Only a consenting ordinary citizen can join. No kill even if they refuse.')}</p><button class="btn gold wide" onclick="openRecruitmentTargets()">${discussionText('🤝 اختيار لاعب للتجنيد','🤝 Choose a recruitment target')}</button></section>`);
    return;
  }
  if (me.role === 'switcher') {
    $('#app').innerHTML=`<div class="card"><div class="role-title">${roleNames.switcher}</div><p>${discussionText('التبديل يكون مرة واحدة أثناء كشف الأدوار قبل بداية الليل. ما عندك إجراء ليلي للتبديل.','The one-time swap happens during role reveal before night begins. There is no night swap.')}</p>${me.switcherUsed?`<h2 class="ok">${discussionText('تم تثبيت البطاقة؛ ما تقدر تبدّل مرة ثانية.','The card is locked; you cannot swap again.')}</h2>`:''}</div>`;
    return;
  }
  if (me.role === 'tracker') {
    const targets=alivePlayers().filter(p=>p.id!==playerId);
    $('#app').innerHTML=`<div class="card"><div class="role-title">${roleNames.tracker}</div><p>اختر لاعبًا لتتبّع نشاطه. النتيجة تظهر لك صباحًا.</p>${me.acted?'<h2 class="ok">تم تسجيل التتبّع ✅</h2>':choiceButtons(targets,'nightAction',{icon:'🦉'})}</div>`;
    return;
  }
  if (me.role === 'doctor') {
    if (!me.doctorAvailable) {
    $('#app').innerHTML = `<div class="card" data-no-translate><h2>${discussionText('🩺 الطبيب','🩺 Doctor')}</h2><p>${discussionText('تبدأ الحماية من الليلة الثانية وتستمر حتى نهاية القيم.','Protection starts on night two and continues until the game ends.')}</p></div>`;
      return;
    }
    const targets = alivePlayers().filter((player) => !game.enabledRoles?.doctor_no_repeat || player.id !== me.doctorLastTarget);
    $('#app').innerHTML = `<div class="card" data-choice="protect"><div class="role-title">${roleNames.doctor}</div>${me.acted ? '<h2 class="ok">تم تسجيل الحماية ✅</h2>' : `<h2>من ستحمي الليلة؟</h2>${choiceButtons(targets, 'nightAction', { icon: '🩺' })}`}<p class="muted">حمايتك تشمل أي لاعب حي حتى المافيا، بدون كشف دوره. ${game.enabledRoles?.doctor_no_repeat ? 'تقدر تحمي نفسك، لكن ما تقدر تكرر حماية نفس اللاعب ليلتين متتاليتين.' : 'تقدر تحمي نفسك أو تكرر حماية نفس اللاعب.'}</p></div>`;
    return;
  }
  if (me.role === 'revealer') {
    $('#app').innerHTML = `<div class="card" data-no-translate><h2>${discussionText('📡 الكاشف','📡 Revealer')}</h2><p>${discussionText('كشف واحد بالقيم، بدون أسماء. اختر متى تستخدمه؛ النتيجة بالصباح.','One reveal per game, without names. Choose when to use it; result arrives in the morning.')}</p>${me.mafiaCountResult||me.revealerUsed?`<p>${discussionText('استخدمت البطاقة كشفها الوحيد. تقدر تواصل النقاش والتصويت.','This card has used its one reveal. You can still discuss and vote.')}</p>`:me.acted?`<p>${discussionText('تم تسجيل قرارك ✅','Decision recorded ✅')}</p>`:`<button class="btn" onclick="nightAction('COUNT')">${discussionText('استخدام الكشف الوحيد','Use my one reveal')}</button> <button class="btn" onclick="nightAction('SKIP')">${discussionText('احتفظ بالكشف لليلة ثانية','Save for another night')}</button>`}</div>`;
    return;
  }
  if (me.role === 'detective') {
    const targets = alivePlayers().filter((player) => player.id !== playerId && !(me.selectedIds || []).includes(player.id));
    const finished = game.round > detectiveQuestionCount(game.detectiveQuestions);
    const targetNames = (me.selectedIds || []).map(nameOf).join(discussionText('، ', ', '));
    const receipt = targetNames
      ? discussionText(`تم تسجيل فحصك لـ${targetNames}. النتيجة تطلع عند إعلان الصباح.`, `Your check on ${targetNames} was recorded. The result appears at dawn.`)
      : discussionText('تم تسجيل فحصك. النتيجة تطلع عند إعلان الصباح.', 'Your check was recorded. The result appears at dawn.');
    $('#app').innerHTML = `<div class="card" data-no-translate><div class="role-title">${discussionText('🕵️ المحقق','🕵️ Detective')}</div><p>${discussionText(`سؤال واحد كل جولة. إجمالي فرص التحقيق: ${detectiveQuestionCount(game.detectiveQuestions)}.`,`One question per round. Total investigation opportunities: ${detectiveQuestionCount(game.detectiveQuestions)}.`)}</p>${finished ? `<h2>${discussionText('انتهت فرص التحقيق المحددة. تقدر تواصل النقاش والتصويت.','Your investigation rounds are over. You can still discuss and vote.')}</h2>` : `<h2>${me.acted?discussionText('سؤال الجولة','Round question'):discussionText('من تبي تفحص؟','Who will you check?')} <bdi dir="ltr" class="seat-quota">${me.questionsUsed} / ${me.questionLimit}</bdi></h2>${me.acted ? `<p class="ok" role="status">${escapeHtml(receipt)}</p>` : choiceButtons(targets, 'nightAction', { icon: '🔎' })}`}</div>`;
    return;
  }
  if (me.role === 'vigilante') {
    $('#app').innerHTML = `<div class="card" data-no-translate><div class="role-title">${discussionText('🎯 القناص','🎯 Sniper')}</div><p>${discussionText('لا توجد لك حركة ليلية. تتفعّل طلقتك الأخيرة إذا خرجت بالتصويت أو اغتالتك المافيا.','You have no night action. Your final shot activates if you are voted out or killed by Mafia.')}</p></div>`;
    return;
  }
  if (me.role === 'witch') {
    const targets = alivePlayers();
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames.witch}</div><p>🧪 الحياة: ${me.charges?.life ? 'متوفرة' : 'استُخدمت'} · ☠️ السم: ${me.charges?.poison ? 'متوفرة' : 'استُخدمت'}</p>${me.acted ? '<h2 class="ok">تم تسجيل الجرعة ✅</h2>' : `${me.charges?.life ? `<h2>جرعة الحياة</h2>${choiceButtons(targets, 'confirmLife', { icon: '💚' })}` : ''}${me.charges?.poison ? `<h2>جرعة السم</h2>${choiceButtons(targets.filter((p) => p.id !== playerId), 'confirmPoison', { icon: '☠️' })}` : ''}`}</div>`;
    return;
  }
  if (me.role === 'serial_killer') {
    const targets = alivePlayers().filter((player) => player.id !== playerId);
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames.serial_killer}</div>${me.acted ? '<h2 class="ok">تم اختيار الضحية ✅</h2>' : `<h2>من ستقتل الليلة؟</h2>${choiceButtons(targets, 'confirmNightTarget', { icon: '🩸' })}`}</div>`;
    return;
  }
  if (me.role === 'cupid') {
    if (!me.cupidAvailable) {
      $('#app').innerHTML = `<div class="card hero"><div class="role-title">${roleNames.cupid}</div><p>${discussionText('الربط غير متاح الآن أو سبق استخدامه. إذا وصلتك البطاقة فأكّدها أولًا.','The bond is unavailable now or was already used. If you inherited the card, confirm it first.')}</p></div>`;
      return;
    }
    const targets = alivePlayers().filter((player) => player.id !== playerId && !(me.selectedIds || []).includes(player.id));
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames.cupid}</div><h2>اختر حبيبين: ${(me.selectedIds || []).length} / 2</h2>${me.acted ? '<h2 class="ok">تم تسجيل الاختيار؛ ينفّذ الربط عند حسم الليل 💘</h2>' : choiceButtons(targets, 'nightAction', { icon: '💘' })}</div>`;
    return;
  }
  if (me.role === 'escort') {
    const targets = alivePlayers().filter((player) => player.id !== playerId);
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames.escort}</div>${me.acted ? '<h2 class="ok">تم تسجيل التعطيل ✅</h2>' : `<h2>من ستعطّل الليلة؟</h2>${choiceButtons(targets, 'nightAction', { icon: '🚫' })}`}</div>`;
    return;
  }
  if (me.role === 'jailer') {
    if (!me.jailedPlayer || me.executionsLeft <= 0) {
      $('#app').innerHTML = `<div class="card hero"><div class="role-title">${roleNames.jailer}</div><p>${me.executionsLeft <= 0 ? 'انتهت إعداماتك.' : 'لم تختر سجينًا لهذه الليلة.'}</p><p class="muted">الإعدامات المتبقية: ${me.executionsLeft}</p></div>`;
    } else {
      $('#app').innerHTML = `<div class="card hero"><div class="role-title">${roleNames.jailer}</div><h2>السجين: ${escapeHtml(me.jailedPlayer)}</h2><p>الإعدامات المتبقية: ${me.executionsLeft}</p>${me.acted ? '<h2 class="ok">تم تسجيل قرارك ✅</h2>' : '<div class="actions" style="justify-content:center"><button class="btn green" onclick="nightAction(\'SPARE\')">إطلاقه / Spare</button><button class="btn danger" onclick="confirmExecute()">إعدامه / Execute</button></div>'}</div>`;
    }
    return;
  }
  $('#app').innerHTML = `<div class="card hero"><div class="role-title">${roleNames[me.role]}</div><p>أغمض عينك وانتظر الصباح.</p></div>`;
}

function privateFindings(){
  const me=game.me,tracker=me.role==='tracker';
  if(!tracker&&me.role!=='detective')return [];
  const entries=(tracker?me.trackerResults:me.investigationResults)||[];
  // An open night can only show completed rounds, even with a stale payload.
  const lastDawn=game.round-(game.phase==='night'?1:0);
  return entries.filter(r=>Number.isInteger(r?.round)&&r.round>0&&r.round<=lastDawn&&
    (tracker?typeof r.attacked==='boolean':['مافيا','بريء'].includes(r.result))).sort((a,b)=>b.round-a.round);
}
function investigationPanel(){
  const t=discussionText,me=game.me,tracker=me.role==='tracker';
  if(!tracker&&me.role!=='detective')return '';
  const lastDawn=game.round-(game.phase==='night'?1:0);
  const results=privateFindings();
  const empty=results[0]?.round===lastDawn?'':lastDawn<1?t('النتيجة عند إعلان الصباح','Results at dawn'):
    t('لا توجد نتيجة للجولة','No result for round')+' '+lastDawn;
  return `<section class="private-result"><h3>${tracker?t('نتيجة التتبّع','Tracking'):t('نتيجة الفحص','Investigation')}</h3>${empty?'<p>'+empty+'</p>':''}${results.map(r=>{
    const hit=tracker?r.attacked:r.result==='مافيا';
    const verdict=tracker?(hit?t('نفّذ هجومًا','Attacked'):t('لم ينفّذ هجومًا','No attack')):(hit?t('مافيا','Mafia'):t('بريء','Innocent'));
    return `<article class="private-verdict ${hit?'hit':'clear'}"><div><small>${t('الجولة','Round')} ${r.round}</small><bdi class="investigated-name">${escapeHtml(r.name)}</bdi></div><b class="investigation-verdict">${verdict}</b></article>`;
  }).join('')}</section>`;
}
function privateDayContent(){
  const me=game.me,t=discussionText,role=me.role;
  let info=investigationPanel();
  if(game.phase==='day'&&me.duelist&&!game.duel){
    if(canChooseDuel())info=duelTargetsContent()+info;
    else if(me.duelUsed)info='<p>'+t('استُخدمت فرصة المبارزة','Duel used')+'</p>'+info;
    else if(game.round===1)info='<p>'+t('تقدر تطلب المبارزة من الجولة الثانية، بأول ١٠ ثواني بعد نتائج الليل.','From round 2, you can challenge in the first 10 seconds after the night results.')+'</p>'+info;
  }
  const swap=me.roleSwapNotice;
  if(swap?.round===game.round)info+='<p>'+ (swap.success?t('تم تبديل بطاقتك','Card swapped'):t('لم يتم التبديل. استُهلكت المحاولة.','Swap failed. Attempt used.'))+'</p>';
  if(me.inheritedRole)info+='<p>'+ (me.roleAbilityReady?t('انتقلت لك البطاقة بقدراتها المتبقية','You inherited the remaining abilities'):t('تبدأ قدرتك الليلة التالية بعد التأكيد','Available next night after confirmation'))+'</p>';
  if(!game.recruitmentReveal){
    const outcome=me.recruitment?.outcome;
    if(mafiaRoleClient(role)&&(me.recruitmentResult?.joined||(me.recruited&&outcome==='joined'))){
      info+='<p><strong>'+t('انضممت للمافيا','You joined the Mafia')+'</strong></p>';
      const allies=(me.mafiaTeam||[]).filter(p=>p.id!==me.id).map(p=>
        '<bdi>'+escapeHtml(p.name)+'</bdi>'+(p.alive===false?t(' (خارج المباراة)',' (out)'):''));
      if(allies.length)info+='<p>'+t('فريقك','Your team')+' · '+allies.join(t('، ',', '))+'</p>';
    }else if(outcome==='joined'){
      const name='<bdi>'+escapeHtml(me.recruitment.targetName||'')+'</bdi>';
      info+='<p><strong>'+t('انضمّ '+name+' لفريقكم',name+' joined your team')+'</strong></p>';
    }else if(outcome)info+='<p>'+escapeHtml(me.recruitment.targetName||'')+' · '+t('لم يتم التجنيد','Not recruited')+'</p>';
    else if(me.recruitmentResult)info+='<p>'+t('بقيت على دورك','You kept your role')+'</p>';
  }
  if(role==='judge'&&me.judgeUsed)info+='<p>'+t('استُخدمت قدرتك لحسم التعادل','Your tie break was used')+'</p>';
  if(role==='mafia_boss'&&me.promotedBoss)info+='<p>'+t('أصبحت زعيم المافيا','You are now Mafia Boss')+'</p>';
  if(role==='witch'){
    if(me.charges?.life===false)info+='<p>'+t('استُخدمت جرعة الحياة','Life potion used')+'</p>';
    if(me.charges?.poison===false)info+='<p>'+t('استُخدمت جرعة السم','Poison used')+'</p>';
  }
  if(role==='revealer'&&me.mafiaCountResult&&me.mafiaCountResult.round<=game.round-(game.phase==='night'?1:0)){
    const result=me.mafiaCountResult;
    info+='<p>'+t('المافيا الأحياء صباح الجولة','Mafia alive at dawn, round')+' '+escapeHtml(result.round)+' · <b>'+escapeHtml(result.count)+'</b></p>';
  }
  if(game.phase==='day'&&(role==='lawyer'||role==='jailer')){
    const jail=role==='jailer';
    if(me.roleAbilityReady===false&&(!jail||me.inheritedRole&&!me.inheritedRole.confirmed)){
      if(!me.inheritedRole)info+='<p>'+t('قدرتك تبدأ الليلة التالية','Available next night')+'</p>';
    }else if(jail?me.jailerSelected:me.acted){
      info+='<p>'+(jail?t('سجين الليلة','Tonight’s prisoner')+' · '+escapeHtml(nameOf(me.jailerSelected)):t('تم تسجيل الحماية','Protection recorded'))+'</p>';
    }else{
      info+='<h3>'+(jail?t('من تسجن الليلة؟','Who will you jail?'):t('من تحمي من التصويت؟','Who will you protect?'))+'</h3>'+
        choiceButtons(alivePlayers().filter(p=>!jail||p.id!==playerId),jail?'jailPlayer':'lawyerProtect');
    }
  }
  if(mafiaRoleClient(role)){
    if(mafiaTeamKey())info+='<button class="btn" onclick="viewSeatTeam()">'+t('فريقي والمحادثة','Team and chat')+'</button>';
    else if(chatAllowed())info+='<button class="btn" onclick="openChat()">'+t('محادثة الفريق','Team chat')+'</button>';
    if(game.phase==='day')info+=leaderElectionCard();
  }
  if(!info)info='<p>'+escapeHtml(roleBrief(role,true).action)+'</p>';
  return `<div class="private-identity"><strong>${escapeHtml(roleLabel(role).split(' / ')[0])}</strong><button class="btn" onclick="viewSeatCard()">${t('بطاقتي','My card')}</button></div><div class="private-status"></div>${info}`;
}
function renderDay() {
  const events=eventCards();
  $('#app').innerHTML=discussionPanel(false)+(events?`<div class="card hero player-day-status">${events}</div>`:'')+(game.enabledRoles?.automatic_game||game.duelWindow||game.duel?'':`<div class="card player-day-status"><p>${discussionText('انتظر المضيف لبدء التصويت.','Wait for the host to start voting.')}</p></div>`);
}
function renderVote() {
  const me = game.me;
  const duel=game.phase==='vote'&&game.duel?.ids;
  if(duel&&duel.includes(me.id)){
    $('#app').innerHTML=phaseBar()+`<section class="card hero" data-no-translate>
      <div class="role-title">${discussionText('⚔️ تصويت المبارزة','⚔️ Duel vote')}</div>
      <h2>${duelMatchup()}</h2>
      <p>${discussionText('أنت طرف بالمبارزة. باقي الأحياء يصوّتون. إذا تعادلتوا أو أنقذ المحامي واحد منكم، تبقون الاثنين ونرجع للنقاش والتصويت العادي.','You are in this duel. Only the other living players vote. On a tie or a lawyer save, you both stay and everyone discusses and votes as usual.')}</p>
    </section>`;
    return;
  }
  const targets = duel?duel.map(id=>game.players.find(p=>p.alive&&p.id===id)).filter(Boolean):alivePlayers().filter((player) => player.id !== playerId);
  const nomination=game.phase==='nomination';
  const skip=me.voteTarget==='SKIP',target=game.players.find(p=>p.id===me.voteTarget);
  const title=(duel?discussionText('⚔️ مبارزة · ','⚔️ Duel · '):'')+(nomination?discussionText('ترشيح متهم','Nominate'):game.enabledRoles?.public_voting?discussionText('تصويت علني','Public vote'):discussionText('تصويت سري','Secret vote'));
  const prompt=duel?discussionText('اختر من تستبعد. إذا تعادلوا أو أنقذ المحامي أحدهم، نرجع للنقاش والتصويت العادي.','Vote one out. A tie or a lawyer save restarts regular discussion and voting.'):nomination?discussionText('من تريد محاكمته؟','Who should stand trial?'):discussionText('اختر لاعبًا للاستبعاد','Choose a player to eliminate');
  const current=skip?discussionText('امتنعت عن التصويت','Abstained'):target?escapeHtml(target.name):discussionText('تم تسجيل صوتك','Vote recorded');
  $('#app').innerHTML = `${phaseBar()}<div class="card seat-ballot" data-choice="vote">
    <div class="ballot-head" data-no-translate>
      <div><strong>${title}</strong><div class="seat-receipt">${me.voted?'✓ '+current+' · '+discussionText('تقدر تغيّر صوتك','Change vote'):prompt}</div></div>
      ${!duel&&game.enabledRoles?.allow_no_vote?`<button class="pick skip" aria-pressed="${skip}" data-target="SKIP" onclick="castVote('SKIP')">${discussionText('امتناع','Abstain')}</button>`:''}
    </div>
    <div class="seat-grid">${choiceButtons(targets,'castVote',{selected:me.voteTarget})}</div></div>`;

}

let actionFeedback = null;
let playerActionPending = false;
function actionContext(){return [game?.code,game?.matchId,game?.round,game?.phase,playerId,...(game?.duel?.ids||[])].join(':');}
function paintActionFeedback(){
  document.getElementById('actionFeedback')?.remove();
  if(!actionFeedback || actionFeedback.context!==actionContext())return;
  const {state,target}=actionFeedback;
  const displayTarget=target.replace(/^(SAVE|POISON):/,'');
  const label=game.players.find(p=>p.id===displayTarget)?.name || ({SKIP:discussionText('تخطي','Skip'),GUILTY:discussionText('مذنب','Guilty'),INNOCENT:discussionText('بريء','Innocent')})[target] || '';
  const message=state==='pending'?discussionText('جاري إرسال الاختيار…','Sending choice…'):state==='success'?discussionText('✓ تم تسجيل اختيارك','✓ Choice recorded'):state==='recovered'?discussionText('تمت مزامنة الحالة من الخادم. راجع خطوتك الحالية قبل أي محاولة جديدة.','State synced from the server. Review your current step before trying again.'):discussionText('تعذر تأكيد الإرسال. تحقق من الاتصال والحالة قبل المحاولة مجددًا.','Could not confirm delivery. Check your connection and current state before trying again.');
  const card=document.createElement('p');card.id='actionFeedback';card.className='status action-feedback '+state;card.setAttribute('role',state==='error'?'alert':'status');card.setAttribute('data-no-translate','');card.textContent=message+(label?' — '+label:'');
  if(game.phase==='day'||game.phase==='reveal'){
    const box=document.querySelector('.private-day');
    if(!box)return;
    box.querySelector('.private-status')?.replaceChildren(card);
    for(const button of box.querySelectorAll('.pick'))button.disabled=state==='pending';
    return;
  }
  const ballot=document.querySelector('#app .seat-ballot');
  if(ballot){
    if(state==='success'&&game.me.voteTarget===target)card.textContent=discussionText('✓ تم تسجيل صوتك','✓ Your vote is recorded')+(label?' · '+label:'');
    if(state==='recovered'){
      const recorded=game.players.find(p=>p.id===game.me.voteTarget)?.name;
      card.textContent=discussionText('تمت المزامنة','Synced')+' · '+(recorded||(game.me.voteTarget==='SKIP'?discussionText('امتناع','Abstain'):discussionText('ما تسجّل صوتك','No vote recorded')));
    }
    ballot.querySelector('.ballot-head>div').append(card);
  }else{
    document.querySelector('#app .phase-bar')?.insertAdjacentElement('afterend',card) || document.getElementById('app').prepend(card);
  }
  // A lost reply may leave an earlier vote in effect. Only highlight the new choice optimistically while pending.
  const selected=state==='pending'?displayTarget:ballot?game.me.voteTarget:state==='success'?displayTarget:null;
  for(const button of document.querySelectorAll('#app .pick')){
    button.disabled=state==='pending';
    if(button.dataset.target)button.setAttribute('aria-pressed',String(button.dataset.target===selected));
  }
}
async function playerAction(action, target) {
  if(playerActionPending)return;
  const context=actionContext();
  playerActionPending=true;actionFeedback={context,target,state:'pending'};paintActionFeedback();
  try {
    const next = await api({ action, code: game.code, id: playerId, playerToken, target });
    if(context!==actionContext())return;
    game=next;actionFeedback={context,target,state:'success'};
    renderPlayer();
  } catch (error) {
    // A timeout does not prove that the server rejected the choice. Refresh the
    // authoritative state before showing a retry affordance, so a spent ability
    // cannot be submitted twice after a lost response.
    if(context===actionContext()){
      let recovered=false;
      try {
        const next=await api({action:'state',code:game.code,id:playerId,playerToken,hostToken});
        if(context===actionContext()){
          game=next;
          actionFeedback={context:actionContext(),target,state:'recovered'};
          renderPlayer();
          recovered=true;
        }
      } catch {}
      if(!recovered&&context===actionContext()){
        actionFeedback={context,target,state:'error'};
        paintActionFeedback();
      }
    }
  } finally {playerActionPending=false;}
}
function nightAction(target) { return playerAction('act', target); }
let pendingActionConfirmation=null;
function sensitiveActionCopy(kind,target){
  const name=target&&target!=='EXECUTE'?nameOf(String(target).replace(/^(SAVE|POISON):/,'')):'';
  const copies={
    duel:[discussionText('تأكيد المبارزة','Confirm duel'),discussionText('تبي تبارز ','Challenge ')+name+discussionText('؟ بتبدأ الحين وبتستهلك فرصتك الوحيدة. ممكن يطلّعون أي واحد فيكم.','? The duel starts now and uses your only chance. Either of you could be voted out.'),discussionText('أبارزه الحين','Challenge now')],
    recruit:[discussionText('تأكيد ليلة الخيانة','Confirm Betrayal Night'),discussionText('ستستهلك محاولة التجنيد الوحيدة على ','Your only recruitment attempt will target ')+name+discussionText('، وبدون اغتيال الليلة حتى لو رفض.','; there is no kill tonight even if they refuse.'),discussionText('تجنيد بدل الاغتيال','Recruit instead of kill')],
    joinMafia:[discussionText('تغيير فريقك','Change your team'),discussionText('إذا بقيت حيًا ونجحت المحاولة، تصبح مافيا عند الصباح وتفقد دورك القديم وتفوز معهم.','If you survive and recruitment succeeds, you become Mafia at dawn, lose your old role, and win with them.'),discussionText('أوافق على الانضمام','Accept membership')],
    declineMafia:[discussionText('رفض العرض','Refuse offer'),discussionText('ستبقى بدورك وفريقك. لا يمكن تغيير القرار بعد الإرسال.','You keep your role and team. This decision cannot be changed.'),discussionText('أرفض العرض','Refuse offer')],
    kill:[discussionText('تأكيد الاستهداف','Confirm target'),discussionText('سيُسجل اختيارك على ','Your choice will be recorded for ')+name,discussionText('تأكيد الاختيار','Confirm choice')],
    poison:[discussionText('تأكيد جرعة السم','Confirm poison'),discussionText('ستُستهلك جرعة السم على ','Your poison charge will be used on ')+name,discussionText('استخدام السم','Use poison')],
    save:[discussionText('تأكيد جرعة الحياة','Confirm life potion'),discussionText('ستُستهلك جرعة الحياة لحماية ','Your life potion will be used to protect ')+name,discussionText('استخدام الجرعة','Use potion')],
    shot:[discussionText('تأكيد الطلقة الأخيرة','Confirm final shot'),discussionText('ستستخدم طلقتك الوحيدة على ','You will use your only shot on ')+name,discussionText('إطلاق','Shoot')],
    execute:[discussionText('تأكيد الإعدام','Confirm execution'),discussionText('سيُخصم إعدام واحد وينفذ القرار على السجين.','One execution will be spent and the prisoner will be executed.'),discussionText('تنفيذ الإعدام','Execute')],
  };
  return copies[kind]||copies.kill;
}
function confirmSensitiveAction(action,target,kind='kill'){
  if(playerActionPending)return;
  const [title,message,label]=sensitiveActionCopy(kind,target);
  const duel=kind==='duel';
  pendingActionConfirmation={context:actionContext(),action,target,duelDeadline:duel?game.duelWindow?.endsAt:undefined};
  const show=duel?seatSheet:openSheet;
  show(title,`<div class="action-confirmation" data-no-translate>${duel?privateDuelClock():''}<p>${escapeHtml(message)}</p><div class="actions"><button class="btn" onclick="cancelSensitiveAction()">${discussionText('إلغاء','Cancel')}</button><button class="btn danger" onclick="commitSensitiveAction()">${escapeHtml(label)}</button></div></div>`);
  if(duel)updatePrivateDuelClock();
}
function cancelSensitiveAction(){pendingActionConfirmation=null;closeSheet()}
async function commitSensitiveAction(){
  const pending=pendingActionConfirmation;
  if(!pending||pending.context!==actionContext()||(pending.action==='challengeDuel'&&
      (!canChooseDuel(pending.target)||pending.duelDeadline!==game.duelWindow?.endsAt))){cancelSensitiveAction();return;}
  pendingActionConfirmation=null;closeSheet();
  await playerAction(pending.action,pending.target);
  if(pending.action==='challengeDuel' && pending.context===actionContext() && canChooseDuel() && !document.hidden && !document.querySelector('.game-sheet'))openSeatPrivate();
}
function confirmDuel(target){
  if(target===undefined||!canChooseDuel(target))return;
  confirmSensitiveAction('challengeDuel',target,'duel');
}
function confirmNightTarget(target){confirmSensitiveAction('act',target,'kill')}
function confirmShot(target){confirmSensitiveAction('act',target,'shot')}
function confirmPoison(target){confirmSensitiveAction('act',`POISON:${target}`,'poison')}
function confirmLife(target){confirmSensitiveAction('act',`SAVE:${target}`,'save')}
function confirmExecute(){confirmSensitiveAction('act','EXECUTE','execute')}
function witchAction(type, target) { return nightAction(`${type}:${target}`); }
function jailPlayer(target) { return playerAction('jail', target); }
function lawyerProtect(target) { return playerAction('lawyerProtect', target); }
function castVote(target) { return playerAction('vote', target); }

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
