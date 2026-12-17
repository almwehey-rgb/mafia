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
