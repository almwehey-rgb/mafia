// Pure statistics also run on the main thread when workers are unavailable.
function seasonStats(rows){
 const groups=new Map(),byRole=new Map(),seasons=new Map();
 const add=(map,k,x)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(x);};
 const summarize=list=>{
   const scored=list.filter(r=>Number.isFinite(r.score));
   const best=scored.slice().sort((a,b)=>b.score-a.score)[0];
   return {n:list.length,wins:list.filter(r=>r.won).length,avg:scored.length?(scored.reduce((n,r)=>n+r.score,0)/scored.length).toFixed(1):'—',
     best:best?.score,role:best?.role,hits:list.reduce((n,r)=>n+r.correct,0),total:list.reduce((n,r)=>n+r.judged,0)};
 };
 const personal=rows.filter(r=>r.personal);
 for(const row of rows){
   if(row.verified&&row.eligible&&row.lineup)add(groups,row.lineup,row);
   if(!row.personal)continue;
   const d=new Date(row.time);
   add(seasons,d.getUTCFullYear()+' · S'+(1+Math.floor(d.getUTCMonth()/3)),row);
   if(row.role)add(byRole,row.role,row);
 }
 const series=m=>[...m].map(([key,list])=>({key,...summarize(list)}));
 const balance=[...groups].map(([key,list])=>{
   const n=list.length,m=list.filter(x=>x.winner==='mafia').length,v=list.filter(x=>x.winner==='village').length;
   return {key,n,m,v,players:list[0].size,mafia:list[0].mafia,
     trend:n<10?'wait':m/n>=.7?'mafia':v/n>=.7?'village':'mixed'};
 });
 const medals=[];
 if(personal.some(x=>x.mvp))medals.push('mvp');
 if(personal.some(x=>x.judged>=3&&x.correct===x.judged))medals.push('accuracy');
 if(personal.some(x=>x.role==='detective'&&x.found>=2))medals.push('detective');
 if(personal.some(x=>['mafia','mafia_boss'].includes(x.role)&&x.won&&x.score>=8))medals.push('bluff');
 if(personal.length>=10)medals.push('ten');
 return {summary:summarize(personal),byRole:series(byRole),seasons:series(seasons),balance,medals};
}
if(typeof document==='undefined')self.onmessage=({data})=>{
 if(data.rows)return self.postMessage(seasonStats(data.rows));
 if(!self.OffscreenCanvas)return self.postMessage(null);
 const canvas=new OffscreenCanvas(900,1125);
 paintResult(canvas,data.frame);
 const bitmap=canvas.transferToImageBitmap();
 self.postMessage(bitmap,[bitmap]);
};
function paintResult(canvas,frame){
 const ctx=canvas.getContext('2d');
 const g=ctx.createLinearGradient(0,0,740,1125);
 g.addColorStop(0,'#30221c');g.addColorStop(.46,'#111214');g.addColorStop(1,'#261018');
 ctx.fillStyle=g;ctx.fillRect(0,0,900,1125);
 ctx.strokeStyle='#b58a52';ctx.lineWidth=3;ctx.strokeRect(36,36,828,1053);
 ctx.strokeStyle='#614730';ctx.strokeRect(47,47,806,1031);
 ctx.textAlign='center';ctx.textBaseline='middle';
 const line=(text,y,size,color='#f4d395')=>{
   ctx.direction=frame.rtl?'rtl':'ltr';ctx.font='bold '+size+'px Arial, sans-serif';
   ctx.fillStyle=color;ctx.fillText(text,450,y,755);
 };
 line('M A F I A    /    N I G H T',128,30);
 line('♠',256,125);
 line(frame.title,398,66,'#fff5e3');
 line(frame.hero,562,frame.hero.length<9?126:68);
 line(frame.subtitle,730,43,'#f8eee1');
 ctx.fillStyle='#ad8455';ctx.fillRect(350,841,200,3);
 line(frame.foot,940,36);line(frame.index||'◆',1015,24,'#bdaba5');
}
