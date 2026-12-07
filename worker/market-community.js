// Community observations of asking prices, not confirmed trades.
const DAY=86400000;
const qualities=["normal","superior","flawless","epic","legendary"];
const currencies=["gold","gems"];
const fmt=x=>Number(x).toLocaleString("en-US",{maximumFractionDigits:2});
const median=xs=>{const a=[...xs].sort((a,b)=>a-b), m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
const schema=[
 "CREATE TABLE IF NOT EXISTS market_reports (item TEXT NOT NULL, quality TEXT NOT NULL, currency TEXT NOT NULL, reporter TEXT NOT NULL, day INTEGER NOT NULL, price INTEGER NOT NULL, reported_at INTEGER NOT NULL, PRIMARY KEY(item,quality,currency,reporter,day))",
 "CREATE INDEX IF NOT EXISTS market_recent ON market_reports(item,quality,currency,reported_at DESC)",
 "CREATE TABLE IF NOT EXISTS market_watch (reporter TEXT NOT NULL,item TEXT NOT NULL,quality TEXT NOT NULL,currency TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(reporter,item,quality,currency))"
];
async function prepare(db){await db.batch(schema.map(sql=>db.prepare(sql)));}
async function reporterId(i){const id=i.member?.user?.id??i.user?.id;if(!id)throw Error("No reporter identity.");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("guild-quartermaster:market:"+id));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");}
export async function marketCommunity(env,i,o,item){
 if(!env.MARKET_DB)return "Community market database is not connected yet. Use Calculate sale in the meantime.";
 if(i.data.name==="market-overview")return overview(env.MARKET_DB);
 if(i.data.name==="my-reports")return myReports(env.MARKET_DB,i);
 if(i.data.name==="my-watchlist")return watchList(env.MARKET_DB,i);
 if(!item)return "Unknown item. Enter its exact official name or use /market autocomplete.";
 const quality=String(o.quality||"").trim().toLowerCase(), currency=String(o.currency||"").trim().toLowerCase();
 if(!qualities.includes(quality))return "Choose normal, superior, flawless, epic or legendary.";
 if(!currencies.includes(currency))return "Choose gold or gems.";
 const now=Date.now(), db=env.MARKET_DB, unit=currency==="gold"?"G":"gems";
 await prepare(db);
 if(i.data.name==="watch-add"||i.data.name==="watch-remove"){
 const reporter=await reporterId(i);
 if(i.data.name==="watch-remove"){
 await db.prepare("DELETE FROM market_watch WHERE reporter=? AND item=? AND quality=? AND currency=?").bind(reporter,item.name,quality,currency).run();
 return "Removed from watchlist: "+item.name+" · "+quality+" · "+currency;
 }
 const result=await db.prepare("INSERT OR IGNORE INTO market_watch(reporter,item,quality,currency,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM market_watch WHERE reporter=?)<20").bind(reporter,item.name,quality,currency,now,reporter).run();
 return result.meta?.changes?"Added to your private watchlist: "+item.name+" · "+quality+" · "+currency:"Already watched, or your 20-item watchlist is full.";
 }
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
 if(history.length>=2){
 const vals=history.map(([,prices])=>median(prices)),lo=Math.min(...vals),hi=Math.max(...vals);
 const spark=vals.map(v=>"▁▂▃▄▅▆▇█"[hi===lo?3:Math.round((v-lo)/(hi-lo)*7)]).join("");
 msg+="\nPrice trend: "+spark+" (observed days only; not a continuous series)";
 }
 return msg.slice(0,1900);
}

async function overview(db){
 await prepare(db);
 const now=Date.now();
 const result=await db.prepare("SELECT item,quality,currency,reporter,price,reported_at FROM market_reports WHERE reported_at>=? ORDER BY reported_at DESC LIMIT 3000").bind(now-14*DAY).all();
 const groups=new Map();
 for(const row of result.results||[]){
  const key=JSON.stringify([row.item,row.quality,row.currency]);
  if(!groups.has(key))groups.set(key,{...row,recent:new Map(),prior:new Map()});
  const g=groups.get(key),target=row.reported_at>=now-7*DAY?g.recent:g.prior;
  if(!target.has(row.reporter))target.set(row.reporter,row.price);
 }
 const ranked=[...groups.values()].filter(g=>g.recent.size>=3).sort((a,b)=>b.recent.size-a.recent.size).slice(0,8);
 if(!ranked.length)return "**Community market overview**\nNot enough independent reports yet. At least three distinct reporters per item, quality and currency in the last seven days are needed.";
 return ("**Community market overview — most reported**\nBased on up to 3,000 recent asking-price reports; not confirmed sales.\n\n"+ranked.map(g=>{
 const current=median([...g.recent.values()]);
 const change=g.prior.size>=3?((current/median([...g.prior.values()])-1)*100):null;
 return "**"+g.item+"** · "+g.quality+" · "+fmt(current)+" "+(g.currency==="gold"?"G":"gems")+" · "+g.recent.size+" reporters"+(change===null?" · insufficient prior data":" · "+(change>=0?"+":"")+change.toFixed(1)+"% vs prior week");
 }).join("\n")).slice(0,1900);
}
async function myReports(db,i){
 await prepare(db);
 const reporter=await reporterId(i);
 const result=await db.prepare("SELECT item,quality,currency,price,reported_at FROM market_reports WHERE reporter=? ORDER BY reported_at DESC LIMIT 15").bind(reporter).all();
 const rows=result.results||[];
 if(!rows.length)return "You have not reported any market prices yet.";
 return ("**Your latest market reports**\n"+rows.map(r=>new Date(r.reported_at).toISOString().slice(0,10)+" · "+r.item+" · "+r.quality+" · "+fmt(r.price)+" "+r.currency).join("\n")).slice(0,1900);
}

async function watchList(db,i){
 await prepare(db);
 const reporter=await reporterId(i);
 const result=await db.prepare("SELECT item,quality,currency FROM market_watch WHERE reporter=? ORDER BY created_at DESC LIMIT 20").bind(reporter).all();
 const rows=result.results||[];
 if(!rows.length)return "Your watchlist is empty. Use Find item → quality → currency → Watch item.";
 const since=Date.now()-7*DAY;
 const reports=await db.batch(rows.map(r=>db.prepare("SELECT reporter,price FROM market_reports WHERE item=? AND quality=? AND currency=? AND reported_at>=? ORDER BY reported_at DESC LIMIT 500").bind(r.item,r.quality,r.currency,since)));
 const lines=rows.map((r,j)=>{
 const seen=new Set(),prices=(reports[j].results||[]).filter(x=>!seen.has(x.reporter)&&seen.add(x.reporter)).map(x=>x.price);
 return "• "+r.item+" · "+r.quality+" · "+r.currency+": "+(prices.length?fmt(median(prices))+" ("+prices.length+" reporters"+(prices.length<3?", low sample":"")+")":"no recent reports");
 });
 return ("**Your private watchlist** • 7-day asking-price medians\n"+lines.join("\n")+"\nUse Find item → Unwatch to remove an entry. No push alerts yet.").slice(0,1900);
}
