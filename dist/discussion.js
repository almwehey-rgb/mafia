let discussionClockOffset = 0;
let discussionRequestPending = false;
let roundDurationDraft = { key: '', seconds: 30 };
function roundDurationControl(view) {
  const key = `${game.code}:${game.round}:${view.mode}`;
  const choices = view.mode === 'turns' ? [15,30,45,60,90,120] : [30,60,120,180,300,600,900,1800,3600];
  if (roundDurationDraft.key !== key) roundDurationDraft = { key, seconds: view.mode === 'turns' ? game.enabledRoles.speaker_seconds : game.enabledRoles.discussion_seconds };
  if (!choices.includes(roundDurationDraft.seconds)) roundDurationDraft.seconds = choices[0];
  return `<label>${discussionText('مدة الكلام لهذه الجولة','Speaking time for this round')}<select class="input" aria-label="${discussionText('مدة الكلام لهذه الجولة','Speaking time for this round')}" onchange="roundDurationDraft.seconds=Number(this.value)">${choices.map(n=>`<option value="${n}" ${n===roundDurationDraft.seconds?'selected':''}>${n} ${discussionText('ثانية','seconds')}</option>`).join('')}</select></label>`;
}
const discussionText = (ar, en) => (localStorage.getItem('mafia-lang') || 'ar') === 'en' ? en : ar;

