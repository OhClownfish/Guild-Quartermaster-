// Community observations of asking prices, not confirmed trades.
const DAY=86400000;
const qualities=["normal","superior","flawless","epic","legendary"];
const currencies=["gold","gems"];
const fmt=x=>Number(x).toLocaleString("en-US",{maximumFractionDigits:2});
const median=xs=>{const a=[...xs].sort((a,b)=>a-b), m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
const schema=[
 "CREATE TABLE IF NOT EXISTS market_reports (item TEXT NOT NULL, quality TEXT NOT NULL, currency TEXT NOT NULL, reporter TEXT NOT NULL, day INTEGER NOT NULL, price INTEGER NOT NULL, reported_at INTEGER NOT NULL, PRIMARY KEY(item,quality,currency,reporter,day))",
 "CREATE INDEX IF NOT EXISTS market_recent ON market_reports(item,quality,currency,reported_at DESC)"
];
async function prepare(db){await db.batch(schema.map(sql=>db.prepare(sql)));}
async function reporterId(i){const id=i.member?.user?.id??i.user?.id;if(!id)throw Error("No reporter identity.");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("guild-quartermaster:market:"+id));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function marketCommunity(env,i,o,item){
 if(!env.MARKET_DB)return "Community market database is not connected yet. Use Calculate sale in the meantime.";
 if(!item)return "Unknown item. Enter its exact official name or use /market autocomplete.";
 const quality=String(o.quality||"").trim().toLowerCase(), currency=String(o.currency||"").trim().toLowerCase();
 if(!qualities.includes(quality))return "Choose normal, superior, flawless, epic or legendary.";
 if(!currencies.includes(currency))return "Choose gold or gems.";
 const now=Date.now(), db=env.MARKET_DB, unit=currency==="gold"?"G":"gems";
 await prepare(db);
 if(i.data.name==="price-report"){
  const price=Number(o.price);
  if(!Number.isSafeInteger(price)||price<1||price>1e15)return "Enter a positive whole price per item.";
  const reporter=await reporterId(i);
  await db.prepare("INSERT INTO market_reports(item,quality,currency,reporter,day,price,reported_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(item,quality,currency,reporter,day) DO UPDATE SET price=excluded.price,reported_at=excluded.reported_at").bind(item.name,quality,currency,reporter,Math.floor(now/DAY),price,now).run();
  return "**Price reported — "+item.name+"**\n"+quality+" · "+fmt(price)+" "+unit+" per item\nYour most recent observation for this item, quality and currency today replaces your earlier one. Reports are unverified asking prices, not sales.";
 }
 const result=await db.prepare("SELECT reporter,price,reported_at FROM market_reports WHERE item=? AND quality=? AND currency=? AND reported_at>=? ORDER BY reported_at DESC LIMIT 1000").bind(item.name,quality,currency,now-30*DAY).all();
 const rows=result.results||[], latest=(window)=>{const seen=new Set();return rows.filter(r=>r.reported_at>=now-window*DAY&&!seen.has(r.reporter)&&seen.add(r.reporter));};
 const week=latest(7), month=latest(30);
 let msg="**Community market — "+item.name+"**\n"+quality+" · "+currency+" · asking prices, per item\nOfficial normal-quality base: "+fmt(item.value)+" G\n";
 if(!month.length)return msg+"No reports in the last 30 days. Be the first to report a price!";
 for(const [label,group] of [["7 days",week],["30 days",month]]){
  if(group.length){const prices=group.map(r=>r.price);msg+="\n"+label+": median "+fmt(median(prices))+" "+unit+" · range "+fmt(Math.min(...prices))+"–"+fmt(Math.max(...prices))+" · "+group.length+" unique reporters";}
 }
 if(week.length>=3){const m=median(week.map(r=>r.price));msg+="\n\nIndicative listing reference: "+fmt(m)+" "+unit+". Check the actual market before listing; this is not a guaranteed sale price.";}
 else msg+="\n\nNot enough recent independent reports for a listing reference (minimum 3).";
 const daily=new Map();for(const r of rows){const d=new Date(r.reported_at).toISOString().slice(0,10);if(!daily.has(d))daily.set(d,[]);daily.get(d).push(r.price);}
 const history=[...daily.entries()].slice(0,7).reverse();
 msg+="\n\n**Recent daily medians (UTC)**\n"+history.map(([d,prices])=>d+": "+fmt(median(prices))+" "+unit+" ("+prices.length+" reports)").join("\n");
 return msg.slice(0,1900);
}
