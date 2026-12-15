import {createClient} from "npm:@supabase/supabase-js@2.95.0";
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const origin='https://mafia-night-iota.vercel.app';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{headers,status});
const deny=()=>reply({},403);
const limits=new Map<string,number>();
let reset=Date.now();
function limited(key:string,limit:number){
 if(Date.now()-reset>60000){limits.clear();reset=Date.now();}
 const n=(limits.get(key)||0)+1;
 if(limits.size>5000&&!limits.has(key))return true;
 limits.set(key,n);return n>limit;
}
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST'||req.headers.get('origin')!==origin)return deny();
 try{
  const raw=await req.text();
  if(raw.length>98000)return deny();
  const x=JSON.parse(raw);
  const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'';
  if(limited(ip,1800))return reply({},429);
  if(x.action==='dashboard'){
    if(!x.hostAccessToken||typeof x.hostAccessToken!=='string'||limited('admin'+ip,60))return deny();
    const {data:owner}=await db.from('mafia_host_sessions').select('access_code_id')
     .eq('token_hash',await digest(x.hostAccessToken)).gt('expires_at',new Date().toISOString()).is('access_code_id',null).maybeSingle();
    if(!owner)return deny();
    const {data,error}=await db.rpc('mafia_live_summary');
    return error?reply({},503):reply(data);
  }
  if(!/^\d{4}$/.test(x.code)||!x.matchId)return deny();
  if(x.action==='metrics'){
    if(limited('metrics'+ip,120))return deny();
    const {data:room}=await db.from('mafia_rooms').select('host_token').eq('code',x.code).eq('match_id',x.matchId).maybeSingle();
    if(!room)return deny();
    if(!x.hostToken || room.host_token!==x.hostToken){
     if(!x.id||!x.playerToken)return deny();
     const {data:seat}=await db.from('mafia_players').select('id').eq('room_code',x.code).eq('id',x.id).eq('session_token',x.playerToken).is('left_at',null).maybeSingle();
     if(!seat)return deny();
    }
    const values:Record<string,number|null>={};
    for(const k of ['script','network','rejected','rtt','lcp','inp','cls']){
      const n=x.values[k], count=['script','network','rejected'].includes(k);
      values[k]=Number.isInteger(n)&&n>=0?Math.min(n,count?100:120000):count?0:null;
    }
    const {error}=await db.from('mafia_metrics').insert(values);
    return error?reply({},503):reply({ok:true});
  }
  if(x.action!=='voice'||typeof x.id!=='string'||!x.playerToken||typeof x.playerToken!=='string'||
    !x.call||!Array.isArray(x.packets)||x.packets.length>20||limited('voice'+ip+x.id,90))return deny();
  for(const p of x.packets){
    const desc=p.description;
    if(!['offer','answer'].includes(desc?.type)||typeof desc.sdp!=='string'||desc.sdp.length>12500||
       !/^m=audio /m.test(desc.sdp)||/^m=(?!audio )/m.test(desc.sdp))return deny();
  }
  const {data,error}=await db.rpc('mafia_voice_tick',{p_code:x.code,p_match:x.matchId,p_seat:x.id,p_token:x.playerToken,
    p_phase:x.phase,p_round:x.round,p_channel:x.channel,p_call:x.call,p_leave:x.leave===true,p_packets:x.packets});
  return error?reply({},503):data?reply(data):deny();
 }catch{return reply({},400);}
});
