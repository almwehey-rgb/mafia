import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {fixture} from './helpers/reply-fixture.mjs';

const auth = id => ({id, playerToken: 'token-' + id});
const challenge = (target = 'b') => ({...auth('a'), target});

async function ok(f, action, data = f.host) {
  const {status, body} = await f.call(action, data);
  assert.equal(status, 200, action + ' failed with ' + body.error);
  return body;
}

async function denied(f, action, data = f.host) {
  const {status, body} = await f.call(action, data);
  assert.ok([400, 403, 409].includes(status), action + ' returned ' + status);
  assert.notEqual(body.error, 'BAD_ACTION');
}

function day(mode = 'off') {
  const f = fixture(mode);
  Object.assign(f.rooms[0].enabled_roles, {
    duelist: true, duelist_id: 'a', full_trial: true, allow_no_vote: true, speaker_seconds: 90,
  });
  f.players[2].role = 'mafia_boss';
  Object.assign(f.players[3], {id: 'd', name: 'd', session_token: 'token-d', is_bot: false});
  return f;
}

async function deal(options = {}) {
  const f = fixture();
  f.rooms[0].phase = 'lobby';
  for (const id of ['e', 'f', 'g', 'h']) {
    f.players.push({...f.players[0], id, name: id, session_token: 'token-' + id, role_state: {}});
  }
  const enabledRoles = {
    doctor: false, detective: false, lawyer: false, jailer: false,
    serial_killer: true, jester: true, survivor: true, ...options,
  };
  const game = await ok(f, 'start', {...f.host, mafiaCount: 1, detectiveCount: 0, enabledRoles});
  return {f, game};
}

function noPrivateData(game) {
  assert.doesNotMatch(JSON.stringify(game), /"duelist_id"|"duel_state"|"duel_target"|"duelTarget":"[^"]+"/);
  assert.ok(!game.me?.duelist && !game.me?.canDuel && !game.me?.duelUsed);
  assert.ok(game.players.every(p => !p.duelist && !p.duelTarget && !p.canDuel));
}

async function votePhase(f) {
  await ok(f, 'challengeDuel', challenge());
  const duel = await ok(f, 'startVote');
  assert.equal(duel.phase, 'day');
  f.advance(60000);
  const game = await ok(f, 'startVote');
  assert.equal(game.phase, 'vote');
  assert.deepEqual(game.duel.ids, duel.duel.ids);
  // The in-memory fixture does not run the database's phase clock trigger.
  f.rooms[0].phase_started_at = new Date(game.serverTime).toISOString();
  return game;
}

test('The default duel ability adds no seat, changes no role and is private to one eligible human', async () => {
  const {f, game} = await deal();
  assert.equal(game.enabledRoles.duelist, true);
  assert.equal(game.players.length, 8);
  assert.deepEqual(f.players.map(p => p.role).sort(),
    ['citizen', 'citizen', 'citizen', 'citizen', 'jester', 'mafia_boss', 'serial_killer', 'survivor']);
  const holder = f.players.find(p => p.id === f.rooms[0].enabled_roles.duelist_id);
  assert.ok(holder && !holder.is_bot && ['citizen', 'mafia_boss'].includes(holder.role));
  noPrivateData(game);
  for (const p of f.players.filter(p => !p.is_bot)) {
    const view = await ok(f, 'state', auth(p.id));
    if (p === holder) {
      assert.equal(view.me.duelist, true);
      assert.equal(view.me.role, p.role);
      assert.equal(view.me.duelUsed, false);
      assert.ok(!view.me.canDuel);
    } else noPrivateData(view);
  }
});

test('Explicitly disabled and kids matches never assign the ability', async () => {
  for (const settings of [{duelist: false}, {kids_mode: true, duelist: true}]) {
    const {f, game} = await deal(settings);
    assert.equal(game.enabledRoles.duelist, false);
    assert.ok(!f.rooms[0].enabled_roles.duelist_id);
    noPrivateData(game);
  }
});

test('Fewer than three seats or no eligible humans leaves the ability unassigned', async () => {
  for (const seats of [2, 4]) {
    const f = fixture();
    f.rooms[0].phase = 'lobby';
    f.players.splice(seats);
    if (seats === 4) for (const p of f.players) p.is_bot = true;
    const enabledRoles = {duelist: true, doctor: false, detective: false, jailer: false, lawyer: false};
    const game = await ok(f, 'start', {...f.host, enabledRoles, mafiaCount: 1, detectiveCount: 0});
    assert.ok(!f.rooms[0].enabled_roles.duelist_id);
    noPrivateData(game);
  }
});

