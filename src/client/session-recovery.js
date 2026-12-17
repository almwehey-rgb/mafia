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
