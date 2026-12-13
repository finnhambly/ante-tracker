"""Check step indexing and rollback before sending the public summary."""
import json
import tempfile
import unittest
from pathlib import Path

from publish import BASE, BATCH, collect


def beat(session, step):
    return json.dumps(dict(event='heartbeat', alive=True, state='running',
        tpu_supervisor='2026-12-13T21:00:00Z', session='ante4b-s2-v41-'+session,
        log_tail=['private diagnostic', json.dumps(dict(step=step, tokens=(step+1)*BATCH,
            loss=2.1, tok_per_s=13000, grad_norm=.1, lr=.004, window_seconds=160))]))


class Feed(unittest.TestCase):
    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            log = Path(tmp) / 'test.jsonl'
            log.write_text('\n'.join([beat('a', BASE),beat('a', BASE+7),beat('a', BASE+7),
                beat('b', BASE+4),beat('b', BASE+5),'{"partial"']))
            report = collect([log])
            self.assertEqual([x[0] for x in report['samples']], [BASE, BASE+4, BASE+5])
            self.assertEqual(report['sessions'], 2)
            self.assertNotIn('private', json.dumps(report))
