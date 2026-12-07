import {analyzeHero,rosterMetrics} from "./hero-advisor.js";
const schema="CREATE TABLE IF NOT EXISTS hero_roster (owner TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,hero_class TEXT NOT NULL,goal TEXT NOT NULL,skills TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(owner,id))";
const button=(label,custom_id,style=2)=>({type:2,label,custom_id,style});
const row=components=>({type:1,components});
const response=(content,components=[])=>({content,components,allowed_mentions:{parse:[]}});
async function ownerId(i){
 const uid=i.member?.user?.id??i.user?.id;
 if(!uid)throw Error("Missing user");
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("guild-quartermaster:roster:"+uid));
 return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function rosterAction(db,i,game,action,build){
 await db.prepare(schema).run();
 const owner=await ownerId(i);
 if(action.startsWith("team-"))return teamAction(db,i,game,owner,action);
 const id=i.data?.values?.[0]??i.data?.custom_id?.split(":")[2]??"";
 if(action==="save"){
 const fields=Object.fromEntries((i.data.components||[]).flatMap(r=>r.components||[]).map(x=>[x.custom_id,String(x.value||"").trim()]));
 const name=fields.nickname?.slice(0,60);
 if(!name||!build)return response("Enter a hero name and try again.");
 const skills=build.ids.map(ix=>game.skills[ix].name);
 const key=crypto.randomUUID();
 const r=await db.prepare("INSERT INTO hero_roster(owner,id,name,hero_class,goal,skills,created_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM hero_roster WHERE owner=?)<50").bind(owner,key,name,build.name,build.g,JSON.stringify(skills),Date.now(),owner).run();
 if(!r.meta?.changes)return response("Your roster is full (50 heroes). Remove an entry first.");
 return response("**Hero saved!**\n"+name+" · "+build.name+" · "+build.g+" · "+skills.length+"/4 skills",[row([button("My roster","merchant:open:hero-roster",1)])]);
 }
 if(action==="list"){
 const page=Math.max(0,Math.min(1,Number(i.data?.custom_id?.split(":")[2])||0));
 const rows=(await db.prepare("SELECT id,name,hero_class,goal FROM hero_roster WHERE owner=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?").bind(owner,page*25).all()).results||[];
 if(!rows.length)return response("Your roster is empty. Build a hero using Evaluate hero, then choose Save hero.",[row([button("Create hero","merchant:open:hero",1)])]);
 const options=rows.slice(0,25).map(x=>({label:x.name,value:x.id,description:(x.hero_class+" · "+x.goal).slice(0,100)}));
 const buttons=[button("Create hero","merchant:open:hero",1)];
 if(page)buttons.push(button("Previous","hr:list:0"));
 if(rows.length>25)buttons.push(button("Next","hr:list:1"));
 return response("**My private hero roster** · Page "+(page+1),[row([{type:3,custom_id:"hr:view",placeholder:"Select a saved hero",options}]),row(buttons)]);
 }
 if(!/^[a-f0-9-]{36}$/i.test(id))return response("Invalid hero selection.");
 const hero=await db.prepare("SELECT * FROM hero_roster WHERE owner=? AND id=?").bind(owner,id).first();
 if(!hero)return response("Hero not found in your roster.");
 const skills=JSON.parse(hero.skills);
 if(action==="delete-confirm")return response("Remove **"+hero.name+"** from your roster?",[row([button("Confirm removal","hr:delete:"+id,4),button("Cancel","hr:show:"+id)])]);
 if(action==="delete"){
 await db.prepare("DELETE FROM hero_roster WHERE owner=? AND id=?").bind(owner,id).run();
 return response("Hero removed.",[row([button("My roster","merchant:open:hero-roster",1)])]);
 }
 if(action==="analyze")return response(analyzeHero(game,{hero_class:hero.hero_class,goal:hero.goal,skills:skills.join(",")}),[row([button("Back to hero","hr:show:"+id)])]);
 return response("**"+hero.name+"** · "+hero.hero_class+"\nGoal: "+hero.goal+"\n"+(skills.map((s,j)=>(j+1)+". "+s).join("\n")||"No skills saved.")+"\n"+skills.length+"/4 skills",[row([button("Analyze build","hr:analyze:"+id,1),button("Remove hero","hr:delete-confirm:"+id,4),button("My roster","merchant:open:hero-roster")])]);
}

