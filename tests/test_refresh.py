import csv
import datetime as dt
import json
from pathlib import Path
import sqlite3
import tarfile
import tempfile
import unittest

from scripts.refresh_funder_data import snapshot, summary_count, verify_change
from scripts.import_funder_snapshot import verify_snapshot, obsolete_tables
from scripts.check_funding_sources import check_sources, review_summary, source_digest


class RefreshTest(unittest.TestCase):
    def test_counts_and_regression_protection(self):
        self.assertEqual(summary_count('<dt>Total grants</dt><dd>214,859</dd>'), 214859)
        for text in ['Service unavailable', 'Total grants 123 Total grants 234', 'Total grants 0']:
            with self.assertRaises(ValueError): summary_count(text)
        previous = {'observedThrough': '2026-12-04', 'statistics': {'awards': 100, 'funders': 10, 'recipients': 30}}
        current = {**previous, 'statistics': {**previous['statistics'], 'awards': 79}}
        with self.assertRaisesRegex(ValueError, '20%'): verify_change(previous, current)
        verify_change(previous, current, True)
        with self.assertRaisesRegex(ValueError, 'predate'): verify_change(previous, {**previous, 'observedThrough': '2020-01-01'})

    def test_snapshot_is_complete_immutable_importable_and_detects_tampering(self):
        row = {'Identifier': 'g1', 'Award Date': '2025-01-01', 'Amount Awarded': '1000', 'Currency': 'GBP',
               'Recipient Org:Identifier': 'outside-cohort', 'Recipient Org:Name': 'Youth club',
               'Funding Org:Identifier': 'fund', 'Funding Org:Name': 'Foundation', 'Title': 'Boxing',
               'Description': 'Youth sport', 'Grant Programme:Title': 'Movement', 'License': 'CC-BY',
               'Publisher Name': 'Foundation', 'Data Source': 'https://example.org/grants.csv', 'Recipient Individual Id': ''}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            raw, out, catalogue = root/'raw.csv', root/'snapshot', root/'opportunities.json'
            catalogue.write_text('[]')
            with raw.open('w', newline='') as stream:
                writer = csv.DictWriter(stream, fieldnames=list(row)); writer.writeheader()
                writer.writerows([row, row, {**row, 'Identifier': 'individual', 'Recipient Individual Id': 'person'},
                                  {**row, 'Identifier': 'conflict'}, {**row, 'Identifier': 'conflict', 'Amount Awarded': '2000'}])
            with self.assertRaisesRegex(ValueError, 'Incomplete'): snapshot(raw, out, '2026-12-04', 6, catalogue)
            self.assertFalse(out.exists())
            meta = snapshot(raw, out, '2026-12-04', 5, catalogue)
            self.assertEqual(meta['statistics']['awards'], 1)
            self.assertEqual(verify_snapshot(out)['table'], meta['table'])
            with self.assertRaisesRegex(ValueError, 'already exists'): snapshot(raw, out, '2026-12-04', 5, catalogue)
            with tarfile.open(out/'funding-snapshot.tar.gz') as archive:
                self.assertEqual(set(archive.getnames()), {'grant-library.sqlite', 'grant-library.sql', 'grant-library-manifest.json', 'opportunities.json', 'snapshot.json'})
            db = sqlite3.connect(':memory:')
            sql = (out/'grant-library.sql').read_text()
            db.executescript(sql); db.executescript(sql)
            self.assertEqual(db.execute(f'SELECT count(*) FROM {meta["table"]}').fetchone()[0], 1)
            db.close()
            (out/'grant-library.sql').write_text(sql + '--tampered')
            with self.assertRaisesRegex(ValueError, 'checksum'): verify_snapshot(out)

    def test_cleanup_only_owns_versioned_funder_tables(self):
        a, b, c = ['grant_library_' + char * 16 for char in 'abc']
        self.assertEqual(obsolete_tables([a,b,c,c+'_fts','users','grant_library_meta'], a,b), [c])

    def test_daily_queue_never_renews_review_dates(self):
        p = {'id': 'programme', 'sourceUrl': 'https://example.org', 'sourceSha256': 'old', 'reviewedAt': '2026-12-04', 'reviewWithinDays': 14, 'deadlineAt': None, 'status': 'open'}
        report = check_sources([p], dt.datetime(2026,12,18,tzinfo=dt.timezone.utc), lambda _: 'new')
        self.assertEqual(report['programmes'][0]['reasons'], ['source_changed', 'review_due'])
        self.assertIn('1 of 1', review_summary(report))
        self.assertEqual(p['reviewedAt'], '2026-12-04')
        def failed(_): raise TimeoutError()
        self.assertIn('source_unavailable', check_sources([p], dt.datetime.now(dt.timezone.utc), failed)['programmes'][0]['reasons'])
        body = '<main>' + ('Official programme. ' * 50) + '<a href="v1.pdf">Rules</a><script>1</script></main>'
        digest = lambda text: source_digest(text.encode(), 'text/html')
        self.assertEqual(digest(body), digest(body.replace('<script>1', '<script>2')))
        self.assertNotEqual(digest(body), digest(body.replace('v1.pdf','v2.pdf')))


if __name__ == '__main__': unittest.main()
