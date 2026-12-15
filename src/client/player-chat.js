let unreadChat=false,chatNoticeAt=0,chatNoticePending=false;
function chatReadKey(){return `mafia-chat-read-${game?.code}-${playerId}-${game?.round}-${'mafia'}`;}
function chatHasUnread(){return unreadChat&&chatAllowed();}
function markChatRead(messages){const latest=messages?.at(-1);if(latest)localStorage.setItem(chatReadKey(),String(latest.id));unreadChat=false;document.querySelector('[data-chat-button]')?.replaceChildren(document.createTextNode('💬 محادثة / Chat'));}
async function pollChatNotification(){
 if(!chatAllowed()||document.querySelector('.chat-list')||chatNoticePending||Date.now()-chatNoticeAt<5000)return;
 chatNoticeAt=Date.now();chatNoticePending=true;const key=chatReadKey(),epoch=pollingEpoch;
 try{const result=await api({action:'messages',code:game.code,id:playerId,playerToken});
  if(epoch!==pollingEpoch||key!==chatReadKey()||!chatAllowed())return;
  const seen=Number(localStorage.getItem(key)||0);
  unreadChat=(result.messages||[]).some(m=>Number(m.id)>seen&&m.author_id!==playerId);
  const button=document.querySelector('[data-chat-button]');if(button)button.textContent=unreadChat?'💬 محادثة / Chat •':'💬 محادثة / Chat';
 }catch{}finally{chatNoticePending=false;}
}
let chatCache=[],chatOlderCursor=null,chatHasOlder=false,chatLoadingOlder=false;
let chatTimer;
let chatEpoch = 0;
let chatSending = false;
let chatRevision = 0;
function stopChatPolling(){clearTimeout(chatTimer);chatEpoch++;}
function chatAllowed(){return Boolean(game?.me?.alive && ['mafia','mafia_boss'].includes(game.me.role) && (game.phase==='day' || game.phase==='night' || (game.phase==='paused' && ['day','night'].includes(game.enabledRoles?.paused_phase))));}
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
 stopChatPolling();const epoch=chatEpoch;
 try{const result=await api({action:'messages',code:game.code,id:playerId,playerToken});if(epoch===chatEpoch&&chatAllowed())renderChatSheet(result)}catch{alert(discussionText('المحادثة غير متاحة الآن','Chat is unavailable right now'))}
}
function renderChatSheet(result){
 chatCache=[];chatOlderCursor=null;chatHasOlder=false;
 const label=discussionText('🔪 محادثة المافيا الخاصة','🔪 Private Mafia chat');
 openSheet(label,`<div class="chat-toolbar"><button class="btn" data-chat-older data-no-translate onclick="loadOlderChat()">${discussionText('رسائل أقدم','Older messages')}</button><button class="btn" type="button" onclick="stopChatSpeech()">🔇 ${discussionText('إيقاف الصوت','Stop voice')}</button></div><div class="chat-list" tabindex="0" role="region" aria-label="${discussionText('رسائل المحادثة','Chat messages')}" aria-live="polite"></div><p class="chat-status" data-no-translate role="status"></p>${game.me.muted?`<div class="status wait">${discussionText('تم كتمك بواسطة المضيف','You were muted by the host')}</div>`:`<div class="chat-compose"><input class="input" id="chatText" maxlength="240" placeholder="${discussionText('اكتب رسالة','Write a message')}"><button class="btn red" id="chatSend" onclick="sendChat()">${discussionText('إرسال','Send')}</button></div>`}`);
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
  const active=enabledRoles.mafia_recruitment===true;
  const all=enabledRoles.mafia_recruit_all_roles===true;
  return `<section class="voting-setting" data-no-translate><h3>${discussionText('🤝 ليلة الخيانة','🤝 Betrayal Night')}</h3><button class="btn ${active?'gold':''}" aria-pressed="${active}" onclick="toggleOption('mafia_recruitment')">${discussionText(active?'مفعّلة':'مطفّية',active?'Enabled':'Disabled')}</button><p>${discussionText('الرئيس يختار التجنيد بدل الاغتيال مرة بالقيم. للمستهدف 30 ثانية يقبل أو يرفض، والمحاولة تستهلك الاغتيال حتى لو فشلت.','The boss may recruit once instead of killing. The target has 30 seconds to respond. The attempt replaces the kill even if it fails.')}</p>${active?`<h4>${discussionText('تجنيد كل الأدوار','Recruit all roles')}</h4><button class="btn ${all?'gold':''}" aria-pressed="${all}" onclick="toggleOption('mafia_recruit_all_roles')">${discussionText(all?'مفعّل':'ملغي',all?'Enabled':'Disabled')}</button><p>${discussionText(all?'يشمل كل الأدوار خارج المافيا. دور المتجنّد ينتقل بالقرعة لمواطن عادي حي ويبدأ استخدام قدرته الليلة التالية؛ إذا ما فيه مواطن يختفي الدور.':'المواطن العادي فقط يقدر ينضم.','Only ordinary citizens can join.')}</p><p class="muted">${discussionText('التجنيد يقوّي المافيا؛ راجع التشكيلة قبل البداية.','Recruitment strengthens the Mafia; review the lineup before starting.')}</p>`:''}</section>`;
}
function recruitmentOfferCard(){
  const offer=game.me.recruitmentOffer;
  const pending=offer.response==='pending'&&offer.open;
  return `<section class="card hero" data-no-translate><h2>${discussionText('🤝 عرض سرّي من المافيا','🤝 A private Mafia offer')}</h2>${pending?`<p>${discussionText('إذا وافقت وبقيت حيًا، تنضم للمافيا صباحًا وتفوز معهم وتفقد دورك القديم. إذا رفضت تبقى بدورك وفريقك. قرارك نهائي وسرّي.','If you accept and survive, you join the Mafia at dawn and lose your old role. Refusing keeps your role and team. Your decision is final and private.')}</p><p>${discussionText('المهلة المتبقية','Time remaining')}: <b id="recruitmentTimer" role="timer"></b></p><div class="actions"><button class="btn gold" data-recruitment-answer onclick="confirmSensitiveAction('answerRecruitment','ACCEPT','joinMafia')">${discussionText('أقبل وأنضم للمافيا','Accept and join Mafia')}</button><button class="btn" data-recruitment-answer onclick="confirmSensitiveAction('answerRecruitment','DECLINE','declineMafia')">${discussionText('أرفض وأبقى بدوري','Refuse and keep my role')}</button></div>`:`<p>${discussionText(offer.response==='accept'?'تم تسجيل قبولك. انتظر نتيجة الصباح.':offer.response==='decline'?'رفضت العرض وتبقى بدورك.':'انتهت مهلة العرض؛ تبقى بدورك.',offer.response==='accept'?'Acceptance recorded. Wait for dawn.':offer.response==='decline'?'You refused and keep your role.':'The offer expired; you keep your role.')}</p>`}</section>`;
}
function openRecruitmentTargets(){
  if(!game.me?.recruitment?.canOffer)return;
  const team=new Set((game.me.mafiaTeam||[]).map(p=>p.id));
  openSheet(discussionText('اختيار هدف التجنيد','Choose recruitment target'),`<p data-no-translate>${game.enabledRoles?.mafia_recruit_all_roles?discussionText('كل الأدوار خارج المافيا قابلة للتجنيد إذا لم تكن مسجونة.','All non-Mafia roles can be recruited if not jailed.'):discussionText('اختيار صاحب دور خاص يفشل ويستهلك المحاولة بدون كشف دوره.','Choosing a special role spends the attempt without revealing their role.')}</p>${choiceButtons(alivePlayers().filter(p=>!team.has(p.id)),'confirmRecruitmentTarget',{icon:'🤝'})}`);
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
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames[me.role]}</div><div class="status wait seat-allies">فريقك: ${(me.mafiaTeam || []).map((x) => escapeHtml(x.name)).join('، ')}</div>${me.acted ? '<h2 class="ok">تم تسجيل اختيارك ✅</h2>' : `<h2>اختر هدف الاغتيال</h2>${choiceButtons(targets, 'confirmNightTarget', { icon: '🔪' })}<button class="pick skip" onclick="nightAction('SKIP')">⏭️ تخطي الاغتيال / Skip kill</button>`}<p class="muted">${game.enabledRoles?.mafia_no_repeat ? 'لا يمكن تكرار هدف الليلة الماضية. ' : ''}اختيار زعيم المافيا هو النهائي عند الاختلاف.</p></div>`;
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
    $('#app').innerHTML = `<div class="card"><div class="role-title">${roleNames.doctor}</div>${me.acted ? '<h2 class="ok">تم تسجيل الحماية ✅</h2>' : `<h2>من ستحمي الليلة؟</h2>${choiceButtons(targets, 'nightAction', { icon: '🩺' })}`}<p class="muted">حمايتك تشمل أي لاعب حي حتى المافيا، بدون كشف دوره. ${game.enabledRoles?.doctor_no_repeat ? 'تقدر تحمي نفسك، لكن ما تقدر تكرر حماية نفس اللاعب ليلتين متتاليتين.' : 'تقدر تحمي نفسك أو تكرر حماية نفس اللاعب.'}</p></div>`;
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

function investigationPanel() {
  if(game.me?.role==='tracker') { const r=(game.me.trackerResults||[]).filter(x=>x.round===game.round); return `<section class="card"><h2>🦉 نتيجة التتبّع</h2>${r.length?r.map(x=>`<p>${escapeHtml(x.name)}: ${x.attacked?'نفّذ قدرة هجومية ليلية':'لم ينفّذ قدرة هجومية ليلية'}</p>`).join(''):'<p>ما عندك نتيجة تتبّع لهذه الليلة.</p>'}</section>`; }
  if(game.me?.role!=='detective')return '';
  const results=(game.me?.investigationResults||[]).filter(r=>r.round===game.round);
  return `<section class="card investigation-results" data-no-translate aria-label="نتائج التحقيق الخاصة"><header><h2>${discussionText('نتيجة تحقيقك','Your investigation')}</h2><span>${discussionText('خاص بك فقط','Only you can see this')} · ${discussionText('الجولة','Round')} ${game.round}</span></header>${results.map(r=>`<article class="investigation-result ${r.result==='مافيا'?'result-mafia':'result-innocent'}"><strong class="investigated-name">${escapeHtml(r.name)}</strong><b class="investigation-verdict">${r.result==='مافيا'?'✕':'✓'} ${(r.result==='مافيا'?discussionText('الفحص كشف صلة بالمافيا','Appears to be Mafia'):discussionText('الفحص ما كشف أي صلة بالمافيا','Does not appear to be Mafia'))}</b><small>${discussionText('نتيجة الفحص حسب قواعد الغرفة','Investigation result under room rules')}</small></article>`).join('')||`<p class="investigation-empty">${(game.round>detectiveQuestionCount(game.detectiveQuestions)?discussionText('انتهت فرص التحقيق المحددة.','Your investigation rounds are over.'):discussionText('ما عندك نتيجة فحص لهالليلة. قد تكون القدرة معطّلة أو ما تسجّل اختيار.','No result tonight; your ability may have been blocked or no choice was recorded.'))}</p>`}</section>`;
}
function roleSwapBanner(){
  const notice=game.me?.roleSwapNotice;if(!notice||notice.round!==game.round)return '';
  return notice.success?`<section class="card role-swap-notice"><h2>🔄 تم تبديل الأدوار</h2><p>بطاقتك الجديدة: <b>${escapeHtml(roleNames[game.me.role]||game.me.role)}</b></p>${notice.leftMafia?'<p>خرجت من فريق المافيا؛ حافظ على سرية المعلومات التي عرفتها عنه.</p>':''}${personalRoleCard(true)}</section>`:`<section class="card role-swap-notice"><h2>🔄 لم يتم التبديل</h2><p>ما تم تبديل الأدوار، وقدرتك استُهلكت.</p></section>`;
}
function renderDay() {
  const me = game.me;
  if(me.roleAbilityReady===false&&(me.role==='lawyer'||(me.role==='jailer'&&me.inheritedRole&&!me.inheritedRole.confirmed))){
    $('#app').innerHTML=`<div class="card"><h2>${escapeHtml(roleNames[me.role])}</h2><p>${discussionText('قدرتك تبدأ من الليلة التالية.','Your ability starts next night.')}</p></div>`;
    return;
  }
  if (me.role === 'jailer') {
    const targets = alivePlayers().filter((player) => player.id !== playerId);
    $('#app').innerHTML = `${roleSwapBanner()}<div class="card"><div class="role-title">${roleNames.jailer}</div>${me.jailerSelected ? `<h2 class="ok">السجين الليلة: ${escapeHtml(nameOf(me.jailerSelected))} ✅</h2>` : `<h2>من ستسجن الليلة؟</h2>${choiceButtons(targets, 'jailPlayer', { icon: '🔐' })}`}<p class="muted">المسجون لا يستخدم قدرته. إذا كان من المافيا يتوقف اغتيال الفريق.</p></div>`;
    return;
  }
  if (me.role === 'lawyer') {
    $('#app').innerHTML = `${roleSwapBanner()}<div class="card"><div class="role-title">${roleNames.lawyer}</div>${me.acted ? '<h2 class="ok">تم تسجيل الحماية ✅</h2>' : `<h2>من ستحمي من التصويت؟</h2>${choiceButtons(alivePlayers(), 'lawyerProtect', { icon: '⚖️' })}`}</div>`;
    return;
  }
  const events=eventCards();
  $('#app').innerHTML = `${roleSwapBanner()}${events?`<div class="card hero player-day-status">${events}</div>`:''}${game.enabledRoles?.automatic_game?'':`<div class="card player-day-status"><p>${discussionText('انتظر المضيف لبدء التصويت.','Wait for the host to start voting.')}</p></div>`}`;
}
function renderVote() {
  const me = game.me;
  const targets = alivePlayers().filter((player) => player.id !== playerId);
  const nomination=game.phase==='nomination';
  const skip=me.voteTarget==='SKIP',target=game.players.find(p=>p.id===me.voteTarget);
  const title=nomination?discussionText('ترشيح متهم','Nominate'):game.enabledRoles?.public_voting?discussionText('تصويت علني','Public vote'):discussionText('تصويت سري','Secret vote');
  const prompt=nomination?discussionText('من تريد محاكمته؟','Who should stand trial?'):discussionText('اختر لاعبًا للاستبعاد','Choose a player to eliminate');
  const current=skip?discussionText('امتنعت عن التصويت','Abstained'):target?escapeHtml(target.name):discussionText('تم تسجيل صوتك','Vote recorded');
  $('#app').innerHTML = `${phaseBar()}<div class="card seat-ballot">
    <div class="ballot-head" data-no-translate>
      <div><strong>${title}</strong><div class="seat-receipt">${me.voted?'✓ '+current+' · '+discussionText('تقدر تغيّر صوتك','Change vote'):prompt}</div></div>
      ${game.enabledRoles?.allow_no_vote?`<button class="pick skip" aria-pressed="${skip}" data-target="SKIP" onclick="castVote('SKIP')">${discussionText('امتناع','Abstain')}</button>`:''}
    </div>
    <div class="seat-grid">${choiceButtons(targets,'castVote',{selected:me.voteTarget})}</div></div>`;

}

let actionFeedback = null;
let playerActionPending = false;
function actionContext(){return [game?.code,game?.matchId,game?.round,game?.phase,playerId].join(':');}
function paintActionFeedback(){
  document.getElementById('actionFeedback')?.remove();
  if(!actionFeedback || actionFeedback.context!==actionContext())return;
  const {state,target}=actionFeedback;
  const displayTarget=target.replace(/^(SAVE|POISON):/,'');
  const label=game.players.find(p=>p.id===displayTarget)?.name || ({SKIP:discussionText('تخطي','Skip'),GUILTY:discussionText('مذنب','Guilty'),INNOCENT:discussionText('بريء','Innocent')})[target] || '';
  const message=state==='pending'?discussionText('جاري إرسال الاختيار…','Sending choice…'):state==='success'?discussionText('✓ تم تسجيل اختيارك','✓ Choice recorded'):state==='recovered'?discussionText('تمت مزامنة الحالة من الخادم. راجع خطوتك الحالية قبل أي محاولة جديدة.','State synced from the server. Review your current step before trying again.'):discussionText('تعذر تأكيد الإرسال. تحقق من الاتصال والحالة قبل المحاولة مجددًا.','Could not confirm delivery. Check your connection and current state before trying again.');
  const card=document.createElement('p');card.id='actionFeedback';card.className='status action-feedback '+state;card.setAttribute('role',state==='error'?'alert':'status');card.setAttribute('data-no-translate','');card.textContent=message+(label?' — '+label:'');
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
