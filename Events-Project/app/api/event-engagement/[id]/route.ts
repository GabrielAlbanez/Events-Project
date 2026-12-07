import { NextRequest, NextResponse } from "next/server";
import { isAllowedRequestOrigin } from "@/lib/publicUrl";
import prisma from "@/lib/prisma";
import { METRIC_CONSENT_COOKIE } from "@/lib/metricConsent";
type EngagementAction="view"|"ticket"|"share";
const ACTIONS:readonly EngagementAction[]=["view","ticket","share"];
// Closed list of visit origins (same values as VISIT_REFS in lib/shareText.ts; kept here so the route has no extra imports).
// Only "share" feeds shareVisits; "digest" (event link in the weekend e-mail) counts as a normal view under the 1 h rule.
const REFS:readonly string[]=["share","digest"];
type Stamp=EngagementAction|"shareVisit";
// Anti-repeat window per visitor and event: 1 h for views, 60 s for ticket clicks and shares, and 1 h for visits from a
// shared link, kept apart from the view window so a recent normal view never hides an arrival from a share.
const WINDOW_MS:Record<Stamp,number>={view:3600000,ticket:60000,share:60000,shareVisit:3600000};
/** Cookie "view:ticket:share:shareVisit" (timestamps). Older "view:ticket" and "view:ticket:share" still read (missing = 0). */
function readStamps(value:string|undefined):Record<Stamp,number>{
 const [view,ticket,share,shareVisit]=(value??"").split(":").map(Number);
 const safe=(stamp:number|undefined)=>Number.isFinite(stamp)?stamp as number:0;
 return {view:safe(view),ticket:safe(ticket),share:safe(share),shareVisit:safe(shareVisit)};
}
export async function POST(request:NextRequest, props:{params: Promise<{id:string}>}) {
 const params = await props.params;
 try {
 if(!isAllowedRequestOrigin(request))return NextResponse.json({success:false},{status:403});
 if(request.cookies.get(METRIC_CONSENT_COOKIE)?.value!=="yes")return NextResponse.json({success:true,measured:false},{headers:{"Cache-Control":"no-store"}});
 const body:unknown=await request.json();
 if(!body||typeof body!=="object"||!("action" in body)||!(ACTIONS as readonly string[]).includes(String(body.action)))return NextResponse.json({success:false},{status:400});
 const action=body.action as EngagementAction;
 // Unknown ref values are ignored (no 400): only the closed list counts as a visit from a share.
 const ref="ref" in body&&typeof body.ref==="string"&&REFS.includes(body.ref)?body.ref:null;
 const fromShare=action==="view"&&ref==="share";
 const event=await prisma.events.findFirst({where:{id:params.id,status:{in:["PUBLISHED","CANCELLED","ENDED"]}},select:{id:true}});
 if(!event)return NextResponse.json({success:false},{status:404});
 const cookieName="eventmap_metric_"+params.id.replace(/[^a-zA-Z0-9]/g,"");
 const stamps=readStamps(request.cookies.get(cookieName)?.value);
 const now=Date.now();
 const response=NextResponse.json({success:true});
 const counts=now-stamps[action]>=WINDOW_MS[action];
 const countsShareVisit=fromShare&&now-stamps.shareVisit>=WINDOW_MS.shareVisit;
 if(!counts&&!countsShareVisit)return response;
 const day=new Date().toISOString().slice(0,10);
 const views=action==="view"&&counts;
 // Shares and share visits live only in EventMetric (Events has no share counters).
 const eventDelta=views?{views:{increment:1}}:action==="ticket"?{ticketClicks:{increment:1}}:null;
 const metricDelta=action==="view"?{...(views?{views:{increment:1}}:{}),...(countsShareVisit?{shareVisits:{increment:1}}:{})}:action==="ticket"?{ticketClicks:{increment:1}}:{shares:{increment:1}};
 const metricCreate={eventId:event.id,day,views:views?1:0,ticketClicks:action==="ticket"?1:0,shares:action==="share"?1:0,shareVisits:countsShareVisit?1:0};
 const metricWrite=prisma.eventMetric.upsert({where:{eventId_day:{eventId:event.id,day}},create:metricCreate,update:metricDelta});
 if(eventDelta)await prisma.$transaction([prisma.events.update({where:{id:event.id},data:eventDelta}),metricWrite]);
 else await metricWrite;
 if(counts)stamps[action]=now;
 if(countsShareVisit)stamps.shareVisit=now;
 response.cookies.set(cookieName,`${stamps.view}:${stamps.ticket}:${stamps.share}:${stamps.shareVisit}`,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:3600});
 return response;
 }catch{return NextResponse.json({success:false},{status:500});}
}
