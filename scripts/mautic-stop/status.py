#!/usr/bin/env python3
import datetime as dt,json,sqlite3
from pathlib import Path
p=Path('/var/lib/1122-mautic-stop/state.sqlite3')
with sqlite3.connect(f'file:{p}?mode=ro',uri=True) as db:
 row=db.execute('SELECT last_success FROM health WHERE id=1').fetchone()
 last=row[0] if row else None
 lag=(dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(last.replace('Z','+00:00'))).total_seconds() if last else None
 pending=db.execute('SELECT count(*) FROM stops WHERE delivered_at IS NULL').fetchone()[0]
 failed=db.execute('SELECT count(*) FROM stops WHERE delivered_at IS NULL AND attempts>0').fetchone()[0]
 print(json.dumps({'lastSuccessfulCycle':last,'cycleAgeSeconds':round(lag) if lag is not None else None,'pendingStops':pending,'retryingStops':failed,'healthy':lag is not None and lag<180 and failed==0},indent=2))