const teamSizes=[2,3,4,5];
const teamProfiles=["balanced","offense","defense"];
const clean=s=>String(s).replace(/[\\`*_~|>]/g," ").replace(/\n/g," ");
function teamReport(team,profile){
 const counts={fighter:0,rogue:0,spellcaster:0,unknown:0};
 for(const h of team)counts[h.metrics.role]++;
 const lines=team.map((h,j)=>(j+1)+". **"+clean(h.name)+"** · "+h.hero_class+" · "+h.goal+" · "+h.metrics.known+"/"+h.metrics.slots+" recognized skills");
 const hints=[];
 if(!team.some(h=>h.goal==="tank"))hints.push("No tank-goal hero selected; review front-line survivability.");
 if(!team.some(h=>h.goal==="damage"))hints.push("No damage-goal hero selected; review damage output.");
 if(team.some(h=>h.metrics.known<h.metrics.slots))hints.push("Some saved skills are not recognized or eligible in current data.");
 if(team.some(h=>h.metrics.slots===0))hints.push("Some heroes have no saved skills.");
 return response(("**Team — "+profile+" · "+team.length+" heroes**\n"+lines.join("\n")+"\n\nClasses: "+counts.fighter+" fighters · "+counts.rogue+" rogues · "+counts.spellcaster+" spellcasters"+(hints.length?"\n\n"+hints.join("\n"):"")+"\n\nPlanning heuristic only. No level, gear, elemental barriers, champion or quest simulation.").slice(0,1900),[row([button("Team builder","merchant:open:team-builder",1),button("My roster","merchant:open:hero-roster")])]);
}
function suggestTeam(pool,size,profile){
 const selected=[],roles=new Set();
 const value=h=>h.metrics.score+2*h.metrics.known-2*h.metrics.weak;
 const take=predicate=>{
 const candidate=pool.filter(h=>!selected.includes(h)&&predicate(h)).sort((a,b)=>value(b)-value(a)||a.id.localeCompare(b.id))[0];
 if(candidate){selected.push(candidate);roles.add(candidate.metrics.role);}
 };
 if(profile==="balanced"||profile==="defense")take(h=>h.goal==="tank");
 if(selected.length<size)take(h=>h.goal==="damage");
 if(profile==="defense"&&selected.length<size)take(h=>h.goal==="tank"||h.goal==="evasion");
 while(selected.length<size){
 const rest=pool.filter(h=>!selected.includes(h));
 if(!rest.length)break;
 const score=h=>value(h)+(profile==="balanced"&&!roles.has(h.metrics.role)?4:0)+(profile==="offense"&&h.goal==="damage"?5:0)+(profile==="defense"&&h.goal==="tank"?5:0);
 rest.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id));selected.push(rest[0]);roles.add(rest[0].metrics.role);
 }
 return selected;
}
async function teamAction(db,i,game,owner,action){
 const rows=(await db.prepare("SELECT * FROM hero_roster WHERE owner=? ORDER BY created_at DESC,id LIMIT 50").bind(owner).all()).results||[];
 const pool=rows.map(h=>({...h,metrics:rosterMetrics(game,h)}));
 const id=i.data?.custom_id??"",values=i.data?.values??[];
 if(action==="team-home"){
 if(pool.length<2)return response("Save at least two heroes to use the Team Builder.",[row([button("My roster","merchant:open:hero-roster",1)])]);
 return response("**Team Builder** — "+pool.length+" saved heroes. Choose automatic suggestions, manual selection or roster review.",[row([button("Suggest team","hr:team-size",1),button("Choose heroes","hr:team-manual:0",2),button("Review roster","hr:team-review",2)])]);
 }
 if(action==="team-size"){
 const sizes=teamSizes.filter(n=>n<=pool.length);
 if(!sizes.length)return response("Not enough heroes.");
 return response("Choose the number of hero slots (excluding champions).",[row([{type:3,custom_id:"hr:team-profile",placeholder:"Team size",options:sizes.map(n=>({label:n+" heroes",value:String(n)}))}])]);
 }
 if(action==="team-profile"){
 const size=Number(values[0]);if(!teamSizes.includes(size)||size>pool.length)return response("Invalid team size.");
 return response("Choose a planning profile.",[row([{type:3,custom_id:"hr:team-auto:"+size,placeholder:"Team profile",options:teamProfiles.map(p=>({label:p,value:p}))}])]);
 }
 if(action==="team-auto"){
 const size=Number(id.split(":")[2]),profile=values[0];
 if(!teamSizes.includes(size)||size>pool.length||!teamProfiles.includes(profile))return response("Invalid selection.");
 return teamReport(suggestTeam(pool,size,profile),profile);
 }
 if(action==="team-manual"){
 const page=Number(id.split(":")[2])||0;
 if(page<0||page>1)return response("Invalid page.");
 const subset=pool.slice(page*25,page*25+25);
 if(!subset.length)return response("No heroes on this page.");
 const buttons=[button("Team builder","merchant:open:team-builder")];
 if(page>0)buttons.push(button("Previous","hr:team-manual:0"));
 if(pool.length>25&&!page)buttons.push(button("Next","hr:team-manual:1"));
 return response("Select up to five heroes from this page for comparison. Manual selection is limited to one page per team.",[row([{type:3,custom_id:"hr:team-selected",placeholder:"Choose heroes",min_values:1,max_values:Math.min(5,subset.length),options:subset.map(h=>({label:h.name,value:h.id,description:(h.hero_class+" · "+h.goal).slice(0,100)}))}]),row(buttons)]);
 }
 if(action==="team-selected"){
 const selected=pool.filter(h=>values.includes(h.id));
 if(!selected.length||selected.length!==values.length||selected.length>5)return response("Invalid selection.");
 return teamReport(selected,"manual");
 }
 if(action==="team-review"){
 const candidates=pool.filter(h=>h.metrics.weak||h.metrics.known<h.metrics.slots||!h.metrics.slots).sort((a,b)=>b.metrics.weak-a.metrics.weak||a.metrics.known-b.metrics.known).slice(0,12);
 return response(("**Roster review**\n"+(candidates.length?candidates.map(h=>"• "+clean(h.name)+" · "+h.hero_class+" — "+h.metrics.weak+" low-fit skills, "+h.metrics.known+"/"+h.metrics.slots+" recognized").join("\n"):"No low-fit or unrecognized saved skills flagged.")+"\nReview gear, actual stats and skill effects before spending dice. Not a reroll ranking.").slice(0,1900),[row([button("My roster","merchant:open:hero-roster",1)])]);
 }
 return response("Unknown team action.");
}
