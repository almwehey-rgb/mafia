function renderStateKey(state) {
  if (!state) return '';
  const { serverTime, discussion, ...view } = state;
  // The existing clock updater derives these fields without rebuilding the page.
  const clockFields = new Set(['remainingMs','deadline','index','speakerId','status','complete']);
  const stableDiscussion = discussion?.id ? Object.fromEntries(Object.entries(discussion).filter(([key]) => !clockFields.has(key))) : discussion;
  return JSON.stringify({ ...view, discussion: stableDiscussion });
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
        pollTimer=setTimeout(tick,again?120:(globalThis.deviceLink?.interval() || (game?.phase==='lobby'?1500:2000)));
        again=false;
      }
    }
  };
  globalThis.refreshRoomNow=()=>{if(epoch===pollingEpoch){clearTimeout(pollTimer);tick();}};
  pollTimer = setTimeout(tick, game?.phase === 'lobby' ? 250 : 500);
}

