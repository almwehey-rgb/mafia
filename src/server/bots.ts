async function botNightActions(room: any, players: any[]) {
  const alive = players.filter((x) => x.alive);
  const settings = enabledRoles(room.enabled_roles);
  for (const bot of alive.filter((x) => x.is_bot && roleAbilityReady(room,x) && !x.action_target && (room.round === 1 || x.id !== room.jailed_player))) {
    if (room.round === 1 && bot.role !== "detective") continue;
    let target: string | null = null;
    const others = alive.filter((x) => x.id !== bot.id);
    if (mafiaRole(bot.role) && mafiaKillEnabledForRound(room) && !isMafiaLocked(room, players)) target = randomItem(others.filter((x) => !mafiaRole(x.role) && (!settings.mafia_no_repeat || x.id !== mafiaLastTarget(players))))?.id || "SKIP";
    else if (bot.role === "revealer" && !roleState(bot).mafiaCountResult && !roleState(bot).revealerUsed) target = "COUNT";

    else if (bot.role === "tracker") target = randomItem(others)?.id || null;
    else if (bot.role === "doctor" && doctorAvailable(room)) target = randomItem(alive.filter((x) => !settings.doctor_no_repeat || x.id !== room.doctor_last_target))?.id || null;
    else if (bot.role === "detective") target = shuffle([...others]).slice(0, detectiveLimit(room, players)).map((x) => x.id).join(",") || null;
    else if (["serial_killer", "escort"].includes(bot.role)) target = randomItem(others)?.id || null;
    else if (bot.role === "witch") {
      if (roleState(bot).poison !== false && others.length) target = `POISON:${randomItem(others).id}`;
      else if (roleState(bot).life !== false) target = `SAVE:${bot.id}`;
    }
    else if (bot.role === "cupid" && canUseCupid(room,bot)) target = shuffle([...others]).slice(0, 2).map((x) => x.id).join(",");
    else if (bot.role === "jailer" && room.jailed_player) target = "SPARE";
    if (target) await db.from("mafia_players").update({ action_target: target }).eq("room_code", room.code).eq("id", bot.id);
  }
}

async function botDayActions(room: any, players: any[]) {
  const alive = players.filter((x) => x.alive);
  const jailer = alive.find((x) => x.is_bot && canPrepareJail(room,x));
  const lawyer = alive.find((x) => x.is_bot && x.role === "lawyer" && roleAbilityReady(room,x));
  if (jailer && !room.jailed_player) await db.from("mafia_rooms").update({ jailed_player: randomItem(alive.filter((x) => x.id !== jailer.id))?.id || null }).eq("code", room.code);
  if (lawyer && !lawyer.action_target) await db.from("mafia_players").update({ action_target: randomItem(alive)?.id || null }).eq("room_code", room.code).eq("id", lawyer.id);
}

