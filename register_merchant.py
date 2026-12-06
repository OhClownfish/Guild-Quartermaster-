import os, requests
APP="1579181972268519637"
GUILD="1579171895067152406"
def opt(name,desc,t=3,required=True,**kw):
    return dict(name=name,description=desc,type=t,required=required,**kw)
def num(name,desc,minimum=0,required=True,**kw):
    return opt(name,desc,10,required,min_value=minimum,**kw)
fee=lambda name="fee":num(name,"Fee percentage (enter actual fee)",0,False,max_value=99)
commands=[
dict(name="market",description="Calculate net market sale proceeds",options=[opt("item","Item name"),num("base","Base value",1),num("price","Proposed listing price",1),opt("quantity","Number of items",4,False,min_value=1),fee()]),
dict(name="craft",description="Calculate crafting profitability per slot",options=[opt("item","Item name"),num("price","Sale price",1),num("cost","Total material opportunity cost"),num("minutes","Actual crafting minutes",0.001),num("resource","Units of selected resource",0.001,False),fee()]),
dict(name="hero",description="Get a general hero role checklist",options=[opt("hero_class","Hero class"),opt("role","Hero role",choices=[dict(name=x.title(),value=x) for x in ["fighter","rogue","spellcaster"]]),opt("skills","Current skills",3,False)]),
dict(name="gems",description="Compare a gold sale with a gem sale",options=[num("gold","Gold sale price",1),num("gems","Gem sale price",1),fee(),fee("gem_fee")])]
for cmd in commands:
    r=requests.post(f"https://discord.com/api/v10/applications/{APP}/guilds/{GUILD}/commands",headers={"Authorization":"Bot "+os.environ["DISCORD_TOKEN"]},json=cmd,timeout=30)
    r.raise_for_status()
    print("Registered",cmd["name"])