function discussionTiming(saved, at) {
  let index = saved.cursor, currentTurnStartedAt = saved.turnStartedAt;
  const duration = i => (saved.turnSeconds?.[i] || saved.seconds) * 1000;
  if (saved.mode === 'turns') {
    while (index < saved.order.length && at >= currentTurnStartedAt + duration(index)) {
      currentTurnStartedAt += duration(index++);
    }
  }
  const deadline = saved.mode === 'group' ? saved.endsAt : currentTurnStartedAt + (index < saved.order.length ? duration(index) : 0);
  return { index, currentTurnStartedAt, deadline, turnKind: saved.turnKinds?.[index] || 'normal' };
}
function clientDiscussion(now = Date.now() + discussionClockOffset) {
  const dawn = game?.duelWindow;
  if (dawn) {
    // Only a fresh server view can unlock discussion or reveal the two seats.
    return {status:'duel_window', complete:false, seconds:10, pausedAt:dawn.pausedAt,
      remainingMs:Math.max(0, dawn.endsAt-(dawn.pausedAt ?? now))};
  }
  const saved = game?.discussion;
  if (!saved) return { status: 'off', complete: true };
  if (!saved.id) return saved;
  const at = saved.pausedAt || now;
  const {index,currentTurnStartedAt,deadline,turnKind} = discussionTiming(saved, at);
  const complete = saved.finished || (saved.mode === 'group' ? at >= saved.endsAt : index >= saved.order.length);
  return { ...saved, index, currentTurnStartedAt, turnKind, complete: Boolean(complete), status: complete ? 'done' : saved.pausedAt ? 'paused' : 'active', speakerId: !complete && saved.mode === 'turns' ? saved.order[index] : null, remainingMs: complete ? 0 : Math.max(0, deadline - at) };
}
function discussionSettings() {
  const mode = enabledRoles.discussion_mode || 'turns';
  const seconds = mode === 'turns' ? enabledRoles.speaker_seconds || 30 : enabledRoles.discussion_seconds || 180;
  const choices = mode === 'turns' ? [15,30,45,60,90,120] : [30,60,120,180,300,600,900,1800,3600];
  return `<div class="discussion-settings" data-no-translate><label>${discussionText('🗣️ نظام النقاش','🗣️ Discussion')}<select aria-label="${discussionText('نظام النقاش','Discussion mode')}" onchange="changeDiscussionSetting('discussion_mode',this.value)">${[['turns',discussionText('بالدور لكل لاعب','Player turns')],['group',discussionText('نقاش جماعي','Group discussion')],['off',discussionText('بدون مؤقت نقاش','No discussion timer')]].map(([value,label])=>`<option value="${value}" ${mode===value?'selected':''}>${label}</option>`).join('')}</select></label>${mode==='off'?'':`<label>${mode==='turns'?discussionText('وقت كل لاعب','Time per player'):discussionText('مدة النقاش','Discussion duration')}<select aria-label="${discussionText('مدة النقاش','Discussion duration')}" onchange="changeDiscussionSetting('${mode==='turns'?'speaker_seconds':'discussion_seconds'}',Number(this.value))">${choices.map(value=>`<option value="${value}" ${seconds===value?'selected':''}>${value>=60&&value%60===0?`${value/60} ${discussionText('دقيقة','min')}`:`${value} ${discussionText('ثانية','sec')}`}</option>`).join('')}</select></label>`}</div>`;
}
function changeDiscussionSetting(key, value) {
  const allowed = { discussion_mode: ['off','group','turns'], discussion_seconds: [30,60,120,180,300,600,900,1800,3600], speaker_seconds: [15,30,45,60,90,120] };
  if (!allowed[key]?.includes(value)) return;
  enabledRoles[key] = value;
  schedulePreferenceSave();
  renderHost();
}
function openingDrawDuration(view){return Number(view?.roulette?.duration)||6000;}
function openingDrawElapsed(view){return Math.max(0,(view.pausedAt||Date.now()+discussionClockOffset)-(view.roulette?.at||0));}
function openingDrawActive(view){return view.mode==='turns'&&!view.complete&&view.index===0&&view.roulette&&openingDrawElapsed(view)<openingDrawDuration(view);}
function openingDrawGeometry(candidates, winner) {
  const size = 360 / candidates.length;
  const winnerIndex = candidates.indexOf(winner);
  return {
    size,
    // The fixed pointer is at twelve o'clock; land at the winner's sector centre.
    rotation: 5 * 360 + (360 - (winnerIndex + .5) * size) % 360,
    chance: Number((100 / candidates.length).toFixed(1)),
  };
}
function discussionRoulette(view) {
  if(!openingDrawActive(view))return '';
  const candidates = view.roulette.candidates || [];
  const winner = view.roulette.winner;
  if (!candidates.length || !candidates.includes(winner)) return '';
  const elapsed = openingDrawElapsed(view);
  const duration = openingDrawDuration(view);
  const geometry = openingDrawGeometry(candidates, winner);
  const colors = ['#17171e','#56391f','#27222a','#45232a','#312b24'];
  const sectors = candidates.map((id,i) => `${colors[i % colors.length]} ${i*geometry.size}deg ${(i+1)*geometry.size}deg`).join(',');
  const numbered=candidates.length>6;
  const labels = candidates.map((id,i) => {
    const angle = (i+.5)*geometry.size*Math.PI/180;
    return `<span class="fair-draw-sector" style="left:${50+Math.sin(angle)*35}%;top:${50-Math.cos(angle)*35}%"><bdi>${numbered&&typeof seatNumber==='function'?seatNumber(id):escapeHtml(nameOf(id))}</bdi></span>`;
  }).join('');
  return `<div class="opening-roulette fair-draw compact-opening-draw" style="--sector-step:${geometry.size}deg;--draw-duration:${duration}ms;--draw-delay:-${Math.min(elapsed,duration)}ms;--draw-play:${view.pausedAt?'paused':'running'};--draw-rotation:${geometry.rotation}deg" data-no-translate><h2>${discussionText('من يبدأ النقاش؟','Who speaks first?')}</h2><div class="fair-draw-wheel" aria-hidden="true"><span class="fair-draw-pointer"></span><div class="fair-draw-disc" style="background:conic-gradient(${sectors})">${labels}</div><span class="fair-draw-hub">♠</span></div><p role="status">${discussionText(view.pausedAt?'القرعة متوقفة مؤقتًا':'القرعة تدور…',view.pausedAt?'Draw paused':'Drawing…')}</p><details class="draw-participants"><summary>${discussionText('المشاركون في القرعة','Draw participants')} (${candidates.length})</summary><ol>${candidates.map(id=>`<li><bdi>${numbered&&typeof seatNumber==='function'?seatNumber(id)+' · ':''}${escapeHtml(nameOf(id))}</bdi></li>`).join('')}</ol></details></div>`;
}
function discussionQueue(view) {
  if(view.mode!=='turns'||!view.order?.length)return '';
  const cursor = view.complete ? view.order.length : view.index;
  const row = (id,i) => {
    const state = i<cursor?'done':i===cursor?'current':'upcoming';
    const label = state==='done'?discussionText('انتهى','Done'):state==='current'?discussionText(view.status==='paused'?'متوقف مؤقتًا':'يتحدث الآن',view.status==='paused'?'Paused':'Speaking now'):i===cursor+1?discussionText('التالي','Up next'):discussionText('بانتظار دوره','Waiting');
    return `<li class="speaker-row ${state}" ${state==='current'?'aria-current="step"':''}><span class="speaker-position">${i+1}</span><bdi class="speaker-name">${escapeHtml(nameOf(id))}</bdi><span class="speaker-state">${label}</span></li>`;
  };
  const remaining=view.order.slice(cursor);
  return `<div class="speaker-queue">${remaining.length>1?`<details class="speakers-upcoming" data-disclosure-key="upcoming-speakers"><summary>${discussionText('عرض بقية الترتيب','Show remaining order')} (${remaining.length-1})</summary><ol class="speaker-list">${remaining.slice(1).map((id,i)=>row(id,i+cursor+1)).join('')}</ol></details>`:''}${cursor>0?`<details class="speakers-finished"><summary>${discussionText('أنهوا دورهم','Completed turns')} (${cursor})</summary><ol class="speaker-list">${view.order.slice(0,cursor).map(row).join('')}</ol></details>`:''}</div>`;
}
function openTurnList(){
  const view=clientDiscussion();
  if(!view.order?.length)return;
  if(typeof compactSeat!=='undefined'&&compactSeat.matches&&game.me?.alive&&document.querySelector('.seat-nav')){
    const t=discussionText;
    const rows=view.order.map((id,i)=>{
      const status=i<view.index?t('انتهى','Done'):i===view.index?t('الآن','Now'):i===view.index+1?t('التالي','Next'):t('بانتظار دوره','Waiting');
      return '<div><bdi>'+ (i+1)+' · '+escapeHtml(nameOf(id))+(view.turnKinds?.[i]==='reply'?t(' · تعقيب',' · Reply'):'')+'</bdi><span>'+status+'</span></div>';
    });
    seatSheet(t('ترتيب الكلام','Speaking order'),'<section class="seat-roster turn-roster" data-no-translate>'+rows.join('')+'</section>');
    pageSeatList(document.querySelector('.turn-roster'),':scope > div',Math.max(2,Math.floor((innerHeight-200)/60)));
    return;
  }
  openSheet(discussionText('ترتيب الكلام','Speaking order'),`<div class="desk-list" data-no-translate>
    <p>${discussionText('المتحدث','Speaker')} · ${escapeHtml(nameOf(view.speakerId))}</p>${discussionQueue(view)}</div>`);
  document.querySelector('.desk-list').dataset.context=actionContext();
  document.querySelector('.game-sheet .speakers-upcoming')?.setAttribute('open','');
}
function turnPreview(view){
  if(view.mode!=='turns'||!view.order?.length||!['active','paused'].includes(view.status))return '';
  const start=Math.min(view.index,Math.max(0,view.order.length-3));
  const slots=view.order.slice(start,start+3).map((id,i)=>{
    const offset=start+i-view.index,t=discussionText;
    const label=offset<0?t('انتهى','Done'):offset===0?(view.status==='paused'?t('متوقف','Paused'):t('الآن','Now')):offset===1?t('التالي','Next'):t('بعده','Then');
    const kind=view.turnKinds?.[start+i];
    const tag=kind==='reply'?t('تعقيب','Reply'):kind==='closing'?t('ختامي','Closing'):'';
    const name=escapeHtml(nameOf(id));
    return `<span class="turn-slot" ${offset===0?'aria-current="step"':''}><small>${label}</small><bdi>${name}</bdi><em>${tag||(id===game.me.id?t('أنت','You'):'#'+(typeof seatNumber==='function'?seatNumber(id):start+i+1))}</em></span>`;
  }).join('');
  return `<button type="button" class="turn-preview" onclick="openTurnList()" aria-haspopup="dialog">${slots}</button>`;
}
function duelMatchup(){
  return (game.duel?.ids||[]).map(id=>'<bdi>'+escapeHtml(nameOf(id))+'</bdi>').join(' ⚔️ ');
}
function discussionPanel(controller) {
  const duel=game.phase==='day'&&game.duel?.ids?.length===2;
  const view = clientDiscussion();
  const privateButton=!controller&&game.me?.alive&&game.phase==='day'&&typeof privateDayButton==='function'?privateDayButton():'';
  if (view.status === 'duel_window') {
    const t=discussionText;
    return `<section class="discussion-panel" data-no-translate data-controller="${controller}">
      <h2 aria-live="polite">${t('قبل النقاش','Before discussion')}</h2>
      <strong class="discussion-speaker">${t('مهلة طلب المبارزة','Duel challenge window')}</strong>
      <div class="discussion-clock" role="timer" aria-label="${t('الوقت المتبقي لطلب المبارزة','Time left to challenge')}">${formatDiscussionTime(view.remainingMs)}</div>
      ${privateButton}</section>`;
  }
  if (view.status === 'off') return privateButton;
  if(openingDrawActive(view))return `<section class="discussion-panel draw-in-progress" data-no-translate data-controller="${controller}">${discussionRoulette(view)}<p class="draw-wait-note">${discussionText('يبدأ وقت الكلام بعد القرعة.','Speaking time starts after the draw.')}</p>${privateButton}</section>`;
  const active = view.status === 'active';
  const player=!controller&&game.me?.alive;
  const myTurn=player&&active&&view.speakerId===game.me.id;
  const next=(controller||player)&&view.mode==='turns'&&!view.complete&&view.order?.[view.index+1];
  const other=duel&&view.index===1?view.order[0]:null;
  const upNext=other?`<small class="up-next">${discussionText('الخصم','Opponent')} · <bdi>${escapeHtml(nameOf(other))}</bdi></small>`:next?`<small class="up-next">${discussionText('بعده','Next')} · <bdi>${player&&next===game.me.id?discussionText('أنت','You'):escapeHtml(nameOf(next))}</bdi></small>`:'';
  const canPass = active && view.mode === 'turns' && (controller || (game.me?.alive && playerId === view.speakerId));
  const repliesLeft = game.me?.discussionRepliesLeft ?? 2;
  const queued = view.order?.some((id,i)=>i>view.index && id===playerId && view.turnKinds?.[i]==='reply');
  const closingStarted = view.turnKinds?.slice(0,view.index+1).includes('closing');
  const canRequest = active && view.mode==='turns' && game.me?.alive && view.speakerId!==playerId && !queued && !closingStarted && repliesLeft>0;
  const replyControl = !duel && game.me?.alive && view.mode==='turns' && !view.complete
    ? `<div class="discussion-replies"><p>${discussionText('التعقيبات المتبقية','Replies left')} <bdi dir="ltr">${repliesLeft} / 2</bdi> · ${discussionText('١٥ ثانية','15 seconds')}</p>${queued?`<p role="status">${discussionText('طلبك بالطابور، يجي دورك بعد المتحدث والتعقيبات اللي قبلك.','Your reply is queued after the speaker and earlier requests.')}</p>`:canRequest?`<button class="btn" onclick="discussionAction('requestDiscussionReply')">${discussionText('✋ طلب تعقيب','✋ Request reply')}</button>`:''}</div>` : '';
  const botLines = (view.botLines || []).map(line => `<div class="bot-discussion-line"><b>🤖 ${escapeHtml(line.name)}</b><span>${escapeHtml(line.text)}</span></div>`).join('');
  const botFeed = botLines ? `<details class="bot-discussion-feed"><summary>${discussionText('مداخلات البوتات','Bot reactions')} <span>(${view.botLines.length})</span></summary><div class="bot-discussion-lines">${botLines}</div></details>` : '';
  const duelHeading=duel&&(view.complete?discussionText('⚔️ انتهى وقت الدفاع','⚔️ Both defenses complete'):
    view.status==='paused'?discussionText('⚔️ المبارزة متوقفة','⚔️ Duel paused'):
    myTurn?discussionText('⚔️ دافع عن نفسك','⚔️ Defend yourself'):discussionText('⚔️ مبارزة · يتحدث','⚔️ Duel · Speaking'));
  const title = duel ? duelHeading : myTurn ? (view.turnKind==='reply'?discussionText('دورك للتعقيب','Your reply'):view.turnKind==='closing'?discussionText('دورك للتعقيب الختامي','Your closing statement'):discussionText('دورك الآن','Your turn')) : view.status==='paused'?discussionText('النقاش متوقف','Discussion paused'):view.turnKind==='reply'&&!view.complete ? discussionText('✋ تعقيب — 15 ثانية','✋ Reply — 15 seconds') : view.turnKind==='closing'&&!view.complete ? discussionText('🎙️ التعقيب الختامي','🎙️ Closing statement') : view.status === 'waiting' ? discussionText('🗣️ وقت النقاش','🗣️ Discussion time') : view.complete ? discussionText('✅ انتهى النقاش','✅ Discussion complete') : view.mode === 'group' ? discussionText('🗣️ نقاش جماعي','🗣️ Group discussion') : discussionText('🎙️ الدور على','🎙️ Now speaking');
  return `<section class="discussion-panel" data-no-translate data-controller="${controller}" data-turn="${myTurn?'mine':''}">${discussionRoulette(view)}<h2 aria-live="polite">${title}</h2>${player?turnPreview(view):''}${botFeed}${active||view.status==='paused'?`<strong class="discussion-speaker">${view.mode==='turns'?((controller||player)&&typeof seatNumber==='function'?`<span class="seat-id">${seatNumber(view.speakerId)}</span> `:'')+escapeHtml(nameOf(view.speakerId)):discussionText('الجميع يشارك','Everyone can speak')}${upNext}</strong><div class="discussion-clock" role="timer" aria-label="${discussionText('الوقت المتبقي','Time remaining')}">${formatDiscussionTime(view.remainingMs)}</div>${view.mode==='turns'?`<p class="discussion-order"><bdi dir="ltr">${Math.min(view.index+1,view.order.length)} / ${view.order.length}</bdi></p>${(controller||player)&&view.order.length>1?`<button class="btn turns-button" type="button" onclick="openTurnList()">${discussionText('الترتيب','Order')}</button>`:discussionQueue(view)}`:''}`:`<p>${duel?duelMatchup():view.complete?discussionText('جاهزين للتصويت بعد اكتمال اختيارات الأدوار.','Ready to vote once role actions are complete.'):controller?discussionText('ابدأ النقاش قبل التصويت.','Start discussion before voting.'):discussionText('انتظر المضيف لبدء النقاش.','Wait for the host to start discussion.')}</p>`}${controller&&view.status==='waiting'?roundDurationControl(view):''}${privateButton}${replyControl}<div class="actions center">${controller&&view.status==='waiting'?`<button class="btn green" onclick="discussionAction('startDiscussion')">${discussionText('بدء النقاش','Start discussion')}</button>`:''}${canPass?`<button class="btn" onclick="discussionAction('passDiscussion')">${discussionText('تخطي','PASS')}</button>`:''}${controller&&(active||view.status==='paused')?`<button class="btn" onclick="discussionAction('controlDiscussion','${active?'pause':'resume'}')">${active?discussionText('⏸️ إيقاف','⏸️ Pause'):discussionText('▶️ استكمال','▶️ Resume')}</button><button class="btn" onclick="discussionAction('controlDiscussion','reset')">${discussionText('↻ إعادة الوقت','↻ Reset timer')}</button>`:''}${controller&&active?`<button class="btn" onclick="finishDiscussionEarly()">${discussionText('إنهاء النقاش','End discussion')}</button>`:''}</div></section>`;
}
function formatDiscussionTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
}
function updateDiscussionClocks() {
  const panel = document.querySelector('.discussion-panel');
  if (!game) return;
  const view = clientDiscussion();
  if(game.duelWindow&&typeof updatePrivateDuelClock==='function')updatePrivateDuelClock();
  const vote = document.querySelector('[data-discussion-vote]');
  if (vote) vote.disabled = !(view.complete && (game.duel || (game.lawyerReady && game.jailerReady) || phaseTimeExpired()));
  if (!panel) return;
  const signature = `${view.id}:${view.status}:${view.index}:${view.turnKind}:${game.me?.discussionRepliesLeft}:${view.speakerId}:${view.order?.join(',')}:${Boolean(openingDrawActive(view))}:${localStorage.getItem('mafia-lang')}`;
  if (panel.dataset.signature !== signature) {
    const controller = panel.dataset.controller === 'true';
    const inactive=panel.classList.contains('seat-inactive');
    if(document.querySelector('.turn-roster'))closeSheet();
    panel.outerHTML = discussionPanel(controller);
    const updated = document.querySelector('.discussion-panel');
    if(inactive)updated?.classList.add('seat-inactive');
    if (updated) updated.dataset.signature = signature;
    if(!controller&&typeof scheduleSeatLayout==='function')scheduleSeatLayout();
  }
  if(panel.dataset.controller==='true'){
    const speaker=view.mode==='turns'&&!view.complete&&view.speakerId?seatNumber(view.speakerId):'';
    for(const row of document.querySelectorAll('.morning-seat[data-seat]')){
      row.classList.toggle('speaking',!!speaker&&row.dataset.seat===speaker);
    }
  }
  if(panel.dataset.controller==='false'&&game.me?.alive&&typeof signalPlayerTurn==='function')signalPlayerTurn(view);
  const clock = document.querySelector('.discussion-clock');
  if (clock) { clock.textContent = formatDiscussionTime(view.remainingMs); clock.classList.toggle('urgent',view.remainingMs<=10000);
    const total=view.turnSeconds?.[view.index]||view.seconds||game.enabledRoles?.[view.mode==='turns'?'speaker_seconds':'discussion_seconds']||30;
    clock.style?.setProperty('--time-left',Math.min(100,Math.max(0,view.remainingMs/(total*10)))+'%'); }
}
async function discussionAction(action, operation) {
  if (discussionRequestPending || game?.duelWindow) return;
  discussionRequestPending = true;
  const view = clientDiscussion();
  try {
    game = await api({ action, code: game.code, hostToken, id: playerId, playerToken, discussionId: view.id, speakerId: view.speakerId, version: view.version, operation, ...(action==='startDiscussion'?{seconds:roundDurationDraft.seconds}:{}) });
    (hostToken || delegatedHostMode) ? renderHost() : renderPlayer();
  } catch (error) {
    const replyErrors = {
      NO_REPLIES_LEFT: discussionText('خلصت فرص التعقيب لهالقيم.','You have used both replies this game.'),
      REPLY_ALREADY_QUEUED: discussionText('طلبك موجود بالطابور.','Your reply is already queued.'),
      ALREADY_SPEAKING: discussionText('الحين دورك بالكلام.','It is already your turn.'),
      REPLIES_CLOSED: discussionText('بدأ التعقيب الختامي، انتهت طلبات التعقيب.','Closing statements have started; reply requests are closed.')
    };
    alert(replyErrors[error.code] || (error.code==='STALE_TURN'?discussionText('انتقل الدور بالفعل، انتظر تحديث الشاشة.','The turn already changed. Wait for the screen to update.'):discussionText('تعذر تنفيذ الطلب، حاول مجددًا.','Could not complete the request. Please retry.')));
  } finally { discussionRequestPending = false; }
}
function finishDiscussionEarly() {
  if (confirm(discussionText('إنهاء وقت النقاش الآن؟','End the discussion now?'))) discussionAction('finishDiscussion');
}