function botDiscussionLines(room: any, players: any[]) {
  const alive = players.filter((x) => x.alive && x.is_bot);
  const lines: Record<string,string[]> = {
    skeptic: ["أحتاج دليلًا من التصويت، لا مجرد إحساس.", "من غيّر رأيه؟ هذا أهم شيء عندي."],
    quiet: ["سأسمع الجميع قبل أن أتهم أحدًا.", "تصويتي مبني على ما حدث، لا على الاسم."],
    bold: ["عندي شك قوي، وأريد من المتهم يرد الآن.", "التردد هنا يخدم المافيا."],
    empathetic: ["خلونا نعطي المتهم فرصة يشرح نفسه.", "أفهم خوفكم، لكن نحتاج دليلًا عادلًا."],
    chaotic: ["في شيء لا يركب في قصة الليلة.", "أغيّر رأيي إذا ظهر دليل أقوى."]
  };
  return alive.map((bot, index) => {
    const state=roleState(bot), style=state.botStyle||"quiet", pool=lines[style]||lines.quiet;
    const suspicion=state.botMemory?.suspicion||{};
    const topId=Object.entries(suspicion).sort((a:any,b:any)=>Number(b[1])-Number(a[1]))[0]?.[0];
    const top=players.find((p:any)=>p.id===topId&&p.alive);
    const text=top && Number(suspicion[top.id])>0
      ? (style==='empathetic' ? `خلونا نسمع تفسير ${top.name} قبل الحكم.` : style==='bold' ? `الشك عندي على ${top.name}، نحتاج رد واضح.` : `أبي أفهم تناقض ${top.name} قبل التصويت.`)
      : pool[(room.round+index)%pool.length];
    return { id: `${room.round}-${bot.id}`, playerId: bot.id, name: bot.name, text };
  });
}
async function rememberPublicMessage(room:any, players:any[], author:any, content:string) {
  const mentioned=players.filter((p:any)=>p.alive&&p.id!==author.id&&content.includes(p.name));
  if (!mentioned.length) return;
  for (const bot of players.filter((p:any)=>p.is_bot&&p.alive)) {
    const state=roleState(bot), memory=state.botMemory||{suspicion:{},claims:[],votes:[]};
    const suspicion={...(memory.suspicion||{})};
    for (const target of mentioned) suspicion[target.id]=Number(suspicion[target.id]||0)+1;
    const claims=[...(memory.claims||[]),{round:room.round,authorId:author.id,mentioned:mentioned.map((p:any)=>p.id),text:content}].slice(-30);
    await persist(db.from('mafia_players').update({role_state:{...state,botMemory:{...memory,suspicion,claims}}}).eq('room_code',room.code).eq('id',bot.id));
  }
}

function botRepliesForPublicMessage(room:any, players:any[], author:any, content:string) {
  const mentioned=players.filter((p:any)=>p.alive&&p.id!==author.id&&content.includes(p.name));
  if (!mentioned.length) return [];
  const target=mentioned[0];
  return players.filter((p:any)=>p.is_bot&&p.alive).slice(0,2).map((bot:any)=>{
    const style=roleState(bot).botStyle||'quiet';
    const text=style==='bold' ? `أتفق أن ${target.name} يحتاج يوضح موقفه.` : style==='empathetic' ? `خلونا نعطي ${target.name} فرصة يشرح.` : style==='skeptic' ? `شنو الدليل على ${target.name}؟ نحتاج واقعة محددة.` : `سمعت الاتهام ضد ${target.name}، نراقب رده.`;
    return {room_code:room.code,round:room.round,channel:'public',author_id:bot.id,author_name:bot.name,content:text};
  });
}

async function botVotes(room: any, players: any[], verdict = false) {
  const alive = players.filter((x) => x.alive);
  const duel = publicDuel(room);
  for (const bot of alive.filter((x) => x.is_bot && !duel?.ids.includes(x.id) && !x.vote_target && (!verdict || x.id !== room.accused_player))) {
    const candidates = alive.filter((x) => x.id !== bot.id && (!duel || duel.ids.includes(x.id)));
    const nonMafia = candidates.filter((x) => !mafiaRole(x.role));
    const state=roleState(bot), suspicion=state.botMemory?.suspicion||{};
    const ranked=[...(mafiaRole(bot.role)?nonMafia:candidates)].sort((a,b)=>(Number(suspicion[b.id]||0)-Number(suspicion[a.id]||0)));
    const difficulty=state.botDifficulty || room.enabled_roles?.solo_difficulty || 'balanced';
    const randomChance=difficulty==='easy' ? .55 : difficulty==='hard' ? .05 : .2;
    const likely=(Math.random()<randomChance ? randomItem(ranked) : ranked[0]) || randomItem(candidates);
    const value = verdict ? (Math.random() < (mafiaRole(bot.role) ? .35 : .68) ? "GUILTY" : "INNOCENT") : (likely?.id || "SKIP");
    state.botMemory={...state.botMemory,suspicion:{...suspicion,...(likely?{[likely.id]:Number(suspicion[likely.id]||0)+1}:{})},votes:[...(state.botMemory?.votes||[]),{round:room.round,target:likely?.id||null}]};
    await persist(db.from("mafia_players").update({role_state:state}).eq("room_code",room.code).eq("id",bot.id));
    await persist(db.from("mafia_players").update({ vote_target: value }).eq("room_code", room.code).eq("id", bot.id));
  }
}
