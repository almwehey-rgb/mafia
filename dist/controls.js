(()=>{
const exact={
'قرار المضيف لهذه الليلة':'Host decision for tonight','🔪 اغتيال المافيا هذه الليلة / Mafia kill tonight':'🔪 Mafia kill tonight','نعم':'Yes','لا':'No','فيها اغتيال / Kill enabled':'Kill enabled','بدون اغتيال / No Mafia kill':'No Mafia kill','🌙 بدون اغتيال':'🌙 No Mafia kill','قرر المضيف أن هذه الليلة لا تحتوي على اغتيال للمافيا. انتظر الصباح.':'The host disabled the Mafia kill tonight. Wait for morning.','🌙 قرر المضيف أن تكون هذه الليلة بدون اغتيال مافيا.':'🌙 The host disabled the Mafia kill tonight.',
'إعداد القيم / Game setup':'Game setup','كشف زعيم المافيا / Godfather investigation':'Godfather investigation','🕵️ تمويه العرّاب / Godfather disguise':'🕵️ Godfather disguise','بريء':'Innocent','يظهر بريء / Appears innocent':'Appears innocent','مافيا':'Mafia','ينكشف مافيا / Revealed as Mafia':'Revealed as Mafia','اضغط البطاقة لتفعيلها أو إلغائها':'Tap a card to enable or disable it','أساسي / Required':'Required','مفعّل / ON':'ON','ملغي / OFF':'OFF','الأدوار الملغية تتحول تلقائياً إلى مواطنين.':'Disabled roles automatically become Citizens.','توزيع الأدوار وبدء الليل / Start game':'Deal roles and start night','امسح الباركود للدخول مباشرة / Scan to join':'Scan the QR code to join directly','لاعبين داخل الغرفة / Players joined':'Players joined','انتظر المضيف لبدء القيم.':'Wait for the host to start the game.','✅ دخلت الغرفة':'✅ Joined the room','جاهز / Ready':'Ready','تقليل':'Decrease','زيادة':'Increase',
'المافيا والعرّاب':'Mafia and Godfather','القناص':'Vigilante','الساحرة':'Witch','القاتل المتسلسل':'Serial Killer','المهرج':'Jester','كيوبيد':'Cupid','المعطّل':'Escort','المواطن':'Citizen','عدد المافيا / Mafia':'Mafia count','عدد المحققين / Detectives':'Detective count','أسئلة كل محقق / Questions':'Questions per Detective','ابدأ لعبة مافيا':'Start a Mafia game','الشاشة الرئيسية للمضيف، والجوالات للأدوار والاختيارات السرية.':'Use the main screen for the host and phones for private roles and choices.','🎬 إنشاء غرفة / Create room':'🎬 Create room','📱 دخول لاعب / Join':'📱 Join as player','▶️ مواصلة اللعبة / Resume':'▶️ Resume game',
'👑 المافيا والعرّاب':'👑 Mafia and Godfather','🩺 الطبيب':'🩺 Doctor','🕵️ المحقق':'🕵️ Detective','⚖️ المحامي':'⚖️ Lawyer','🔐 السجّان':'🔐 Jailer','🎯 القناص':'🎯 Vigilante','🧪 الساحرة':'🧪 Witch','🩸 القاتل المتسلسل':'🩸 Serial Killer','🃏 المهرج':'🃏 Jester','💘 كيوبيد':'💘 Cupid','🚫 المعطّل':'🚫 Escort','🏘️ المواطن':'🏘️ Citizen',
'عدد المحققين':'Detective count',
'افحص لاعبًا واحدًا كل جولة لأول 3 جولات، واعرف سرًا إن كان مافيا أو بريئًا.':'Investigate one player per round for the first 3 rounds and privately learn whether they are Mafia or Innocent.','عدد الأسئلة':'Question count','لكل محقق في الليلة':'For each detective per night','عدد الأسئلة لكل محقق / Questions per detective':'Questions per detective','في كل ليلة / Each night':'Each night','اكتملت أسئلتك ✅':'Your questions are complete ✅',
'قد يتعدل تلقائيًا حسب عدد اللاعبين / Adjusted to player count':'Adjusted automatically to the player count',
'المحامي':'Lawyer','⚖️ المحامي · Lawyer':'⚖️ Lawyer','⚖️ المحامي / Lawyer':'⚖️ Lawyer','تم تسجيل الحماية ✅':'Protection saved ✅','حماية المحامي جاهزة ✅ / Lawyer ready':'Lawyer protection ready ✅','بانتظار اختيار المحامي… / Waiting for the Lawyer…':'Waiting for the Lawyer…',
'السجّان':'Jailer','🔐 السجّان · Jailer':'🔐 Jailer','تقدر المافيا تتخطى الاغتيال بإرادتها.':'The Mafia may voluntarily skip the kill.','السجّان يختار لاعبًا نهارًا ويوقف قدرته ليلًا.':'The Jailer chooses a player by day and blocks their ability at night.','إذا سُجن أي فرد مافيا يتوقف اغتيال الفريق كاملًا.':'If any Mafia member is jailed, the entire faction kill is blocked.',
'لعبة خداع واستنتاج':'A game of deception and deduction','مافيا':'Mafia','إعداد الغرفة':'Room setup','المشاركون':'Participants','عدد اللاعبين':'Player count','اختيار المضيف':'Host choice','عدد أفراد المافيا':'Mafia count','زعيم المافيا':'Mafia Boss','أفراد المافيا':'Mafia members','المحقق':'Detective','الطبيب':'Doctor','المواطنون':'Citizens','قبل البداية':'Before starting','قواعد اللعبة':'Game rules','توزيع متوازن لهذا العدد.':'Balanced setup for this player count.','ابدأ اللعبة / Start game':'Start game','🎭 شاهد شرحًا تمثيليًا / Watch demo':'🎭 Watch tutorial','تقدر تغيّر العدد قبل توزيع الأدوار فقط':'You can change the count before roles are dealt.','الفريق:':'Team:','القدرة:':'Ability:','شرط الفوز:':'Win condition:','شرح سريع · Quick tutorial':'Quick tutorial','كيف تلعب مافيا؟':'How do you play Mafia?','السابق · Back':'Back','التالي · Next':'Next','يتغيّر المشهد تلقائيًا كل 6 ثوانٍ · Scene changes every 6 seconds':'Scene changes automatically every 6 seconds.','جاهز':'Ready','ابدأ اللعبة / Start game':'Start game','🎬 إنشاء غرفة / Create room':'🎬 Create room','📱 دخول لاعب / Join game':'📱 Join game','▶️ مواصلة اللعبة / Resume game':'▶️ Resume game','دخول الغرفة / Join room':'Join room','دخول / Join':'Join','دخلت الغرفة ✅':'Joined the room ✅','عدد المافيا / Mafia count':'Mafia count','غيّره قبل البداية / Change before starting':'Change it before starting','توزيع الأدوار وبدء الليل / Deal roles & start':'Deal roles and start night','الحد الأدنى لاعبان / Minimum 2 players':'Minimum 2 players','🌙 الليل':'🌙 Night','☀️ الصباح':'☀️ Morning','🗳️ التصويت':'🗳️ Voting','بدء التصويت / Start voting':'Start voting','كشف النتيجة / Reveal result':'Reveal result','صوّت بسرية / Vote secretly':'Vote secretly','تم التصويت ✅':'Vote submitted ✅','تم اختيارك سرًا ✅':'Your choice was saved ✅','اكتملت الاختيارات ✅':'All choices are complete ✅','إعلان الصباح / Announce morning':'Announce morning','أغمض عينك وانتظر الصباح.':'Close your eyes and wait for morning.','اختر لاعبًا لحمايته.':'Choose one player to protect.','اختر لاعبًا لفحصه.':'Choose one player to investigate.','راقب وحلل.':'Watch and analyze.','☀️ ناقشوا':'☀️ Discuss','دافع عن نفسك وراقب التناقضات.':'Defend yourself and watch for contradictions.','💀 خرجت':'💀 Eliminated','تابع بصمت ولا تكشف دورك.':'Keep watching silently and do not reveal your role.','لم يخرج أحد':'Nobody was eliminated','الطبيب أنقذ الضحية!':'The Doctor saved the target!','فازت المافيا / Mafia wins':'Mafia wins','فازت القرية / Village wins':'Village wins'
};
Object.assign(exact,{'ابدأ اللعبة':'Start game','🎭 شاهد شرحًا تمثيليًا':'🎭 Watch tutorial','اضغط على أي بطاقة لعرض شرحها':'Tap any card for details','اختياري':'Optional','👑 العرّاب / زعيم المافيا':'👑 Godfather / Mafia Boss','🔪 أفراد المافيا':'🔪 Mafia members','ملاحظة:':'Note:','شرح سريع':'Quick tutorial','السابق':'Back','التالي':'Next','يتغيّر المشهد تلقائيًا كل 6 ثوانٍ':'Scene changes automatically every 6 seconds.'});
Object.assign(exact,{'الانتظار':'Lobby','كشف الأدوار':'Role reveal','الليل':'Night','الصباح':'Morning','التصويت':'Voting','متوقفة مؤقتًا':'Paused','النهاية':'Results','مشاركة الغرفة':'Share room','اختر التشكيلة':'Choose a preset','⚡ سريعة':'⚡ Quick','⚖️ متوازنة':'⚖️ Balanced','🎩 احترافية':'🎩 Pro','🎲 فوضوية':'🎲 Chaos','1 الإعداد':'1 Setup','2 الأدوار':'2 Roles','3 المراجعة':'3 Review','التالي ←':'Next','التالي':'Next','رجوع':'Back','مراجعة القواعد':'Review rules','توزيع الأدوار':'Deal roles','الإعداد متوازن وجاهز':'Setup is balanced and ready','كشف دور الميت':'Reveal dead roles','عدم التصويت':'Skip vote','مسموح':'Allowed','ممنوع':'Disabled','الصوت':'Sound','تأكيد الأدوار':'Confirm roles','كل لاعب يشاهد دوره سرًا ثم يضغط «فهمت دوري».':'Each player privately views their role, then confirms it.','بدء الليلة الأولى':'Start the first night','حالة اللاعبين':'Player status','الجميع يثبت اختياره سرًا.':'Everyone confirms their choice privately.','إعلان الصباح':'Announce morning','لم يمت أحد هذه الليلة':'Nobody died tonight','الأحياء':'Alive players','النتيجة لا تظهر حتى يكتمل الجميع.':'The result stays hidden until everyone finishes.','كشف النتيجة':'Reveal result','إعادة مباراة':'Rematch','مشاركة النتيجة':'Share result','الرئيسية':'Home','سجل المباراة':'Game timeline','ستظهر أحداث المباراة هنا.':'Game events will appear here.','جاهز':'Ready','انتظر بقية اللاعبين ثم يبدأ الليل.':'Wait for the other players, then night begins.','انتظر المضيف لإعادة المباراة.':'Wait for the host to start a rematch.','تم تسجيل صوتك ويمكنك تغييره حتى كشف النتيجة.':'Your vote is saved and can be changed until the result is revealed.','اختر لاعبًا للاستبعاد':'Choose a player to eliminate','لا أريد استبعاد أحد':'Do not eliminate anyone','تم نسخ رابط الغرفة ✅':'Room link copied ✅','تم نسخ النتيجة ✅':'Result copied ✅','المباراة متوقفة':'Game paused','يمكن متابعة المباراة من المرحلة نفسها.':'The game can resume from the same phase.','متابعة المباراة':'Resume game','المضيف سيكمل المباراة من المرحلة نفسها.':'The host will resume from the same phase.','طرد اللاعب':'Remove player','طرد هذا اللاعب من الغرفة؟':'Remove this player from the room?','تعذر طرد اللاعب':'Could not remove the player'});
Object.assign(exact,{'الترشيح':'Nomination','المحاكمة':'Trial','الحكم':'Verdict','🏅 ملفي وإنجازاتي':'🏅 My profile & achievements','🏆 الترتيب':'🏆 Leaderboard','🤖 التدريب بالبوتات':'🤖 Bot training','ملف اللاعب':'Player profile','العب أول مباراة حتى تبدأ إحصائياتك.':'Play your first match to start tracking stats.','مباراة':'Games','فوز':'Wins','نسبة الفوز':'Win rate','الإنجازات':'Achievements','أول مباراة':'First match','أول فوز':'First win','مخضرم':'Veteran','خمسة انتصارات':'Five wins','بطل القرية':'Village champion','سيد المافيا':'Mafia master','مفتوح':'Unlocked','مغلق':'Locked','لا توجد نتائج بعد.':'No results yet.','إنشاء غرفة تدريب':'Create training room','إكمال إلى 8 بالبوتات':'Fill to 8 with bots','كاملة':'Full','تصويت مباشر':'Direct vote','ترشيح متهم':'Nominate a suspect','كل لاعب يرشّح شخصًا للمحاكمة سرًا.':'Each player secretly nominates a suspect for trial.','اختيار المتهم':'Select the accused','المتهم':'The accused','وقت الدفاع. المتهم يتحدث والبقية يستمعون.':'Defense time. The accused speaks while everyone listens.','الانتقال إلى الحكم':'Move to verdict','إدانة أو براءة؟':'Guilty or innocent?','إعلان الحكم':'Reveal verdict','حالة المصوتين':'Voter status','أنت المتهم. دافع عن نفسك الآن.':'You are accused. Defend yourself now.','استمع إلى دفاع المتهم ثم قرر حكمك.':'Listen to the defense, then decide your verdict.','أنت المتهم ولا تصوّت على حكمك.':'You are accused and cannot vote on your own verdict.','مذنب':'Guilty','وصيتي':'My will','حفظ الوصية':'Save will','محادثة المافيا':'Mafia chat','محادثة السجن':'Jail chat','ابدأ المحادثة.':'Start the conversation.','تم كتمك بواسطة المضيف':'You were muted by the host','إرسال':'Send','إبلاغ المضيف':'Report to host','بلاغ عام':'General report','إرسال البلاغ':'Send report','تم إرسال البلاغ للمضيف':'Report sent to the host','سجل الإشراف':'Moderation log','لا توجد بلاغات.':'No reports.','إنهاء المباراة الحالية؟':'End the current game?'});
Object.assign(exact,{'👁️ متفرج / Spectate':'👁️ Spectate','📖 الأدوار والقواعد':'📖 Roles & rules','🔄 استبدال لاعب':'🔄 Replace player','🔑 استرجاع الحساب':'🔑 Recover account','🧒 أطفال':'🧒 Kids','وضع الأطفال':'Kids mode','مفعّل':'Enabled','ملغي':'Disabled','بدون اغتيال':'No Mafia kill','إدارة اللعبة':'Game management','اللاعبون':'Players','النسخ التلقائية':'Automatic backups','استعادة':'Restore','متفرج':'Spectators','نسخة':'Backups','العودة لدوري':'Back to my role','فتح تحكم المضيف':'Open host controls','دخول متفرج':'Join as spectator','مشاهدة اللعبة':'Watch game','استبدال لاعب':'Replace player','استلام مكان اللاعب':'Take player seat','استرجاع الحساب':'Recover account','الأدوار والقواعد':'Roles & rules'});
Object.assign(exact,{'من الليلة الأولى':'From the first night','بعد الليلة الأولى':'After the first night','اغتيال المافيا':'Mafia kill','الليلة الأولى بدون اغتيال. يبدأ اغتيال المافيا من الليلة الثانية.':'The first night has no Mafia kill. Mafia kills begin on the second night.','أول ليلة هادئة':'Quiet first night','يبدأ اغتيال المافيا من الليلة الثانية.':'Mafia kills begin on the second night.'});
Object.assign(exact,{'دخول المضيف':'Host login','أدخل الرمز السري لفتح الصفحة الرئيسية وإنشاء الألعاب.':'Enter the secret code to open the home page and create games.','الرمز السري':'Secret code','دخول':'Log in','تسجيل الخروج':'Log out','تم حفظ الإعدادات تلقائيًا ✓':'Settings saved automatically ✓','جاري الحفظ…':'Saving…','تعذر الحفظ — سيُعاد عند التغيير':'Could not save — will retry after a change','مغلق':'Disabled'});
Object.assign(exact,{'ليلة هادئة':'Quiet night'});
const rules=[
[/^يبدأ اغتيال المافيا من الليلة (\d+)\.$/g,'Mafia kills begin on night $1.'],[/^لا يوجد اغتيال مافيا هذه الليلة\. يبدأ من الليلة (\d+)\.$/g,'There is no Mafia kill tonight. It begins on night $1.'],[/^من الليلة (\d+)$/g,'From night $1'],[/^الموسم (.+)$/g,'Season $1'],[/^(\d+) فوز من (\d+) مباراة$/g,'$1 wins from $2 games'],[/^الترتيب العام$/g,'All-time leaderboard'],
[/^(\d+) متصل$/g,'$1 online'],[/^⏱️ المؤقت: (\d+) ثانية$/g,'⏱️ Timer: $1 seconds'],[/^🕵️ العرّاب: يظهر بريئًا$/g,'🕵️ Godfather: appears innocent'],[/^🕵️ العرّاب: ينكشف مافيا$/g,'🕵️ Godfather: revealed as Mafia'],[/^🎭 كشف دور الميت: نعم$/g,'🎭 Reveal dead role: yes'],[/^🎭 كشف دور الميت: لا$/g,'🎭 Reveal dead role: no'],[/^✋ عدم التصويت: مسموح$/g,'✋ Skip vote: allowed'],[/^✋ عدم التصويت: ممنوع$/g,'✋ Skip vote: disabled'],[/^⚠️ اخترت (\d+) دورًا ويوجد (\d+) لاعبين فقط$/g,'⚠️ You selected $1 roles for only $2 players'],
[/اخترت (\d+) كرتاً ويوجد (\d+) لاعبين فقط\. ألغِ بعض الكروت\.?/g,'You selected $1 roles but there are only $2 players. Disable some roles.'],
[/غرفة (\d+) \/ Room \1/g,'Room $1'],
[/كل محقق يفحص العدد المحدد من اللاعبين كل ليلة، وتظهر نتائجه سرًا\.؟/g,'Each Detective checks the selected number of players every night and sees the results privately.'],[/الأسئلة: (\d+) \/ (\d+)/g,'Questions: $1 / $2'],
[/كل أفراد المافيا يصوّتون للاغتيال، وصوت الزعيم يحسم الخلاف\.؟/g,'All Mafia members vote on the target; the Boss settles disagreements.'],[/المحامي يحمي أي لاعب من التصويت كل جولة حتى نهاية القيم\.؟/g,'The Lawyer protects any player from the vote each round until the game ends.'],[/اختر أي لاعب لحمايته من نتيجة التصويت في هذه الجولة\.؟/g,'Choose any player to protect from this round’s vote.'],
[/لا تكشف دورك أو تعرض شاشة جوالك\.?/g,'Do not reveal your role or show your screen.'],[/يوجد زعيم مافيا واحد، واختياره يحسم خلاف فريقه\.?/g,'There is one Mafia Boss; their choice settles team disagreements.'],[/المافيا تختار ضحية كل ليلة\.?/g,'The Mafia choose one target each night.'],[/الطبيب يحمي لاعبًا، ولا يكرر الحماية ليلتين\.?/g,'The Doctor protects one player and cannot repeat protection two nights in a row.'],[/المحقق يفحص لاعبًا وتظهر نتيجته سرًا\.?/g,'The Detective investigates one player and sees the result privately.'],[/بعد إعلان الصباح يبدأ التصويت السري مباشرة\.?/g,'Secret voting starts immediately after morning is announced.'],[/المستبعد لا يتكلم ولا يصوّت\.?/g,'An eliminated player cannot speak or vote.'],[/المواطنون يفوزون بالقضاء على المافيا\.?/g,'Citizens win by eliminating all Mafia.'],[/المافيا تفوز عند مساواة عدد بقية الأحياء\.?/g,'Mafia win when their number equals the other survivors.'],[/غرفة (\d+)/g,'Room $1'],[/عدد اللاعبين (\d+)/g,'Players: $1'],[/اللاعبون \/ Players \((\d+)\)/g,'Players ($1)'],[/الجولة (\d+)/g,'Round $1'],[/وصل (\d+) من (\d+)/g,'Received $1 of $2 votes'],[/نتيجة الفحص: /g,'Investigation result: '],[/انتظر المضيف لبدء التصويت\.?/g,'Wait for the host to start voting.'],[/🗳️ التصويت التالي/g,'🗳️ Voting next'],[/بانتظار أدوار الليل… \/ Waiting for night roles…/g,'Waiting for night roles…'],[/اختر الضحية\. قرارك يحسم اختلاف الفريق\. فريقك: /g,'Choose the target. Your decision settles a disagreement. Your team: '],[/اختر ضحية مع الزعيم\. فريقك: /g,'Choose a target with the Boss. Your team: '],[/دورك: /g,'Your role: '],[/خرج /g,'Eliminated: '],[/أنت \/ You/g,'You']
];
const originals=new WeakMap();
Object.assign(exact,{
 'تم تسجيل أسئلتك. النتائج بعد إعلان الصباح ✅':'Questions saved. Results arrive after morning is announced ✅',
 'الجميع يثبت اختياره سرًا. بعد المهلة يمكن إعلان الصباح دون اختيارات المتأخرين.':'Everyone chooses privately. After the deadline, morning can begin without missing actions.',
 'كل لاعب يرشّح شخصًا سرًا. بعد المهلة يُحسب غير المصوّت ممتنعًا.':'Nominate a player privately. Missing votes abstain after the deadline.',
 'إدانة أو براءة؟ بعد المهلة يُحسب غير المصوّت ممتنعًا.':'Guilty or innocent? Missing votes abstain after the deadline.',
 'بعد انتهاء المهلة يستطيع المضيف كشف النتيجة؛ غير المصوّت يُحسب ممتنعًا.':'After the deadline the host can reveal the result; missing votes abstain.'
});
function singleLanguage(s,lang) {
  const parts=s.split(/\s+[\/·]\s+/);
  if(parts.length>1 && parts.some(p=>/[\u0600-\u06ff]/.test(p)) && parts.some(p=>/[A-Za-z]/.test(p))) {
    const matching=parts.filter(p=>lang==='ar'?/[\u0600-\u06ff]/.test(p):/[A-Za-z]/.test(p));
    if(matching.length) return matching.join(' / ');
  }
  return s;
}
const translate=s=>{const trimmed=s.trim();if(exact[trimmed])return s.replace(trimmed,exact[trimmed]);let v=s;for(const [a,b] of rules)v=v.replace(a,b);return singleLanguage(v,'en')};
function localize(s,lang){return lang==='en'?translate(s):singleLanguage(s,'ar')}
function walk(root,lang){
 const excluded='.utility-bar,[data-no-translate],script,style';
 if((root.nodeType===3?root.parentElement:root)?.closest(excluded)){window.mafiaIcons?.decorateStatic(root);return;}
 const nodes=[];
 if(root.nodeType===3)nodes.push(root);
 else {
  // Reject whole localized subtrees instead of revisiting every card's text.
  const w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
   acceptNode:n=>{if(n.nodeType!==1)return NodeFilter.FILTER_ACCEPT;if(n.matches(excluded)){window.mafiaIcons?.decorateStatic(n);return NodeFilter.FILTER_REJECT;}return NodeFilter.FILTER_SKIP;}
  });
  while(w.nextNode())nodes.push(w.currentNode);
 }
 for(const n of nodes){
  if(n.parentElement?.closest('.utility-bar,[data-no-translate],script,style'))continue;
  let record=originals.get(n);
  if(!record || n.nodeValue!==record.rendered)record={source:n.nodeValue};
  const value=localize(record.source,lang);record.rendered=value;originals.set(n,record);
  if(n.nodeValue!==value)n.nodeValue=value;
  window.mafiaIcons?.decorate(n,value,record.source);
 }
 for(const el of root.querySelectorAll?.('[placeholder],[aria-label]')||[]){
  if(el.closest('[data-no-translate]'))continue;
  for(const attr of ['placeholder','aria-label'])if(el.hasAttribute(attr)){
   const key=attr==='placeholder'?'originalPlaceholder':'originalAria';
   if(!el.dataset[key])el.dataset[key]=el.getAttribute(attr);
   el.setAttribute(attr,localize(el.dataset[key],lang));
  }
 }
}
function updateControls(){const lang=localStorage.getItem('mafia-lang')||'ar',theme=localStorage.getItem('mafia-theme')||'dark';if(document.documentElement.lang!==lang)document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';document.body.classList.toggle('light',theme==='light');const l=document.querySelector('.lang-toggle'),t=document.querySelector('.theme-toggle'),f=document.querySelector('.fullscreen-toggle');if(l){l.textContent=lang==='ar'?'EN':'AR';l.setAttribute('aria-label',lang==='ar'?'التبديل إلى الإنجليزية':'Switch to Arabic')}if(t){t.innerHTML=window.mafiaIcons.svg(theme==='dark'?'sun':'moon');t.setAttribute('aria-label',theme==='dark'?(lang==='ar'?'الوضع النهاري':'Light mode'):(lang==='ar'?'الوضع الليلي':'Dark mode'))}if(f){f.innerHTML=window.mafiaIcons.svg('expand');refreshDisplayControls()}walk(document.body,lang);window.mafiaIcons?.refresh(lang,localize);window.refreshRoleDetails?.();window.refreshDemo?.()}
function setLang(lang){localStorage.setItem('mafia-lang',lang);if(typeof game!=='undefined'&&game){if(typeof spectatorMode!=='undefined'&&spectatorMode)renderSpectator();else if(hostToken||delegatedHostMode)renderHost();else if(game.me)renderPlayer();}updateControls()}
function toggleLang(){setLang((localStorage.getItem('mafia-lang')||'ar')==='ar'?'en':'ar')}
function toggleTheme(){
 const menu=document.querySelector('.utility-menu[open]');
 if(menu){menu.open=false;menu.querySelector('summary')?.focus({preventScroll:true})}
 localStorage.setItem('mafia-theme',(localStorage.getItem('mafia-theme')||'dark')==='dark'?'light':'dark');updateControls()}
// Keep browser zoom available by default. Guard touch gestures only when requested.
const zoomLockKey='mafia-zoom-lock';
function refreshDisplayControls(){
 const english=document.documentElement.lang==='en',full=!!document.fullscreenElement;
 const bar=document.querySelector('.utility-bar');
 const expand=bar.querySelector('.fullscreen-toggle'),lock=bar.querySelector('.zoom-lock-toggle');
 expand.setAttribute('aria-label',full?(english?'Exit full screen':'إنهاء ملء الشاشة'):(english?'Full screen':'ملء الشاشة'));
 expand.setAttribute('aria-pressed',String(full));
 const locked=document.documentElement.classList.contains('zoom-locked');
 lock.setAttribute('aria-label',english?'Prevent touch zoom':'منع التكبير باللمس');
 lock.setAttribute('aria-pressed',String(locked));
 lock.innerHTML=window.mafiaIcons.svg(locked?'lock':'search')||'±';
}
function setupDisplayControls(bar){
 const root=document.documentElement;
 root.classList.toggle('zoom-locked',localStorage.getItem(zoomLockKey)==='1');
 bar.querySelector('.zoom-lock-toggle').onclick=()=>{
  const locked=root.classList.toggle('zoom-locked');
  localStorage.setItem(zoomLockKey,locked?'1':'0');
  refreshDisplayControls();
 };
 document.addEventListener('fullscreenchange',refreshDisplayControls);
 document.addEventListener('gesturestart',event=>{
  if(root.classList.contains('zoom-locked')&&event.cancelable)event.preventDefault();
 },{passive:false});
}
async function toggleFullscreen(){
 try{
  if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();
  document.querySelector('.utility-menu').open=false;
 }catch{
  const button=document.querySelector('.fullscreen-toggle');
  button.setAttribute('aria-label',document.documentElement.lang==='en'?'Full screen unavailable':'ملء الشاشة غير متاح');
 }
}
function addCompactControlStyles(){const style=document.createElement('style');style.textContent='.utility-bar{gap:8px;flex-wrap:nowrap}.utility-bar button{min-height:46px;padding:8px 12px;font-size:16px!important}.utility-bar .lang-toggle{min-width:82px}.utility-bar .theme-toggle,.utility-bar .fullscreen-toggle{width:48px;padding:8px;font-size:22px!important}.utility-bar .theme-toggle{margin-left:auto}@media(max-width:520px){.utility-bar{gap:6px}.utility-bar button{min-height:44px;padding:8px 10px;font-size:14px!important}.utility-bar .lang-toggle{min-width:76px}.utility-bar .theme-toggle,.utility-bar .fullscreen-toggle{width:44px;font-size:20px!important}.utility-bar .theme-toggle{margin-left:auto}}@media(max-width:760px){body>.utility-bar{position:absolute;top:0;left:0;right:auto;z-index:40;width:auto!important;max-width:none;margin:0;padding:14px 0 0 16px;gap:2px;direction:ltr}.header{direction:ltr;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:4px;margin:0 0 12px;padding:0 0 8px clamp(108px,41vw,162px);min-width:0}.header>.utility-bar button,body>.utility-bar button{min-width:0!important;width:clamp(27px,6vw,38px);height:clamp(29px,7vw,40px)!important;min-height:0!important;padding:3px!important;font-size:12px!important}.header>.utility-bar .lang-toggle,body>.utility-bar .lang-toggle{width:clamp(31px,7vw,44px);min-width:0!important}.header>.utility-bar :is(.theme-toggle,.fullscreen-toggle),body>.utility-bar :is(.theme-toggle,.fullscreen-toggle){width:clamp(27px,6.5vw,40px);min-width:0!important;height:clamp(29px,7vw,40px)!important;min-height:0!important;padding:3px!important;font-size:15px!important}.header>.utility-bar .theme-toggle,body>.utility-bar .theme-toggle{margin:0}.header>.room-tag{order:1;flex:0 1 auto;min-width:0;max-width:clamp(62px,13vw,90px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 6px;font-size:clamp(10px,2vw,13px);line-height:1.2}.header>.brand{order:2;flex:0 0 auto;margin-inline-start:auto;gap:3px;direction:rtl}.header>.brand img{width:clamp(29px,7.5vw,46px);height:clamp(29px,7.5vw,46px)}.header>.brand .logo{font-size:clamp(22px,5vw,32px);line-height:1}.header>.brand .logo small{font-size:clamp(5px,1vw,8px);letter-spacing:1px;margin-top:2px}}@media(max-width:360px){body>.utility-bar{padding-left:16px;gap:1px}.header{padding-left:105px}.header>.utility-bar .lang-toggle,body>.utility-bar .lang-toggle{width:28px}.header>.utility-bar :is(.theme-toggle,.fullscreen-toggle),body>.utility-bar :is(.theme-toggle,.fullscreen-toggle){width:25px}.header>.room-tag{max-width:54px;padding-inline:4px;font-size:9px}.header>.brand{gap:2px}.header>.brand img{width:24px;height:24px}.header>.brand .logo{font-size:18px}}';document.head.append(style)}
document.addEventListener('DOMContentLoaded',()=>{localStorage.removeItem('mafia-turn-state');localStorage.removeItem('mafia-day-end');addCompactControlStyles();const bar=document.createElement('div');bar.className='utility-bar';bar.setAttribute('data-no-translate','');bar.innerHTML='<details class="utility-menu"><summary aria-label="أدوات العرض">⋮</summary><div class="utility-options"><button class="lang-toggle" type="button">EN</button><button class="theme-toggle" type="button"></button><button class="fullscreen-toggle" type="button">⛶</button><button class="zoom-lock-toggle" type="button"></button></div></details>';document.body.prepend(bar);bar.querySelector('.lang-toggle').onclick=toggleLang;bar.querySelector('.theme-toggle').onclick=toggleTheme;bar.querySelector('.fullscreen-toggle').onclick=toggleFullscreen;setupDisplayControls(bar);updateControls();new MutationObserver(ms=>{const lang=localStorage.getItem('mafia-lang')||'ar';for(const m of ms){if(m.type==='characterData')walk(m.target,lang);else for(const n of m.addedNodes)if(n.nodeType===1||n.nodeType===3)walk(n,lang)}}).observe(document.body,{childList:true,subtree:true,characterData:true})});
function fitCompactHeaderControls(){const style=document.createElement('style');style.textContent='@media(min-width:1001px){body>.utility-bar .utility-menu{display:contents}body>.utility-bar .utility-menu>summary{display:none}body>.utility-bar .utility-options{display:flex;align-items:center;gap:8px}}@media(max-width:1000px){body>.utility-bar{position:absolute;top:0;left:0;right:auto;z-index:40;width:auto!important;max-width:none;margin:0;padding:14px 0 0 16px;direction:ltr}.utility-menu{position:relative;display:block}.utility-menu>summary{display:grid;place-items:center;width:38px;height:38px;list-style:none;cursor:pointer;border:1px solid #80663f;border-radius:10px;background:#171b17;color:#e5c27d;font:bold 24px Tahoma,Arial,sans-serif;line-height:1}.utility-menu>summary::-webkit-details-marker{display:none}.utility-menu>summary::marker{content:""}.utility-options{display:none;position:absolute;top:calc(100% + 6px);left:0;z-index:60;align-items:center;gap:5px;padding:6px;border:1px solid #80663f;border-radius:12px;background:#111513;box-shadow:0 12px 32px #0009}.utility-menu[open] .utility-options{display:flex;flex-wrap:wrap;width:190px}.utility-options button{width:34px!important;height:34px!important;min-width:34px!important;min-height:34px!important;padding:3px!important;font-size:13px!important}.utility-options .lang-toggle{width:36px!important;min-width:36px!important}.utility-options :is(.theme-toggle,.fullscreen-toggle){width:32px!important;min-width:32px!important;font-size:17px!important}.utility-options .theme-toggle{margin:0!important}.utility-options .room-action{flex:1 0 100%;width:100%!important;height:auto!important;min-height:36px!important;font-size:12px!important;text-align:start}.header{position:relative;direction:ltr;flex-wrap:nowrap;align-items:center;justify-content:flex-end;gap:4px;margin:0 0 12px;padding:0 0 8px!important;min-width:0;min-height:46px}.header>.room-tag{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);order:initial;flex:none;min-width:0;max-width:min(42vw,170px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 8px;font-size:clamp(10px,2vw,14px);line-height:1.2}.header>.brand{position:absolute;top:50%;right:0;transform:translateY(-50%);order:initial;flex:0 0 auto;margin:0;gap:4px;direction:rtl}.header>.brand img{width:clamp(32px,8vw,52px);height:clamp(32px,8vw,52px)}.header>.brand .logo{font-size:clamp(24px,6vw,38px);line-height:1}.header>.brand .logo small{font-size:clamp(6px,1.3vw,9px);letter-spacing:1px;margin-top:2px}}@media(max-width:360px){.utility-menu>summary{width:34px;height:34px}.utility-options{gap:3px;padding:5px}.utility-options button{width:31px!important;height:31px!important;min-width:31px!important;min-height:31px!important}.utility-options .lang-toggle{width:33px!important;min-width:33px!important}.utility-options :is(.theme-toggle,.fullscreen-toggle){width:29px!important;min-width:29px!important}.header>.brand img{width:30px;height:30px}.header>.brand .logo{font-size:23px}}';document.head.append(style)}
function syncRoomUtilityActions(){
 const options=document.querySelector('.utility-options');if(!options)return;
 const active=typeof game!=='undefined'&&Boolean(game?.code);
 const spectator=typeof spectatorMode!=='undefined'&&spectatorMode;
 const boss=active&&game?.phase!=='day'&&!spectator&&game?.me?.alive&&game?.me?.role==='mafia_boss'&&game.me.acknowledged===true&&!game?.me?.leaderElection&&(game.me.mafiaTeam||[]).some(player=>player.id!==game.me.id&&player.alive!==false);
 const english=(localStorage.getItem('mafia-lang')||'ar')==='en';
 const summary=document.querySelector('.utility-menu>summary');if(summary)summary.setAttribute('aria-label',english?'Options':'الخيارات');
 let leave=options.querySelector('.leave-room-option');
 if(active&&!spectator&&!leave){leave=document.createElement('button');leave.type='button';leave.className='room-action leave-room-option';leave.onclick=()=>{document.querySelector('.utility-menu')?.removeAttribute('open');leaveRoom()};options.append(leave)}
 else if((!active||spectator)&&leave){leave.remove();leave=null;}
 const leaveLabel=english?'Leave room':'مغادرة الغرفة';
 if(leave&&leave.dataset.label!==leaveLabel){leave.dataset.label=leaveLabel;leave.innerHTML=window.mafiaIcons?.svg('leave')||'↪';leave.setAttribute('aria-label',leaveLabel)}
 let handoff=options.querySelector('.resign-mafia-leader-option');
 if(boss&&!handoff){handoff=document.createElement('button');handoff.type='button';handoff.className='room-action resign-mafia-leader-option';handoff.onclick=()=>{document.querySelector('.utility-menu')?.removeAttribute('open');resignMafiaLeader()};options.append(handoff)}
 else if(!boss&&handoff){handoff.remove();handoff=null;}
 const handoffLabel=english?'Choose mafia successor':'تسليم قيادة المافيا للاعب';
 // The icon decorator replaces the crown text with SVG. Comparing textContent
 // would rewrite it on every mutation and freeze the Mafia boss tab.
 if(handoff&&handoff.dataset.label!==handoffLabel){handoff.dataset.label=handoffLabel;handoff.innerHTML=window.mafiaIcons?.svg('crown')||'👑';handoff.setAttribute('aria-label',handoffLabel)}
 const sources=[...document.querySelectorAll('.phase-bar button:not(.lobby-exit,.table-toggle)')];
 const keys=new Set();
 const device=options.querySelector('#deviceMenu');
 if(device){
   const label=english?'Game tools':'أدوات اللعبة';
   if(device.getAttribute('aria-label')!==label){
     device.setAttribute('aria-label',label);
     device.innerHTML=window.mafiaIcons.svg('phone');
   }
 }
 if(active&&(typeof hostToken!=='undefined'&&hostToken||game.me?.isHost)&&game.phase!=='lobby')sources.push({getAttribute:key=>key==='onclick'?'returnToLobby()':key==='aria-label'?(english?'Return everyone to lobby':'إرجاع الجميع للوبي'):null,textContent:'',disabled:false,click:()=>returnToLobby()});
 for(const source of sources){
  const key=source.getAttribute('onclick');if(!key||keys.has(key))continue;keys.add(key);
  let button=[...options.querySelectorAll('[data-phase-action]')].find(item=>item.dataset.phaseAction===key);
  if(!button){button=document.createElement('button');button.type='button';button.dataset.phaseAction=key;options.append(button);}
  const label=key.includes('toggleDelegatedHost')?(english?'Back to my role':'العودة لدوري')
    :key.includes('backFromLobby')?(english?'Home':'الرئيسية')
    :source.getAttribute('aria-label')||source.textContent.trim();
  const symbol=key.includes('Lobby')?'home':key.includes('restartGame')?'refresh':key.includes('togglePause')?(game.phase==='paused'?'play':'pause'):key.includes('showAdminQR')?'lock':key.includes('showMatchTools')?'shield':'user';
  if(button.dataset.label!==label){button.dataset.label=label;button.innerHTML=window.mafiaIcons.svg(symbol);button.setAttribute('aria-label',label);}
  button.disabled=source.disabled;
  button.onclick=()=>{document.querySelector('.utility-menu')?.removeAttribute('open');source.click();};
 }
 for(const button of options.querySelectorAll('[data-phase-action]'))if(!keys.has(button.dataset.phaseAction))button.remove();
 // Keep tab order identical to the visible order. Avoid DOM writes on each observer pass.
 const restart=options.querySelector('[data-phase-action="restartGame()"]');
 const lobby=options.querySelector('[data-phase-action="returnToLobby()"]');
 const tail=[restart,lobby,leave].filter(Boolean);
 if(options.children && tail.some((item,i)=>options.children[options.children.length-tail.length+i]!==item))options.append(...tail);
}
document.addEventListener('DOMContentLoaded',()=>{syncRoomUtilityActions();new MutationObserver(syncRoomUtilityActions).observe(document.body,{childList:true,subtree:true})});
document.addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent='.phase-bar .lobby-exit{display:none!important}';document.head.append(style)},{once:true});
document.addEventListener('DOMContentLoaded',()=>{
 const menu=document.querySelector('.utility-menu');
 if(!menu)return;
 const summary=menu.querySelector('summary'),options=menu.querySelector('.utility-options');
 menu.open=false;
 let dismissing=false;
 const close=()=>{
  menu.open=false;
  if(menu.contains(document.activeElement))summary.focus({preventScroll:true});
 };
 // Touch hit testing may snap a tap just outside the panel to a nearby button.
 const inside=event=>menu.contains(event.target)&&[summary,options].some(node=>{
  const r=node.getBoundingClientRect();
  return event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom;
 });
 document.addEventListener('pointerdown',event=>{
  dismissing=false;
  if(!menu.open||inside(event))return;
  dismissing=true;
  event.preventDefault();
  event.stopPropagation();
  close();
 },true);
 document.addEventListener('pointercancel',()=>{dismissing=false},true);
 // Consume the dismissal click, so it cannot select a target or leave the room.
 document.addEventListener('click',event=>{
  const swallow=dismissing&&event.detail>0;
  dismissing=false;
  if(!swallow&&(!menu.open||menu.contains(event.target)))return;
  event.preventDefault();
  event.stopPropagation();
  close();
 },true);
 document.addEventListener('focusin',event=>{
  if(menu.open&&!menu.contains(event.target))menu.open=false;
 },true);
 document.addEventListener('keydown',event=>{
  dismissing=false;
  if(!menu.open||event.defaultPrevented||!['Escape','ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();
  event.stopPropagation();
  menu.open=false;
  summary.focus({preventScroll:true});
 },true);
},{once:true});
document.addEventListener('DOMContentLoaded',fitCompactHeaderControls,{once:true});
})();
