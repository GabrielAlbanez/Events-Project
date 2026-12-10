const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const {createRequire}=require("node:module");
const nativeRequire=createRequire(path.join(process.cwd(),"package.json"));
const cache=new Map();
let activeUser=null,db=null,testUserIds=[];
function load(relative){
 const filename=path.resolve(relative);
 if(cache.has(filename))return cache.get(filename).exports;
 const module={exports:{}};cache.set(filename,module);
 const source=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 const requireLocal=name=>{
  if(name==="@/lib/prisma")return {__esModule:true,default:new Proxy({},{get(_,key){const value=db?.[key];return typeof value==="function"?value.bind(db):value;}})};
  if(name==="@/lib/adminAuth")return {getAuthenticatedUser:async()=>activeUser,getAuthenticatedAdminId:async()=>activeUser?.role==="ADMIN"?activeUser.id:null};
  if(name==="@/lib/eventNotifications"){
   const real=load("lib/eventNotifications.ts");
   return {notifyEventAudience:async(tx,event,notice)=>{
    const scoped=new Proxy(tx,{get(target,key){if(key!=="user")return target[key];return new Proxy(target.user,{get(user,key){if(key!=="findMany")return user[key];return args=>user.findMany({...args,where:{...args.where,id:{in:testUserIds}}});}});}});
    return real.notifyEventAudience(scoped,event,notice);
   }};
  }
  if(name.startsWith("@/"))return load(name.slice(2)+".ts");
  if(name.startsWith(".")){
   const relative=path.resolve(path.dirname(filename),name);
   return load(fs.existsSync(relative)?relative:relative+".ts");
  }
  return nativeRequire(name);
 };
 new Function("require","module","exports","__filename","__dirname",source)(requireLocal,module,module.exports,filename,path.dirname(filename));
 return module.exports;
}
async function run(){
 const {getSessionRole,canAccessPath,isPublicPath}=load("lib/authPolicy.ts");
 assert.equal(getSessionRole(null),"GUEST");
 assert.equal(getSessionRole({id:"",role:"ADMIN"}),"GUEST");
 assert.equal(getSessionRole({id:"test",role:"ADMIN"}),"ADMIN");
 assert.equal(canAccessPath("BASIC","/eventos/test/editar"),false);
 assert.equal(canAccessPath("PROMOTER","/eventos/test/editar"),true);
for(const role of ["PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/myEvents/test/destaque"),true);
for(const role of ["BASIC","GUEST"])assert.equal(canAccessPath(role,"/myEvents/test/destaque"),false);
assert.equal(canAccessPath("PROMOTER","/myEvents/a/b/destaque"),false);
// Ticket sales routes (a missing entry once redirected organizers home).
for(const role of ["PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/myEvents/pagamentos"),true);
for(const role of ["BASIC","GUEST"])assert.equal(canAccessPath(role,"/myEvents/pagamentos"),false);
for(const role of ["BASIC","PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/ingressos"),true);
assert.equal(canAccessPath("GUEST","/ingressos"),false);
assert.equal(canAccessPath("ADMIN","/admin/ingressos"),true);
for(const role of ["BASIC","PROMOTER"])assert.equal(canAccessPath(role,"/admin/ingressos"),false);
const {routeShowsOwnRealtimeStatus}=load("lib/realtimeRoutes.ts");
for(const route of ["/eventos/e1/chat","/eventos/e1/conexoes/m1","/conversas/m1"])assert.equal(routeShowsOwnRealtimeStatus(route),true,route);
for(const route of ["/","/eventos/e1","/eventos/e1/conexoes","/EventsCreated","/conversas","/conversas/m1/x",null])assert.equal(routeShowsOwnRealtimeStatus(route),false,String(route));
 for(const role of ["BASIC","PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/atividade"),true);
 assert.equal(canAccessPath("GUEST","/atividade"),false);
 assert.equal(canAccessPath("BASIC","/atividade/private"),false);
 assert.equal(isPublicPath("/atividade"),false);
 assert.equal(isPublicPath("/perfil-conexoes"),false);
 assert.equal(canAccessPath("GUEST","/perfil-conexoes"),false);
 for(const role of ["BASIC","PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/perfil-conexoes"),true);
 for(const role of ["BASIC","PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/eventos/test/chat"),true);
 assert.equal(canAccessPath("GUEST","/eventos/test/chat"),false);
 assert.equal(isPublicPath("/eventos/test/chat"),false);
 assert.equal(canAccessPath("BASIC","/eventos/test/conexoes"),true);
 assert.equal(canAccessPath("BASIC","/eventos/test/conexoes/match"),true);
 assert.equal(canAccessPath("GUEST","/eventos/test/conexoes"),false);
 assert.equal(canAccessPath("BASIC","/admin/conexoes-denuncias"),false);
 assert.equal(canAccessPath("ADMIN","/admin/conexoes-denuncias"),true);
 for(const route of ["/admin/reports","/admin/auditoria","/admin/future-page"]){
  for(const role of ["GUEST","BASIC","PROMOTER"])assert.equal(canAccessPath(role,route),false);
  assert.equal(canAccessPath("ADMIN",route),true);
 }
 // Team check-in: any signed-in account may open the page; the check-in API enforces owner/admin/team access.
 assert.equal(canAccessPath("GUEST","/myEvents/test/checkin"),false);
 for(const role of ["BASIC","PROMOTER","ADMIN"])assert.equal(canAccessPath(role,"/myEvents/test/checkin"),true);
 assert.equal(isPublicPath("/eventos/test"),true);
 assert.equal(isPublicPath("/privacidade"),true);
 assert.equal(isPublicPath("/privacidade/solicitacoes"),true);
 assert.equal(isPublicPath("/privacidade/admin"),false);
 assert.equal(isPublicPath("/eventos/test/editar"),false);
 assert.equal(getSessionRole({id:"test",role:"ADMIN",provider:"dev-admin"}),"GUEST");
 console.log("PASS: route access policy and retired development identity isolation");
 const userAdministration=load("lib/services/userAdministration.ts");
 assert.equal((await userAdministration.getAllUsers(async()=>null)).status,"error");
 assert.equal((await userAdministration.deleteUser({id:"test"},async()=>null)).status,"error");
 assert.equal((await userAdministration.alterRoleUser({id:"test"},"ADMIN",async()=>null)).status,"error");
 console.log("PASS: administrative services reject unauthenticated access before persistence");
 const {parseEventInput}=load("schemas/eventInput.ts");
 const {eventInstant}=load("lib/eventTime.ts");
 const fields={nome:"Evento de teste",descricao:"Descrição detalhada do evento.",endereco:"Local de teste",dataInicio:"2027-01-02",dataFim:"2027-01-02",startTime:"10:00",endTime:"11:00",isFree:"true",category:"Cultura"};
 const form=overrides=>{const data=new FormData();for(const [key,value] of Object.entries({...fields,...overrides}))data.set(key,value);return data;};
 assert.equal(parseEventInput(form(),true).success,true);
 const practical={organizerName:"Organizacao de teste",ageRating:"Livre",accessibilityInfo:"Entrada sem degraus",participationInfo:"Levar documento"};
 assert.deepEqual(Object.fromEntries(Object.keys(practical).map(key=>[key,parseEventInput(form(practical),true).data[key]])),practical);
 assert.equal(parseEventInput(form({accessibilityInfo:" ",ageRating:" "}),true).data.ageRating,null);
 for(const [key,limit] of [["organizerName",160],["ageRating",80],["accessibilityInfo",2000],["participationInfo",2000]]){
  assert.equal(parseEventInput(form({[key]:"a".repeat(limit)}),true).success,true);
  assert.equal(parseEventInput(form({[key]:"a".repeat(limit+1)}),true).success,false);
 }
 for(const change of [{LinkParaCompraIngresso:"javascript:alert(1)"},{dataFim:"2026-02-30"},{dataFim:"2026-01-01"},{endTime:"09:00"},{startTime:"25:00"},{lat:"10"},{priceCents:"-1"}])assert.equal(parseEventInput(form(change),true).success,false);
 assert.equal(parseEventInput(new FormData(),false).success,true);
 assert.equal(parseEventInput(new FormData(),false).data.organizerName,"");
 assert.equal(parseEventInput(new FormData(),true).success,false);
 assert.equal(eventInstant("2027-01-02","10:00","America/Sao_Paulo").toISOString(),"2027-01-02T13:00:00.000Z");
 assert.equal(eventInstant("2027-01-02","10:00","Invalid/Timezone"),null);
 console.log("PASS: input validation, incomplete drafts, chronology, safe URLs and timezone");
 if(process.env.FEATURE_TEST_DATABASE!=="true")return;
 require("@next/env").loadEnvConfig(process.cwd());
 const {PrismaClient}=nativeRequire("@prisma/client"),{randomUUID}=require("node:crypto"),bcrypt=nativeRequire("bcrypt");
 db=new PrismaClient();
 const prefix="feature-test-"+randomUUID();
 const createdEvents=new Set();
 let phase="setup";
 try{
  const password=await bcrypt.hash(randomUUID(),10);
  const people=[];
  for(const role of ["ADMIN","PROMOTER","BASIC","PROMOTER"])people.push(await db.user.create({data:{name:"Feature Test",email:prefix+"-"+people.length+"@example.invalid",password,role,emailVerified:true}}));
  testUserIds=people.map(user=>user.id);
  const [admin,promoter,basic,other]=people;
  const actions=load("app/(actions)/eventos/actions.ts"),validation=load("app/(actions)/validateEvents/action.ts"),engagement=load("app/(actions)/engagement/action.ts"),queries=load("lib/eventQueries.ts"),history=load("app/(actions)/eventHistory/action.ts");
  phase="draft and ownership";activeUser=promoter;
  const draft=await actions.salvarRascunho(new FormData(),promoter.id);assert.equal(draft.success,true);createdEvents.add(draft.evento.id);
  assert.equal(draft.evento.status,"DRAFT");assert.equal(await queries.getPublicEvent(draft.evento.id),null);
  activeUser=other;assert.equal(await actions.getOwnedEvent(draft.evento.id),null);
  activeUser=basic;assert.equal((await actions.salvarRascunho(new FormData(),basic.id)).success,false);
  activeUser=promoter;
  const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2uoAAAAASUVORK5CYII=","base64");
  const submitted=form(practical);submitted.set("banner",new File([image],"test.png",{type:"image/png"}));
  const saved=await actions.atualizarEvento(draft.evento.id,submitted,true);assert.equal(saved.success,true);assert.equal(saved.evento.status,"PENDING");assert.equal(await queries.getPublicEvent(saved.evento.id),null);
  phase="correction privacy";activeUser=admin;
  assert.equal((await actions.solicitarCorrecao(saved.evento.id,"Corrigir as informações de acesso.")).success,true);
  activeUser=promoter;
  assert.equal((await actions.getOwnedEvent(saved.evento.id)).status,"CHANGES_REQUESTED");
  assert.equal((await actions.atualizarEvento(saved.evento.id,form(practical),true)).success,true);
  activeUser=basic;assert.equal((await engagement.toggleFollow(promoter.id)).success,true);
  assert.equal((await validation.validateEvents([saved.evento.id],basic.id)).status,"error");
  phase="publish followers and public projection";activeUser=admin;
  const approved=await validation.validateEvents([saved.evento.id],admin.id);assert.equal(approved.validatedEventIds.length,1);
  const publicEvent=await queries.getPublicEvent(saved.evento.id);assert.equal(publicEvent.status,"PUBLISHED");
  for(const [key,value] of Object.entries(practical))assert.equal(publicEvent[key],value);
  assert.equal(Object.hasOwn(publicEvent,"validator"),false,"reviewer identity is not public");
  for(const person of [publicEvent.user])for(const key of ["password","email","accounts","sessions","role"])assert.equal(Object.hasOwn(person,key),false);
  activeUser=basic;const notices=await engagement.getNotifications();assert.ok(notices.some(item=>item.title==="Evento publicado"));assert.ok(notices.every(item=>!item.message.includes("Corrigir")));
  phase="favorites reminders and edits";assert.equal((await engagement.toggleFavorite(saved.evento.id)).saved,true);
  assert.equal((await engagement.setEventReminder(saved.evento.id,60)).success,true);
  assert.equal((await engagement.getFavoriteState(saved.evento.id)).reminderMinutes,60);
  assert.equal((await history.getEventHistory(saved.evento.id)).status,"error");
  activeUser=promoter;const changed=await actions.atualizarEvento(saved.evento.id,form({...practical,nome:"Evento revisado"}),true);assert.equal(changed.evento.status,"PENDING");assert.equal(await queries.getPublicEvent(saved.evento.id),null);
  activeUser=admin;await validation.validateEvents([saved.evento.id],admin.id);
  phase="duplicate and cancellation";activeUser=promoter;
  const duplicate=await actions.duplicarEvento(saved.evento.id);assert.equal(duplicate.success,true);createdEvents.add(duplicate.evento.id);assert.equal(duplicate.evento.status,"DRAFT");assert.equal(duplicate.evento.validate,false);
  for(const [key,value] of Object.entries(practical))assert.equal(duplicate.evento[key],value);
  phase="practical information recurrence";
  assert.equal((await actions.atualizarEvento(duplicate.evento.id,form(practical),false)).success,true);
  const recurrence=load("app/(actions)/eventos/recurrence.ts");
  const series=await recurrence.criarSerieRecorrente(duplicate.evento.id,{frequency:"WEEKLY",interval:1,count:2});
  assert.equal(series.success,true);assert.equal(series.eventIds.length,2);
  for(const id of series.eventIds){createdEvents.add(id);const occurrence=await db.events.findUniqueOrThrow({where:{id}});for(const [key,value] of Object.entries(practical))assert.equal(occurrence[key],value);}
  phase="cancellation";
  assert.equal((await actions.cancelarEvento(saved.evento.id)).success,true);assert.equal((await queries.getPublicEvent(saved.evento.id)).status,"CANCELLED");
  activeUser=basic;assert.ok((await engagement.getSavedEvents()).some(event=>event.status==="CANCELLED"));
  assert.ok((await engagement.getNotifications()).some(notice=>notice.title==="Evento cancelado"));
  activeUser=promoter;assert.ok((await history.getEventHistory(saved.evento.id)).history.some(item=>item.action==="CANCELLED"));
  assert.equal((await engagement.getPromoterStats()).totals.favorites,1);
  console.log("PASS: database lifecycle, ownership, moderation privacy, safe public data, followers, favorites, reminders, history and cancellation");
 }catch(error){console.error("FAIL feature integration at "+phase+": "+(error.code||error.name||"error"));throw new Error("Feature integration failed");}
 finally{
  const events=await db.events.findMany({where:{userId:{in:testUserIds}},select:{id:true,banner:true,carrossel:true}});
  const images=new Set(events.flatMap(event=>[event.banner,...event.carrossel]).filter(url=>url.startsWith("/uploads/")));
  for(const event of events)createdEvents.add(event.id);
  await db.eventHistory.deleteMany({where:{eventId:{in:Array.from(createdEvents)}}});
  await db.events.deleteMany({where:{id:{in:Array.from(createdEvents)}}});
  await db.user.deleteMany({where:{id:{in:testUserIds}}});
  for(const url of images){const references=await db.events.count({where:{OR:[{banner:url},{carrossel:{has:url}}]}});if(!references)await fs.promises.unlink(path.join(process.cwd(),"public",url)).catch(()=>undefined);}
  await db.$disconnect();
 }
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
