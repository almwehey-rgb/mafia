import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';

const events={},notes=[],badges=[];
let views=[],opened,focused=false;
const self={
 addEventListener:(event,fn)=>events[event]=fn,
 clients:{matchAll:async()=>views,openWindow:async url=>{opened=url;}},
 registration:{showNotification:async(title,options)=>notes.push({title,...options})},
 navigator:{setAppBadge:async n=>badges.push(n)}
};
vm.runInNewContext(await readFile(new URL('../dist/sw.js',import.meta.url),'utf8'),{self,URL});
const trigger=name=>new Promise(resolve=>events[name]({waitUntil:resolve,notification:{close(){}},data:{text:()=> 'private 1234'}}));
await trigger('push');
assert.equal(notes[0].silent,false);
assert.doesNotMatch(JSON.stringify(notes),/private|1234/);
assert.deepEqual(badges,[1]);
await trigger('notificationclick');
assert.equal(opened,'/?quick=resume');
views=[{url:'https://mafia.test/game?room=1234',visibilityState:'visible',focus:()=>{focused=true;}}];
await trigger('push');
assert.equal(notes[1].silent,true);
assert.deepEqual(badges,[1]);
await trigger('notificationclick');
assert.equal(focused,true);

const edge=await readFile(new URL('../supabase/functions/mafia-device/index.ts',import.meta.url),'utf8');
const snippet=edge.slice(edge.indexOf('const encoder='),edge.indexOf('const bytes='))+
 edge.slice(edge.indexOf('function pushUrl'),edge.indexOf('async function dispatch'));
let call,removed;
const db={from:()=>({delete:()=>({eq:async(k,v)=>{removed=v;}})})};
const {sendPush}=vm.runInNewContext(stripTypeScriptTypes(snippet)+'\n;({sendPush})',{
 URL,TextEncoder,AbortSignal,crypto,btoa,db,origin:'https://mafia.test',
 fetch:async(url,opts)=>{call=opts;return {ok:false,status:410};}
});
const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const signer={privateJwk:await crypto.subtle.exportKey('jwk',key.privateKey),
 publicKey:Buffer.from(await crypto.subtle.exportKey('raw',key.publicKey)).toString('base64url')};
assert.equal(await sendPush('https://unrelated.example/notifications',signer),false);
assert.equal(call,undefined);
const endpoint='https://fcm.googleapis.com/fcm/send/fixture';
await sendPush(endpoint,signer);
assert.equal(removed,endpoint);
assert.equal(call.body.length,0);
const [head,payload,sig]=call.headers.Authorization.split(',')[0].slice('vapid t='.length).split('.');
assert.equal(JSON.parse(Buffer.from(payload,'base64url')).aud,new URL(endpoint).origin);
assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key.publicKey,
 Buffer.from(sig,'base64url'),Buffer.from(head+'.'+payload)));
console.log('PASS simulated push, private notification, foreground, resume, VAPID signature and expired subscription');
