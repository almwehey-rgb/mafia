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
