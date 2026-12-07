import assert from "node:assert/strict";
import {move,trainingState,botMove,evaluate} from "../worker/arena-engine.js";
const stats={hp:500,attack:100,defense:30,crit:0,evasion:0,archetype:"rogue"};
let s=trainingState({uid:"1",name:"Test",cls:"Ninja",stats},"normal");
s=move(s,0,"ability",()=>.99);assert.equal(s.players[1].poison,3);assert.equal(s.players[0].energy,25);
s=move(s,1,botMove(s,"normal",()=>.99),()=>.99);assert.equal(s.turn,0);assert.throws(()=>move(s,0,"ability"));
assert.throws(()=>move(s,1,"attack"));assert.equal(trainingState({uid:"1",name:"Test",cls:"Ninja",stats},"hard").players[1].stats.hp,575);
const game={items:[{name:"Sword",type:"Sword",tier:10}],skills:[]};const b={cls:"Knight",gear:{weapon:"Sword"},quality:{weapon:"Legendary"},skills:[],enchants:[]};assert.equal(evaluate(game,b,()=>[]).cost,24);
console.log("Arena engine smoke tests passed");