test('Only the living holder can choose another living seat during day before voting', async () => {
  const f = day();
  assert.equal((await ok(f, 'state', auth('a'))).me.canDuel, true);
  await denied(f, 'challengeDuel', {...auth('b'), target: 'c'});
  await denied(f, 'challengeDuel', {...f.host, target: 'b'});
  await denied(f, 'challengeDuel', {...challenge(), playerToken: 'wrong'});
  for (const target of ['a', 'SKIP', 'absent']) await denied(f, 'challengeDuel', challenge(target));
  for (const p of f.players.slice(0, 2)) {
    p.alive = false;
    await denied(f, 'challengeDuel', challenge());
    p.alive = true;
  }
  for (const phase of ['night', 'paused', 'vote', 'nomination', 'finished']) {
    f.rooms[0].phase = phase;
    await denied(f, 'challengeDuel', challenge());
  }
  f.rooms[0].phase = 'day';
  assert.equal((await ok(f, 'state', auth('a'))).me.canDuel, true);
  f.rooms[0].enabled_roles.duelist = false;
  await denied(f, 'challengeDuel', challenge());
});

test('Concurrent choices lock once and the selection stays secret until the host opens the duel', async () => {
  const f = day();
  const results = await Promise.all(['b', 'c'].map(target => f.call('challengeDuel', challenge(target))));
  const successes = results.filter(r => r.status === 200);
  assert.equal(successes.length, 1);
  const target = successes[0].body.me.duelTarget;
  assert.ok(['b', 'c'].includes(target));
  await denied(f, 'challengeDuel', challenge('d'));
  const mine = await ok(f, 'state', auth('a'));
  assert.equal(mine.me.duelUsed, true);
  assert.equal(mine.me.duelTarget, target);
  assert.ok(!mine.me.canDuel);
  f.tables.mafia_spectators = [{id: 'guest', name: 'Guest', room_code: '8754', session_token: 'ticket'}];
  const spectator = await ok(f, 'spectatorState', {id: 'guest', spectatorToken: 'ticket'});
  for (const view of [spectator, await ok(f, 'state'), await ok(f, 'state', auth(target)), await ok(f, 'state', auth('d'))]) {
    assert.ok(!view.duel);
    noPrivateData(view);
  }
  await denied(f, 'startVote', auth('d'));
  const opened = await ok(f, 'startVote');
  assert.deepEqual([...opened.duel.ids].sort(), ['a', target]);
});

test('A challenge never cuts short normal turns and can be made after the last speaker', async () => {
  for (const after of [false, true]) {
    const f = day('turns');
    const {discussion} = await ok(f, 'startDiscussion');
    if (!after) await ok(f, 'challengeDuel', challenge());
    await denied(f, 'startVote');
    const normal = await ok(f, 'state', auth('b'));
    assert.ok(!normal.duel);
    assert.deepEqual(normal.discussion.order, discussion.order);
    await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
    if (after) await ok(f, 'challengeDuel', challenge());
    const opened = await ok(f, 'startVote');
    assert.equal(opened.phase, 'day');
    assert.notEqual(opened.discussion.id, discussion.id);
    assert.deepEqual([...opened.discussion.order].sort(), ['a', 'b']);
  }
});

test('Either contestant can speak first, with exactly two 30-second turns, no replies or early vote', async () => {
  const first = new Set();
  for (const sample of [0, 1]) {
    const f = day();
    await ok(f, 'challengeDuel', challenge());
    f.setOpeningDraw(sample);
    vm.runInContext('Math.random=()=>'+sample/2, f.context);
    const opened = await ok(f, 'startVote');
    const d = opened.discussion;
    assert.equal(opened.phase, 'day');
    assert.deepEqual([...opened.duel.ids].sort(), ['a', 'b']);
    assert.deepEqual([...d.order].sort(), ['a', 'b']);
    assert.equal(d.mode, 'turns');
    assert.equal(d.speakerId, d.order[0]);
    first.add(d.speakerId);
    assert.equal(d.remainingMs, 30000);
    const viewer = await ok(f, 'state', auth('c'));
    assert.deepEqual(viewer.duel, opened.duel);
    assert.deepEqual(viewer.discussion.order, d.order);
    noPrivateData(viewer);
    await denied(f, 'requestDiscussionReply', {...auth('c'), discussionId: d.id});
    await denied(f, 'startVote');
    f.advance(29999);
    assert.equal(f.view().speakerId, d.order[0]);
    f.advance(1);
    assert.equal(f.view().speakerId, d.order[1]);
    assert.equal(f.view().remainingMs, 30000);
    f.advance(29999);
    await denied(f, 'startVote');
    f.advance(1);
    assert.equal(f.view().complete, true);
    assert.equal((await ok(f, 'startVote')).phase, 'vote');
  }
  assert.equal(first.size, 2);
});

