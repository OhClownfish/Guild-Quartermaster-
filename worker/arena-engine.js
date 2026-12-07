// Arena rules v1: deliberately independent of Shop Titans combat.
export const BUDGET=100;
export const slots=["weapon","body","head","hands","feet","accessory"];
const types={weapon:["Sword","Axe","Dagger","Mace","Spear","Bow","Staff","Wand","Crossbow","Gun","Instrument","Dual Wield","Catalyst","Scythe"],body:["Heavy Armor","Light Armor","Clothes"],head:["Helmet","Rogue Hat","Magician Hat","Mask"],hands:["Gauntlets","Gloves"],feet:["Heavy Footwear","Light Footwear"],accessory:["Shield","Quiver","Cloak","Idol","Ring","Amulet","Familiar","Spell"]};
export const slotItems=(game,slot)=>game.items.filter(x=>types[slot]?.includes(x.type));
export const qualities=["Normal","Superior","Flawless","Epic","Legendary"];
const qi=q=>Math.max(0,qualities.indexOf(q));
export const itemCost=(x,q)=>Math.max(1,Math.ceil(x.tier*1.2))+qi(q)*3;
export const role=cls=>["Soldier","Mercenary","Barbarian","Chieftain","Knight","Lord","Ranger","Warden","Samurai","Daimyo","Berserker","Jarl","Dark Knight","Death Knight","Velite","Praetorian"].includes(cls)?"fighter":["Thief","Trickster","Monk","Grandmaster","Musketeer","Conquistador","Wanderer","Pathfinder","Ninja","Sensei","Dancer","Acrobat"].includes(cls)?"rogue":"mage";
export const abilities={fighter:"Shield Bash",rogue:"Venom Strike",mage:"Arcane Burst"};
export const skillCost=x=>({Common:5,Rare:9,Epic:14}[x.rarity]||8)+Math.max(0,Number(x.tier||1)-1)*2;
export const enchantCost=5;
const norm=s=>String(s??"").toLowerCase();
export function evaluate(game,build,eligibleSkills){
 const pool=eligibleSkills(game,build.cls),gear=[],skills=[],enchants=[];
 let cost=0,attack=65,defense=25,hp=550,crit=0.1,evasion=0.05;
 const archetype=role(build.cls);if(archetype==="fighter"){hp+=80;defense+=8;}else if(archetype==="rogue"){crit+=.05;evasion+=.05;}else attack+=16;
 for(const slot of slots){
  const name=build.gear?.[slot];if(!name)continue;
  const item=slotItems(game,slot).find(x=>x.name===name);if(!item)throw Error("Invalid "+slot+" item.");
  const q=build.quality?.[slot]||"Normal";if(!qualities.includes(q))throw Error("Invalid quality");cost+=itemCost(item,q);gear.push(item.name+" ("+q+")");const tier=item.tier*(1+qi(q)*.12);
  if(slot==="weapon")attack+=tier*7;else if(slot==="accessory"){attack+=tier*2;hp+=tier*8;}else{defense+=tier*2;hp+=tier*12;}
 }
 const apply=(s,scale)=>{
  const e=norm(s.effect);
  if(/attack|weapon/.test(e))attack+=18*scale;
  if(/defen[cs]e/.test(e))defense+=9*scale;
  if(/health|\bhp\b|mana shield/.test(e))hp+=65*scale;
  if(/critical hit chance|critical chance/.test(e))crit+=0.07*scale;
  if(/evasion/.test(e))evasion+=0.06*scale;
  if(/critical hit damage|critical damage/.test(e))attack+=8*scale;
 };
 if((build.skills||[]).length>4||new Set(build.skills||[]).size!==(build.skills||[]).length)throw Error("Use up to four unique skills.");
 for(const name of build.skills||[]){const s=pool.find(x=>x.name===name);if(!s)throw Error("Invalid skill: "+name);cost+=skillCost(s);skills.push(name);apply(s,skillCost(s)/9);}
 if((build.enchants||[]).length>2||new Set(build.enchants||[]).size!==(build.enchants||[]).length)throw Error("Use up to two unique enchantments.");
 for(const name of build.enchants||[]){const s=game.skills.find(x=>x.type==="Enchantment"&&x.name===name);if(!s)throw Error("Invalid enchantment.");cost+=enchantCost;enchants.push(name);apply(s,0.5);}
 return {archetype,ability:abilities[archetype],cost,attack:Math.round(attack),defense:Math.round(defense),hp:Math.round(hp),crit:Math.min(.4,crit),evasion:Math.min(.3,evasion),gear,skills,enchants,valid:cost<=BUDGET&&!!build.gear?.weapon};
}
export function move(state,actor,action,rng=Math.random){
 if(state.winner||state.turn!==actor||!["attack","guard","power","ability"].includes(action))throw Error("Not your turn or invalid action.");
 const s=structuredClone(state),a=s.players[actor],b=s.players[1-actor],r=a.stats.archetype||role(a.cls);
 a.energy=a.energy??60;a.abilityCooldown=a.abilityCooldown??0;
 if(action==="power"&&(a.cooldown>0||a.energy<25))throw Error("Power needs 25 energy and no cooldown.");
 if(action==="ability"&&(a.abilityCooldown>0||a.energy<35))throw Error("Ability needs 35 energy and no cooldown.");
 let log="";
 if(a.poison>0){const tick=Math.min(a.hp,Math.ceil(a.stats.hp*.035));a.hp-=tick;a.poison--;log="takes "+tick+" poison damage. ";}
 if(a.hp===0){s.winner=b.uid;log+="falls to poison.";}
 else if(action==="guard"){a.guard=true;log+="guards and recovers energy.";a.energy=Math.min(100,a.energy+25);}
 else {
 const dodged=rng()<b.stats.evasion,critical=rng()<a.stats.crit;
 const mult=action==="power"?1.55:action==="ability"?(r==="mage"?1.85:r==="rogue"?1.15:1.05):1;
 const damage=dodged?0:Math.max(10,Math.round(a.stats.attack*mult*(critical?1.5:1)*100/(100+b.stats.defense)*(b.guard?.45:1)));
 b.hp=Math.max(0,b.hp-damage);b.guard=false;
 log+=(action==="ability"?abilities[r]+": ":"")+(dodged?"misses!":"deals "+damage+" damage"+(critical?" (critical)!":"!"));
 if(action==="ability"){a.energy-=35;if(r==="fighter"){a.guard=true;log+=" Gains guard.";}if(r==="rogue"&&!dodged){b.poison=3;log+=" Applies poison.";}if(r==="mage"&&!dodged){a.hp=Math.min(a.stats.hp,a.hp+Math.round(damage*.15));log+=" Recovers health.";}}
 else if(action==="power")a.energy-=25;else a.energy=Math.min(100,a.energy+15);
 }
 a.cooldown=action==="power"?2:Math.max(0,a.cooldown-1);a.abilityCooldown=action==="ability"?3:Math.max(0,a.abilityCooldown-1);s.round++;
 s.log=a.name+" "+log;s.history=[...(s.history||[]),s.log].slice(-80);
 if(b.hp===0)s.winner=a.uid;else if(s.round>=80&&!s.winner)s.winner="draw";else if(!s.winner)s.turn=1-actor;
 return s;
}
export function botMove(state,difficulty,rng=Math.random){
 const a=state.players[1],b=state.players[0],energy=a.energy??60;
 const power=a.cooldown===0&&energy>=25,ability=(a.abilityCooldown??0)===0&&energy>=35;
 if(difficulty==="easy"&&rng()<.35)return "attack";
 if(difficulty==="hard"&&ability&&!b.guard)return "ability";
 if(difficulty!=="easy"&&b.guard&&!a.guard&&energy<75)return "guard";
 if(power&&!b.guard)return "power";
 if(ability&&!b.guard)return "ability";
 if(energy<20&&!a.guard&&a.hp>a.stats.hp*.2)return "guard";
 return "attack";
}
export function trainingState(player,difficulty){
 const factor={easy:.75,normal:1,hard:1.15}[difficulty];
 if(!factor)throw Error("Invalid difficulty.");
 const stats={...player.stats,attack:Math.round(player.stats.attack*factor),defense:Math.round(player.stats.defense*factor),hp:Math.round(player.stats.hp*factor)};
 return {players:[{...player,hp:player.stats.hp,cooldown:0,energy:60,abilityCooldown:0,guard:false},{uid:"BOT",name:"Training "+difficulty,cls:player.cls,stats,hp:stats.hp,cooldown:0,energy:60,abilityCooldown:0,guard:false}],turn:0,round:0,log:"Training started!",history:["Training started!"],winner:null,training:difficulty};
}
