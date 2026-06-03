import sqlite3, datetime, collections 
con=sqlite3.connect(r'data/activity.sqlite'); cur=con.cursor() 
def dt(s): return datetime.datetime.fromisoformat(s.split('.')[0] if s else s) 
rows=cur.execute("select ts_start, coalesce(ts_end,ts_start), process_name, window_title from raw_events where ts_start like '2026-05-18%%' order by ts_start").fetchall() 
agg=collections.defaultdict(float) 
hagg=collections.defaultdict(float) 
for a,b,p,t in rows: 
    try: sec=max(0,(dt(b)-dt(a)).total_seconds()) 
    agg[(p,t)]+=sec 
    h=a[11:13]; hagg[(h,p,t)]+=sec 
print('=== By duration title ===') 
