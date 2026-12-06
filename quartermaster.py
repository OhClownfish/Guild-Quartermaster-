import os, re, json, html, hashlib, calendar
from datetime import datetime, date, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urljoin, urlsplit
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

GUILD = "1579171895067152406"
BOT = "1579181972268519637"
BASE = "https://playshoptitans.com"
SEED = BASE + "/uk/news/version-26-12-0-release-notes"
RSS = "https://store.steampowered.com/feeds/news/app/1258080/?l=english"
STATE = Path("state.json")
MONTHS = {m.lower(): i for i,m in enumerate(calendar.month_name) if m}
PATTERN = re.compile(r"(?:The )?([^\n.]{2,90}?) event will start on ([A-Za-z]+) (\d{1,2})(?:st|nd|rd|th)?,?\s+running for (\d+) days?", re.I)

def request(url, token=None, data=None):
    headers = {"User-Agent":"GuildQuartermaster/1.0", "Accept":"application/json" if token else "*/*"}
    if token: headers["Authorization"] = "Bot " + token
    if data is not None: headers["Content-Type"]="application/json"
    req = Request(url, headers=headers, data=json.dumps(data).encode() if data is not None else None)
    with urlopen(req, timeout=25) as response:
        return response.read()

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts=[]; self.links=[]; self.skip=0
    def handle_starttag(self, tag, attrs):
        if tag in ("script","style"): self.skip+=1
        if tag in ("p","li","h1","h2","h3","h4","br"): self.parts.append("\n")
        if tag=="a":
            self.links.append(dict(attrs).get("href",""))
    def handle_endtag(self, tag):
        if tag in ("script","style"): self.skip=max(0,self.skip-1)
        if tag in ("p","li","h1","h2","h3","h4"): self.parts.append("\n")
    def handle_data(self,data):
        if not self.skip: self.parts.append(data)

def page(url):
    p=Page(); p.feed(request(url).decode("utf-8",errors="replace")); return p

def events(text, today):
    for match in PATTERN.finditer(text):
        name, month, day, duration=match.groups()
        if month.lower() not in MONTHS: continue
        try:
            candidates=[date(y,MONTHS[month.lower()],int(day)) for y in range(today.year-1,today.year+2)]
            start=min(candidates,key=lambda d: abs((d-today).days))
        except ValueError: continue
        days=int(duration)
        if 1<=days<=90: yield name.strip(),start,start+timedelta(days=days)

def discover(today):
    urls=[SEED]
    for index in (BASE+"/news",BASE+"/en/news"):
        try:
            p=page(index)
            for href in p.links:
                u=urljoin(index,href)
                if urlsplit(u).hostname=="playshoptitans.com" and re.search(r"/news/[^/]+",urlsplit(u).path) and "release-notes" in u:
                    if u not in urls: urls.append(u)
        except Exception as e: print("News index unavailable:",type(e).__name__)
    found={}
    for url in reversed(urls[:9]):
        try:
            p=page(url)
            for name,start,end in events("".join(p.parts),today):
                if start<=today+timedelta(days=90) and end>=today:
                    found[(name.lower(),start.isoformat())]=(name,start,end,url)
        except Exception as e: print("Schedule page unavailable:",type(e).__name__)
    return list(found.values())

def news():
    root=ET.fromstring(request(RSS))
    return [(i.findtext("guid") or i.findtext("link"),i.findtext("title") or "Shop Titans news",i.findtext("link")) for i in root.findall(".//item") if i.findtext("link")]

def save(state):
    STATE.write_text(json.dumps(state,indent=2,sort_keys=True)+"\n")

def main():
    token=os.environ.get("DISCORD_TOKEN","")
    if not token: raise SystemExit("Set DISCORD_TOKEN in GitHub Actions secrets first.")
    api="https://discord.com/api/v10"
    def discord(path,data=None): return json.loads(request(api+path,token,data))
    if discord("/users/@me")["id"]!=BOT: raise SystemExit("Unexpected bot account")
    channels=discord("/guilds/"+GUILD+"/channels")
    def channel(name):
        matches=[c for c in channels if c["name"]==name and c["type"] in (0,5)]
        if len(matches)!=1: raise RuntimeError("Expected exactly one channel: "+name)
        return matches[0]["id"]
    event_channel=channel("guild-events"); news_channel=channel("announcements")
    state=json.loads(STATE.read_text()) if STATE.exists() else {"sent":[],"news_initialized":False}
    sent=set(state["sent"])
    def post(cid,key,title,description,url,color):
        digest=hashlib.sha256(key.encode()).hexdigest()[:24]
        if digest in sent: return
        recent=discord("/channels/"+cid+"/messages?limit=100")
        if not any(m.get("author",{}).get("id")==BOT and any(e.get("footer",{}).get("text")=="Quartermaster "+digest for e in m.get("embeds",[])) for m in recent):
            discord("/channels/"+cid+"/messages",{"allowed_mentions":{"parse":[]},"embeds":[{"title":title[:256],"description":description[:4096],"url":url,"color":color,"footer":{"text":"Quartermaster "+digest}}]})
        sent.add(digest); state["sent"]=sorted(sent); save(state)
    today=datetime.now(timezone.utc).date()
    failures=[]
    try:
        schedule=discover(today)
        if not schedule: raise RuntimeError("No current events found; source or format may have changed.")
        for name,start,end,url in schedule:
            for label,when,title,color in [
                ("soon",start-timedelta(days=1),"🏆 "+name.upper()+" IS COMING!",0xe9b949),
                ("start",start,"⚔️ "+name.upper()+" START DAY!",0x65b9ae),
                ("end",end-timedelta(days=1),"🚨 EVENT ALMOST OVER!",0xe05252)]:
                if today==when:
                    post(event_channel,f"{name.lower()}:{start}:{label}",title,f"**{name}**\nScheduled start: {start:%d %B %Y}\nDuration: {(end-start).days} days\nEstimated end date: {end:%d %B %Y} (exact time not published).",url,color)
    except Exception as e: failures.append("Events: "+type(e).__name__); print(failures[-1])
    try:
        items=news()
        if not items: raise RuntimeError("Empty RSS feed")
        if not state["news_initialized"]:
            for key,_,_ in items: sent.add(hashlib.sha256(("news:"+key).encode()).hexdigest()[:24])
            state["news_initialized"]=True; state["sent"]=sorted(sent); save(state)
            print("News baseline recorded; no historical spam.")
        else:
            for key,title,url in reversed(items):
                post(news_channel,"news:"+key,"📰 "+title,"New Shop Titans announcement — read the full post below.",url,0x579de5)
    except Exception as e: failures.append("News: "+type(e).__name__); print(failures[-1])
    if failures: raise SystemExit("; ".join(failures))
    print("Check completed.")

if __name__=="__main__": main()