test('Only other seats vote, only against the pair, even with full trial and abstention enabled', async () => {
  const f = day();
  await votePhase(f);
  for (const [id, target] of [['a','b'], ['b','a'], ['c','d'], ['c','SKIP'], ['d','missing']]) {
    await denied(f, 'vote', {...auth(id), target});
  }
  assert.equal((await ok(f, 'state')).voteCount, 0);
  await ok(f, 'vote', {...auth('c'), target: 'b'});
  assert.equal((await f.call('resolveVote', f.host)).body.error, 'WAITING_VOTES');
  await ok(f, 'vote', {...auth('d'), target: 'b'});
  const result = await ok(f, 'resolveVote');
  assert.equal(result.lastEliminated, 'b');
  assert.equal(result.voteSummary.abstained, 0);
  assert.deepEqual(result.voteSummary.counts.map(x => [x.id, x.count]), [['b', 2]]);
  assert.equal(f.players[0].alive, true);
  assert.equal(f.players[1].alive, false);
});

test('A tied duel spares both even with a judge, and the ability stays spent into the next day', async () => {
  const f = day();
  f.players[3].role = 'judge';
  f.rooms[0].enabled_roles.judge = true;
  await votePhase(f);
  await ok(f, 'vote', {...auth('c'), target: 'a'});
  await ok(f, 'vote', {...auth('d'), target: 'b'});
  const result = await ok(f, 'resolveVote');
  assert.equal(result.phase, 'night');
  assert.equal(result.round, 2);
  assert.deepEqual(result.lastDeaths, []);
  assert.ok(f.players.every(p => p.alive));
  assert.ok(!f.players[3].role_state.judgeUsed);
  await ok(f, 'act', {...auth('c'), target: 'SKIP'});
  await ok(f, 'resolveNight');
  const next = await ok(f, 'state', auth('a'));
  assert.equal(next.phase, 'day');
  assert.ok(!next.duel);
  assert.equal(next.me.duelUsed, true);
  assert.ok(!next.me.canDuel);
  await denied(f, 'challengeDuel', challenge('d'));
  assert.equal((await ok(f, 'startVote')).phase, 'nomination');
});

test('A bot voter ignores stronger suspicion against a third player during a duel', async () => {
  const f = day();
  Object.assign(f.players[3], {is_bot: true, role_state: {botMemory: {suspicion: {c: 99}}}});
  vm.runInContext('Math.random=()=>0.9', f.context);
  await votePhase(f);
  assert.ok(['a', 'b'].includes(f.players[3].vote_target));
});

test('A lawyer can still protect a contestant from an otherwise decisive elimination', async () => {
  const f = day();
  f.players[3].role = 'lawyer';
  f.rooms[0].enabled_roles.lawyer = true;
  await ok(f, 'lawyerProtect', {...auth('d'), target: 'b'});
  await votePhase(f);
  for (const id of ['c', 'd']) await ok(f, 'vote', {...auth(id), target: 'b'});
  const result = await ok(f, 'resolveVote');
  assert.equal(result.lastSaved, true);
  assert.deepEqual(result.lastDeaths, []);
  assert.ok(f.players.every(p => p.alive));
});

test('Automatic games give both contestants their full turn and wait for only the eligible voters', async () => {
  const {f: started, game} = await deal({automatic_game: true});
  assert.equal(game.enabledRoles.duelist, true);
  assert.ok(started.rooms[0].enabled_roles.duelist_id);
  const f = day();
  Object.assign(f.rooms[0].enabled_roles, {automatic_game: true, action_deadline: false});
  await ok(f, 'challengeDuel', challenge());
  for (const p of f.players) await ok(f, 'readyPhase', auth(p.id));
  const opened = await ok(f, 'state', auth('c'));
  assert.equal(opened.phase, 'day');
  assert.deepEqual([...opened.duel.ids].sort(), ['a', 'b']);
  f.advance(59999);
  const last = await ok(f, 'state', auth('c'));
  assert.equal(last.phase, 'day');
  assert.equal(last.discussion.remainingMs, 1);
  f.advance(1);
  assert.equal((await ok(f, 'state', auth('c'))).phase, 'vote');
  await ok(f, 'vote', {...auth('c'), target: 'a'});
  assert.equal((await ok(f, 'state', auth('d'))).phase, 'vote');
  await ok(f, 'vote', {...auth('d'), target: 'b'});
  assert.equal((await ok(f, 'state', auth('c'))).phase, 'night');
  assert.ok(f.players.every(p => p.alive));
});

test('Unused duel keeps ordinary full trial, voting rights and skip rules intact', async () => {
  const f = day();
  const normal = await ok(f, 'startVote');
  assert.equal(normal.phase, 'nomination');
  assert.ok(!normal.duel);
  await ok(f, 'vote', {...auth('a'), target: 'SKIP'});
  await ok(f, 'vote', {...auth('b'), target: 'd'});
});

