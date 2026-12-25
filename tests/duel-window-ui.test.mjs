import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('dist/discussion.js')+'\n'+
  ['event-definitions','view-helpers','phase-ui','polling','spectator-ui','host-view','journey-ui']
    .map(name=>read('src/client/'+name+'.js')).join('\n').replace(/home\(\);\s*$/,'');
function setup(lang='en'){
  const app={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>null,insertAdjacentHTML(where,html){this.innerHTML+=html}};
  const game={code:'1000',matchId:'test',round:2,phase:'day',players:[],lawyerReady:true,jailerReady:true,
    discussion:{status:'duel_window',complete:false},duelWindow:{endsAt:11000,pausedAt:null},enabledRoles:{speaker_seconds:30}};
  const c=vm.createContext({game,Date:{now:()=>1000},window:{addEventListener(){}},
    document:{addEventListener(){},querySelector:()=>null,getElementById:()=>null},
    localStorage:{getItem:()=>lang},$:()=>app,hostToken:'',playerId:'a',setRoomTag(){},
    privateDayButton:()=>'<button onclick="openSeatPrivate()">Private</button>',recruitmentNotice:()=>'',updateRecruitmentClock(){},
    deviceLink:{interval:()=>4000}});
  vm.runInContext(source,c);
  c.leaderElectionCard=()=>'';c.phaseBar=()=>'';c.historyCards=()=>'';c.morningRoster=()=>'';c.showVictoryEffect=()=>true;c.playerList=()=>'';
  return {c,game,app};
}

test('Everyone sees the same dawn countdown while start, pass and ready remain unavailable',async()=>{
  const {c,game,app}=setup();
  game.lastEvent='doctor_saved';
  c.renderHostContent();
  assert.match(app.innerHTML,/The doctor saved a player/);
  assert.match(app.innerHTML,/Duel challenge window/);
  assert.match(app.innerHTML,/0:10/);
  assert.match(app.innerHTML,/data-discussion-vote disabled/);
  assert.doesNotMatch(app.innerHTML,/startDiscussion|passDiscussion|openSeatPrivate/);
  c.renderSpectatorContent();
  assert.match(app.innerHTML,/Duel challenge window/);
  game.me={id:'a',alive:true};
  game.enabledRoles.automatic_game=true;
  const ordinary=c.discussionPanel(false);
  Object.assign(game.me,{duelist:true,canDuel:true});
  assert.equal(c.discussionPanel(false),ordinary);
  assert.match(ordinary,/openSeatPrivate/);
  c.renderWithNotices(()=>{app.innerHTML=c.discussionPanel(false)});
  assert.doesNotMatch(app.innerHTML,/readyAutomaticPhase|requestDiscussionReply/);
  let calls=0;c.api=()=>{calls++};
  await c.readyAutomaticPhase();
  await c.discussionAction('startDiscussion');
  assert.equal(calls,0);
});

test('Server time, pause and expiry govern the Arabic countdown and the poll boundary',()=>{
  const {c,game}=setup('ar');
  vm.runInContext('discussionClockOffset=1000',c);
  assert.match(c.discussionPanel(true),/مهلة طلب المبارزة/);
  assert.equal(c.clientDiscussion().remainingMs,9000);
  c.Date.now=()=>9100;
  assert.equal(c.clientDiscussion().remainingMs,900);
  assert.ok(c.roomPollDelay(2000)>=900&&c.roomPollDelay(2000)<1100);
  game.phase='paused';game.duelWindow.pausedAt=10300;
  assert.equal(c.clientDiscussion(999999).remainingMs,700);
  assert.equal(c.roomPollDelay(2000),4000);
  game.phase='day';game.duelWindow.pausedAt=null;
  assert.equal(c.clientDiscussion(11000).complete,false);
  assert.equal(c.clientDiscussion(11001).remainingMs,0);
  delete game.duelWindow;
  game.discussion={status:'waiting',mode:'turns',complete:false};
  assert.match(c.discussionPanel(true),/startDiscussion/);
  assert.doesNotMatch(c.discussionPanel(true),/مهلة طلب المبارزة/);
});

test('A tied duel shows its result inline and does not block or replace the regular vote',()=>{
  const {c,game,app}=setup();
  delete game.duelWindow;
  game.discussion={status:'waiting',mode:'turns',complete:false};
  game.lastEvent='duel_tie';
  game.voteSummary={phase:'vote',round:2,duel:{ids:['a','b']},abstained:2,counts:[]};
  c.renderHostContent();
  assert.match(app.innerHTML,/Duel tied/);
  assert.match(app.innerHTML,/Regular discussion and voting resume this round/);
  assert.match(app.innerHTML,/startDiscussion/);
  assert.doesNotMatch(app.innerHTML,/calm-night|duel_tie|Duel challenge window/);
  assert.equal(c.voteResultPreviewKey(),'');
  const prior=c.voteSummaryKey(game.voteSummary);
  game.me={id:'a',alive:true};
  game.enabledRoles.automatic_game=true;
  c.renderWithNotices(()=>{app.innerHTML=c.discussionPanel(false)});
  assert.match(app.innerHTML,/readyAutomaticPhase/);
  assert.match(app.innerHTML,/Duel tied/);
  game.phase='vote';game.lastEvent=null;game.voteSummary=null;
  let closed=false;
  c.closeSheet=()=>{closed=true};
  c.document.querySelector=s=>s.includes('data-result-key')?{dataset:{resultKey:prior}}:null;
  c.renderWithNotices(()=>{app.innerHTML=''});
  assert.ok(closed);
  assert.equal(c.voteSummaryCard(),'');
  game.phase='night';game.round=3;
  game.voteSummary={phase:'vote',round:2,counts:[],abstained:0};
  assert.ok(c.voteResultPreviewKey());
  assert.notEqual(c.voteResultPreviewKey(),prior);
  assert.doesNotMatch(c.voteSummaryCard(true),/Duel/);
});

test('A lawyer save identifies the duel result and reopens discussion without announcing a tie',()=>{
  for(const lang of ['ar','en']){
    const {c,game,app}=setup(lang);
    delete game.duelWindow;
    game.discussion={status:'waiting',mode:'turns',complete:false};
    game.lastEvent='lawyer_saved';
    game.lastSaved=true;
    game.voteSummary={phase:'vote',round:2,duel:{ids:['a','b']},abstained:0,
      counts:[{id:'a',name:'A',count:7},{id:'b',name:'B',count:3}]};
    const message=lang==='ar'?/المحامي أنقذ أحد المتبارزين.*نرجع للنقاش والتصويت العادي/:/lawyer saved a duelist.*Regular discussion and voting resume/;
    c.renderHostContent();
    assert.match(app.innerHTML,message);
    assert.match(app.innerHTML,/startDiscussion/);
    assert.doesNotMatch(app.innerHTML,/calm-night|duel_tie|Duel tied|تعادلت المبارزة/);
    assert.equal(c.voteResultPreviewKey(),'');
    assert.match(c.voteSummaryCard(true),message);
    assert.doesNotMatch(c.voteSummaryCard(true),/Tie\.|تعادل،/);
    game.phase='night';
    game.round=3;
    delete game.voteSummary.duel;
    assert.doesNotMatch(c.eliminationNotice(),message);
    assert.doesNotMatch(c.voteSummaryCard(true),message);
    assert.match(c.eliminationNotice(),lang==='ar'?/أنقذ المحامي لاعبًا/:/The lawyer saved a player/);
  }
});
