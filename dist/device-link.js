// Realtime delivers invalidations only. The existing authenticated reads remain authoritative.
(() => {
  const publishable='sb_publishable_Okqz1-v6yuxDGxgSzWYPOA_5J3Guxwm';
  const origin=new URL(API).origin;
  async function request(action,values={}) {
    const response=await fetch(origin+'/functions/v1/mafia-device',{method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values}),signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('Device request failed');
    return response.json();
  }
  function credentials(){
    const auth=spectatorMode?{id:spectatorId,spectatorToken}:{id:playerId,playerToken,hostToken};
    return {code:game.code,matchId:game.matchId,...auth};
  }
  let socket,roomKey='',retry,heartbeat,pending,backoff=1000,lastPing=0,lastRefresh=0,lastChat=0;
  let ready=false,chatReady=false,ref=0;
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('mafia-view-sync'):null;
  const tab=crypto.randomUUID();
  let owner=true;
  const id=()=>game?.code && [game.code,game.matchId,spectatorMode?spectatorId:playerId||'host'].join('/');
  const claim=()=>{
    if(!id() || document.hidden || spectatorMode)return;
    owner=true;
    channel?.postMessage({key:id(),tab,kind:'active'});
    document.documentElement.classList.remove('companion-secondary');
  };
  if(channel)channel.onmessage=({data})=>{
    if(!id() || spectatorMode || data?.key!==id() || data.tab===tab)return;
    if(data.kind==='active'){
      owner=false;
      document.dispatchEvent(new Event('mafia-secondary'));
      document.documentElement.classList.add('companion-secondary');
      window.deviceTools?.cover();
    }
    if(data.kind==='refresh')refresh(false);
  };
  const trailing={};
  function refresh(chat) {
    if(!id() || (document.hidden && !window.deviceTools?.miniOpen()) || !owner)return;
    const delay=chat?380:550;
    const last=chat?lastChat:lastRefresh;
    if(Date.now()-last<delay){
      const next=chat?'chat':'state';
      clearTimeout(trailing[next]);
      trailing[next]=setTimeout(()=>refresh(chat),delay-(Date.now()-last)+20);
      return;
    }
    if(chat){
      lastChat=Date.now();
      chatNoticeAt=0;
      if(document.querySelector('.chat-list'))window.refreshOpenChat?.();
      else pollChatNotification();
    }else{
      lastRefresh=Date.now();
      window.refreshRoomNow?.();
    }
  }
  function stop() {
    ready=chatReady=false;
    clearInterval(heartbeat);clearTimeout(trailing.state);clearTimeout(trailing.chat);
    clearTimeout(retry);
    clearTimeout(pending);
    if(socket){socket.onclose=null;socket.close();socket=null;}
  }
  function reconnect(key) {
    if(key!==roomKey || !key)return;
    stop();
    retry=setTimeout(()=>connect(key),backoff);
    backoff=Math.min(30000,backoff*2);
  }
  async function connect(key) {
    if(key!==roomKey || !game || !navigator.onLine || !window.WebSocket)return;
    try {
      const topics=await request('connect',credentials());
      if(key!==roomKey || !game || socket)return;
      const ws=socket=new WebSocket(origin.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(publishable)+'&vsn=1.0.0');
      const main='realtime:mafia-'+topics.signal;
      const chat=topics.chat?'realtime:mafia-'+topics.chat:null;
      const send=(topic,event,payload)=>ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}));
      ws.onopen=()=>{
        if(socket!==ws)return;
        for(const topic of [main,chat].filter(Boolean))send(topic,'phx_join',{
          config:{broadcast:{self:false,ack:false},presence:{enabled:false},postgres_changes:[],private:false}
        });
        lastPing=Date.now();
        heartbeat=setInterval(()=>{
          if(ws.readyState!==1 || Date.now()-lastPing>58000)return ws.close();
          send('phoenix','heartbeat',{});
        },25000);
      };
      ws.onmessage=e=>{
        if(ws!==socket || key!==roomKey)return;
        let data;
        try{data=JSON.parse(e.data);}catch{return;}
        if(data.topic==='phoenix'){lastPing=Date.now();return;}
        if(data.topic!==main && data.topic!==chat)return;
        if(data.event==='phx_reply'){
          if(data.payload?.status!=='ok')return ws.close();
          if(data.topic===main){ready=true;backoff=1000;clearTimeout(pending);refresh(false);}
          else chatReady=true;
        }else if(data.event==='broadcast' && data.payload?.event==='refresh'){
          refresh(data.topic===chat);
        }else if(['phx_error','phx_close'].includes(data.event))ws.close();
      };
      ws.onclose=()=>{if(socket===ws)reconnect(key);};
      pending=setTimeout(()=>{if(!ready && socket===ws)ws.close();},9000);
    }catch{reconnect(key);}
  }
  let lastSeat='';
  function sync(){
    const seat=id();
    if(seat!==lastSeat){
      lastSeat=seat;owner=true;
      document.documentElement.classList.remove('companion-secondary');
      if(seat)claim();
    }
    const key=seat && game.matchId?[seat,Boolean(hostToken),chatAllowed() && game.phase!=='paused',pollingEpoch].join('|'):'';
    if(key===roomKey)return;
    stop();roomKey=key;backoff=1000;
    if(key)connect(key);
  }
  window.deviceLink={request,credentials,sync,claim,
    muted:()=>!owner && !!id(),ready:()=>ready,chatReady:()=>chatReady,
    changed:()=>{if(id())channel?.postMessage({kind:'refresh',key:id(),tab});},
    interval:()=>ready && !game?.enabledRoles?.automatic_game && !game?.enabledRoles?.solo_mode ? 4000:0};
  addEventListener('focus',claim);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){claim();sync();refresh(false);}});
  addEventListener('offline',stop);
  let lastResume=0;
  function recover(){
    if(!game||document.hidden||!navigator.onLine||Date.now()-lastResume<900)return;
    lastResume=Date.now();
    sync();
    reconnect(roomKey);
    refresh(false);
  }
  let awakeAt=Date.now();
  function wake(){
    if(Date.now()-awakeAt>15000)recover();
    awakeAt=Date.now();
  }
  setInterval(wake,5000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  navigator.connection?.addEventListener?.('change',recover);
  addEventListener('online',recover);
  addEventListener('pageshow',e=>{if(e.persisted)recover();});
  addEventListener('pagehide',()=>{stop();roomKey='';});
  addEventListener('pageshow',sync);
})();