test('Every eligible seat can hold the bonus, including all three Mafia and the detective in a 12-player room', async () => {
  const picked = new Set(), sides = new Set();
  for (let i=0;i<12;i++) {
    const f=fixture();
    f.rooms[0].phase='lobby';
    f.players[3].is_bot=false;
    while(f.players.length<12) {
      const id='seat'+f.players.length;
      f.players.push({...f.players[0],id,name:id,session_token:'token-'+id,role_state:{}});
    }
    f.setOpeningDraw(i);
    const view=await ok(f,'start',{...f.host, mafiaCount:3,detectiveCount:1,
      enabledRoles:{duelist:true,detective:true,duelist_id:'injected',duel_state:{announced:true,round:1}}});
    const id=f.rooms[0].enabled_roles.duelist_id;
    assert.equal(id,f.players[i].id);
    picked.add(id);sides.add(f.players[i].role);
    assert.equal(view.mafiaCount,3);
    assert.ok(!view.duel && !f.rooms[0].enabled_roles.duel_state);
    noPrivateData(view);
  }
  assert.equal(picked.size,12);
  for(const role of ['citizen','detective','mafia','mafia_boss'])assert.ok(sides.has(role),role);
});

test('Removing a contestant cancels a pending choice or clears a partial duel ballot without stranding the room',async()=>{
  for(const phase of ['pending','speaking','vote','pausedVote']){
    const f=day('off');
    await ok(f,'challengeDuel',challenge());
    if(phase!=='pending')await ok(f,'startVote');
    if(['vote','pausedVote'].includes(phase)){
      f.advance(60000);
      await ok(f,'startVote');
      await ok(f,'vote',{...auth('d'),target:'a'});
      if(phase==='pausedVote')await ok(f,'togglePause');
    }
    await ok(f,'expelPlayer',{...f.host,target:'b',reason:'left the match'});
    if(phase==='pausedVote')await ok(f,'togglePause');
    const after=await ok(f,'state',auth('a'));
    assert.ok(!after.duel);
    assert.equal(after.phase,'day');
    assert.equal(after.voteCount,0);
    assert.equal(after.me.duelUsed,phase!=='pending');
    assert.equal(after.me.canDuel,phase==='pending');
    assert.equal((await ok(f,'startVote')).phase,'nomination');
  }
});

test('Reconciliation also cancels a public duel if an opponent leaves voluntarily',async()=>{
  const f=day('turns');
  const normal=await ok(f,'startDiscussion');
  await ok(f,'challengeDuel',challenge());
  await ok(f,'finishDiscussion',{...f.host,discussionId:normal.discussion.id});
  await ok(f,'startVote');
  Object.assign(f.players[1],{left_at:'2026-12-25T10:00:00Z',alive:false});
  f.rooms[0].enabled_roles.departure_pending=true;
  const state=await ok(f,'state',auth('a'));
  assert.ok(!state.duel);
  assert.equal(state.discussion.complete,true);
  assert.equal(state.me.duelUsed,true);
  assert.equal((await ok(f,'startVote')).phase,'nomination');
});

test('Pause, resume, passing and rejoining preserve the secret order, including under group discussion rules',async()=>{
  const f=day('group');
  const group=await ok(f,'startDiscussion');
  await ok(f,'challengeDuel',challenge());
  await ok(f,'finishDiscussion',{...f.host,discussionId:group.discussion.id});
  const opened=await ok(f,'startVote');
  const [first,second]=opened.duel.ids;
  f.advance(6000);
  const pause=await ok(f,'togglePause');
  assert.deepEqual(pause.duel,opened.duel);
  f.advance(90000);
  const unpaused=await ok(f,'togglePause');
  assert.equal(unpaused.discussion.remainingMs,24000);
  await ok(f,'passDiscussion',{...auth(first),discussionId:opened.discussion.id,speakerId:first});
  const returnee=await ok(f,'state',auth(second));
  assert.equal(returnee.discussion.speakerId,second);
  assert.equal(returnee.discussion.remainingMs,30000);
  assert.deepEqual(returnee.duel,opened.duel);
});

test('Timeout counts only real votes against contestants, never a missing ballot as an elimination',async()=>{
  for(const votes of [0,1]){
    const f=day();
    await votePhase(f);
    if(votes)await ok(f,'vote',{...auth('d'),target:'b'});
    f.advance(61000);
    const v=await ok(f,'resolveVote');
    assert.equal(v.voteSummary.abstained,2-votes);
    assert.equal(v.lastEliminated,votes?'b':null);
    assert.equal(v.tie,!votes);
    assert.ok(!v.duel);
  }
});
