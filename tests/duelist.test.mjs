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

function day(mode = 'off', round = 2) {
  const f = fixture(mode);
  f.rooms[0].round = round;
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
  const duel = await ok(f, 'challengeDuel', challenge());
  assert.equal(duel.phase, 'day');
  assert.ok(!duel.duelWindow);
  assert.equal(duel.discussion.duel, true);
  f.advance(60000);
  const game = await ok(f, 'startVote');
  assert.equal(game.phase, 'vote');
  assert.deepEqual(game.duel.ids, duel.duel.ids);
  // The in-memory fixture does not run the database's phase clock trigger.
  f.rooms[0].phase_started_at = new Date(game.serverTime).toISOString();
  return game;
}

async function splitDuelVotes(f) {
  await ok(f, 'vote', {...auth('c'), target: 'a'});
  await ok(f, 'vote', {...auth('d'), target: 'b'});
}

function assertTiedDuel(game) {
  assert.equal(game.phase, 'day');
  assert.equal(game.round, 2);
  assert.equal(game.lastEvent, 'duel_tie');
  assert.deepEqual(game.lastDeaths, []);
  assert.equal(game.lastEliminated, null);
  assert.ok(!game.duel && !game.duelWindow && !game.discussion.duel);
  assert.deepEqual([...game.voteSummary.duel.ids].sort(), ['a', 'b']);
  assert.equal(game.voteCount, 0);
  assert.ok(game.players.every(p => p.alive));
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

test('The first day has no duel delay and the bonus stays available for the next dawn', async () => {
  const f = day('turns', 1);
  const first = await ok(f, 'state', auth('a'));
  assert.ok(first.me.duelist && !first.me.duelUsed && !first.me.canDuel);
  assert.ok(!first.duelWindow);
  await denied(f, 'challengeDuel', challenge());
  const {discussion} = await ok(f, 'startDiscussion');
  await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
  assert.equal((await ok(f, 'startVote')).phase, 'nomination');
  for (const p of f.players) await ok(f, 'vote', {...auth(p.id), target: 'SKIP'});
  const night = await ok(f, 'resolveVote');
  assert.equal(night.phase, 'night');
  assert.equal(night.round, 2);
  await ok(f, 'act', {...auth('c'), target: 'SKIP'});
  f.advance(16000);
  const dawn = await ok(f, 'resolveNight');
  assert.equal(dawn.duelWindow.endsAt, dawn.serverTime + 10000);
  assert.equal(dawn.discussion.status, 'duel_window');
  const holder = await ok(f, 'state', auth('a'));
  assert.equal(holder.me.canDuel, true);
  assert.equal(holder.duelWindow.endsAt, holder.serverTime + 10000);
  const opened = await ok(f, 'challengeDuel', challenge());
  assert.equal(opened.discussion.duel, true);
  assert.equal(opened.discussion.round, 2);
});

test('A ten-second dawn window blocks early discussion or voting and never exposes the holder', async () => {
  const f = day('turns');
  const mine = await ok(f, 'state', auth('a'));
  assert.equal(mine.duelWindow.endsAt, mine.serverTime + 10000);
  assert.equal(mine.duelWindow.pausedAt, null);
  assert.equal(mine.discussion.status, 'duel_window');
  assert.equal(mine.discussion.complete, false);
  await denied(f, 'startDiscussion');
  await denied(f, 'startVote');
  f.advance(9999);
  for (const view of [await ok(f, 'state'), await ok(f, 'state', auth('b'))]) {
    assert.deepEqual(view.duelWindow, mine.duelWindow);
    assert.equal(view.duelWindow.endsAt, view.serverTime + 1);
    noPrivateData(view);
  }
  const duel = await ok(f, 'challengeDuel', challenge());
  assert.equal(duel.discussion.remainingMs, 30000);
  assert.equal(duel.discussion.status, 'active');
  assert.ok(!duel.duelWindow);
  assert.deepEqual([...duel.duel.ids].sort(), ['a', 'b']);
  await denied(f, 'startVote');
});

test('Disabled or unavailable bonuses never block regular discussion', async () => {
  for (const change of [{duelist: false}, {duelist_id: null}, {kids_mode: true}]) {
    const f = day('turns');
    Object.assign(f.rooms[0].enabled_roles, change);
    const game = await ok(f, 'state', auth('a'));
    assert.ok(!game.duelWindow && !game.me.canDuel);
    await denied(f, 'challengeDuel', challenge());
    assert.equal((await ok(f, 'startDiscussion')).discussion.status, 'active');
  }
});

test('The public countdown does not reveal a fallen holder and disappears below three living seats', async () => {
  const f = day('turns');
  f.players[0].alive = false;
  const dawn = await ok(f, 'state', auth('b'));
  assert.equal(dawn.duelWindow.endsAt, dawn.serverTime + 10000);
  noPrivateData(dawn);
  await denied(f, 'challengeDuel', challenge());
  f.players[3].alive = false;
  const short = await ok(f, 'state', auth('b'));
  assert.ok(!short.duelWindow);
  assert.equal((await ok(f, 'startDiscussion')).discussion.status, 'active');
});

test('Pausing at dawn freezes the remaining time and never restarts the ten seconds', async () => {
  const f = day('turns');
  const before = await ok(f, 'state', auth('a'));
  f.advance(4000);
  const pause = await ok(f, 'togglePause');
  // Mirror the paused_at and started_at SQL trigger for this in-memory test.
  f.rooms[0].phase_paused_at = new Date(pause.serverTime).toISOString();
  f.advance(90000);
  const paused = await ok(f, 'state', auth('a'));
  assert.equal(paused.duelWindow.pausedAt, pause.serverTime);
  assert.equal(paused.duelWindow.endsAt, before.duelWindow.endsAt);
  assert.ok(!paused.me.canDuel);
  await denied(f, 'challengeDuel', challenge());
  await ok(f, 'togglePause');
  f.rooms[0].phase_paused_at = null;
  f.rooms[0].phase_started_at = new Date(before.serverTime + 90000).toISOString();
  const resumed = await ok(f, 'state', auth('a'));
  assert.equal(resumed.duelWindow.endsAt - resumed.serverTime, 6000);
  assert.equal(resumed.me.canDuel, true);
  f.advance(6000);
  await denied(f, 'challengeDuel', challenge());
  assert.equal((await ok(f, 'startDiscussion')).discussion.status, 'active');
});

test('A pending last shot delays the full dawn opportunity until the shot is resolved', async () => {
  const f = day('turns');
  Object.assign(f.players[3], {alive: false, role: 'vigilante', role_state: {bullets: 1}});
  f.rooms[0].enabled_roles.pending_shot = {
    id: 'shot', playerId: 'd', nextPhase: 'day', nextRound: 2,
    startedAt: Date.parse(f.rooms[0].phase_started_at),
  };
  const waiting = await ok(f, 'state', auth('a'));
  assert.ok(!waiting.duelWindow && !waiting.me.canDuel);
  await denied(f, 'challengeDuel', challenge());
  f.advance(20000);
  const after = await ok(f, 'lastShot', {...f.host, shotId: 'shot', target: 'SKIP'});
  assert.equal(after.duelWindow.endsAt, after.serverTime + 10000);
  assert.equal((await ok(f, 'challengeDuel', challenge())).discussion.duel, true);
});

test('Only the living holder can choose another living seat during the dawn window', async () => {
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
  f.players[3].alive = false;
  assert.equal((await ok(f, 'state', auth('a'))).me.canDuel, true);
  f.players[2].alive = false;
  await denied(f, 'challengeDuel', challenge());
  f.players[2].alive = f.players[3].alive = true;
  f.rooms[0].enabled_roles.duelist = false;
  await denied(f, 'challengeDuel', challenge());
});

test('Concurrent choices open just one duel immediately without revealing the challenger', async () => {
  const f = day();
  const results = await Promise.all(['b', 'c'].map(target => f.call('challengeDuel', challenge(target))));
  const successes = results.filter(r => r.status === 200);
  assert.equal(successes.length, 1);
  const target = successes[0].body.me.duelTarget;
  assert.ok(['b', 'c'].includes(target));
  assert.deepEqual([...successes[0].body.duel.ids].sort(), ['a', target]);
  await denied(f, 'challengeDuel', challenge('d'));
  const mine = await ok(f, 'state', auth('a'));
  assert.equal(mine.me.duelUsed, true);
  assert.equal(mine.me.duelTarget, target);
  assert.ok(!mine.me.canDuel);
  f.tables.mafia_spectators = [{id: 'guest', name: 'Guest', room_code: '8754', session_token: 'ticket'}];
  const spectator = await ok(f, 'spectatorState', {id: 'guest', spectatorToken: 'ticket'});
  for (const view of [spectator, await ok(f, 'state'), await ok(f, 'state', auth(target)), await ok(f, 'state', auth('d'))]) {
    assert.deepEqual(view.duel, {ids: mine.duel.ids});
    assert.equal(view.discussion.id, mine.discussion.id);
    assert.ok(!view.duelWindow);
    noPrivateData(view);
  }
  await denied(f, 'startVote', auth('d'));
});

test('At exactly ten seconds the unused opportunity closes for the rest of this day', async () => {
  for (const mode of ['turns', 'group']) {
    const f = day(mode);
    f.advance(10000);
    const expired = await ok(f, 'state', auth('a'));
    assert.ok(!expired.duelWindow && !expired.me.canDuel && !expired.me.duelUsed);
    await denied(f, 'challengeDuel', challenge());
    const {discussion} = await ok(f, 'startDiscussion');
    await denied(f, 'challengeDuel', challenge());
    await denied(f, 'startVote');
    const normal = await ok(f, 'state', auth('b'));
    assert.ok(!normal.duel);
    assert.deepEqual(normal.discussion.order, discussion.order);
    await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
    await denied(f, 'challengeDuel', challenge());
    assert.equal((await ok(f, 'startVote')).phase, 'nomination');
  }
});

test('Either contestant can speak first, with exactly two 30-second turns, no replies or early vote', async () => {
  const first = new Set();
  for (const sample of [0, 1]) {
    const f = day();
    f.setOpeningDraw(sample);
    vm.runInContext('Math.random=()=>'+sample/2, f.context);
    const opened = await ok(f, 'challengeDuel', challenge());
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
  assert.equal(result.phase, 'night');
  assert.equal(result.round, 3);
  assert.equal(result.lastEliminated, 'b');
  assert.equal(result.voteSummary.abstained, 0);
  assert.deepEqual(result.voteSummary.counts.map(x => [x.id, x.count]), [['b', 2]]);
  assert.equal(f.players[0].alive, true);
  assert.equal(f.players[1].alive, false);
});

test('A tie bypasses the judge, restores full discussion and a fresh ordinary ballot before night', async () => {
  const f = day('turns');
  f.players[3].role = 'judge';
  Object.assign(f.rooms[0].enabled_roles, {judge: true, full_trial: false});
  const ballot = await votePhase(f);
  await splitDuelVotes(f);
  const result = await ok(f, 'resolveVote');
  assertTiedDuel(result);
  assert.equal(result.tie, true);
  assert.deepEqual(result.voteSummary.counts.map(r => r.count), [1, 1]);
  assert.ok(f.players.every(p => !p.vote_target));
  assert.ok(!f.players[3].role_state.judgeUsed);
  await denied(f, 'challengeDuel', challenge('c'));
  await denied(f, 'startVote');
  const {discussion} = await ok(f, 'startDiscussion');
  assert.notEqual(discussion.id, ballot.discussion.id);
  assert.equal(discussion.mode, 'turns');
  assert.equal(discussion.status, 'active');
  assert.equal(discussion.remainingMs, 90000);
  assert.deepEqual([...discussion.order].sort(), ['a', 'b', 'c', 'd']);
  await denied(f, 'finishDiscussion', {...f.host, discussionId: ballot.discussion.id});
  await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
  const normal = await ok(f, 'startVote');
  assert.equal(normal.phase, 'vote');
  assert.ok(!normal.duel && !normal.voteSummary);
  assert.equal(normal.voteEligibleCount, 4);
  assert.equal(normal.voteCount, 0);
  for (const id of ['a', 'b', 'c']) await ok(f, 'vote', {...auth(id), target: 'd'});
  await ok(f, 'vote', {...auth('d'), target: 'a'});
  const resolved = await ok(f, 'resolveVote');
  assert.equal(resolved.lastEliminated, 'd');
  assert.equal(resolved.phase, 'night');
  assert.equal(resolved.round, 3);
  assert.ok(!resolved.voteSummary.duel);
  await ok(f, 'act', {...auth('c'), target: 'SKIP'});
  await ok(f, 'resolveNight');
  const next = await ok(f, 'state', auth('a'));
  assert.equal(next.phase, 'day');
  assert.ok(!next.duel && !next.duelWindow);
  assert.equal(next.me.duelUsed, true);
  assert.ok(!next.me.canDuel);
  await denied(f, 'challengeDuel', challenge('d'));
});

test('A split duel ballot restores the configured group timer and ordinary nomination, trial and verdict', async () => {
  const f = day('group');
  await votePhase(f);
  await splitDuelVotes(f);
  assertTiedDuel(await ok(f, 'resolveVote'));
  await denied(f, 'startVote');
  const {discussion} = await ok(f, 'startDiscussion');
  assert.equal(discussion.mode, 'group');
  assert.equal(discussion.remainingMs, 180000);
  f.advance(180000);
  const normal = await ok(f, 'startVote');
  assert.equal(normal.phase, 'nomination');
  assert.equal(normal.voteCount, 0);
  for (const id of ['a', 'b', 'c']) await ok(f, 'vote', {...auth(id), target: 'd'});
  await ok(f, 'vote', {...auth('d'), target: 'SKIP'});
  const trial = await ok(f, 'resolveVote');
  assert.equal(trial.phase, 'trial');
  assert.equal(trial.accusedPlayer, 'd');
  const verdict = await ok(f, 'advanceVerdict');
  assert.equal(verdict.phase, 'verdict');
  assert.equal(verdict.voteEligibleCount, 3);
  for (const id of ['a', 'b', 'c']) await ok(f, 'vote', {...auth(id), target: 'INNOCENT'});
  const resolved = await ok(f, 'resolveVote');
  assert.equal(resolved.phase, 'night');
  assert.equal(resolved.round, 3);
  assert.ok(resolved.players.every(p => p.alive));
});

test('A 5–5 split in a 12-player match restores detective and boss roulette, then all normal turns', async () => {
  const f = day('turns');
  f.players[0].role = 'detective';
  f.players[2].role_state.discussionClaim = true;
  for (const id of ['e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']) {
    f.players.push({...f.players[1], id, name: id, session_token: 'token-' + id,
      role: ['k', 'l'].includes(id) ? 'mafia' : 'citizen', role_state: {}});
  }
  f.rooms[0].mafia_count = 3;
  const ballot = await votePhase(f);
  assert.equal(ballot.voteEligibleCount, 10);
  for (const [i, p] of f.players.slice(2).entries()) {
    await ok(f, 'vote', {...auth(p.id), target: i % 2 ? 'a' : 'b'});
  }
  const result = await ok(f, 'resolveVote');
  assertTiedDuel(result);
  assert.deepEqual(result.voteSummary.counts.map(row => row.count), [5, 5]);
  const {discussion} = await ok(f, 'startDiscussion');
  assert.deepEqual([...discussion.roulette.candidates].sort(), ['a', 'c']);
  assert.deepEqual(discussion.order.slice(0, 2).sort(), ['a', 'c']);
  assert.deepEqual(discussion.order.slice(0, 12).sort(), f.players.map(p => p.id).sort());
  assert.deepEqual(discussion.order.slice(12).sort(), ['a', 'c']);
  await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
  const regular = await ok(f, 'startVote');
  assert.equal(regular.voteEligibleCount, 12);
  assert.equal(regular.voteCount, 0);
});

test('An ordinary voting tie after a duel tie advances normally, without looping the day', async () => {
  const f = day('turns');
  f.rooms[0].enabled_roles.full_trial = false;
  await votePhase(f);
  await splitDuelVotes(f);
  assertTiedDuel(await ok(f, 'resolveVote'));
  const {discussion} = await ok(f, 'startDiscussion');
  await ok(f, 'finishDiscussion', {...f.host, discussionId: discussion.id});
  await ok(f, 'startVote');
  for (const [id, target] of [['a', 'b'], ['b', 'a'], ['c', 'a'], ['d', 'b']]) {
    await ok(f, 'vote', {...auth(id), target});
  }
  const result = await ok(f, 'resolveVote');
  assert.equal(result.lastEvent, 'vote_tie');
  assert.equal(result.phase, 'night');
  assert.equal(result.round, 3);
});

test('Match review keeps a tied duel separate from the ordinary direct vote in the same round', async () => {
  const f = day();
  Object.assign(f.rooms[0].enabled_roles, {full_trial: false, match_review: {}});
  await votePhase(f);
  await ok(f, 'vote', {...auth('c'), target: 'b'});
  await splitDuelVotes(f);
  assertTiedDuel(await ok(f, 'resolveVote'));
  assert.equal((await ok(f, 'startVote')).phase, 'vote');
  for (const id of ['a', 'b', 'c', 'd']) {
    await ok(f, 'vote', {...auth(id), target: id === 'd' ? 'SKIP' : 'd'});
  }
  await ok(f, 'resolveVote');
  const review = f.rooms[0].enabled_roles.match_review;
  const ballots = key => review[key].ballots.map(b => [b.voter, b.choice, b.changes]);
  assert.deepEqual(ballots('2:duel'), [['c', 'a', 1], ['d', 'b', 0]]);
  assert.deepEqual(ballots('2:vote'), [['a', 'd', 0], ['b', 'd', 0], ['c', 'd', 0], ['d', 'SKIP', 0]]);
});

test('A bot voter ignores stronger suspicion against a third player during a duel', async () => {
  const f = day();
  Object.assign(f.players[3], {is_bot: true, role_state: {botMemory: {suspicion: {c: 99}}}});
  vm.runInContext('Math.random=()=>0.9', f.context);
  await votePhase(f);
  assert.ok(['a', 'b'].includes(f.players[3].vote_target));
});

test('A lawyer save reopens full discussion, and a second save in the ordinary vote ends the day', async () => {
  const f = day('turns');
  f.players[0].role = 'jailer';
  f.players[3].role = 'lawyer';
  Object.assign(f.rooms[0].enabled_roles, {lawyer:true, jailer:true, full_trial:false, match_review:{}});
  await ok(f, 'jail', {...auth('a'), target:'c'});
  await ok(f, 'lawyerProtect', {...auth('d'), target: 'b'});
  const ballot = await votePhase(f);
  for (const id of ['c', 'd']) await ok(f, 'vote', {...auth(id), target: 'b'});
  const result = await ok(f, 'resolveVote');
  assert.equal(result.phase, 'day');
  assert.equal(result.round, 2);
  assert.equal(result.lastEvent, 'lawyer_saved');
  assert.equal(result.tie, false);
  assert.equal(result.lastSaved, true);
  assert.equal(result.lastEliminated, null);
  assert.deepEqual(result.lastDeaths, []);
  assert.deepEqual(result.voteSummary.duel, ballot.duel);
  assert.deepEqual(result.voteSummary.counts.map(row => [row.id, row.count]), [['b', 2]]);
  assert.ok(!result.duel && !result.duelWindow && !result.discussion.duel);
  assert.equal(result.discussion.status, 'waiting');
  assert.ok(f.players.every(p => p.alive && !p.vote_target));
  assert.equal(f.players[3].action_target, 'b');
  assert.equal(f.rooms[0].jailed_player, 'c');
  const review = f.rooms[0].enabled_roles.match_review['2:duel'];
  assert.deepEqual(review.highlights, [{id:'d',kind:'lawyer'}]);
  assert.equal(review.actions[0].event, 'defend');
  assert.equal(review.actions[0].targetName, 'b');
  assert.ok(!review.eliminatedId);
  const holder = await ok(f, 'state', auth('a'));
  assert.ok(holder.me.duelUsed && !holder.me.canDuel);
  await denied(f, 'challengeDuel', challenge('c'));
  await denied(f, 'startVote');
  const {discussion} = await ok(f, 'startDiscussion');
  assert.notEqual(discussion.id, ballot.discussion.id);
  assert.equal(discussion.remainingMs, 90000);
  assert.deepEqual([...discussion.order].sort(), ['a','b','c','d']);
  await ok(f, 'finishDiscussion', {...f.host, discussionId:discussion.id});
  const normal = await ok(f, 'startVote');
  assert.equal(normal.phase, 'vote');
  assert.equal(normal.voteEligibleCount, 4);
  assert.equal(normal.voteCount, 0);
  assert.ok(!normal.duel && !normal.voteSummary && !normal.lastSaved);
  for (const id of ['a','b','c','d']) await ok(f, 'vote', {...auth(id), target:id === 'b' ? 'a' : 'b'});
  const closed = await ok(f, 'resolveVote');
  assert.equal(closed.lastEvent, 'lawyer_saved');
  assert.equal(closed.phase, 'night');
  assert.equal(closed.round, 3);
  assert.ok(!closed.voteSummary.duel);
  assert.ok(closed.players.every(p => p.alive));
});

test('Automatic rooms await fresh readiness and nomination after a lawyer saves the challenger', async () => {
  const f = day();
  Object.assign(f.rooms[0].enabled_roles, {automatic_game:true, action_deadline:false, lawyer:true});
  f.players[3].role = 'lawyer';
  await ok(f, 'challengeDuel', challenge());
  await ok(f, 'lawyerProtect', {...auth('d'), target:'a'});
  f.advance(60000);
  assert.equal((await ok(f, 'state', auth('a'))).phase, 'vote');
  for (const id of ['c','d']) await ok(f, 'vote', {...auth(id), target:'a'});
  for (const p of f.players) p.role_state.phaseReady = '2:day';
  const saved = await ok(f, 'state', auth('a'));
  assert.equal(saved.phase, 'day');
  assert.equal(saved.round, 2);
  assert.equal(saved.lastEvent, 'lawyer_saved');
  assert.ok(saved.lastSaved && !saved.me.phaseReady && saved.me.duelUsed);
  for (const id of ['a','b','c']) await ok(f, 'readyPhase', auth(id));
  assert.equal((await ok(f, 'state', auth('c'))).phase, 'day');
  await ok(f, 'readyPhase', auth('d'));
  const regular = await ok(f, 'state', auth('b'));
  assert.equal(regular.phase, 'nomination');
  assert.equal(regular.voteCount, 0);
  assert.equal(regular.voteEligibleCount, 4);
});

test('Protecting the other contestant does not turn a decisive elimination into a save', async () => {
  const f = day();
  f.players[3].role = 'lawyer';
  f.rooms[0].enabled_roles.lawyer = true;
  await ok(f, 'lawyerProtect', {...auth('d'), target:'a'});
  await votePhase(f);
  for (const id of ['c','d']) await ok(f, 'vote', {...auth(id), target:'b'});
  const result = await ok(f, 'resolveVote');
  assert.equal(result.lastEliminated, 'b');
  assert.equal(result.lastSaved, false);
  assert.equal(result.phase, 'night');
});

test('Automatic games give both contestants their full turn and wait for only the eligible voters', async () => {
  const {f: started, game} = await deal({automatic_game: true});
  assert.equal(game.enabledRoles.duelist, true);
  assert.ok(started.rooms[0].enabled_roles.duelist_id);
  const f = day();
  Object.assign(f.rooms[0].enabled_roles, {automatic_game: true, action_deadline: false});
  await denied(f, 'readyPhase', auth('a'));
  await ok(f, 'challengeDuel', challenge());
  await denied(f, 'readyPhase', auth('c'));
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
  // Even a stale ready mark for this same round must not skip the new discussion.
  for (const p of f.players) p.role_state.phaseReady = '2:day';
  assertTiedDuel(await ok(f, 'state', auth('c')));
  assert.equal((await ok(f, 'state', auth('a'))).me.phaseReady, false);
  for (const id of ['a', 'b', 'c']) await ok(f, 'readyPhase', auth(id));
  assert.equal((await ok(f, 'state', auth('c'))).phase, 'day');
  await ok(f, 'readyPhase', auth('d'));
  const normal = await ok(f, 'state', auth('a'));
  assert.equal(normal.phase, 'nomination');
  assert.equal(normal.voteCount, 0);
  assert.equal(normal.voteEligibleCount, 4);
});

test('Solo management waits through dawn, handles two defenses, and resumes ordinary turns after a tie', async () => {
  const f = day('turns');
  f.rooms[0].enabled_roles.solo_mode = true;
  const morning = await ok(f, 'state', auth('a'));
  assert.equal(morning.discussion.status, 'duel_window');
  assert.ok(morning.me.canDuel);
  assert.ok(!f.rooms[0].enabled_roles.discussion_state);
  await ok(f, 'challengeDuel', challenge());
  f.advance(59999);
  const last = await ok(f, 'state', auth('a'));
  assert.equal(last.phase, 'day');
  assert.equal(last.discussion.remainingMs, 1);
  f.advance(1);
  const ballot = await ok(f, 'state', auth('a'));
  assert.equal(ballot.phase, 'vote');
  f.rooms[0].phase_started_at = new Date(ballot.serverTime).toISOString();
  await splitDuelVotes(f);
  assertTiedDuel(await ok(f, 'state', auth('a')));
  const resumed = await ok(f, 'state', auth('a'));
  assert.equal(resumed.discussion.mode, 'turns');
  assert.equal(resumed.discussion.status, 'active');
  assert.deepEqual([...resumed.discussion.order].sort(), ['a', 'b', 'c', 'd']);
  assert.equal(resumed.me.duelUsed, true);
});

test('Unused duel keeps ordinary full trial, voting rights and skip rules intact', async () => {
  const f = day();
  await denied(f, 'startVote');
  f.advance(10000);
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

test('Removing a contestant clears a partial ballot and restores normal discussion with the ability spent',async()=>{
  for(const phase of ['speaking','vote','pausedVote']){
    const f=day('turns');
    await ok(f,'challengeDuel',challenge());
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
    assert.equal(after.me.duelUsed,true);
    assert.equal(after.me.canDuel,false);
    assert.ok(!after.duelWindow);
    await denied(f,'startVote');
    const normal=await ok(f,'startDiscussion');
    assert.deepEqual([...normal.discussion.order].sort(),['a','c','d']);
    await ok(f,'finishDiscussion',{...f.host,discussionId:normal.discussion.id});
    assert.equal((await ok(f,'startVote')).phase,'nomination');
  }
});

test('Reconciliation also cancels a public duel if an opponent leaves voluntarily',async()=>{
  const f=day('turns');
  await ok(f,'challengeDuel',challenge());
  Object.assign(f.players[1],{left_at:'2026-12-25T10:00:00Z',alive:false});
  f.rooms[0].enabled_roles.departure_pending=true;
  const state=await ok(f,'state',auth('a'));
  assert.ok(!state.duel);
  assert.equal(state.discussion.complete,false);
  assert.equal(state.me.duelUsed,true);
  const normal=await ok(f,'startDiscussion');
  assert.deepEqual([...normal.discussion.order].sort(),['a','c','d']);
  await ok(f,'finishDiscussion',{...f.host,discussionId:normal.discussion.id});
  assert.equal((await ok(f,'startVote')).phase,'nomination');
});

test('Pause, resume, passing and rejoining preserve the secret order, including under group discussion rules',async()=>{
  const f=day('group');
  const opened=await ok(f,'challengeDuel',challenge());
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
    if(votes) assert.equal(v.phase,'night');
    else {
      assertTiedDuel(v);
      assert.equal((await ok(f,'startVote')).phase,'nomination');
    }
  }
});

test('An unused challenge gives the automatic room its full day timer after the window', async () => {
  const f = day();
  Object.assign(f.rooms[0].enabled_roles, {automatic_game:true, action_deadline:true, phase_seconds:30});
  const dawn = await ok(f, 'state', auth('a'));
  assert.ok(dawn.me.canDuel && dawn.duelWindow);
  f.advance(10000);
  const normal = await ok(f, 'state', auth('a'));
  assert.equal(normal.phase, 'day');
  assert.ok(!normal.duelWindow && !normal.me.canDuel && !normal.me.duelUsed);
  assert.equal(normal.phaseClock.startedAt + normal.phaseClock.seconds * 1000 - normal.serverTime, 30000);
  f.advance(29999);
  assert.equal((await ok(f, 'state', auth('a'))).phase, 'day');
  f.advance(1);
  assert.equal((await ok(f, 'state', auth('a'))).phase, 'nomination');
});
