import os, requests
APP="1579181972268519637"
GUILD="1579171895067152406"
def opt(name,desc,t=3,required=True,**kw):
    return dict(name=name,description=desc,type=t,required=required,**kw)
def num(name,desc,minimum=0,required=True,**kw):
    return opt(name,desc,10,required,min_value=minimum,**kw)
fee=lambda name="fee":num(name,"Fee percentage (enter actual fee)",0,False,max_value=99)
commands=[
dict(name="market",description="Calculate net market sale proceeds",options=[opt("item","Item name",autocomplete=True),num("price","Proposed listing price",1),num("base","Override normal-quality base value",1,False),opt("quantity","Number of items",4,False,min_value=1),fee()]),
dict(name="craft",description="Calculate crafting profitability per slot",options=[opt("item","Item name",autocomplete=True),num("cost","Total material opportunity cost"),num("price","Sale price override",1,False),num("minutes","Actual crafting minutes override",0.001,False),num("resource","Units of selected resource",0.001,False),fee()]),
dict(name="hero",description="Review hero skill eligibility and role fit",options=[opt("hero_class","Hero class",autocomplete=True),opt("skills","Up to four comma-separated skill names",3,False),opt("goal","Build goal (default based on class)",3,False,choices=[dict(name=x.title(),value=x) for x in ["tank","damage","evasion"]])]),
dict(name="gems",description="Compare a gold sale with a gem sale",options=[num("gold","Gold sale price",1),num("gems","Gem sale price",1),fee(),fee("gem_fee")])]
commands += [dict(name="skill",description="Look up official skill effects",options=[opt("name","Skill name",autocomplete=True)]),dict(name="craft-top",description="Rank items by gross base value per minute",options=[opt("tier","Item tier",4,min_value=1,max_value=30),opt("item_type","Optional exact item type",3,False)])]
import time
url=f"https://discord.com/api/v10/applications/{APP}/guilds/{GUILD}/commands"
headers={"Authorization":"Bot "+os.environ["DISCORD_TOKEN"]}
def request(method, **kwargs):
    for attempt in range(8):
        r=requests.request(method,url,headers=headers,timeout=30,**kwargs)
        if r.status_code==429:
            delay=float(r.json().get("retry_after",r.headers.get("Retry-After",2)))
            if delay>90: raise RuntimeError("Discord rate limit exceeds 90 seconds; retry later")
            print(f"Rate limited; retrying in {delay:.2f}s",flush=True)
            time.sleep(max(delay,0.5)+0.25)
            continue
        if not r.ok: print(r.text[:2000],flush=True)
        r.raise_for_status()
        return r.json()
    raise RuntimeError("Discord rate limit persisted")
for cmd in commands:
    request("POST",json=cmd)
    print("Registered",cmd["name"],flush=True)
    time.sleep(1)
