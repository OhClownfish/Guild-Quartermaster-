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
