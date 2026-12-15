import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { generateRegistrationOptions, generateAuthenticationOptions, verifyRegistrationResponse, verifyAuthenticationResponse } from "npm:@simplewebauthn/server@13.2.2";

const origin = 'https://mafia-night-iota.vercel.app';
const rpID = new URL(origin).hostname;
const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {auth:{autoRefreshToken:false,persistSession:false}});
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{headers,status});
const deny=()=>reply({error:'NOT_AUTHORIZED'},403);
const encoder=new TextEncoder();
const base64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes=(s:string)=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const limits=new Map<string,{n:number,until:number}>();
function limited(ip:string){
  const now=Date.now();
  if(limits.size>2000)for(const [k,v] of limits)if(v.until<now)limits.delete(k);
  const item=limits.get(ip);
  if(!item || item.until<now){limits.set(ip,{n:1,until:now+60000});return false;}
  return ++item.n>30;
}
async function host(token:string) {
  if(!token || typeof token!=='string')return;
  const hash=await digest(token);
  const {data:s}=await db.from('mafia_host_sessions').select('access_code_id').eq('token_hash',hash).gt('expires_at',new Date().toISOString()).maybeSingle();
  if(!s)return;
  if(s.access_code_id){
    const {data:pass}=await db.from('mafia_host_codes').select('active').eq('id',s.access_code_id).maybeSingle();
    if(!pass?.active)return;
  }
  return {hash,account:s.access_code_id || 'owner'};
}
async function passkeys(body:any){
  const action=body.action;
  const registering=action.startsWith('register');
  const seat=registering || action==='removeKeys'?await host(body.hostAccessToken):null;
  if((registering || action==='removeKeys') && !seat)return deny();
  if(action==='removeKeys'){
    const {error}=await db.from('mafia_device_keys').delete().eq('account',seat!.account);
    if(error)throw error;
    return reply({ok:true});
  }
  const binding=registering?seat!.hash:'login';
  const purpose=registering?'register':'login';
  if(action.endsWith('Start')){
    const options=registering ? await generateRegistrationOptions({
      rpName:'Mafia Night',rpID,userID:encoder.encode(seat!.account),userName:'Mafia · '+(seat!.account==='owner'?'Owner':seat!.account.slice(0,8)),
      attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'},timeout:90000
    }) : await generateAuthenticationOptions({rpID,userVerification:'required',timeout:90000});
    await db.from('mafia_device_challenges').delete().lt('expires_at',new Date().toISOString());
    const {data,error}=await db.from('mafia_device_challenges').insert({purpose,binding,challenge:options.challenge}).select('id').single();
    if(error)throw error;
    return reply({options,requestId:data.id});
  }
  if(!body.credential?.id || typeof body.requestId!=='string')return deny();
  const {data}=await db.from('mafia_device_challenges').delete().eq('id',body.requestId)
    .eq('purpose',purpose).eq('binding',binding).gt('expires_at',new Date().toISOString()).select('challenge').maybeSingle();
  if(!data)return deny();
  const common={response:body.credential,expectedChallenge:data.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
  if(registering){
    const v=await verifyRegistrationResponse(common).catch(()=>null);
    if(!v?.verified || !v.registrationInfo)return deny();
    const key=v.registrationInfo.credential;
    const {error}=await db.from('mafia_device_keys').insert({id:key.id,account:seat!.account,public_key:base64(key.publicKey),counter:key.counter});
    return error?deny():reply({ok:true});
  }
  const {data:key}=await db.from('mafia_device_keys').select('id,public_key,counter').eq('id',body.credential.id).maybeSingle();
  if(!key)return deny();
  const v=await verifyAuthenticationResponse({...common,credential:{id:key.id,publicKey:bytes(key.public_key),counter:key.counter}}).catch(()=>null);
  if(!v?.verified)return deny();
  const token=crypto.randomUUID()+'.'+crypto.randomUUID();
  const {data:ok}=await db.rpc('mafia_device_login',{p_id:key.id,p_counter:key.counter,p_next:v.authenticationInfo.newCounter,p_hash:await digest(token)});
  return ok===true?reply({hostAccessToken:token}):deny();
}

async function config(){
  const result=await db.rpc('mafia_device_config',{});
  if(result.error)throw result.error;
  if(result.data.signer)return {...result.data,signer:JSON.parse(result.data.signer)};
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const privateJwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
  const publicKey=base64(new Uint8Array(await crypto.subtle.exportKey('raw',keys.publicKey)));
  const {data,error}=await db.rpc('mafia_device_config',{p_initial:JSON.stringify({privateJwk,publicKey})});
  if(error)throw error;
  return {...data,signer:JSON.parse(data.signer)};
}
function pushUrl(value:string) {
  if(typeof value!=='string' || value.length>2048)return;
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname.length<10)return;
  if(['fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com'].includes(u.hostname) ||
    u.hostname.endsWith('.notify.windows.com') || u.hostname.endsWith('.push.apple.com'))return u;
}
// Empty Web Push payload: the service worker supplies a generic, localized message.
async function sendPush(endpoint:string,signer:any) {
  const url=pushUrl(endpoint);
  if(!url)return false;
  const key=await crypto.subtle.importKey('jwk',signer.privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const encode=(o:object)=>base64(encoder.encode(JSON.stringify(o)));
  const input=encode({typ:'JWT',alg:'ES256'})+'.'+encode({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:origin});
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,encoder.encode(input));
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
    headers:{TTL:'45',Urgency:'normal',Topic:'mafia-phase',Authorization:'vapid t='+input+'.'+base64(new Uint8Array(sig))+', k='+signer.publicKey},body:new Uint8Array()});
  await response.body?.cancel();
  if([404,410].includes(response.status))await db.from('mafia_device_push').delete().eq('endpoint',endpoint);
  return response.ok;
}
async function dispatch(body:any,hook:string){
  if(!hook)return deny();
  const settings=await config();
  if(hook!==settings.hook)return deny();
  const {data:room}=await db.from('mafia_rooms').select('phase,round,match_id,host_token').eq('code',body.code).maybeSingle();
  if(!room || room.phase!==body.phase || room.round!==body.round || room.match_id!==body.matchId)return reply({sent:0});
  const {data:list}=await db.from('mafia_device_push').select('*').eq('room_code',body.code).gt('expires_at',new Date().toISOString());
  const {data:players}=await db.from('mafia_players').select('id,alive,session_token,left_at').eq('room_code',body.code);
  const results=await Promise.allSettled((list||[]).map(async item=>{
    const token=item.seat==='host'?room.host_token:players?.find(p=>'player:'+p.id===item.seat && p.alive && !p.left_at)?.session_token;
    if(!token || await digest(token)!==item.seat_hash)return false;
    return sendPush(item.endpoint,settings.signer);
  }));
  return reply({sent:results.filter(r=>r.status==='fulfilled' && r.value).length});
}

