"""Publish numeric training observations only. The old page froze when Stage 1 stopped."""
import base64
import datetime as dt
import json
import math
from pathlib import Path
import subprocess
import sys

ROOT = Path.home() / 'Projects/antistatic-learner/data/private'
API = 'repos/finnhambly/ante-tracker/contents/status.json'
BASE, COUNT, BATCH = 42390, 2496, 2097152


def collect(files):
    points, sessions = {}, set()
    seen = last = sample_session = None
    state = 'waiting'
    verified = BASE
    for file in files:
        with file.open() as stream:
            for line in stream:
                try:
                    row = json.loads(line)
                except ValueError:
                    continue
                event, session = row.get('event'), row.get('session', '')
                if not isinstance(session, str) or not session.startswith('ante4b-s2-v41-'):
                    continue
                if event == 'cycle_job_exited':
                    if row.get('upload_verified') and row.get('uploaded_step'):
                        verified = max(verified, int(row['uploaded_step']))
                    state = 'waiting' if row.get('final_rc') in (0,10) else 'interrupted'
                if event != 'heartbeat':
                    continue
                sessions.add(session)
                seen = dt.datetime.fromisoformat(row['tpu_supervisor'].replace('Z','+00:00')).isoformat()
                state = 'training' if row.get('alive') and row.get('state') == 'running' else 'waiting'
                for raw in row.get('log_tail') or []:
                    try:
                        x = json.loads(raw)
                        step = int(x['step'])
                        vals = [float(x[k]) for k in ('loss','tok_per_s','grad_norm','lr','window_seconds')]
                    except (ValueError, KeyError, TypeError):
                        continue
                    if not (BASE <= step < BASE+COUNT and x.get('tokens') == (step+1)*BATCH
                            and all(map(math.isfinite, vals)) and vals[1] > 0):
                        continue
                    if session != sample_session:
                        # A preemption can discard every step since the last durable save.
                        points = {k: v for k, v in points.items() if k < step or k < verified}
                        sample_session = session
                    if step not in points or points[step][1:] != vals:
                        if points and step < max(points):
                            continue
                        last = seen
                        points[step] = [step, *vals]
    if not points:
        raise ValueError('No usable production observations')
    return dict(run_name='ante-4b-s2-1981-v41', heartbeat=seen, advanced=last, state=state,
                base=BASE, steps=COUNT, batch=BATCH, sessions=len(sessions), verified=verified,
                samples=[points[k] for k in sorted(points)])


def api(*args, payload=None):
    return json.loads(subprocess.check_output(['/opt/homebrew/bin/gh','api',API,*args],
                      input=payload, timeout=45))


if __name__ == '__main__':
    status = collect(sorted(ROOT.glob('colab-tpu-s2-1981-v41-prod-*/tpu_supervisor.jsonl')))
    data = (json.dumps(status, separators=(',',':'))+'\n').encode()
    if '--publish' not in sys.argv:
        Path('status.json').write_bytes(data)
    else:
        current = api()
        if current.get('content') and base64.b64decode(current['content']) != data:
            if json.loads(base64.b64decode(current['content']))['run_name'] != status['run_name']:
                sys.exit('Another run owns the feed')
            api('-X','PUT','--input','-',payload=json.dumps(dict(
                message='Cooldown · step %d' % status['samples'][-1][0],
                content=base64.b64encode(data).decode(), sha=current['sha'])).encode())
