"""Send opted-in one-time market alerts and a daily market digest."""
import os, requests, datetime, time
TOKEN=os.environ["DISCORD_TOKEN"]
HEAD={"Authorization":"Bot "+TOKEN}
WORKER="https://guild-quartermaster.hielke-rijpstra.workers.dev/market-notifications"
API="https://discord.com/api/v10"
GUILD="1579171895067152406"
def call(method,url,**kw):
    for _ in range(5):
        r=requests.request(method,url,headers=HEAD,timeout=90,**kw)
        if r.status_code==429:
            time.sleep(min(float(r.json().get("retry_after",2)),90));continue
        return r
    raise RuntimeError("Rate limited")
def checked(method,url,**kw):
    r=call(method,url,**kw);r.raise_for_status();return r.json()
data=checked("POST",WORKER,json={"action":"scan"})
for a in data["alerts"]:
    dm=call("POST",API+"/users/@me/channels",json={"recipient_id":a["user_id"]})
    if not dm.ok:
        print("DM unavailable:",dm.status_code);continue
    cid=dm.json()["id"]
    message=f"🔔 **Market price alert: {a['item']}**\n{a['quality']} · {a['currency']}\n7-day median asking price: {a['price']:,}\nYour target: {a['direction']} or equal to {a['target']:,}\nAt least 3 independent reporters. Not a confirmed sale price."
    r=call("POST",API+f"/channels/{cid}/messages",json={"content":message,"allowed_mentions":{"parse":[]}})
    if r.ok:
        checked("POST",WORKER,json={"action":"ack","alert":a})
        print("Alert delivered")
    else: print("DM delivery unavailable:",r.status_code)
# One digest per UTC date, no insufficient-data spam.
if "Not enough independent reports" not in data["overview"]:
    channels=checked("GET",API+f"/guilds/{GUILD}/channels")
    cat=next((x for x in channels if x["type"]==4 and x["name"]=="MERCHANT TOOLS"),None)
    if not cat: raise RuntimeError("Merchant Tools category missing")
    channel=next((x for x in channels if x["type"]==0 and x["name"]=="market-advisor" and x.get("parent_id")==cat["id"]),None)
    if not channel: raise RuntimeError("Market advisor channel missing")
    cid=channel["id"]
    marker="Market digest "+datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    recent=checked("GET",API+f"/channels/{cid}/messages?limit=100")
    if not any(m["author"]["id"]=="1579181972268519637" and any(e.get("footer",{}).get("text")==marker for e in m.get("embeds",[])) for m in recent):
        checked("POST",API+f"/channels/{cid}/messages",json={"embeds":[{"title":"📈 Daily market digest","description":data["overview"],"color":0xD97706,"footer":{"text":marker}}],"allowed_mentions":{"parse":[]}})
        print("Digest posted")
print("Market notification check complete")
