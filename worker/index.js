import game from "./game-data.json";
import {arenaAction,arenaModal} from "./arena.js";
import {rosterAction} from "./hero-roster.js";
import {analyzeHero,classChoices,eligibleSkills} from "./hero-advisor.js";
import {marketCommunity,notificationBatch,acknowledgeAlert} from "./market-community.js";
const norm=s=>String(s??"").trim().toLowerCase();
const findItem=s=>game.items.find(x=>norm(x.name)===norm(s));
const suggest=(arr,q)=>{
 const query=norm(q), seen=new Set(), results=[];
 for(const item of arr){
  const name=String(item.name??"").trim();
  if(!name||name.length>100||seen.has(name)||!norm(name).includes(query))continue;
  seen.add(name);
  results.push({name,value:name});
 }
 return results.sort((a,b)=>Number(norm(b.name).startsWith(query))-Number(norm(a.name).startsWith(query))||a.name.localeCompare(b.name)).slice(0,25);
};
const choices=xs=>Response.json({type:8,data:{choices:xs}});
const fmt=n=>Math.round(n).toLocaleString("en-US");
const reply=content=>Response.json({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const forms={
 "price-report":{title:"Report market price",fields:[["item","Exact item name","Luxurious Aegis",true],["quality","Quality","normal",true],["currency","Currency: gold or gems","gold",true],["price","Observed asking price per item","10000000",true]]},
 "price-history":{title:"Community market prices",fields:[["item","Exact item name","Luxurious Aegis",true],["quality","Quality","normal",true],["currency","Currency: gold or gems","gold",true]]},
 market:{title:"Market Advisor",fields:[["item","Exact item name","Luxurious Aegis",true],["price","Listing price (gold)","10000000",true],["quantity","Quantity","1",false],["fee","Fee percentage (0 if none)","0",false]]},
 craft:{title:"Crafting Optimizer",fields:[["item","Exact item name","Squire Sword",true],["cost","Material opportunity cost (gold)","0",true],["price","Sale price override (gold)","",false],["minutes","Actual minutes override","",false],["fee","Fee percentage","0",false]]},
 "craft-top":{title:"Top crafting items",fields:[["tier","Item tier","10",true],["item_type","Item type (optional)","Sword",false]]},
 hero:{title:"Hero Advisor",fields:[["hero_class","Hero class","Soldier",true],["goal","Goal: tank, damage or evasion","",false],["skills","Up to 4 comma-separated skills","",false]]},
 skill:{title:"Skill lookup",fields:[["name","Exact skill name","",true]]},
 gems:{title:"Gem Calculator",fields:[["gold","Gold sale price","10000000",true],["gems","Gem sale price","100",true],["fee","Gold fee percentage","0",false],["gem_fee","Gem fee percentage","0",false]]}
};
const modal=name=>{
 const f=forms[name];
 return Response.json({type:9,data:{custom_id:"merchant:submit:"+name,title:f.title,components:f.fields.map(([id,label,placeholder,required])=>({type:1,components:[{type:4,custom_id:id,label,style:1,required,max_length:id==="skills"?300:100,...(placeholder?{placeholder}:{})}]}))}});
};
const numeric={price:[1,1e15],cost:[0,1e15],minutes:[0.001,1e8],quantity:[1,1e9],fee:[0,99],gem_fee:[0,99],gold:[1,1e15],gems:[1,1e12],tier:[1,30]};
function modalOptions(i,name){
 const fields=Object.fromEntries((i.data.components||[]).flatMap(r=>r.components||[r.component]).filter(Boolean).map(x=>[x.custom_id,String(x.value??"").trim()]));
 return forms[name].fields.flatMap(([id,label,,required])=>{
  let value=fields[id]||"";
  if(!value){if(required)throw Error(label+" is required.");return [];}
  if(numeric[id]){
   if(!/^\d+(?:\.\d+)?$/.test(value))throw Error(label+" must be a number without separators.");
   value=Number(value);const [lo,hi]=numeric[id];
   if(!Number.isFinite(value)||value<lo||value>hi||(["quantity","tier"].includes(id)&&!Number.isInteger(value)))throw Error(label+" is outside the allowed range.");
  }
  if(id==="role"){value=norm(value);if(!["fighter","rogue","spellcaster"].includes(value))throw Error("Choose fighter, rogue or spellcaster.");}
  return [{name:id,value}];
 });
}
const privateMenu=(content,components)=>Response.json({type:4,data:{content,flags:64,components,allowed_mentions:{parse:[]}}});
const menuRow=(id,placeholder,options)=>({type:1,components:[{type:3,custom_id:id,placeholder,options}]});
const qualityOptions=["normal","superior","flawless","epic","legendary"].map(x=>({label:x[0].toUpperCase()+x.slice(1),value:x}));
const currencyOptions=[{label:"Gold",value:"gold"},{label:"Gems",value:"gems"}];
const lookupModal=()=>Response.json({type:9,data:{custom_id:"merchant:submit:find-market",title:"Find market item",components:[{type:1,components:[{type:4,custom_id:"query",label:"Part of the item name",style:1,required:true,min_length:2,max_length:100}]}]}});
const marketSearch=query=>{
 const hits=suggest(game.items,query);
 if(!hits.length)return reply("No matching items. Try another part of the name.");
 return privateMenu("**Choose an item** • Showing up to 25 matches.",[menuRow("market:pick","Select an item",hits.map(x=>({label:x.name,value:String(game.items.findIndex(y=>norm(y.name)===norm(x.value)))})))]);
};
function marketFlow(i){
 const id=i.data?.custom_id??"", value=i.data?.values?.[0];
 if(id==="merchant:open:find-market")return lookupModal();
 if(id==="market:pick"){
  const item=game.items[Number(value)];
  if(!item||!/^\d+$/.test(value))return reply("Item not found.");
  return privateMenu("**"+item.name+"** • Tier "+item.tier+" • Normal base "+fmt(item.value)+" G",[menuRow("market:quality:"+value,"Select quality",qualityOptions)]);
 }
 if(id.startsWith("market:quality:")){
  const ix=id.split(":")[2],item=game.items[Number(ix)];
  if(!item||!qualityOptions.some(x=>x.value===value))return reply("Invalid selection.");
  return privateMenu("**"+item.name+" — "+value+"**",[menuRow("market:currency:"+ix+":"+value,"Select currency",currencyOptions)]);
 }
 if(id.startsWith("market:currency:")){
  const [, ,ix,q]=id.split(":"),item=game.items[Number(ix)];
  if(!item||!qualityOptions.some(x=>x.value===q)||!currencyOptions.some(x=>x.value===value))return reply("Invalid selection.");
  return privateMenu("**"+item.name+" — "+q+" — "+value+"**",[{type:1,components:[{type:2,style:1,label:"View price advice",custom_id:"market:history:"+ix+":"+q+":"+value},{type:2,style:2,label:"Report asking price",custom_id:"market:report:"+ix+":"+q+":"+value},{type:2,style:2,label:"Watch item",custom_id:"market:watch-add:"+ix+":"+q+":"+value},{type:2,style:2,label:"Unwatch",custom_id:"market:watch-remove:"+ix+":"+q+":"+value},{type:2,style:1,label:"Set price alert",custom_id:"market:alert:"+ix+":"+q+":"+value}]}]);
 }
 if(id.startsWith("market:alert:")){
 const [, ,ix,q,c]=id.split(":");
 if(!game.items[Number(ix)]||!qualityOptions.some(x=>x.value===q)||!currencyOptions.some(x=>x.value===c))return reply("Invalid selection.");
 return Response.json({type:9,data:{custom_id:"market:alert-submit:"+ix+":"+q+":"+c,title:"Set one-time DM price alert",components:[{type:1,components:[{type:4,custom_id:"direction",label:"Direction: below or above",style:1,required:true,max_length:5}]},{type:1,components:[{type:4,custom_id:"target",label:"Target price per item",style:1,required:true,max_length:16}]}]}});
 }
 if(id.startsWith("market:report:")){
  const [, ,ix,q,c]=id.split(":");
  if(!game.items[Number(ix)]||!qualityOptions.some(x=>x.value===q)||!currencyOptions.some(x=>x.value===c))return reply("Invalid selection.");
  return Response.json({type:9,data:{custom_id:"market:submit:"+ix+":"+q+":"+c,title:"Report asking price",components:[{type:1,components:[{type:4,custom_id:"price",label:"Price per item (whole number)",style:1,required:true,max_length:16}]}]}});
 }
 return null;
}
// Guided searches for dashboard forms, using stable names rather than array indexes.
const guidedFields={market:"item",craft:"item",hero:"hero_class",skill:"name"};
const guidedSources={market:()=>game.items,craft:()=>game.items,hero:()=>classChoices,skill:()=>game.skills};
function guidedSearchModal(action){
 return Response.json({type:9,data:{custom_id:"guide:search:"+action,title:"Search "+(action==="hero"?"hero class":action==="skill"?"skill":"item"),components:[{type:1,components:[{type:4,custom_id:"query",label:"Type part of the name",style:1,required:true,min_length:1,max_length:100}]}]}});
}
function guidedResults(action,query){
 const hits=suggest(guidedSources[action](),query);
 if(!hits.length)return reply("No matches. Open the dashboard and try another search.");
 return privateMenu("**Choose a match** — up to 25 results.",[menuRow("guide:pick:"+action,"Select a result",hits.map(x=>({label:x.name,value:x.value})))]);
}
function selectedModal(action,value){
 const f=forms[action],field=guidedFields[action];
 return Response.json({type:9,data:{custom_id:"merchant:submit:"+action,title:f.title,components:f.fields.map(([id,label,placeholder,required])=>({type:1,components:[{type:4,custom_id:id,label,style:1,required,max_length:id==="skills"?300:100,...(id===field?{value}:placeholder?{placeholder}:{})}]}))}});
}
function guidedFlow(i){
 const id=i.data?.custom_id??"";
 if(i.type===3&&id.startsWith("merchant:open:")){
 const action=id.slice(14);
 if(Object.hasOwn(guidedFields,action))return guidedSearchModal(action);
 }
 if(i.type===5&&id.startsWith("guide:search:")){
 const action=id.slice(13);
 if(!Object.hasOwn(guidedFields,action))return reply("Unknown search.");
 return guidedResults(action,i.data.components?.[0]?.components?.[0]?.value??"");
 }
 if(i.type===3&&id.startsWith("guide:pick:")){
 const action=id.slice(11),value=i.data.values?.[0];
 if(!Object.hasOwn(guidedFields,action)||!guidedSources[action]().some(x=>x.name===value))return reply("Invalid selection. Please search again.");
 if(action==="skill"){
 const matches=game.skills.filter(x=>norm(x.name)===norm(value));
 return reply(("**"+value+"**\n"+matches.slice(0,6).map(x=>"Tier "+x.tier+" • "+x.rarity+": "+x.effect+"\nClasses: "+x.classes).join("\n\n")).slice(0,1900));
 }
 return selectedModal(action,value);
 }
 return null;
}

// Stateless private build wizard. Skill indices are scoped to a data fingerprint;
// reject stale selections when the weekly data import changes skill ordering.
const skillVersion=(()=>{let n=2166136261;for(const s of game.skills){for(const c of s.name+"|"+s.tier+"|"+s.classes)n=Math.imul(n^c.charCodeAt(0),16777619);}return (n>>>0).toString(36);})();
const goals=["tank","damage","evasion"];
const buttonRow=components=>({type:1,components});
const btn=(label,id,style=2)=>({type:2,label,custom_id:id,style});
const stateId=(c,g,ids)=>[skillVersion,c,g,ids.join(".")||"-"].join(":");
function decodeBuild(s){
 const [v,c,g,raw]=s.split(":");
 if(v!==skillVersion||!classChoices[Number(c)]||!goals.includes(g)||!/^(-|\d+(\.\d+){0,3})$/.test(raw))return null;
 const ids=raw==="-"?[]:raw.split(".").map(Number),name=classChoices[Number(c)].name;
 const allowed=new Set(eligibleSkills(game,name));
 if(new Set(ids).size!==ids.length||ids.some(ix=>!allowed.has(game.skills[ix])))return null;
 return {c:Number(c),g,ids,name};
}
function buildPanel(b){
 const state=stateId(b.c,b.g,b.ids);
 return privateMenu("**"+b.name+" — "+b.g+" build**\n"+(b.ids.length?b.ids.map((ix,j)=>(j+1)+". "+game.skills[ix].name).join("\n"):"No skills selected.")+"\n"+b.ids.length+"/4 skills selected.",[buttonRow([...(b.ids.length<4?[btn("Add skill","hb:add:"+state,1)]:[]),...(b.ids.length?[btn("Undo last","hb:undo:"+state)]:[]),btn("Analyze build","hb:done:"+state,1),btn("Save hero","hb:save:"+state,1)])]);
}
function buildFlow(i){
 const id=i.data?.custom_id??"",value=i.data?.values?.[0];
 if(i.type===3&&id==="merchant:open:craft-top"){
 const tiers=[...new Set(game.items.map(x=>x.tier))].sort((a,b)=>a-b).slice(0,25);
 return privateMenu("**Crafting rankings** — choose a tier.",[menuRow("ct:tier","Select tier",tiers.map(t=>({label:"Tier "+t,value:String(t)})))]);
 }
 if(i.type===3&&id==="ct:tier"){
 const tier=Number(value),types=[...new Set(game.items.filter(x=>x.tier===tier).map(x=>x.type))].sort();
 if(!types.length)return reply("No items in that tier.");
 return craftingTypes(tier,0);
 }
 if(i.type===3&&id.startsWith("ct:page:")){
 const [, ,t,p]=id.split(":");return craftingTypes(Number(t),Number(p));
 }
 if(i.type===3&&id.startsWith("ct:type:")){
 const tier=Number(id.split(":")[2]),type=value;
 const items=game.items.filter(x=>x.tier===tier&&(type==="__all__"||x.type===type)).sort((a,b)=>b.value/b.seconds-a.value/a.seconds).slice(0,10);
 if(!items.length)return reply("No matching items.");
 return reply("**Tier "+tier+" — "+(type==="__all__"?"All types":type)+"**\n"+items.map((x,j)=>(j+1)+". "+x.name+" — "+fmt(x.value/x.seconds*60)+" G/min").join("\n")+"\nGross base value before costs, upgrades and market prices.");
 }
 if(i.type===3&&id==="guide:pick:hero"){
 const c=classChoices.findIndex(x=>x.name===value);
 if(c<0)return reply("Invalid class.");
 return privateMenu("**"+value+"** — choose build goal.",[menuRow("hb:goal:"+c,"Select goal",goals.map(g=>({label:g[0].toUpperCase()+g.slice(1),value:g})))]);
 }
 if(i.type===3&&id.startsWith("hb:goal:")){
 const c=Number(id.split(":")[2]);
 if(!classChoices[c]||!goals.includes(value))return reply("Invalid selection.");
 return buildPanel({c,g:value,ids:[],name:classChoices[c].name});
 }
 if(!id.startsWith("hb:"))return null;
 const action=id.split(":")[1],state=id.split(":").slice(2).join(":"),b=decodeBuild(state);
 if(!b)return reply("This build selection expired. Start a new build.");
 if(i.type===3&&action==="save")return Response.json({type:9,data:{custom_id:"hr:save:"+state,title:"Save hero to your roster",components:[{type:1,components:[{type:4,custom_id:"nickname",label:"Hero name or nickname",style:1,required:true,max_length:60}]}]}});
 if(i.type===3&&action==="add"&&b.ids.length<4)return Response.json({type:9,data:{custom_id:"hb:search:"+state,title:"Search eligible skills",components:[{type:1,components:[{type:4,custom_id:"query",label:"Part of skill name",style:1,required:true,min_length:1,max_length:100}]}]}});
 if(i.type===5&&action==="search"){
 const query=i.data.components?.[0]?.components?.[0]?.value??"";
 const pool=eligibleSkills(game,b.name).filter(s=>!b.ids.includes(game.skills.indexOf(s)));
 const hits=suggest(pool,query);
 if(!hits.length)return privateMenu("No eligible matches. Try another search.",[buttonRow([btn("Search again","hb:add:"+state,1),btn("Back","hb:back:"+state)])]);
 return privateMenu("**Select an eligible skill**",[menuRow("hb:pick:"+state,"Choose skill",hits.map(x=>{const s=pool.find(s=>s.name===x.name);return {label:s.name,value:String(game.skills.indexOf(s)),description:("T"+s.tier+" · "+s.rarity+" · "+s.effect).slice(0,100)};})),buttonRow([btn("Back","hb:back:"+state)])]);
 }
 if(i.type===3&&action==="pick"){
 const ix=Number(value),s=game.skills[ix];
 if(b.ids.length>=4||b.ids.includes(ix)||!eligibleSkills(game,b.name).includes(s))return reply("Invalid skill.");
 return buildPanel({...b,ids:[...b.ids,ix]});
 }
 if(i.type===3&&action==="undo")return buildPanel({...b,ids:b.ids.slice(0,-1)});
 if(i.type===3&&action==="back")return buildPanel(b);
 if(i.type===3&&action==="done")return reply(analyzeHero(game,{hero_class:b.name,goal:b.g,skills:b.ids.map(ix=>game.skills[ix].name).join(",")}));
 return reply("Unknown build action.");
}
function craftingTypes(tier,page){
 const types=[...new Set(game.items.filter(x=>x.tier===tier).map(x=>x.type))].sort();
 if(!types.length||!Number.isInteger(page)||page<0||page*24>=types.length)return reply("Invalid filter.");
 const rows=[menuRow("ct:type:"+tier,"Select item type",[{label:"All types",value:"__all__"},...types.slice(page*24,page*24+24).map(t=>({label:t.slice(0,100),value:t}))])];
 const buttons=[];if(page>0)buttons.push(btn("Previous","ct:page:"+tier+":"+(page-1)));if((page+1)*24<types.length)buttons.push(btn("Next","ct:page:"+tier+":"+(page+1)));if(buttons.length)rows.push(buttonRow(buttons));
 return privateMenu("**Tier "+tier+"** — choose item type.",rows);
}
const hex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
export default {async fetch(req,env,ctx){
 if(new URL(req.url).pathname==="/market-notifications"){
 if(req.method!=="POST"||!env.MARKET_DB)return new Response("Not available",{status:404});
 // Verify the supplied bot credential against Discord; never store or log it.
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bot "))return new Response("Unauthorized",{status:401});
 const check=await fetch("https://discord.com/api/v10/users/@me",{headers:{Authorization:auth}});
 if(!check.ok||(await check.json()).id!=="1579181972268519637")return new Response("Unauthorized",{status:401});
 const body=await req.json();
 if(body.action==="ack"){await acknowledgeAlert(env.MARKET_DB,body.alert);return Response.json({ok:true});}
 if(body.action==="scan")return Response.json(await notificationBatch(env.MARKET_DB));
 return new Response("Invalid action",{status:400});
 }
 if(req.method==="GET")return Response.json({service:"Guild Quartermaster",ready:!!env.DISCORD_PUBLIC_KEY,items:game.items.length,skills:game.skills.length,version:"arena-public-12",marketDatabase:!!env.MARKET_DB});
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const raw=await req.text(), sig=req.headers.get("X-Signature-Ed25519")||"", ts=req.headers.get("X-Signature-Timestamp")||"";
 console.log("Discord POST received",JSON.stringify({hasSignature:!!sig,hasTimestamp:!!ts,bodyLength:raw.length}));
 try{
 const publicKey=(env.DISCORD_PUBLIC_KEY||"").trim();
 if(!/^[a-f0-9]{128}$/i.test(sig))throw Error("Missing or malformed signature header");
 if(!/^[a-f0-9]{64}$/i.test(publicKey))throw Error("Missing or malformed public key");
 if(!/^\d+$/.test(ts))throw Error("Missing or malformed timestamp");
 const age=Date.now()/1000-Number(ts);
 if(Math.abs(age)>300)throw Error("Timestamp outside permitted window; age seconds: "+Math.round(age));
 const key=await crypto.subtle.importKey("raw",hex(publicKey),{name:"Ed25519"},false,["verify"]);
 if(!await crypto.subtle.verify("Ed25519",key,hex(sig),new TextEncoder().encode(ts+raw)))throw Error("Cryptographic verification failed");
 }catch(err){console.warn("Discord signature rejected",String(err));return new Response("Invalid signature",{status:401});}
 let i;try{i=JSON.parse(raw)}catch{return new Response("Invalid JSON",{status:400});}
 console.log("Discord verified interaction",JSON.stringify({type:i.type,command:i.data?.name,guild:i.guild_id??i.guild?.id}));
 if(i.type===1)return Response.json({type:1});
 if(i.type===4){
 const guild=i.guild_id??i.guild?.id;
 if(guild!=="1579171895067152406"){console.warn("Autocomplete guild mismatch");return choices([]);}
 try{
 const f=(i.data?.options||[]).find(x=>x.focused);
 const result=i.data.name==="hero"&&f?.name==="hero_class"?suggest(classChoices,f.value):suggest(i.data.name==="skill"?game.skills:game.items,f?.value??"");
 console.log("Autocomplete response",JSON.stringify({command:i.data?.name,focused:f?.name,count:result.length}));
 return choices(result);
 }catch(err){console.error("Autocomplete failed",String(err));return choices([]);}
 }
 if((i.guild_id??i.guild?.id)!=="1579171895067152406")return reply("This tool is only available in the configured guild.");
 const arenaId=i.data?.custom_id??"";
 if([3,5].includes(i.type)&&(arenaId==="merchant:open:arena"||arenaId.startsWith("ar:"))){
 const m=arenaModal(i);if(m)return m;
 if(!env.MARKET_DB)return reply("Arena database is not connected.");
 ctx.waitUntil((async()=>{
 let payload;
 try{payload=await arenaAction(env.MARKET_DB,i,game,env);}
 catch(err){payload={content:String(err.message||"Arena error").slice(0,300),components:[],allowed_mentions:{parse:[]}};}
 const url="https://discord.com/api/v10/webhooks/"+i.application_id+"/"+i.token+"/messages/@original";
 for(let j=0;j<3;j++){const r=await fetch(url,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});if(r.ok)break;if(r.status!==404){console.error("Arena reply failed",r.status);break;}await new Promise(r=>setTimeout(r,300*(j+1)));}
 })());
 return Response.json({type:5,data:{flags:64}});
 }
 const rosterId=i.data?.custom_id??"";
 if((i.type===3&&(rosterId==="merchant:open:hero-roster"||rosterId==="merchant:open:team-builder"||rosterId.startsWith("hr:")))||(i.type===5&&rosterId.startsWith("hr:save:"))){
 if(!env.MARKET_DB)return reply("Hero storage is not connected.");
 const action=rosterId==="merchant:open:hero-roster"?"list":rosterId==="merchant:open:team-builder"?"team-home":rosterId.split(":")[1];
 if(!["save","list","view","show","analyze","delete-confirm","delete","team-home","team-size","team-profile","team-auto","team-manual","team-selected","team-review"].includes(action))return reply("Unknown roster action.");
 const saved=action==="save"?decodeBuild(rosterId.slice(8)):null;
 if(action==="save"&&(i.type!==5||!saved))return reply("Build expired. Please create it again.");
 ctx.waitUntil((async()=>{
 let payload;
 try{payload=await rosterAction(env.MARKET_DB,i,game,action,saved);}
 catch(err){console.error("Roster operation failed",String(err));payload={content:"Roster unavailable. Try again later.",components:[],allowed_mentions:{parse:[]}};}
 const r=await fetch("https://discord.com/api/v10/webhooks/"+i.application_id+"/"+i.token+"/messages/@original",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
 if(!r.ok)console.error("Roster response delivery failed",r.status);
 })());
 return Response.json({type:5,data:{flags:64}});
 }
 const build=buildFlow(i);if(build)return build;
 const guided=guidedFlow(i);if(guided)return guided;
 if(i.type===3){
 const id=i.data?.custom_id??"";
 const flow=marketFlow(i);if(flow)return flow;
 if(["merchant:open:market-overview","merchant:open:my-reports","merchant:open:my-watchlist","merchant:open:my-alerts","merchant:open:clear-alerts"].includes(id)){
 i={...i,type:2,data:{name:id.slice(14),options:[]}};
 }else if(/^market:(history|watch-add|watch-remove):/.test(id)){
 const [, ,ix,quality,currency]=id.split(":");const item=game.items[Number(ix)];
 if(!item)return reply("Item no longer available.");
 i={...i,type:2,data:{name:id.startsWith("market:history:")?"price-history":id.split(":")[1],options:[{name:"item",value:item.name},{name:"quality",value:quality},{name:"currency",value:currency}]}};
 }else{
 const name=id.startsWith("merchant:open:")?id.slice(14):"";
 return Object.hasOwn(forms,name)?modal(name):reply("Unknown dashboard action.");
 }
 }
 if(i.type===5){
 const id=i.data?.custom_id??"";
 if(id==="merchant:submit:find-market")return marketSearch(i.data.components?.[0]?.components?.[0]?.value??"");
 if(id.startsWith("market:alert-submit:")){
 const [, ,ix,quality,currency]=id.split(":");const item=game.items[Number(ix)];
 const fields=Object.fromEntries((i.data.components||[]).flatMap(r=>r.components||[]).map(x=>[x.custom_id,x.value]));
 if(!item)return reply("Item not found.");
 i={...i,type:2,data:{name:"alert-set",options:Object.entries({item:item.name,quality,currency,target:fields.target,direction:fields.direction}).map(([name,value])=>({name,value}))}};
 }else if(id.startsWith("market:submit:")){
 const [, ,ix,quality,currency]=id.split(":");const item=game.items[Number(ix)];
 const price=Number(i.data.components?.[0]?.components?.[0]?.value);
 if(!item||!Number.isSafeInteger(price)||price<1)return reply("Invalid item or price.");
 i={...i,type:2,data:{name:"price-report",options:[{name:"item",value:item.name},{name:"quality",value:quality},{name:"currency",value:currency},{name:"price",value:price}]}};
 }else{
 const name=id.startsWith("merchant:submit:")?id.slice(16):"";
 if(!Object.hasOwn(forms,name))return reply("Unknown form.");
 try{i={...i,type:2,data:{name,options:modalOptions(i,name)}};}
 catch(err){return reply(String(err.message||err));}
 }
 }
 if(i.type!==2)return reply("Use /market, /craft, /hero or /gems.");
 const o=Object.fromEntries((i.data.options||[]).map(x=>[x.name,x.value]));
 if(["price-report","price-history","market-overview","my-reports","watch-add","watch-remove","my-watchlist","alert-set","my-alerts","clear-alerts"].includes(i.data.name)){
 if(!env.MARKET_DB)return reply("Community database is not connected yet.");
 // Acknowledge immediately; D1 latency cannot exceed Discord's initial response deadline.
 ctx.waitUntil((async()=>{
  let content;
  try{content=await marketCommunity(env,i,o,findItem(o.item));}
  catch(err){console.error("Community market operation failed",String(err));content="Market database unavailable. Try again later.";}
  const r=await fetch("https://discord.com/api/v10/webhooks/"+i.application_id+"/"+i.token+"/messages/@original",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({content,allowed_mentions:{parse:[]}})});
  if(!r.ok)console.error("Community response delivery failed",r.status);
 })());
 return Response.json({type:5,data:{flags:64}});
 }
 const fee=(o.fee??0)/100;
 if(i.data.name==="market"){
 const item=findItem(o.item), base=o.base??item?.value;
 if(!base)return reply("Item not found. Select an official item or enter a base value.");
 const net=o.price*(1-fee), qty=o.quantity??1;
 return reply("**Market Advisor — "+o.item+"**\nListing: "+fmt(o.price)+" G each\nNet per item: "+fmt(net)+" G\nNet total: "+fmt(net*qty)+" G\nListing / base: "+(o.price/base).toFixed(2)+"×\n"+(net>base?"Net exceeds base value.":"Net is at or below base value.")+"\nOfficial normal-quality base value unless overridden; listing price is user supplied. No live market data. Base value is not a guaranteed alternative sale price.");
 }
 if(i.data.name==="craft"){
 const item=findItem(o.item), minutes=o.minutes??(item?.seconds/60), price=o.price??item?.value;
 if(!minutes||!price)return reply("Item not found. Select an official item or enter price and minutes.");
 const cost=o.cost??0;
 const profit=price*(1-fee)-cost, per=profit/minutes;
 return reply("**Crafting Optimizer — "+o.item+"**\nNet profit per craft: "+fmt(profit)+" G\nProfit per minute per slot: "+fmt(per)+" G\nProfit per hour per slot: "+fmt(per*60)+" G\n"+(o.resource? "Profit per selected resource unit: "+fmt(profit/o.resource)+" G\n":"")+"Defaults to official base value and base crafting duration; supply actual costs and duration for personalized results.");
 }
 if(i.data.name==="gems"){
 const gold=o.gold*(1-fee), gems=o.gems*(1-(o.gem_fee??0)/100);
 return reply("**Gem Calculator**\nNet gold: "+fmt(gold)+" G\nNet gems: "+gems.toFixed(2)+"\nBreak-even gold per gem: "+fmt(gold/gems)+" G\nChoose gems if your personal value per gem exceeds this ratio; otherwise choose gold. Fees are user inputs; actual game rounding may differ.");
 }
 if(i.data.name==="skill"){
 const matches=game.skills.filter(x=>norm(x.name)===norm(o.name));
 if(!matches.length)return reply("Skill not found. Try the exact official name.");
 return reply(("**"+matches[0].name+"**\n"+matches.slice(0,6).map(x=>"Tier "+x.tier+" • "+x.rarity+": "+x.effect+"\nClasses: "+x.classes).join("\n\n")).slice(0,1900));
 }
 if(i.data.name==="craft-top"){
 const items=game.items.filter(x=>x.tier===o.tier&&(!o.item_type||norm(x.type)===norm(o.item_type))).sort((a,b)=>b.value/b.seconds-a.value/a.seconds).slice(0,10);
 if(!items.length)return reply("No items match that tier and type.");
 return reply("**Tier "+o.tier+(o.item_type?" • "+o.item_type:"")+" — base gold/minute**\n"+items.map((x,j)=>(j+1)+". "+x.name+" — "+fmt(x.value/x.seconds*60)+" G/min").join("\n")+"\nGross base value, before costs, upgrades and market prices.");
 }
 if(i.data.name==="hero")return reply(analyzeHero(game,o));
 return reply("Unknown command.");
}};
