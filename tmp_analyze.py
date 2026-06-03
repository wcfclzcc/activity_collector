import sqlite3, os, glob 
db=r'data/activity.sqlite' 
con=sqlite3.connect(db) 
cur=con.cursor() 
print('DB', db, os.path.getsize(db)) 
tables=[r[0] for r in cur.execute("select name from sqlite_master where type='table'").fetchall()] 
print('tables', tables) 
for t in tables: 
    print('TABLE', t, 'count', cur.execute('select count(*) from '+t).fetchone()[0]); print(cur.execute('pragma table_info('+t+')').fetchall()) 
print('Date counts raw_events:', cur.execute("select substr(ts_start,1,10), count(*), min(ts_start), max(coalesce(ts_end,ts_start)) from raw_events group by 1 order by 1").fetchall()) 
print('Top processes 2026-05-18:') 
for r in cur.execute("select process_name, count(*), min(ts_start), max(coalesce(ts_end,ts_start)) from raw_events where ts_start like '2026-05-18%%' group by process_name order by count(*) desc limit 30"): print(r) 
print('Top titles 2026-05-18:') 
for r in cur.execute("select process_name, window_title, count(*), min(ts_start), max(coalesce(ts_end,ts_start)) from raw_events where ts_start like '2026-05-18%%' group by process_name, window_title order by count(*) desc limit 100"): print(r) 
print('Frames dates:', cur.execute("select substr(ts,1,10), count(*), min(ts), max(ts) from frames group by 1 order by 1").fetchall()) 
print('Interactions dates:', cur.execute("select substr(ts,1,10), event_type, count(*), min(ts), max(ts) from interaction_events group by 1,2 order by 1,2").fetchall()) 
print('Interactions samples 5-18:') 
for r in cur.execute("select * from interaction_events where ts like '2026-05-18%%' limit 20"): print(r) 
con.close() 
print('Capture dirs:', [(d, len(glob.glob(d+'/*.jpg'))) for d in glob.glob('captures/*')]) 
