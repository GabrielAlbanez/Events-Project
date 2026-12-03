const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {notificationPushPayload}=require('./load-notification-module.cjs')('push');
async function harness(fetch){const handlers={},shown=[],opened=[];const self={location:{origin:'https://eventmap.example'},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{},registration:{showNotification:async(title,options)=>shown.push({title,...options}),getNotifications:async()=>shown.filter(n=>!n.closed).map(n=>({data:n.data,close(){n.closed=true;}}))},clients:{claim:async()=>{},matchAll:async()=>[],openWindow:async url=>{opened.push(url);return {};}}};vm.runInNewContext(fs.readFileSync('public/sw.js','utf8'),{self,fetch,URL});return{self,shown,opened,async push(data){let done;handlers.push({data:{json:()=>data},waitUntil:p=>done=p});await done;},async click(href){let done;handlers.notificationclick({notification:{data:{href},close(){}},waitUntil:p=>done=p});await done;}};}
(async()=>{
 const base={id:'notice',userId:'owner',title:'T'.repeat(100),message:'M'.repeat(200),href:'/eventos/test'};
 for(const type of ['EVENT_REMINDER','EVENT_CHANGE','COMMUNITY','CONNECTION','CHECKIN','ADMIN','SYSTEM']){const p=notificationPushPayload({...base,type});assert.ok(p.title.length<=80&&p.message.length<=160);assert.equal(p.title.startsWith('T'),['EVENT_REMINDER','EVENT_CHANGE'].includes(type));assert.ok(Buffer.byteLength(JSON.stringify(p))<4096);}
 for(const fetch of [async()=>{throw Error('offline')},async()=>({ok:false}),async()=>({ok:true,json:async()=>({user:{id:'other'}})})]){const h=await harness(fetch);await h.push(base);assert.equal(h.shown.length,1);assert.equal(h.shown[0].title,'EventMap');assert.equal(h.shown[0].body,'Você tem uma atualização');await h.click('/eventos/test');assert.equal(h.opened[0],'https://eventmap.example/eventos/test');}
 const h=await harness(async()=>({ok:true,json:async()=>({user:{id:'owner'}})}));await h.push({...base,type:'EVENT_CHANGE'});await h.push({...base,id:'second',type:'EVENT_CHANGE'});assert.equal(h.shown[0].tag,h.shown[1].tag);assert.equal(h.shown[0].renotify,false);assert.equal(h.shown[0].silent,undefined);
 for (const [title, message, href] of [
   ['Convite para sala', 'Nome da sala privada fictícia', '/salas/fixture'],
   ['Tarefa de equipe', 'Título da tarefa privada fictícia', '/eventos/fixture/comunidade'],
 ]) {
   const notice = {...base, title, message, href, type:'COMMUNITY'};
   const payload = notificationPushPayload(notice);
   assert.equal(payload.title, 'EventMap');
   assert.equal(payload.message, 'Você tem uma atualização');
   for (const data of [payload, notice, {...notice, type:undefined}]) {
     await h.push(data);
     assert.equal(h.shown.at(-1).title, 'EventMap');
     assert.equal(h.shown.at(-1).body, 'Você tem uma atualização');
     await h.click(h.shown.at(-1).data.href);
     assert.equal(h.opened.at(-1), 'https://eventmap.example' + href);
   }
 }
 for(const href of ['//evil.example','/\\evil.example','/%2fevil.example','javascript:alert(1)']){await h.click(href);assert.equal(h.opened.at(-1),'https://eventmap.example/notificacoes');}
 let attempt=0;h.self.clients.openWindow=async url=>{if(++attempt===1)throw Error('blocked');h.opened.push(url);return {};};await h.click('/eventos/test');assert.equal(h.opened.at(-1),'https://eventmap.example/notificacoes');
 // Match chat messages: sender name, photo and text, only to the signed-in recipient.
 const media='0f3c2a1e-5b6d-4c7e-8f90-a1b2c3d4e5f6';
 const chat={id:'chat1',userId:'owner',type:'CONNECTION',groupKey:'party-message:m1',title:'Isa',message:'Vai cola hj no rolê? Kk',href:'/conversas/m1',image:'/v1/media/profile/'+media};
 const cp=notificationPushPayload(chat);
 assert.equal(cp.title,'Isa');assert.equal(cp.message,'Vai cola hj no rolê? Kk');assert.equal(cp.chat,true);assert.equal(cp.image,'/api/profile-media/'+media);
 assert.equal(notificationPushPayload({...chat,image:'https://lh3.googleusercontent.com/a/x'}).image,'https://lh3.googleusercontent.com/a/x');
 for(const image of ['javascript:alert(1)','http://evil.example/a.png','//evil.example/a.png',null,undefined])assert.equal(notificationPushPayload({...chat,image}).image,undefined,'unsafe or missing image: '+image);
 const other=notificationPushPayload({...chat,groupKey:'party-match:m1'});assert.equal(other.title,'EventMap');assert.equal(other.message,'Você tem uma atualização');assert.equal(other.chat,undefined);assert.equal(other.image,undefined);
 assert.equal(notificationPushPayload({...chat,type:'COMMUNITY'}).title,'EventMap','only CONNECTION chat notices carry details');
 await h.push(cp);await h.push({...cp,id:'chat2',message:'Outra'});
 const [c1,c2]=h.shown.slice(-2);
 assert.equal(c1.title,'Isa');assert.equal(c1.body,'Vai cola hj no rolê? Kk');assert.equal(c1.icon,'/api/profile-media/'+media);assert.equal(c2.body,'Outra');
 // iOS replaces a same-tag notification silently, so each message gets its own tag (a real alert)
 // and the previous alert of that conversation is closed: one entry per conversation, every message rings.
 assert.notEqual(c1.tag,c2.tag,'each chat message is a new alert');assert.equal(c1.closed,true,'the previous alert of the conversation is closed');assert.notEqual(c2.closed,true);
 await h.push({...cp,id:'chat3',href:'/conversas/m2'});assert.notEqual(h.shown.at(-1).tag,c2.tag,'different conversations stack');assert.notEqual(c2.closed,true,'another conversation does not close this one');
 // A worker still on the previous release sends CONNECTION without the chat flag: still a new alert each time, generic copy.
 const legacy={id:'chat1',userId:'owner',type:'CONNECTION',title:'EventMap',message:'Você tem uma atualização',href:'/conversas/m9'};
 await h.push(legacy);await h.push(legacy);const [l1,l2]=h.shown.slice(-2);assert.notEqual(l1.tag,l2.tag,'legacy chat pushes alert every time');assert.equal(l1.closed,true);assert.equal(l2.title,'EventMap');
 // Event notices keep their stable tag.
 await h.push({...base,id:'e1',type:'EVENT_CHANGE'});await h.push({...base,id:'e2',type:'EVENT_CHANGE'});assert.equal(h.shown.at(-1).tag,h.shown.at(-2).tag);
 for(const image of ['javascript:alert(1)','http://evil.example/a.png','//evil.example/a.png']){await h.push({...cp,image});assert.equal(h.shown.at(-1).icon,'/branding/notification-icon.png');}
 await h.push({...cp,type:'COMMUNITY'});assert.equal(h.shown.at(-1).title,'EventMap','a forged chat flag on another type stays generic');
 for(const fetch of [async()=>{throw Error('offline')},async()=>({ok:true,json:async()=>({user:{id:'other'}})})]){const g=await harness(fetch);await g.push(cp);assert.equal(g.shown[0].title,'EventMap');assert.equal(g.shown[0].body,'Você tem uma atualização');assert.equal(g.shown[0].icon,'/branding/notification-icon.png');}
 assert.ok(!fs.readFileSync('public/sw.js','utf8').includes('addEventListener("fetch"'));
 assert.ok(fs.readFileSync('server/notificationWorker.mts','utf8').includes('updateMany({where:{id:notice.id,pushedAt:null,createdAt:notice.createdAt}'),'a notice rewritten during a send is pushed again');
 console.log('PASS push chat: sender name, photo and text for the signed-in recipient only, safe icons, every message rings with one entry per conversation.');
 console.log('PASS push: seven type policies, bounds, generic fallback on offline/wrong session, navigation without session, safe destinations, fallback window and stable tags.');
})().catch(error=>{console.error(error);process.exitCode=1;});
