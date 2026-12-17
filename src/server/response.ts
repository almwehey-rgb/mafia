const rateBuckets = new Map<string, { count: number; reset: number }>();
const loginBuckets = new Map<string, { count: number; reset: number }>();
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Only the authenticated seat gets its read markers. Never embed them in players,
// role_state or snapshots. Invalidating a receipt must not invalidate a turn.
async function privateNoticeIds(view:any):Promise<string[]> {
  const me=view.me;
  if(!view.matchId || !me?.alive || !me.acknowledged || me.inheritedRole?.confirmed===false ||
     !['night','day','vote','trial','verdict','nomination'].includes(view.phase))return [];
  const last=view.round-(view.phase==='night'?1:0);
  const events:string[]=[];
  const add=(kind:string,round=0)=>{
    if(Number.isSafeInteger(round)&&round>=0&&round<=last)events.push(kind+':'+round);
  };
  if(me.role==='detective')for(const r of me.investigationResults||[]){
    if(r?.round>0&&['مافيا','بريء'].includes(r.result))add('investigation',r.round);
  }
  if(me.role==='tracker')for(const r of me.trackerResults||[]){
    if(r?.round>0&&typeof r.attacked==='boolean')add('tracking',r.round);
  }
  if(me.mafiaCountResult?.round>0)add('count',me.mafiaCountResult.round);
  if(me.judgeUsed)add('judge');
  if(me.role==='witch'){
    if(me.charges?.life===false)add('life');
    if(me.charges?.poison===false)add('poison');
  }
  if(me.roleSwapNotice)add('swap',me.roleSwapNotice.round);
  if(me.inheritedRole?.confirmed)add('inherit',me.inheritedRole.round);
  if(me.recruitment?.outcome||me.recruitmentResult)add('recruitment');
  if(me.promotedBoss)add('promoted');
  return Promise.all([...new Set(events)].map(event=>sha256(JSON.stringify([
    view.code,view.matchId,me.id,me.inheritedRole?.round,event
  ]))));
}
async function withReceiptStatus(view:any) {
  const ids=await privateNoticeIds(view);
  if(ids.length){
    // Use the committed receipt store even if gameplay has an active TransitionPlan.
    const {data,error}=await currentDatabase().from('mafia_notice_receipts').select('notice_id')
      .eq('room_code',view.code).eq('match_id',view.matchId).eq('player_id',view.me.id);
    if(!error){
      const read=new Set(data.map((r:any)=>r.notice_id));
      view.me.noticeIds=ids;
      view.me.unreadNoticeIds=ids.filter(id=>!read.has(id));
    }
  }
  return jsonResponse(view);
}
function out(body:any,status=200) {
  if(status===200&&body?.me?.alive&&body.matchId&&!body.me.noticeIds){
    // An unavailable receipt store must never block play.
    return withReceiptStatus(body).catch(()=>jsonResponse(body));
  }
  return jsonResponse(body,status);
}
async function readNotices(room:any,players:any[],me:any,body:RoomRequest) {
  if(!me?.alive||me.left_at)return out({error:'UNAUTHORIZED'},403);
  if(!room.match_id||room.match_id!==body.matchId)return out({error:'STALE_GAME'},409);
  const ids=body.noticeIds;
  if(!Array.isArray(ids)||!ids.length||ids.length>100)return out({error:'BAD_REQUEST'},400);
  const available=new Set(await privateNoticeIds(publicView(room,players,me.id)));
  if(!ids.every(id=>available.has(id)))return out({error:'STALE_ACTION'},409);
  const rows=[...new Set(ids)].map(notice_id=>({
    room_code:room.code,match_id:room.match_id,player_id:me.id,notice_id,read_at:new Date().toISOString()
  }));
  await persist(db.from('mafia_notice_receipts').upsert(rows,{onConflict:'room_code,match_id,player_id,notice_id',ignoreDuplicates:true}));
  return out({ok:true});
}
