import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const load=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const code=load('dist/discussion.js')+'\n'+
 ['view-helpers','phase-ui','role-cards','seat-layout','player-chat','player-actions','host-view','journey-ui']
   .map(file=>load('src/client/'+file+'.js')).join('\n').replace(/home\(\);\s*$/, '');
function fixture(lang='ar'){
 const app={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>null,
   insertAdjacentHTML(_where,html){this.innerHTML+=html}};
 const players=['Ali','Dana','<Sami>','Mona'].map((name,i)=>({id:String(i),name,alive:true}));
 const game={phase:'day',code:'1254',round:2,matchId:'match',players,me:{...players[0],role:'citizen',duelist:true,canDuel:true},
   enabledRoles:{allow_no_vote:true,discussion_mode:'off'},discussion:{status:'off',complete:true},voteCount:2,voteEligibleCount:2};
 const c=vm.createContext({game,playerId:'0',playerToken:'test',localStorage:{getItem:()=>lang},$:()=>app,
  window:{addEventListener(){}},document:{addEventListener(){},querySelector:()=>null,getElementById:()=>null},Date,
  setRoomTag(){},mafiaRoleClient:()=>false,roleAcknowledged:()=>true,roleLabel:()=> 'Citizen',roleBrief:()=>({action:'Observe'}),closeSheet(){},hostToken:''});
 vm.runInContext(code,c);
 c.phaseBar=()=>'';c.playerList=()=>'';c.eventCards=()=>'';c.historyCards=()=>'';
 c.showVictoryEffect=()=>true;c.updateRecruitmentClock=()=>{};
 c.morningRoster=()=>'';c.seatSheet=(title,body)=>{c.sheet={title,body}};
 return {c,game,app};
}
test('The challenge is private, excludes self and dead seats, and requires a fresh confirmation',async()=>{
 const {c,game,app}=fixture();
 game.duelWindow={endsAt:Date.now()+10000,pausedAt:null};
 game.players[3].alive=false;
 c.renderDay();
 assert.doesNotMatch(app.innerHTML,/اختر خصمك|خيار متاح|confirmDuel|انتظر المضيف لبدء التصويت/);
 const holderButton=c.privateDayButton();
 game.me.duelist=game.me.canDuel=false;
 assert.equal(c.privateDayButton(),holderButton);
 assert.doesNotMatch(c.privateDayContent(),/confirmDuel/);
 game.me.duelist=game.me.canDuel=true;
 assert.match(c.privateDayContent(),/اختر خصمك قبل النقاش/);
 assert.deepEqual([...c.privateDayContent().matchAll(/data-target="([^"]+)"/g)].map(x=>x[1]),['1','2']);
 const sent=[];
 c.playerAction=async (action,target)=>sent.push([action,target]);
 c.openSeatPrivate=()=>{};
 c.confirmDuel('0');c.confirmDuel('3');assert.equal(c.sheet,undefined);
 c.confirmDuel('2');assert.match(c.sheet.body,/&lt;Sami&gt;/);assert.equal(sent.length,0);
 assert.match(c.sheet.body,/data-private-duel-clock/);
 c.cancelSensitiveAction();await c.commitSensitiveAction();assert.equal(sent.length,0);
 c.confirmDuel('2');await c.commitSensitiveAction();
 assert.deepEqual(sent,[['challengeDuel','2']]);
 c.confirmDuel('1');game.duel={ids:['0','2']};await c.commitSensitiveAction();
 assert.equal(sent.length,1);
 delete game.duel;
 delete game.duelWindow;
 Object.assign(game.me,{duelUsed:true,canDuel:false});
 assert.match(c.privateDayContent(),/استُخدمت فرصة المبارزة/);
 assert.doesNotMatch(c.privateDayContent(),/confirmDuel|Sami/);
 game.me={...game.players[1],role:'citizen'};
 assert.doesNotMatch(c.privateDayContent(),/المبارز|confirmDuel|Sami/);
});
test('The private timer uses server time and closes the confirmation at expiry even before the next poll',async()=>{
 const {c,game}=fixture('en');
 c.Date={now:()=>1000};
 vm.runInContext('discussionClockOffset=500',c);
 game.duelWindow={endsAt:11500,pausedAt:null};
 const timer={closest:()=>true},sent=[];
 c.playerAction=async(...args)=>sent.push(args);
 c.document.querySelector=selector=>selector.includes('data-private-duel-clock')?timer:null;
 c.closeSheet=()=>{c.sheet=null};
 c.confirmDuel('2');
 assert.equal(timer.textContent,'0:10');
 c.Date.now=()=>10001;
 c.updatePrivateDuelClock();assert.equal(timer.textContent,'0:01');
 c.Date.now=()=>11000;
 c.updatePrivateDuelClock();assert.equal(c.sheet,null);
 await c.commitSensitiveAction();
 assert.deepEqual(sent,[]);
 assert.doesNotMatch(c.privateDayContent(),/confirmDuel/);
});
test('No late, stale, paused, dead-target or opening-round challenges from private info',async()=>{
 for(const change of [
   g=>{g.round=1},g=>{delete g.duelWindow},g=>{g.duelWindow.pausedAt=Date.now()},
   g=>{g.phase='paused'},g=>{g.players[1].alive=false},g=>{g.me.alive=false},
   g=>{g.duelWindow.endsAt=Date.now()},g=>{g.me.canDuel=false},g=>{g.pendingShot={id:'shot'}}
 ]){
  const {c,game}=fixture();
  game.duelWindow={endsAt:Date.now()+10000,pausedAt:null};
  c.playerAction=async()=>assert.fail('stale request');
  c.confirmDuel('1');assert.ok(c.sheet);
  change(game);
  await c.commitSensitiveAction();
  assert.equal(c.canChooseDuel('1'),false);
  assert.doesNotMatch(c.privateDayContent(),/data-target="1"/);
 }
});
test('The bonus card explains dawn, timing and same-day tie handling in both languages',()=>{
 for(const lang of ['ar','en']){
   const {c}=fixture(lang);
   c.openSheet=c.seatSheet;
   for(const personal of [true,false]){
     c.showDuelistCard(personal);
     const {body}=c.sheet;
     for(const text of lang==='ar'?['الجولة الثانية','١٠ ثواني','قبل النقاش','٣٠ ثانية','بنفس الجولة']:['round 2','10 seconds','before discussion','30 seconds','same round']){
       assert.ok(body.includes(text),text);
     }
   }
 }
});
test('Defense turns are visible with the usual timer off, no reply requests or automatic ready controls',()=>{
 const {c,game,app}=fixture('en');
 game.enabledRoles.automatic_game=true;
 game.duel={ids:['2','0']};
 game.discussion={id:'d',duel:true,order:game.duel.ids,mode:'turns',cursor:0,turnStartedAt:Date.now(),seconds:30};
 c.renderWithNotices(c.renderDay);
 const html=app.innerHTML;
 assert.match(html,/Duel · Speaking/);
 assert.match(html,/&lt;Sami&gt;/);
 assert.doesNotMatch(html,/requestDiscussionReply|discussion-replies|challenger/);
 game.discussion.turnStartedAt-=31000;
 assert.match(c.discussionPanel(false),/Defend yourself/);
 game.enabledRoles.automatic_game=false;
 game.me=undefined;
 c.renderHostContent();
 assert.match(app.innerHTML,/data-discussion-vote disabled/);
 game.discussion.turnStartedAt-=31000;
 c.renderHostContent();
 assert.doesNotMatch(app.innerHTML,/data-discussion-vote disabled/);
 assert.match(app.innerHTML,/Both defenses complete/);
});
test('Only bystanders vote, in the public duel order, without a skip button. Cancellation restores a normal ballot.',()=>{
 const {c,game,app}=fixture('en');
 game.phase='vote';game.duel={ids:['2','0']};
 c.renderVote();assert.doesNotMatch(app.innerHTML,/castVote/);assert.match(app.innerHTML,/Only the other living players/);
 game.me=game.players[1];c.playerId='1';
 c.renderVote();
 assert.deepEqual([...app.innerHTML.matchAll(/data-target="([^"]+)"/g)].map(x=>x[1]),['2','0']);
 assert.equal(c.eligibleVoteCount(),2);
 c.renderHostContent();
 assert.match(app.innerHTML,/2 \/ 2/);
 assert.doesNotMatch(app.innerHTML,/disabled/);
 delete game.duel;delete game.voteEligibleCount;
 c.renderVote();
 assert.equal(c.eligibleVoteCount(),4);
 assert.match(app.innerHTML,/data-target="SKIP"/);
 assert.match(app.innerHTML,/data-target="3"/);
});
test('A tied duel result names both competitors even if neither received a vote',()=>{
 const {c,game}=fixture('en');
 game.phase='day';game.lastEvent='duel_tie';game.voteSummary={phase:'vote',round:2,duel:{ids:['0','2']},abstained:2,counts:[]};
 const result=c.voteSummaryCard(true);
 assert.match(result,/Ali/);assert.match(result,/&lt;Sami&gt;/);assert.match(result,/Tie/);
});