function bossDiscussionChoice() {
  if (game.me?.role !== 'mafia_boss' || game.me.promotedBoss || !game.me.alive || !['night','day'].includes(game.phase) || game.enabledRoles?.discussion_mode !== 'turns' || (game.discussion?.id && game.discussion.round === game.round)) return '';
  const claim = game.me.discussionClaim === true;
  if(game.me.discussionChoiceLocked)return `<section class="card" data-no-translate><p>${discussionText(claim?'اختيارك ثابت لنهاية القيم: المشاركة كشرطي مزيف.':'اختيارك ثابت لنهاية القيم: البقاء متخفّيًا.',claim?'Your choice for this game: participate as a fake detective.':'Your choice for this game: stay undercover.')}</p></section>`;
  return `<section class="card" data-no-translate><h2>${discussionText('اختيارك السري للنقاش','Your private discussion choice')}</h2><p>${discussionText('تقدر تبقى متخفّي وتتكلم بدورك العادي، أو تظهر كشرطي مزيف وتشارك في قرعة البداية بفرصة مساوية لكل مشارك. اختيارك مرة واحدة ويثبت لنهاية القيم. إذا ما اخترت قبل أول نقاش، تبقى متخفّيًا.','Stay undercover and speak on your normal turn, or appear as a fake detective and join the opening draw with an equal chance for every participant. Choose once for the entire game. If you do not choose before the first discussion, you stay undercover.')}</p><div class="actions"><button class="btn ${!claim?'green':''}" aria-pressed="${!claim}" onclick="setBossDiscussionClaim(false)">${discussionText('أبقى متخفّي','Stay undercover')}</button><button class="btn ${claim?'green':''}" aria-pressed="${claim}" onclick="setBossDiscussionClaim(true)">${discussionText('أظهر كشرطي مزيف','Join as a fake detective')}</button></div></section>`;
}
async function setBossDiscussionClaim(claim) {
  if (discussionRequestPending) return;
  if(!confirm(discussionText('تأكيد الاختيار؟ يثبت لنهاية القيم ولا يمكن تغييره.','Confirm your choice? It stays fixed until this game ends.')))return;
  discussionRequestPending = true;
  try { game = await api({action:'setDiscussionClaim',code:game.code,id:playerId,playerToken,claim}); renderPlayer(); }
  catch { alert(discussionText('تعذر تغيير الاختيار؛ يمكن النقاش بدأ.','Could not change your choice; discussion may have started.')); }
  finally { discussionRequestPending = false; }
}
