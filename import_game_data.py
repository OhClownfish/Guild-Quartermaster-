"""Download official workbook and export sheets, without modifying existing data on failure."""
import io, json, pathlib, requests, openpyxl, datetime
URL="https://docs.google.com/spreadsheets/d/1WLa7X8h3O0-aGKxeAlCL7bnN8-FhGd3t7pz2RCzSg8c/export?format=xlsx"
r=requests.get(URL,timeout=120)
r.raise_for_status()
book=openpyxl.load_workbook(io.BytesIO(r.content),read_only=True,data_only=True)
wanted={"blueprints","heroes","skills"}
selected={s.title.strip().lower():s for s in book if s.title.strip().lower() in wanted}
if set(selected)!=wanted:
    raise RuntimeError(f"Unexpected sheet names: {book.sheetnames}")
out={}
for name,sheet in selected.items():
    rows=[list(row) for row in sheet.iter_rows(values_only=True) if any(v is not None for v in row)]
    if len(rows)<10: raise RuntimeError(f"Insufficient rows: {name}")
    out[name]=rows
    print(name,len(rows),"rows; first rows:",str(rows[:3])[:1800])
path=pathlib.Path("data/official.json")
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps({"source":URL,"sheets":out},default=str,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")

# Compact validated lookup tables for the Worker.
import math
def positive(v): return isinstance(v,(int,float)) and math.isfinite(v) and v>0
bp=out["blueprints"]
assert bp[0][:8]==["Name","Type","Unlock Prerequisite","Research Scrolls","Antique Tokens","Tier","Value","Crafting Time (seconds)"]
items=[{"name":r[0],"type":str(r[1]),"tier":int(r[5]),"value":r[6],"seconds":r[7]} for r in bp[1:] if isinstance(r[0],str) and all(positive(r[k]) for k in (5,6,7))]
sk=out["skills"]
assert sk[0][0]=="Name" and sk[0][5]=="Skill Effect(s)"
skills=[{"name":r[0],"type":str(r[1]),"tier":r[2],"rarity":str(r[3]),"effect":str(r[5]),"classes":str(r[6]),"promotion":str(r[7])} for r in sk[1:] if isinstance(r[0],str) and isinstance(r[5],str)]
assert len(items)>1000 and len(skills)>100
pathlib.Path("worker/game-data.json").write_text(json.dumps({"items":items,"skills":skills},ensure_ascii=False,separators=(",",":"),default=str)+"\n",encoding="utf-8")
print("Compact data:",len(items),"items,",len(skills),"skill rows")
