import os, requests, time
BASE="https://discord.com/api/v10"
GUILD="1579171895067152406"
HEAD={"Authorization":"Bot "+os.environ["DISCORD_TOKEN"]}
def api(method,path,**kw):
    for _ in range(5):
        r=requests.request(method,BASE+path,headers=HEAD,timeout=30,**kw)
        if r.status_code==429:
            time.sleep(r.json().get("retry_after",2)); continue
        r.raise_for_status()
        return r.json() if r.content else None
    raise RuntimeError("Rate limit")
me=api("GET","/users/@me")["id"]
channels=api("GET",f"/guilds/{GUILD}/channels")
cat=next((c for c in channels if c["type"]==4 and c["name"]=="MERCHANT TOOLS"),None)
if not cat:
    cat=api("POST",f"/guilds/{GUILD}/channels",json={"name":"MERCHANT TOOLS","type":4})
tools=[
("bot-guide","📖 Merchant Tools","Four tools for smarter trading, crafting and hero building. Interactive features are pending deployment.",0x5865F2),
("market-advisor","💰 Market Advisor","Compare item values and selling strategies. Live market prices are not available; community reports and manual prices will be used.",0xD97706),
("crafting-optimizer","⚒️ Crafting Optimizer","Compare profit per minute, crafting slot and resource using item data and your prices.",0x16A34A),
("hero-advisor","⚔️ Hero Advisor","Evaluate hero classes and skills using maintained community guidance.",0xDC2626),
("gem-calculator","💎 Gem Calculator","Compare gold and gem trades with configurable fees.",0xA855F7)]
for name,title,description,color in tools:
    c=next((x for x in channels if x["type"]==0 and x["name"]==name and x.get("parent_id")==cat["id"]),None)
    if not c:
        c=api("POST",f"/guilds/{GUILD}/channels",json={"name":name,"type":0,"parent_id":cat["id"],"permission_overwrites":[{"id":GUILD,"type":0,"deny":str(2048),"allow":"0"},{"id":me,"type":1,"allow":str(1024|2048|16384|65536),"deny":"0"}]})
    cid=c["id"]
    msgs=api("GET",f"/channels/{cid}/messages?limit=100")
    if not any(m["author"]["id"]==me and any(e.get("title")==title for e in m.get("embeds",[])) for m in msgs):
        api("POST",f"/channels/{cid}/messages",json={"embeds":[{"title":title,"description":description,"color":color,"footer":{"text":"Setup in progress • interactive tools not yet enabled"}}],"allowed_mentions":{"parse":[]}})
    print("Ready:",name)
