import {classChoices,eligibleSkills} from "./hero-advisor.js";
import {BUDGET,slots,slotItems,itemCost,skillCost,enchantCost,evaluate,move,qualities,abilities,role,botMove,trainingState} from "./arena-engine.js";
const schema=[
"CREATE TABLE IF NOT EXISTS arena_public (duel TEXT NOT NULL,kind TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,version INTEGER NOT NULL,PRIMARY KEY(duel,kind))",
"CREATE TABLE IF NOT EXISTS arena_heroes(uid TEXT PRIMARY KEY,build TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0)",
"CREATE TABLE IF NOT EXISTS arena_duels(id TEXT PRIMARY KEY,a TEXT NOT NULL,b TEXT NOT NULL,status TEXT NOT NULL,state TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL)"
];
const row=components=>({type:1,components}),btn=(label,custom_id,style=2)=>({type:2,label,custom_id,style});
const payload=(content,components=[])=>({content,components,allowed_mentions:{parse:[]}});
const menu=(id,placeholder,options,type=3)=>row([{type,custom_id:id,placeholder,...(type===3?{options}:{min_values:1,max_values:1})}]);
const opts=(arr,cost)=>arr.slice(0,25).map(x=>({label:x.name.slice(0,100),value:x.name,description:cost?cost(x)+" BP":undefined}));
const uidOf=i=>i.member?.user?.id??i.user?.id;
const nameOf=i=>String(i.member?.user?.global_name||i.member?.user?.username||"Hero").slice(0,40);
const empty=(cls,name)=>({cls,name,gear:{},skills:[],enchants:[]});
async function load(db,uid){const r=await db.prepare("SELECT build,version FROM arena_heroes WHERE uid=?").bind(uid).first();return r?{build:JSON.parse(r.build),version:r.version}:null;}
async function save(db,uid,old,build){const r=await db.prepare("UPDATE arena_heroes SET build=?,version=version+1 WHERE uid=? AND version=?").bind(JSON.stringify(build),uid,old.version).run();if(!r.meta?.changes)throw Error("Build changed. Open My champion again.");}
function panel(game,h){
 const b=h.build,s=evaluate(game,b,eligibleSkills);
 return payload("**Arena champion — "+b.name+" / "+b.cls+"**\n"+s.cost+"/"+BUDGET+" BP · "+(s.valid?"Ready":"Needs weapon or budget changes")+"\nHP "+s.hp+" · ATK "+s.attack+" · DEF "+s.defense+" · Crit "+Math.round(s.crit*100)+"% · Evade "+Math.round(s.evasion*100)+"%\n"+slots.map(x=>x+": "+(b.gear[x]?b.gear[x]+" ("+(b.quality?.[x]||"Normal")+")":"—")).join("\n")+"\nSkills: "+(b.skills.join(", ")||"—")+"\nEnchantments: "+(b.enchants.join(", ")||"—")+"\nArena-specific stats; not official combat.",[row([btn("Equipment","ar:gear",1),btn("Add skill","ar:skill",1),btn("Add enchant","ar:enchant"),btn("Clear skills","ar:clear-skill"),btn("Clear enchants","ar:clear-enchant")]),row([btn("Change class","ar:class:0"),btn("Item quality","ar:quality-slot"),btn("Arena home","ar:home")])]);
}
function classMenu(page){return payload("Choose class. Changing class resets equipment and skills.",[menu("ar:class-pick","Choose class",opts(classChoices.slice(page*25,page*25+25))),row([btn(page?"Previous":"Next","ar:class:"+(page?0:1))])]);}
function duelPanel(d,uid){
 if(d.status==="cancelled")return payload("Duel cancelled.");
 if(d.status==="pending")return payload("**Duel invitation**\n<@"+d.a+"> challenges <@"+d.b+">. Only the opponent may accept; either participant can cancel.",[row([btn("Accept","ar:accept:"+d.id,1),btn("Cancel","ar:cancel:"+d.id,4)])]);
 const s=JSON.parse(d.state),players=s.players;
 const bar=p=>"█".repeat(Math.ceil(10*p.hp/p.stats.hp))+"░".repeat(10-Math.ceil(10*p.hp/p.stats.hp));
 const text="**Arena duel** · Turn "+(s.round+1)+"\n"+players.map(p=>p.name+" ("+p.cls+") — "+p.hp+"/"+p.stats.hp+" HP\n"+bar(p)+" · Energy "+(p.energy??60)+" · Power CD "+p.cooldown+" · Ability CD "+(p.abilityCooldown??0)).join("\n")+"\n"+(s.history||[s.log]).slice(-5).join("\n")+"\n"+(s.winner?"Result: "+(s.winner==="draw"?"Draw":players.find(p=>p.uid===s.winner)?.name+" wins!"):"Next: "+players[s.turn].name);
 return payload(text,s.winner?[]:[row([btn("Attack","ar:move:"+d.id+":"+d.version+":attack",1),btn("Guard","ar:move:"+d.id+":"+d.version+":guard"),btn("Power","ar:move:"+d.id+":"+d.version+":power",1),btn("Ability","ar:move:"+d.id+":"+d.version+":ability",1),btn("Forfeit","ar:forfeit:"+d.id,4)]),row([btn("Refresh","ar:show:"+d.id)])]);
}
export function arenaModal(i){
 const id=i.data?.custom_id||"";
 if(i.type===3&&/^ar:search:(weapon|body|head|hands|feet|accessory|skill|enchant)$/.test(id)){
 return Response.json({type:9,data:{custom_id:id,title:"Search arena equipment / skill",components:[{type:1,components:[{type:4,custom_id:"query",label:"Part of name",style:1,required:true,max_length:80}]}]}});
 }return null;
}
export async function arenaAction(db,i,game,env){
 await db.batch(schema.map(s=>db.prepare(s)));
 const uid=uidOf(i);if(!uid)throw Error("Missing user.");
 const id=i.data?.custom_id||"",parts=id.split(":"),action=id==="merchant:open:arena"?"home":parts[1],v=i.data?.values?.[0];
 if(action==="home")return payload("**Guild Quartermaster Arena — Alpha**\nOne champion per player, 100 BP, real item and skill names, custom PvP rules. Challenge another player or open your active duels.",[row([btn("My champion","ar:hero",1),btn("Challenge player","ar:challenge",1),btn("My duels","ar:duels"),btn("Training","ar:training",1)])]);
 if(action==="hero"){const h=await load(db,uid);return h?panel(game,h):classMenu(0);}
 if(action==="class")return classMenu(parts[2]==="1"?1:0);
 if(action==="class-pick"){
  if(!classChoices.some(x=>x.name===v))throw Error("Invalid class.");
  const old=await load(db,uid),b=empty(v,nameOf(i));
  if(old)return payload("Change class to "+v+"? This resets your champion build, not active duels.",[row([btn("Confirm reset","ar:reset:"+classChoices.findIndex(x=>x.name===v)+":"+old.version,4),btn("Cancel","ar:hero")])]);
  await db.prepare("INSERT OR IGNORE INTO arena_heroes(uid,build) VALUES(?,?)").bind(uid,JSON.stringify(b)).run();return panel(game,await load(db,uid));
 }
 if(action==="reset"){const cls=classChoices[Number(parts[2])]?.name,h=await load(db,uid);if(!cls||!h||h.version!==Number(parts[3]))throw Error("Build changed.");await save(db,uid,h,empty(cls,nameOf(i)));return panel(game,await load(db,uid));}
 if(action==="training")return payload("Choose a training difficulty. Rule-based opponent.",[menu("ar:train-start","Difficulty",["easy","normal","hard"].map(x=>({label:x,value:x})))]);
 if(action==="train-start"){
 const h=await load(db,uid);if(!h)throw Error("Create your champion first.");const stats=evaluate(game,h.build,eligibleSkills);if(!stats.valid)throw Error("Equip a weapon and stay within budget.");const state=trainingState({uid,name:h.build.name,cls:h.build.cls,stats},v),key=crypto.randomUUID();
 const r=await db.prepare("INSERT INTO arena_duels(id,a,b,status,state,updated) SELECT ?,?,'BOT','active',?,? WHERE NOT EXISTS(SELECT 1 FROM arena_duels WHERE a=? AND b='BOT' AND status='active')").bind(key,uid,JSON.stringify(state),Date.now(),uid).run();if(!r.meta?.changes)throw Error("Finish or forfeit your current training duel first.");return duelPanel({id:key,a:uid,b:"BOT",status:"active",state:JSON.stringify(state),version:0},uid);
 }
 if(action==="challenge")return payload("Choose your opponent. Both players need a valid champion.",[menu("ar:challenge-pick","Choose player",[],5)]);
 if(action==="challenge-pick"){
  if(!/^\d{17,20}$/.test(v||"")||v===uid)throw Error("Choose another player.");
  const a=await load(db,uid),b=await load(db,v);
  if(!a||!b||!evaluate(game,a.build,eligibleSkills).valid||!evaluate(game,b.build,eligibleSkills).valid)throw Error("Both players need a valid champion.");
  const key=crypto.randomUUID(),now=Date.now();
  const r=await db.prepare("INSERT INTO arena_duels(id,a,b,status,state,updated) SELECT ?,?,?,'pending','{}',? WHERE NOT EXISTS(SELECT 1 FROM arena_duels WHERE status IN ('pending','active') AND ((a=? AND b=?) OR (a=? AND b=?)))").bind(key,uid,v,now,uid,v,v,uid).run();
  if(!r.meta?.changes)throw Error("You already have an open duel together.");
  const d=await db.prepare("SELECT * FROM arena_duels WHERE id=?").bind(key).first();
  const published=await publishBattle(db,env,d,true);
  return payload("Challenge created. "+(published?"Invitation posted in the duel lobby.":"Your opponent can accept in My Duels (public posting unavailable)."),[row([btn("My duels","ar:duels",1)])]);
 }
 if(action==="duels"){
  const ds=(await db.prepare("SELECT id,a,b,status FROM arena_duels WHERE (a=? OR b=?) AND status IN ('pending','active','finished') ORDER BY updated DESC LIMIT 25").bind(uid,uid).all()).results||[];
  if(!ds.length)return payload("No duels yet.",[row([btn("Challenge player","ar:challenge",1)])]);
  return payload("**My duels**",[menu("ar:duel-pick","Choose duel",ds.map(d=>({label:d.status+" · "+d.id.slice(0,8),value:d.id,description:d.b==="BOT"?"Training opponent":"Opponent ID "+(d.a===uid?d.b:d.a)})))]);
 }
 if(["duel-pick","show","accept","cancel","move","forfeit"].includes(action)){
  const key=action==="duel-pick"?v:parts[2];
  const d=await db.prepare("SELECT * FROM arena_duels WHERE id=? AND (a=? OR b=?)").bind(key,uid,uid).first();if(!d)throw Error("Duel not found.");
  if(action==="duel-pick"||action==="show")return duelPanel(d,uid);
  let status=d.status,state=JSON.parse(d.state);
  if(action==="cancel"){if(status!=="pending")throw Error("Cannot cancel.");status="cancelled";}
  else if(action==="accept"){
   if(uid!==d.b||status!=="pending")throw Error("Only the challenged player may accept.");
   const hs=await Promise.all([load(db,d.a),load(db,d.b)]);if(hs.some(x=>!x))throw Error("Champion missing.");
   const players=hs.map((h,j)=>{const stats=evaluate(game,h.build,eligibleSkills);if(!stats.valid)throw Error("Invalid champion.");return {uid:j?d.b:d.a,name:h.build.name,cls:h.build.cls,stats,hp:stats.hp,cooldown:0,guard:false};});
   state={players,turn:crypto.getRandomValues(new Uint8Array(1))[0]%2,round:0,log:"Duel started!",history:["Duel started!"],winner:null};status="active";
  }else if(action==="forfeit"){
   if(status!=="active")throw Error("Duel not active.");state.winner=uid===d.a?d.b:d.a;state.log="A player forfeited.";status="finished";
  }else{
   if(status!=="active"||Number(parts[3])!==d.version)throw Error("Stale turn. Refresh the duel.");
   state=move(state,uid===d.a?0:1,parts[4]);if(state.training&&!state.winner&&state.turn===1)state=move(state,1,botMove(state,state.training));if(state.winner)status="finished";
  }
  const r=await db.prepare("UPDATE arena_duels SET status=?,state=?,version=version+1,updated=? WHERE id=? AND version=?").bind(status,JSON.stringify(state),Date.now(),key,d.version).run();
  if(!r.meta?.changes)throw Error("Duel changed. Refresh.");
  const updated={...d,status,state:JSON.stringify(state),version:d.version+1};
  if(d.b!=="BOT")await publishBattle(db,env,updated,false);
  return status==="cancelled"?payload("Duel cancelled."):duelPanel(updated,uid);
 }
 const h=await load(db,uid);if(!h)throw Error("Create your champion first.");
 if(action==="quality-slot"){const equipped=slots.filter(s=>h.build.gear[s]);if(!equipped.length)throw Error("Equip an item first.");return payload("Choose item to upgrade.",[menu("ar:quality-pick","Equipment slot",equipped.map(s=>({label:s,value:s})))]);}
 if(action==="quality-pick"){if(!slots.includes(v)||!h.build.gear[v])throw Error("Invalid slot.");return payload("Each quality step adds 3 BP and 12% tier-based stats.",[menu("ar:quality-set:"+v+":"+h.version,"Quality",qualities.map(x=>({label:x,value:x})))]);}
 if(action==="gear")return payload("Select equipment slot.",[menu("ar:slot","Equipment slot",slots.map(s=>({label:s,value:s})))]);
 if(action==="slot")return payload("Choose how to change "+v+".",[row([btn("Search item","ar:search:"+v,1),btn("Unequip","ar:unequip:"+v,4)])]);
 if(action==="skill"||action==="enchant")return payload("Search by name.",[row([btn("Search","ar:search:"+action,1)])]);
 if(action==="search"&&i.type===5){
  const kind=parts[2],q=String(i.data.components?.[0]?.components?.[0]?.value||"").toLowerCase().trim();
  const source=kind==="skill"?eligibleSkills(game,h.build.cls):kind==="enchant"?game.skills.filter(x=>x.type==="Enchantment"):slotItems(game,kind);
  const hits=[...new Map(source.filter(x=>x.name.toLowerCase().includes(q)&&x.name.length<=100).map(x=>[x.name,x])).values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(0,25);
  if(!hits.length)return payload("No matches.",[row([btn("Try again","ar:search:"+kind,1)])]);
  return payload("Select a match.",[menu("ar:equip:"+kind+":"+h.version,"Choose",opts(hits,kind==="skill"?skillCost:kind==="enchant"?()=>enchantCost:itemCost))]);
 }
 const b=structuredClone(h.build);
 if(action==="quality-set"){if(Number(parts[3])!==h.version||!slots.includes(parts[2])||!b.gear[parts[2]]||!qualities.includes(v))throw Error("Invalid or stale quality selection.");b.quality={...b.quality,[parts[2]]:v};}
 else if(action==="equip"){
  if(Number(parts[3])!==h.version)throw Error("Build changed; search again.");
  const kind=parts[2];
  if(kind==="skill"){if(b.skills.length>=4||b.skills.includes(v))throw Error("Four unique skills maximum.");b.skills.push(v);}
  else if(kind==="enchant"){if(b.enchants.length>=2||b.enchants.includes(v))throw Error("Two unique enchantments maximum.");b.enchants.push(v);}
  else if(slots.includes(kind)){b.gear[kind]=v;b.quality={...b.quality,[kind]:"Normal"};}else throw Error("Unknown slot.");
 }else if(action==="unequip"&&slots.includes(parts[2]))delete b.gear[parts[2]];
 else if(action==="clear-skill")b.skills=[];
 else if(action==="clear-enchant")b.enchants=[];
 else throw Error("Unknown arena action.");
 if(evaluate(game,b,eligibleSkills).cost>BUDGET)throw Error("Over 100 BP. Remove or replace equipment or skills first.");
 await save(db,uid,h,b);return panel(game,await load(db,uid));
}

async function publishBattle(db,env,d,invite){
 if(!env?.DISCORD_TOKEN)return false;
 try{
 const api="https://discord.com/api/v10",headers={Authorization:"Bot "+env.DISCORD_TOKEN,"Content-Type":"application/json"};
 const call=async(method,path,body)=>{
  const r=await fetch(api+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error("Discord public message status "+r.status);
  return r.json();
 };
 const channels=await call("GET","/guilds/1579171895067152406/channels");
 const cat=channels.find(c=>c.type===4&&c.name==="⚔️ GUILD ARENA");
 if(!cat)return false;
 const post=async(kind,body)=>{
  const channel=channels.find(c=>c.parent_id===cat.id&&c.name===kind&&c.type===0);
  if(!channel)return false;
  const old=await db.prepare("SELECT * FROM arena_public WHERE duel=? AND kind=?").bind(d.id,kind).first();
  if(old&&old.version>=d.version)return true;
  if(old){await call("PATCH","/channels/"+old.channel+"/messages/"+old.message,body);
   await db.prepare("UPDATE arena_public SET version=? WHERE duel=? AND kind=? AND version<?").bind(d.version,d.id,kind,d.version).run();
  }else{
   const msg=await call("POST","/channels/"+channel.id+"/messages",{...body,nonce:d.id.replace(/-/g,"").slice(0,20)+ (kind==="duel-lobby"?"i":"b"),enforce_nonce:true});
   await db.prepare("INSERT OR IGNORE INTO arena_public VALUES(?,?,?,?,?)").bind(d.id,kind,channel.id,msg.id,d.version).run();
  }return true;
 };
 if(invite)return await post("duel-lobby",{...duelPanel(d),allowed_mentions:{parse:[],users:[d.b]}});
 const lobby=await db.prepare("SELECT * FROM arena_public WHERE duel=? AND kind='duel-lobby'").bind(d.id).first();
 if(lobby)await post("duel-lobby",payload("Duel: <@"+d.a+"> vs <@"+d.b+"> — "+d.status+"."));
 if(d.status==="cancelled")return true;
 const state=JSON.parse(d.state),next=state.players[state.turn]?.uid;
 const body=duelPanel(d);
 // Mention only the participant whose turn it is; no mass mentions.
 if(d.status==="active"&&next)body.content+="\nYour turn: <@"+next+">";
 const ok=await post("battle-arena",body);
 if(ok&&d.status==="active"&&next){
  const channel=channels.find(c=>c.parent_id===cat.id&&c.name==="battle-arena");
  const m=await db.prepare("SELECT message FROM arena_public WHERE duel=? AND kind='battle-arena'").bind(d.id).first();
  await call("POST","/channels/"+channel.id+"/messages",{content:"<@"+next+"> your Arena turn is ready: https://discord.com/channels/1579171895067152406/"+channel.id+"/"+m.message,allowed_mentions:{parse:[],users:[next]},nonce:d.id.replace(/-/g,"").slice(0,16)+String(d.version),enforce_nonce:true});
 }
 return ok;
 }catch(err){console.error("Arena public delivery",String(err.message));return false;}
}
