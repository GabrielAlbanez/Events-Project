/* No fetch handler: authenticated routes and APIs are never cached here. */
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
function safeHref(value) {
 if(typeof value!=="string" || !/^\/(?![\/\\])/.test(value) || /[\\\u0000-\u0020]/.test(value))return "/notificacoes";
 try { const decoded=decodeURIComponent(value);if(decoded.startsWith("//")||/[\\\u0000-\u001f]/.test(decoded))return "/notificacoes";const url=new URL(value,self.location.origin);return url.origin===self.location.origin&&!url.pathname.startsWith("//")?url.pathname+url.search+url.hash:"/notificacoes";}catch{return "/notificacoes";}
}
function safeIcon(value) {
 if(typeof value!=="string" || value.length>2048 || /[\\\u0000-\u0020]/.test(value))return null;
 if(/^\/(?![\/\\])/.test(value))return value;
 try { const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password?url.href:null; }catch{return null;}
}
let ringSeq=0;
self.addEventListener("push", function(event){
 let data;try{data=event.data.json();}catch{return;}
 if(!data||typeof data.userId!=="string"||typeof data.id!=="string")return;
 event.waitUntil((async()=>{
 let verified=false;
 try { const response=await fetch("/api/auth/session",{credentials:"same-origin",cache:"no-store"});if(response.ok){const session=await response.json();verified=session?.user?.id===data.userId;} }catch{}
 const href=verified?safeHref(data.href):"/notificacoes";
 // Older workers can deliver payloads without a type. Only public event notices show their copy.
 // Match chat messages show sender, photo and text, also only to the signed-in recipient.
 const chat=verified&&data.type==="CONNECTION"&&data.chat===true;
 const showDetails=chat||(verified&&(data.type==="EVENT_REMINDER"||data.type==="EVENT_CHANGE"));
 const thread=verified?"eventmap:"+data.userId+":"+(data.type||"SYSTEM")+":"+href:"eventmap-generic";
 // iOS replaces a same-tag notification silently, so connection notices (chat messages) get a fresh tag
 // and ring every time; the previous alert of the same conversation is closed to keep one entry.
 const ring=data.type==="CONNECTION";
 if(ring){try{for(const old of await self.registration.getNotifications())if(old.data&&old.data.thread===thread)old.close();}catch{}}
 return self.registration.showNotification(showDetails&&typeof data.title==="string"?data.title.slice(0,80):"EventMap",{body:showDetails&&typeof data.message==="string"?data.message.slice(0,160):"Você tem uma atualização",icon:(chat&&safeIcon(data.image))||"/branding/notification-icon.png",badge:"/branding/notification-badge.png",tag:ring?thread+":"+Date.now()+"-"+(++ringSeq):thread,renotify:false,requireInteraction:verified&&data.priority==="high",actions:[{action:"open",title:"Abrir"},{action:"dismiss",title:"Dispensar"}],data:ring?{href,thread}:{href}});
 })());
});
self.addEventListener("notificationclick",function(event){
 event.notification.close();if(event.action==="dismiss")return;
 event.waitUntil((async()=>{
 const target=new URL(safeHref(event.notification.data?.href),self.location.origin).href;
 try {
 const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 for(const client of clients)if(new URL(client.url).origin===self.location.origin){await client.navigate(target);await client.focus();return;}
 const opened=await self.clients.openWindow(target);if(opened)return;
 }catch{}
 return self.clients.openWindow(new URL("/notificacoes",self.location.origin).href);
 })());
});
