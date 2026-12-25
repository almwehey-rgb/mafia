const reviewCardViews = new Map();
const mafiaTeamViews = new Map();
const kidsCardRoles = new Set(['mafia_boss','mafia','detective','doctor','citizen']);
function roleCardAsset(role,thumbnail=false,kids=false){const assetRole=role;return `/assets/${kids&&kidsCardRoles.has(role)?'role-cards-kids':'role-cards-v3'}/${assetRole}${thumbnail?'-thumb':''}.webp`;}
function selectRoleView(card,open){
 card=card.closest('.role-reader');
 card.dataset.view=open?'details':'image';
 card.setAttribute('aria-pressed',String(open));
 card.querySelector('.role-image-view').setAttribute('aria-hidden',String(open));
 card.querySelector('.role-details-view').setAttribute('aria-hidden',String(!open));
 if(card.classList.contains('personal-role-card'))personalCardState.open=open;
 if(card.dataset.reviewRole)reviewCardViews.set(card.dataset.reviewRole,open);
}
function showRoleGuide(role,personal){
 if(!Object.hasOwn(roleNames,role)||personal&&game?.me?.role!==role)return;
 const title=escapeHtml(roleLabel(role).split(' / ')[0]);
 const body='<div class="role-guide">'+detailedRoleProperties(role,personal)+'</div>';
 if(personal)seatSheet(title,body);else openSheet(title,body);
}
function cardsUseKidsMode(){
 return game?.phase==='lobby' ? enabledRoles.kids_mode===true : game?.enabledRoles?.kids_mode===true;
}
function roleArtReady(img){
 const reader=img.closest('.role-reader');
 if(!reader||!img.isConnected)return;
 reader.style.setProperty('--role-art','url("'+img.currentSrc+'")');
 reader.classList.add('art-ready');
 // Keep the thumbnail in place until the larger copy has decoded.
 const scale=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
 if(img.dataset.full&&scale>1.2&&!navigator.connection?.saveData){
   const large=new Image();
   large.fetchPriority='low';
   large.src=img.dataset.full;
   large.decode().then(()=>{
     if(img.isConnected&&img.dataset.full===large.getAttribute('src')){
       delete img.dataset.full;
       img.src=large.src;
     }
   }).catch(()=>{});
 }
}
function retryRoleArt(img){
 if(!img.dataset.full)return;
 const fallback=img.dataset.full;
 delete img.dataset.full;
 img.src=fallback;
}
// The Duelist is a private extra card. It never enters the main role list or count.
function duelistCardButton(personal=true){
 const t=discussionText;
 const label=personal&&game.me.duelUsed?t('المبارز · استُخدمت','Duelist · Used'):t('المبارز · قدرة إضافية','Duelist · Bonus');
 return `<button type="button" class="duelist-bonus" aria-haspopup="dialog" onclick="showDuelistCard(${personal})" data-no-translate>
   <img src="${roleCardAsset('duelist',true)}" alt="" width="24" height="36">
   <span>${label}</span><span aria-hidden="true">${t('‹','›')}</span>
 </button>`;
}
function showDuelistCard(personal){
 if(personal){
   if(!game?.me?.alive||!game.me.duelist||(!roleAcknowledged()&&disclosedCard!==cardAssignment()))return;
 }else if(cardsUseKidsMode())return;
 const t=discussionText;
 const status=personal?(game.me.duelUsed?t('استُخدمت قدرتك','Bonus used'):t('لك مبارزة واحدة','One duel available')):t('من ٣ لاعبين فأكثر','3 or more players');
 const ability=personal?t('بطاقتك الأساسية وفريقك ما يتغيرون بالمبارزة. القدرة تظل معاك حتى لو تبدّل دورك.','The duel leaves your role and team unchanged. You keep the bonus even if your role changes.'):t('تُسحب للاعب بشري واحد عشوائيًا من الشعب أو المافيا فوق دوره الأساسي.','One randomly chosen Village or Mafia player gets this bonus alongside their main card. Bots and independents cannot receive it.');
 const use=personal?t('من الجولة الثانية، عندك ١٠ ثواني عقب نتائج الليل. افتح «معلوماتي الخاصة»، اختر خصمك وأكّد. تبدأ المبارزة فورًا قبل النقاش، ويشوفون الاسمين بدون ما يعرفون منو طلبها.','From round 2, you have 10 seconds after the night results. Open “My private info”, pick an opponent and confirm. The duel starts immediately before discussion. Both names appear without identifying the challenger.'):t('مرة بالقيم، من الجولة الثانية، يقدر المبارز يختار خصمه خلال ١٠ ثواني عقب نتائج الليل. تبدأ المبارزة فورًا قبل النقاش، ويشوف الكل الاسمين بدون ما يعرفون منو طلبها.','Once per match from round 2, the holder has 10 seconds after the night results to challenge someone. The duel starts immediately before discussion. Everyone sees both names, with the challenger kept secret.');
 const ballot=t('لكل طرف ٣٠ ثانية، والباقي يصوّتون لاستبعاد أحدهم. إذا تعادلوا أو أنقذ المحامي أحدهم، يبقون الاثنين ونرجع للنقاش والتصويت العادي بنفس الجولة.','Each gets 30 seconds to speak. The others vote one out. If the vote ties or the lawyer saves a duelist, both stay and regular discussion and voting resume in the same round.');
 const body=`<div class="duelist-details" data-no-translate>
   <img src="${roleCardAsset('duelist')}" alt="${t('بطاقة المبارز','Duelist card')}" width="512" height="768" onerror="this.onerror=null;this.src='${roleCardAsset('duelist',true)}'">
   <div><strong>${status}</strong><p>${ability}</p>${personal&&game.me.duelUsed?'':'<p>'+use+'</p>'}<p>${ballot}</p></div>
 </div>`;
 (personal?seatSheet:openSheet)(t('المبارز · قدرة إضافية','Duelist · Bonus ability'),body);
}
function interactiveRoleCard(role, {personal=false, compact=false, image='', open=false, review=false, count=0}={}) {
 if(review)open=reviewCardViews.get(role)===true;
 const label=escapeHtml(roleLabel(role));
 const kids=(personal?game?.enabledRoles?.kids_mode===true:cardsUseKidsMode())&&kidsCardRoles.has(role);
 const art=roleCardAsset(role,false,kids);
 image = kids?art:(!image||image.includes('/role-cards-kids/')?art:image);
 // Kids artwork is already under 81 KB. Avoid a second download.
 const preview=!kids&&image===art?roleCardAsset(role,true):image;
 const reveal=personal&&!compact;
 const title=kids?({mafia_boss:'قائد الفريق الغامض',mafia:'الفريق الغامض',doctor:'الطبيب',detective:'المحقق',citizen:'المواطن'}[role]):role==='mafia_boss'?'زعيم المافيا':roleLabel(role).split(' / ')[0];
 const teammates=personal&&mafiaRoleClient(role)?(game.me.mafiaTeam||[]).filter(p=>p.id!==game.me.id):[];
 const teamKey=escapeHtml(`mafia-team-${game?.code}-${game?.matchId}-${game?.me?.id}`);
 const team=personal&&game?.phase!=='reveal'&&game?.phase!=='day'&&mafiaRoleClient(role)&&Array.isArray(game.me.mafiaTeam)?`<details class="role-allies" data-disclosure-key="${teamKey}" ${mafiaTeamViews.get(teamKey)!==false?'open':''} ontoggle="mafiaTeamViews.set(this.dataset.disclosureKey,this.open)"><summary>زملاؤك في المافيا <small>خاص بفريقك · إظهار / إخفاء</small></summary><div>${teammates.map(p=>`<span>${escapeHtml(p.name)}</span>`).join('')||'<p>أنت عضو المافيا الوحيد</p>'}</div></details>`:'';
 const teamName=role==='serial_killer'||role==='jester'?'الفريق المستقل':detailedRoleRules[role]?.[0]||'';
 const teamCapsule=personal?`<span class="personal-team-capsule">${escapeHtml(teamName)}</span>`:'';
 const identity=`<header class="role-identity"><h2>${escapeHtml(title)}</h2><span>${escapeHtml(detailedRoleRules[role]?.[0]||'')}</span>${review?`<span class="review-role-count" data-no-translate aria-label="${discussionText('عدد اللاعبين','Player count')}">× ${count}</span>`:''}</header>`;
 const {timing,action,win}=roleBrief(role,personal);
 const brief=`<div class="personal-card-properties role-brief"><div class="brief-portrait" style="background-image:url('${roleCardAsset(role,!kids,kids)}')"></div><div class="brief-identity"><strong>${escapeHtml(title.replace(/^[^\p{L}]+/u,''))}</strong><span>${escapeHtml(kids&&mafiaRoleClient(role)?'الفريق الغامض':teamName)}</span></div><div class="brief-action"><b>${escapeHtml(timing)}</b><span>${escapeHtml(action)}</span></div><div class="brief-win"><b>الفوز</b><span>${escapeHtml(win)}</span></div></div>`;
 const details=`<button type="button" class="brief-guide" aria-haspopup="dialog" onclick="showRoleGuide('${role}',${personal})">التفاصيل</button>`;
 const guide=personal&&game.me?.duelist?`<div class="duelist-actions">${duelistCardButton()}${details}</div>`:details;
 const article=`<article class="role-reader turning-role ${kids?'kids-role-card':''} ${personal?'personal-role-card':''} ${compact?'compact':''}" ${review?`data-review-role="${role}"`:''} data-view="${open?'details':'image'}" style="--role-art:none" role="button" tabindex="0" aria-label="${label}، اضغط لقلب الكرت" aria-pressed="${open}" onclick="selectRoleView(this,this.dataset.view!=='details')" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();selectRoleView(this,this.dataset.view!=='details')}"><div class="role-turn-inner"><div class="role-image-view" aria-hidden="${open}"><img src="${preview}" ${preview===image?'':`data-full="${image}"`} alt="${label}" width="512" height="768" loading="${reveal?'eager':'lazy'}" fetchpriority="${reveal?'high':'auto'}" decoding="async" onload="roleArtReady(this)" onerror="retryRoleArt(this)"><span class="role-art-label" aria-hidden="true">${escapeHtml(title)}</span>${teamCapsule}${personal?'':'<span class="role-turn-hint">اضغط الكرت لقراءة الدور ↻</span>'}</div><div class="role-details-view" aria-hidden="${!open}">${brief}</div></div></article>${guide}`;
 return `<section class="role-presentation ${review?'review-role-presentation':''}">${personal?article+team:identity+team+article}</section>`;
}
let homeGalleryObserver;
function mountHomeCharacters() {
 homeGalleryObserver?.disconnect();
 const gallery=document.querySelector('.home-role-gallery');
 if(!gallery || gallery.childElementCount)return;
 const populate=()=>{if(gallery.isConnected&&!gallery.childElementCount)gallery.innerHTML=Object.keys(roleNames).map(role=>interactiveRoleCard(role)).join('');};
 if(!('IntersectionObserver' in window)){populate();return;}
 homeGalleryObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){homeGalleryObserver.disconnect();populate();}},{rootMargin:'0px'});
 homeGalleryObserver.observe(gallery);
}
let homeCardIndex=0, homeCardPointer=null, homeCardWheelAt=0;
const homeCardRoles=['mafia_boss','detective','mafia','duelist','citizen','framed_citizen','jailer','lawyer','vigilante','revealer','witch','cupid','escort','serial_killer','jester','doctor'];
function homeCardOffset(index,position){
 const count=homeCardRoles.length;
 return ((index-position+count*1.5)%count+count)%count-count/2;
}
function homeCharacters() {
 return `<section class="home-carousel" aria-label="شخصيات اللعبة — اسحب للتنقل أو استخدم الأسهم" tabindex="0" onkeydown="if(event.key==='ArrowLeft'){event.preventDefault();moveHomeCard(1)}if(event.key==='ArrowRight'){event.preventDefault();moveHomeCard(-1)}"><div class="home-carousel-stage" onpointerdown="startHomeCardDrag(event)" onpointermove="dragHomeCard(event)" onpointerup="endHomeCardDrag(event)" onpointercancel="endHomeCardDrag(event,true)" onlostpointercapture="if(homeCardPointer)endHomeCardDrag(event,true)" onwheel="wheelHomeCard(event)">${homeCardRoles.map((role,i)=>`<figure class="carousel-card" style="${homeCardStyle(i,homeCardIndex)}" aria-hidden="${i!==homeCardIndex}"><img ${Math.abs(homeCardOffset(i,homeCardIndex))<2?'src':'data-src'}="${roleCardAsset(role,true)}" alt="${escapeHtml(roleLabel(role))}" width="512" height="768" draggable="false"></figure>`).join('')}</div><span class="home-carousel-announcement" aria-live="polite">${escapeHtml(roleLabel(homeCardRoles[homeCardIndex]))}</span></section>`;
}
function homeCardStyle(index,position){
 const offset=homeCardOffset(index,position), distance=Math.abs(offset);
 return `transform:translateX(${ -50+offset*73 }%) translateY(${Math.min(distance,2)*8}%) rotate(${offset*10}deg) scale(${Math.max(.7,1-distance*.12)});opacity:${Math.max(0,Math.min(1,2-distance))};z-index:${Math.round(100-distance*10)}`;
}
function paintHomeCards(position){
 document.querySelectorAll('.home-carousel .carousel-card').forEach((card,i)=>{
   const img=card.querySelector('img[data-src]');
   if(img&&Math.abs(homeCardOffset(i,position))<2){img.src=img.dataset.src;delete img.dataset.src;}
   card.style.cssText=homeCardStyle(i,position);card.setAttribute('aria-hidden',String(i!==homeCardIndex));});
}
function moveHomeCard(step) {
 homeCardIndex=((homeCardIndex+step)%homeCardRoles.length+homeCardRoles.length)%homeCardRoles.length;
 paintHomeCards(homeCardIndex);
 const announcement=document.querySelector('.home-carousel-announcement');if(announcement)announcement.textContent=roleLabel(homeCardRoles[homeCardIndex]);
}
function startHomeCardDrag(event){
 if(!event.isPrimary||event.button!==0)return;
 homeCardPointer={id:event.pointerId,x:event.clientX,y:event.clientY,delta:0,stage:event.currentTarget,active:false};
 event.currentTarget.setPointerCapture(event.pointerId);
}
function dragHomeCard(event){
 const drag=homeCardPointer;if(!drag||drag.id!==event.pointerId)return;
 const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
 if(!drag.active&&Math.abs(dx)<Math.max(6,Math.abs(dy)))return;
 drag.active=true;drag.stage.classList.add('is-dragging');
 drag.delta=-dx/Math.max(65,drag.stage.clientWidth*.25);
 paintHomeCards(homeCardIndex+drag.delta);
}
function endHomeCardDrag(event,cancel=false){
 const drag=homeCardPointer;if(!drag||drag.id!==event.pointerId)return;
 homeCardPointer=null;drag.stage.classList.remove('is-dragging');
 if(drag.stage.hasPointerCapture(event.pointerId))drag.stage.releasePointerCapture(event.pointerId);
 moveHomeCard(cancel?0:Math.round(drag.delta));
}
function wheelHomeCard(event){
 if(event.ctrlKey||homeCardPointer)return;
 const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
 if(Math.abs(delta)<3)return;
 event.preventDefault();
 if(Date.now()-homeCardWheelAt<350)return;
 homeCardWheelAt=Date.now();moveHomeCard(delta>0?1:-1);
}
function previewHomeRole(role){openSheet('شرح الشخصية',interactiveRoleCard(role,{open:true}));}
function showGuide() {
  setRoomTag('📖');
  const roles = (cardsUseKidsMode()?[...kidsCardRoles]:Object.keys(roleNames)).map(key => interactiveRoleCard(key)).join('');
  $('#app').innerHTML = `<div class="card"><div class="toolbar"><h1>📖 الأدوار والقواعد</h1><button class="btn" onclick="home()">رجوع</button></div>${cardsUseKidsMode()?'':duelistCardButton(false)}<div class="role-gallery">${roles}</div><div class="status">🌙 ليل: القدرات السرية · ☀️ نهار: نقاش وتصويت · 🏆 القرية تفوز بإخراج المافيا، والمافيا تفوز عند مساواة بقية الأحياء.</div></div>`;
}