async function roomService(body:any){
  if(!/^\d{4}$/.test(body.code))return deny();
  const {data:room}=await db.from('mafia_rooms').select('code,host_token,match_id,phase').eq('code',body.code).maybeSingle();
  if(!room || room.match_id!==body.matchId)return deny();
  const isHost=Boolean(body.hostToken && body.hostToken===room.host_token);
  const spectator=Boolean(body.spectatorToken);
  const token=spectator?body.spectatorToken:body.playerToken;
  let player=null;
  if(body.id && token && typeof token==='string'){
    const {data:p}=await db.from(spectator?'mafia_spectators':'mafia_players').select(spectator?'id':'id,role,alive,left_at')
      .eq('room_code',room.code).eq('id',body.id).eq('session_token',token).maybeSingle();
    if(p && !p.left_at)player=p;
  }
  if(!isHost && !player)return deny();
  if(body.action==='connect'){
    const table=db.from('mafia_device_topics');
    const {data:existing}=await table.select('signal,chat').eq('room_code',room.code).maybeSingle();
    if(!existing)await db.from('mafia_device_topics').upsert({room_code:room.code},{onConflict:'room_code',ignoreDuplicates:true});
    const topics=existing || (await db.from('mafia_device_topics').select('signal,chat').eq('room_code',room.code).single()).data;
    if(!topics)throw Error('TOPIC');
    const chat=['day','night'].includes(room.phase) && player?.alive && ['mafia','mafia_boss'].includes(player.role);
    return reply({signal:topics.signal,chat:chat?topics.chat:undefined});
  }
  if(spectator || !isHost && !player?.alive)return deny();
  if(body.action==='pushKey')return reply({publicKey:(await config()).signer.publicKey});
  if(body.action!=='subscribe' || !pushUrl(body.endpoint))return deny();
  await db.from('mafia_device_push').delete().lt('expires_at',new Date().toISOString());
  const {error}=await db.from('mafia_device_push').upsert({endpoint:body.endpoint,room_code:room.code,
    seat:isHost?'host':'player:'+player.id,seat_hash:await digest(isHost?body.hostToken:token),
    expires_at:new Date(Date.now()+12*3600000).toISOString()});
  if(error)throw error;
  return reply({ok:true});
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers});
  if(req.method!=='POST')return deny();
  try {
    const raw=await req.text();
    if(raw.length>32768)return deny();
    const body=JSON.parse(raw);
    if(body.action==='dispatch')return await dispatch(body,req.headers.get('x-mafia-hook')||'');
    if(req.headers.get('origin')!==origin)return deny();
    if(['registerStart','registerFinish','loginStart','loginFinish','removeKeys'].includes(body.action)){
      if(limited(req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown'))return reply({error:'WAIT'},429);
      return await passkeys(body);
    }
    if(body.action==='unsubscribe' && pushUrl(body.endpoint)){
      const {error}=await db.from('mafia_device_push').delete().eq('endpoint',body.endpoint);
      if(error)throw error;
      return reply({ok:true});
    }
    return await roomService(body);
  } catch { return reply({error:'DEVICE_SERVICE_UNAVAILABLE'},503); }
});
