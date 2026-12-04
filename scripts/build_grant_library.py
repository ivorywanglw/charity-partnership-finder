"""Build a searchable SQLite library from a complete GrantNav CSV export.

Keeps all organisation recipients, independent of the peer-finder cohort. Produces
an offline SQLite file and optional D1-compatible SQL. No remote writes occur.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import urllib.parse

ATTRIBUTION = 'Contains data from GrantNav, a 360Giving application, under CC BY-SA 4.0. Original publisher licences and source URLs are retained per award. This regional export is not complete UK coverage.'
COLUMNS = ('id', 'recipient_id', 'recipient_name', 'funder_id', 'funder_name', 'award_date',
           'amount', 'currency', 'title', 'description', 'programme', 'source_url', 'publisher', 'licence', 'data_source')


def build(raw, output, observed_date, expected_rows, source_url, sql_output=None):
    dt.date.fromisoformat(observed_date)
    with raw.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    version = hashlib.sha256((digest + observed_date + 'v1').encode()).hexdigest()[:16]
    table = 'grant_library_' + version
    temporary = output.with_suffix('.building.sqlite')
    output.parent.mkdir(parents=True, exist_ok=True)
    if temporary.exists():
        temporary.unlink()
    db = sqlite3.connect(temporary)
    db.row_factory = sqlite3.Row
    schema = f'''CREATE TABLE {table} (
      id TEXT PRIMARY KEY, recipient_id TEXT NOT NULL, recipient_name TEXT NOT NULL,
      funder_id TEXT NOT NULL, funder_name TEXT NOT NULL, award_date TEXT NOT NULL,
      amount REAL NOT NULL, currency TEXT NOT NULL, title TEXT NOT NULL,
      description TEXT NOT NULL, programme TEXT NOT NULL, source_url TEXT NOT NULL,
      publisher TEXT NOT NULL, licence TEXT NOT NULL, data_source TEXT NOT NULL
    )'''
    db.execute(schema)
    db.execute('CREATE TABLE conflicts (id TEXT PRIMARY KEY, first_record TEXT, conflicting_record TEXT)')
    counts = collections.Counter()
    csv.field_size_limit(10_000_000)
    try:
        with raw.open(encoding='utf-8-sig', newline='') as source:
            for row in csv.DictReader(source, strict=True):
                counts['downloadedRows'] += 1
                if None in row or any(v is None for v in row.values()):
                    raise ValueError('Malformed or truncated CSV row.')
                if row.get('Recipient Individual Id') or not row['Recipient Org:Identifier']:
                    counts['notOrganisationRecipient'] += 1
                    continue
                date = row['Award Date'][:10]
                try:
                    dt.date.fromisoformat(date)
                    amount = float(row['Amount Awarded'])
                    if not math.isfinite(amount) or amount <= 0 or date > observed_date:
                        raise ValueError()
                except ValueError:
                    counts['invalidNonpositiveOrFutureAward'] += 1
                    continue
                if len(row['Currency']) != 3 or not row['Currency'].isalpha():
                    counts['invalidCurrency'] += 1
                    continue
                recipient = row.get('Recipient Org Canonical Org ID (additional data)') or row['Recipient Org:Identifier']
                funder = row.get('Funding Org Canonical Org ID (additional data)') or row['Funding Org:Identifier']
                identifier = row['Identifier']
                if not identifier or not funder or funder == recipient:
                    counts['missingIdOrSelfFunding'] += 1
                    continue
                licence = row['License'] or row['Metadata: Source License URL (additional data)']
                if not licence:
                    raise ValueError('Missing source licence for ' + identifier)
                values = (identifier, recipient,
                          row.get('Recipient Org Canonical Name (additional data)') or row['Recipient Org:Name'],
                          funder, row.get('Funding Org Canonical Name (additional data)') or row['Funding Org:Name'],
                          date, amount, row['Currency'], row['Title'], row['Description'], row['Grant Programme:Title'],
                          'https://grantnav.threesixtygiving.org/grant/' + urllib.parse.quote(identifier, safe=''),
                          row['Publisher Name'], licence, row['Data Source'])
                values = tuple(v.replace('\x00', '') if isinstance(v, str) else v for v in values)
                if db.execute('SELECT 1 FROM conflicts WHERE id=?', (identifier,)).fetchone():
                    counts['additionalConflictingRows'] += 1
                    continue
                previous = db.execute(f'SELECT * FROM {table} WHERE id=?', (identifier,)).fetchone()
                if previous:
                    if any(previous[k] != values[COLUMNS.index(k)] for k in ('recipient_id', 'funder_id', 'award_date', 'amount', 'currency')):
                        db.execute('INSERT INTO conflicts VALUES (?,?,?)', (identifier, json.dumps(dict(previous)), json.dumps(dict(zip(COLUMNS, values)))))
                        db.execute(f'DELETE FROM {table} WHERE id=?', (identifier,))
                        counts['conflictingGrantIdsExcluded'] += 1
                    else:
                        counts['duplicateRows'] += 1
                    continue
                db.execute(f'INSERT INTO {table} VALUES ({",".join("?" for _ in COLUMNS)})', values)
        if counts['downloadedRows'] != expected_rows:
            raise ValueError(f"Incomplete export: expected {expected_rows}, received {counts['downloadedRows']} rows.")
        aggregates = dict(db.execute(f'SELECT count(*) AS awards, count(DISTINCT funder_id) AS funders, count(DISTINCT recipient_id) AS recipients, min(award_date) AS firstAward, max(award_date) AS latestAward FROM {table}').fetchone())
        if not aggregates['awards']:
            raise ValueError('No organisation awards found.')
        indexes = [f'CREATE INDEX {table}_date ON {table}(award_date DESC, id)',
                   f'CREATE INDEX {table}_recipient ON {table}(recipient_id)',
                   f'CREATE INDEX {table}_funder ON {table}(funder_id)',
                   f"CREATE VIRTUAL TABLE {table}_fts USING fts5(title, description, recipient_name, funder_name, programme, content='{table}', content_rowid='rowid')",
                   f"INSERT INTO {table}_fts({table}_fts) VALUES ('rebuild')"]
        for statement in indexes:
            db.execute(statement)
        meta = {'version': 1, 'table': table, 'observedThrough': observed_date, 'sourceUrl': source_url,
                'rawSha256': digest, 'attribution': ATTRIBUTION, 'statistics': {**dict(counts), **aggregates},
                'scope': 'All organisation recipients in the supplied London regional export; not limited to the peer-finder cohort. CSV exposes primary recipient/funder fields only.'}
        db.execute('CREATE TABLE grant_library_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
        db.execute('INSERT INTO grant_library_meta VALUES (?,?)', ('active', json.dumps(meta)))
        db.commit()
        if sql_output:
            sql_output.parent.mkdir(parents=True, exist_ok=True)
            sql_temp = sql_output.with_suffix('.building.sql')
            with sql_temp.open('w') as dest:
                # Re-importing the same snapshot is harmless. Other snapshots are retained.
                dest.write(schema.replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS ', 1) + ';\n')
                for row in db.execute(f'SELECT * FROM {table} ORDER BY rowid'):
                    def quote(value):
                        return "'" + value.replace("'", "''") + "'" if isinstance(value, str) else str(value)
                    dest.write(f'INSERT OR IGNORE INTO {table} VALUES (' + ','.join(quote(v) for v in row) + ');\n')
                for statement in indexes:
                    statement = statement.replace('CREATE INDEX ', 'CREATE INDEX IF NOT EXISTS ').replace('CREATE VIRTUAL TABLE ', 'CREATE VIRTUAL TABLE IF NOT EXISTS ')
                    dest.write(statement + ';\n')
                # Activate only after every row and index was imported successfully.
                dest.write('CREATE TABLE IF NOT EXISTS grant_library_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);\n')
                encoded = json.dumps(meta).replace("'", "''")
                dest.write(f"INSERT OR REPLACE INTO grant_library_meta VALUES ('active','{encoded}');\n")
            sql_temp.replace(sql_output)
        db.close()
        temporary.replace(output)
        return meta
    except Exception:
        db.close()
        temporary.unlink(missing_ok=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--raw', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('data/grant-library.sqlite'))
    parser.add_argument('--sql-output', type=Path)
    parser.add_argument('--observed-date', required=True)
    parser.add_argument('--expected-rows', type=int, required=True)
    parser.add_argument('--source-url', default='https://grantnav.threesixtygiving.org/region/London.csv')
    args = parser.parse_args()
    meta = build(args.raw, args.output, args.observed_date, args.expected_rows, args.source_url, args.sql_output)
    print(json.dumps(meta, indent=2))


if __name__ == '__main__':
    main()
