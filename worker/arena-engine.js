// Arena rules v1: deliberately independent of Shop Titans combat.
export const BUDGET=100;
export const slots=["weapon","body","head","hands","feet","accessory"];
const types={weapon:["Sword","Axe","Dagger","Mace","Spear","Bow","Staff","Wand","Crossbow","Gun","Instrument","Dual Wield","Catalyst","Scythe"],body:["Heavy Armor","Light Armor","Clothes"],head:["Helmet","Rogue Hat","Magician Hat","Mask"],hands:["Gauntlets","Gloves"],feet:["Heavy Footwear","Light Footwear"],accessory:["Shield","Quiver","Cloak","Idol","Ring","Amulet","Familiar","Spell"]};
export const slotItems=(game,slot)=>game.items.filter(x=>types[slot]?.includes(x.type));
export const itemCost=x=>Math.max(1,Math.ceil(x.tier*1.2));
export const skillCost=x=>({Common:5,Rare:9,Epic:14}[x.rarity]||8)+Math.max(0,Number(x.tier||1)-1)*2;
export const enchantCost=5;
const norm=s=>String(s??"").toLowerCase();
export function evaluate(game,build,eligibleSkills){
 const pool=eligibleSkills(game,build.cls),gear=[],skills=[],enchants=[];
 let cost=0,attack=65,defense=25,hp=550,crit=0.1,evasion=0.05;
 for(const slot of slots){
  const name=build.gear?.[slot];if(!name)continue;
  const item=slotItems(game,slot).find(x=>x.name===name);if(!item)throw Error("Invalid "+slot+" item.");
  cost+=itemCost(item);gear.push(item.name);
  if(slot==="weapon")attack+=item.tier*7;else if(slot==="accessory"){attack+=item.tier*2;hp+=item.tier*8;}else{defense+=item.tier*2;hp+=item.tier*12;}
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
 return {cost,attack:Math.round(attack),defense:Math.round(defense),hp:Math.round(hp),crit:Math.min(.4,crit),evasion:Math.min(.3,evasion),gear,skills,enchants,valid:cost<=BUDGET&&!!build.gear?.weapon};
}
export function move(state,actor,action,rng=Math.random){
 if(state.winner||state.turn!==actor||!["attack","guard","power"].includes(action))throw Error("Not your turn or invalid action.");
 const s=structuredClone(state),a=s.players[actor],b=s.players[1-actor];
 if(action==="power"&&a.cooldown>0)throw Error("Power is on cooldown.");
 let damage=0,log="";
 if(action==="guard"){a.guard=true;log="guards.";}
 else {
  const dodged=rng()<b.stats.evasion,critical=rng()<a.stats.crit;
  damage=dodged?0:Math.max(10,Math.round(a.stats.attack*(action==="power"?1.55:1)*(critical?1.5:1)*100/(100+b.stats.defense)*(b.guard?.45:1)));
  b.hp=Math.max(0,b.hp-damage);b.guard=false;log=dodged?"misses!":"deals "+damage+" damage"+(critical?" (critical)!":"!");
 }
 a.cooldown=action==="power"?2:Math.max(0,a.cooldown-1);s.round++;
 s.log=a.name+" "+log;s.history=[...(s.history||[]),s.log].slice(-80);
 if(b.hp===0)s.winner=a.uid;else if(s.round>=80)s.winner="draw";else s.turn=1-actor;
 return s;
}
