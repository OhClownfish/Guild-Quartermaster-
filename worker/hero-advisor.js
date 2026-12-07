// Heuristic role fit; not a simulated combat rating or official tier list.
const norm=s=>String(s??"").trim().toLowerCase();
const groups={
 fighter:[["Soldier","Mercenary"],["Barbarian","Chieftain"],["Knight","Lord"],["Ranger","Warden"],["Samurai","Daimyo"],["Berserker","Jarl"],["Dark Knight","Death Knight"],["Velite","Praetorian"]],
 rogue:[["Thief","Trickster"],["Monk","Grandmaster"],["Musketeer","Conquistador"],["Wanderer","Pathfinder"],["Ninja","Sensei"],["Dancer","Acrobat"]],
 spellcaster:[["Mage","Archmage"],["Cleric","Bishop"],["Druid","Arch Druid"],["Sorcerer","Warlock"],["Spellblade","Spellknight"],["Geomancer","Astramancer"],["Chronomancer","Fateweaver"]]
};
const classes=Object.entries(groups).flatMap(([role,pairs])=>pairs.flatMap(pair=>pair.map((name,j)=>({name,role,promoted:j===1}))));
export const classChoices=classes.map(x=>({name:x.name,value:x.name}));
function eligible(skill,c){
 if(skill.type!=="Hero")return false;
 if(norm(skill.promotion)==="yes"&&!c.promoted)return false;
 const tokens=skill.classes.split(",").map(norm);
 const plural={fighter:"fighters",rogue:"rogues",spellcaster:"spellcasters"}[c.role];
 return tokens.includes(norm(c.name))||tokens.includes("all classes")||tokens.includes("all "+plural)||(c.promoted&&(tokens.includes("all promoted classes")||tokens.includes("all promoted "+plural)));
}
function tags(effect){
 const s=norm(effect);
 return {attack:/\battack\b|\bweapon\b/.test(s),defense:/\bdefen[cs]e\b/.test(s),health:/\bhealth\b|\bhp\b|mana shield/.test(s),evasion:/\bevasion\b/.test(s),critChance:/critical hit chance|critical chance/.test(s),critDamage:/critical hit damage|critical damage/.test(s),utility:/resting|experience|\bxp\b|break chance|survive|heal|threat/.test(s)};
}
function fit(t,goal){
 const weights=goal==="tank"?{defense:3,health:3,evasion:2,utility:1,attack:1}:goal==="evasion"?{evasion:3,health:2,attack:2,defense:1,critChance:1,critDamage:1}:{attack:3,critChance:2,critDamage:2,health:1,defense:1,evasion:1};
 return Object.entries(weights).reduce((a,[k,v])=>a+(t[k]?v:0),0);
}
export function analyzeHero(game,o){
 const c=classes.find(x=>norm(x.name)===norm(o.hero_class));
 if(!c)return "Unknown hero class. Use an official class name (e.g. Knight, Dancer, Geomancer).";
 const goal=norm(o.goal)||(c.role==="fighter"?"tank":"damage");
 if(!["tank","damage","evasion"].includes(goal))return "Choose tank, damage or evasion.";
 const names=String(o.skills||"").split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean).slice(0,4);
 const entries=names.map(name=>{
  const rows=game.skills.filter(x=>norm(x.name)===norm(name)&&x.type==="Hero");
  const s=rows.find(x=>eligible(x,c));
  if(!s)return {name,status:rows.length?"Not listed for this class/promotion":"Not found among rollable hero skills"};
  const t=tags(s.effect),score=fit(t,goal);
  return {name:s.name,s,t,score,status:score>=3?"Strong role fit":score>=1?"Situational role fit":"Low direct role fit"};
 });
 const known=entries.filter(x=>x.s);
 const coverage=Object.keys(tags("")).filter(k=>known.some(x=>x.t[k]));
 const weak=known.filter(x=>x.score<=1).sort((a,b)=>a.score-b.score);
 const hints=[];
 if(goal==="damage"&&coverage.includes("critDamage")&&!coverage.includes("critChance"))hints.push("Critical damage is present but no listed skill adds critical chance; check innate and gear crit before investing.");
 if(goal==="tank"&&!coverage.some(x=>["health","defense","evasion"].includes(x)))hints.push("No listed defensive stat coverage; review survivability.");
 if(goal==="evasion"&&!coverage.includes("evasion"))hints.push("No listed evasion skill; check class innate and gear first.");
 const candidates=game.skills.filter(s=>eligible(s,c)&&Number(s.tier)===1&&!names.some(n=>norm(n)===norm(s.name))).map(s=>({s,t:tags(s.effect)})).map(x=>({...x,score:fit(x.t,goal)})).filter(x=>x.score>=3).sort((a,b)=>b.score-a.score||a.s.name.localeCompare(b.s.name)).slice(0,4);
 const lines=["**Hero Advisor — "+c.name+"**",c.role+" · "+(c.promoted?"promoted":"base class")+" · "+goal+" goal","",...entries.map(x=>"• **"+x.name+"** — "+x.status+(x.s?" ("+x.s.rarity+", T"+x.s.tier+")\n  "+x.s.effect:""))];
 if(!entries.length)lines.push("Enter up to four comma-separated skill names to review your build.");
 if(hints.length)lines.push("","**Synergy checks**",...hints);
 if(weak.length)lines.push("","**Review first:** "+weak.map(x=>x.name).join(", ")+". Low role fit alone is not a reason to spend dice.");
 if(candidates.length)lines.push("","**Eligible tier-1 skills to compare:** "+candidates.map(x=>x.s.name).join(", "));
 lines.push("","Role-fit heuristic based on official effect text, not an official ranking. Gear, caps, innate skills, quest and skill upgrade potential are not simulated.");
 return lines.join("\n").slice(0,1900);
}

export function eligibleSkills(game,name){const c=classes.find(x=>norm(x.name)===norm(name));return c?game.skills.filter(s=>eligible(s,c)):[];}

export function rosterMetrics(game,hero){
 const c=classes.find(x=>norm(x.name)===norm(hero.hero_class));
 if(!c)return {role:"unknown",score:0,known:0,weak:0,slots:0};
 const names=JSON.parse(hero.skills),goal=hero.goal;
 const skills=names.map(n=>game.skills.find(s=>norm(s.name)===norm(n)&&eligible(s,c))).filter(Boolean);
 const scores=skills.map(s=>fit(tags(s.effect),goal));
 return {role:c.role,score:scores.reduce((a,b)=>a+b,0),known:skills.length,weak:scores.filter(x=>x<=1).length,slots:names.length};
}
