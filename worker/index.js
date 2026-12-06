const fmt=n=>Math.round(n).toLocaleString("en-US");
const reply=content=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const hex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
export default {async fetch(req,env){
 if(req.method==="GET")return Response.json({service:"Guild Quartermaster",ready:!!env.DISCORD_PUBLIC_KEY});
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const raw=await req.text(), sig=req.headers.get("X-Signature-Ed25519")||"", ts=req.headers.get("X-Signature-Timestamp")||"";
 try{
 if(!/^[a-f0-9]{128}$/i.test(sig)||!/^[a-f0-9]{64}$/i.test(env.DISCORD_PUBLIC_KEY||"")||!/^\d+$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300)throw Error();
 const key=await crypto.subtle.importKey("raw",hex(env.DISCORD_PUBLIC_KEY),{name:"Ed25519"},false,["verify"]);
 if(!await crypto.subtle.verify("Ed25519",key,hex(sig),new TextEncoder().encode(ts+raw)))throw Error();
 }catch{return new Response("Invalid signature",{status:401});}
 let i;try{i=JSON.parse(raw)}catch{return new Response("Invalid JSON",{status:400});}
 if(i.type===1)return Response.json({type:1});
 if(i.guild_id!=="1579171895067152406")return reply("This tool is only available in the configured guild.");
 if(i.type!==2)return reply("Use /market, /craft, /hero or /gems.");
 const o=Object.fromEntries((i.data.options||[]).map(x=>[x.name,x.value]));
 const fee=(o.fee??0)/100;
 if(i.data.name==="market"){
 const net=o.price*(1-fee), qty=o.quantity??1;
 return reply("**Market Advisor — "+o.item+"**\nListing: "+fmt(o.price)+" G each\nNet per item: "+fmt(net)+" G\nNet total: "+fmt(net*qty)+" G\nListing / base: "+(o.price/o.base).toFixed(2)+"×\n"+(net>o.base?"Net exceeds base value.":"Net is at or below base value.")+"\nManual inputs; no live market data. Base value is not a guaranteed alternative sale price.");
 }
 if(i.data.name==="craft"){
 const profit=o.price*(1-fee)-o.cost, per=profit/o.minutes;
 return reply("**Crafting Optimizer — "+o.item+"**\nNet profit per craft: "+fmt(profit)+" G\nProfit per minute per slot: "+fmt(per)+" G\nProfit per hour per slot: "+fmt(per*60)+" G\n"+(o.resource? "Profit per selected resource unit: "+fmt(profit/o.resource)+" G\n":"")+"Uses your own sale price, opportunity cost and actual crafting duration.");
 }
 if(i.data.name==="gems"){
 const gold=o.gold*(1-fee), gems=o.gems*(1-(o.gem_fee??0)/100);
 return reply("**Gem Calculator**\nNet gold: "+fmt(gold)+" G\nNet gems: "+gems.toFixed(2)+"\nBreak-even gold per gem: "+fmt(gold/gems)+" G\nChoose gems if your personal value per gem exceeds this ratio; otherwise choose gold. Fees are user inputs; actual game rounding may differ.");
 }
 if(i.data.name==="hero"){
 const advice={fighter:"Prioritize survivability: HP, defense, evasion where relevant; then damage and team synergy.",rogue:"Prioritize role-appropriate damage, critical stats and survivability. Check class-specific caps and innate skills.",spellcaster:"Prioritize attack and compatible damage skills while ensuring enough survivability."};
 return reply("**Hero Advisor — "+o.hero_class+"**\n"+advice[o.role]+"\nSkills supplied: "+(o.skills||"None")+"\nThis is a general role checklist, not a class-specific skill rating. Compare skill synergy and avoid rerolling solely on this result.");
 }
 return reply("Unknown command.");
}};
