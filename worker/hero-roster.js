import {analyzeHero} from "./hero-advisor.js";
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
