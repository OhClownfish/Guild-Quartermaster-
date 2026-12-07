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
("bot-guide","📖 Merchant Tools","Welcome, merchant! Use the tools below. Results are private to you. Slash commands remain available.",0x5865F2,[("Market Advisor","market",1),("Crafting","craft",1),("Heroes","hero",1),("Gems","gems",1),("My price reports","my-reports",2),("My watchlist","my-watchlist",2),("My alerts","my-alerts",2),("Clear alerts","clear-alerts",4),("Arena","arena",1)]),
("market-advisor","💰 Market Advisor","Look up official normal-quality item values and calculate net proceeds from your proposed price. No live market feed. Report observed asking prices and view community history by quality and currency. Use /market for item autocomplete.",0xD97706,[("Find item","find-market",1),("Calculate sale","market",2),("Report price","price-report",2),("Price history","price-history",2),("Market overview","market-overview",2)]),
("crafting-optimizer","⚒️ Crafting Optimizer","Calculate profit per slot or rank items by gross base value per minute. Rankings exclude materials and upgrades. Use /craft for autocomplete.",0x16A34A,[("Calculate profit","craft",1),("Top items by tier","craft-top",2)]),
("hero-advisor","⚔️ Hero Advisor","Review class and promotion eligibility, role fit, skill effects and potential synergy. Heuristic advice; not a combat simulation.",0xDC2626,[("Evaluate hero","hero",1),("Look up skill","skill",2),("My hero roster","hero-roster",1),("Team builder","team-builder",1),("PvP Arena","arena",1)]),
("gem-calculator","💎 Gem Calculator","Compare the net value of gold and gem sales with your own prices and fees.",0xA855F7,[("Compare trades","gems",1)])]
channels=api("GET",f"/guilds/{GUILD}/channels")
for name,title,description,color,buttons in tools:
    c=next((x for x in channels if x["type"]==0 and x["name"]==name and x.get("parent_id")==cat["id"]),None)
    if not c: raise RuntimeError(f"Missing channel {name}; run Setup Merchant Tools")
    cid=c["id"]
    payload={"embeds":[{"title":title,"description":description,"color":color,"footer":{"text":"Guild Quartermaster • Private results • Official game data"}}],"components":[{"type":1,"components":[{"type":2,"style":style,"label":label,"custom_id":"merchant:open:"+action} for label,action,style in buttons[j:j+5]]} for j in range(0,len(buttons),5)],"allowed_mentions":{"parse":[]}}
    msgs=api("GET",f"/channels/{cid}/messages?limit=100")
    existing=next((m for m in msgs if m["author"]["id"]==me and any(e.get("title")==title for e in m.get("embeds",[]))),None)
    if existing:
        api("PATCH",f"/channels/{cid}/messages/{existing['id']}",json=payload)
    else:
        api("POST",f"/channels/{cid}/messages",json=payload)
    print("Published:",name,flush=True)


# Arena has its own category. Existing channels and permission overrides are preserved.
channels=api("GET",f"/guilds/{GUILD}/channels")
arena=next((c for c in channels if c["type"]==4 and c["name"]=="⚔️ GUILD ARENA"),None)
if not arena:
    arena=api("POST",f"/guilds/{GUILD}/channels",json={"name":"⚔️ GUILD ARENA","type":4})
arena_tools=[
("arena-guide","📖 Arena Guide","Build one champion with 100 BP. Select equipment, up to four class-compatible skills and two enchantments. A weapon is required. Arena stats are custom, not official Shop Titans combat. Accept a challenge before fighting. Attack, Guard, Power and archetype abilities use energy and cooldowns. Training has three rule-based difficulties. No real gold or gems are involved.",[("Open Arena","merchant:open:arena",1)]),
("champion-builder","🛡️ Champion Builder","Create or customize your permanent champion. Searches use real game item and skill names; stats and costs use Arena rules.",[("My champion","ar:hero",1)]),
("duel-lobby","⚔️ Duel Lobby","Challenge a fellow player or accept a pending invitation. Both need a valid champion. Invitations are posted here when public delivery is configured; My Duels always works.",[("Challenge player","ar:challenge",1),("My duels","ar:duels",2),("Training","ar:training",1)]),
("battle-arena","🔥 Battle Arena","Continue your duels here. Follow public battles here. Only participants can play moves. My Duels remains a private fallback.",[("My duels","ar:duels",1),("Training","ar:training",2)]),
("leaderboard","🏆 Arena Leaderboard","Ranked seasons and ELO are planned; no rankings are calculated in this alpha.",[]),
("arena-chat","💬 Arena Chat","Discuss builds, arrange matches and share feedback. Be respectful.",[]),
("arena-updates","📢 Arena Updates","Arena Alpha 0.1: champion builder, 100 BP, persistent duels and turn-based combat. Public battle displays and turn notifications are available when configured. Rating is deliberately disabled.",[])
]
for name,title,description,buttons in arena_tools:
    c=next((x for x in channels if x["type"]==0 and x["name"]==name and x.get("parent_id")==arena["id"]),None)
    if not c:
        config={"name":name,"type":0,"parent_id":arena["id"],"topic":description[:1024]}
        if name!="arena-chat":
            config["permission_overwrites"]=[{"id":GUILD,"type":0,"deny":str(2048),"allow":"0"},{"id":me,"type":1,"allow":str(1024|2048|16384|65536),"deny":"0"}]
        c=api("POST",f"/guilds/{GUILD}/channels",json=config)
    cid=c["id"]
    payload={"embeds":[{"title":title,"description":description,"color":0xDC2626,"footer":{"text":"Guild Quartermaster • Arena Alpha"}}],"components":[{"type":1,"components":[{"type":2,"style":style,"label":label,"custom_id":action} for label,action,style in buttons]}] if buttons else [],"allowed_mentions":{"parse":[]}}
    msgs=api("GET",f"/channels/{cid}/messages?limit=100")
    existing=next((m for m in msgs if m["author"]["id"]==me and any(e.get("title")==title for e in m.get("embeds",[]))),None)
    if existing:
        api("PATCH",f"/channels/{cid}/messages/{existing['id']}",json=payload)
    else:
        api("POST",f"/channels/{cid}/messages",json=payload)
    print("Arena ready:",name,flush=True)
