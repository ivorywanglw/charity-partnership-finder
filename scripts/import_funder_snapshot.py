"""Import a verified snapshot into this repo's D1; retain active + previous tables.

Requires an explicit --local or --remote. Never changes another module's tables.
Only use after the snapshot has been archived. Keeps the previous active snapshot
for rollback; older versions remain in the permanent snapshot archives.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess


def verify_snapshot(directory):
    manifest = json.loads((directory / 'snapshot.json').read_text())
    required = {'grant-library.sqlite', 'grant-library.sql', 'grant-library-manifest.json', 'opportunities.json'}
    if manifest.get('version') != 1 or set(manifest.get('files', {})) != required:
        raise ValueError('Unsupported snapshot manifest.')
    for name, expected in manifest['files'].items():
        path = directory / name
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        if digest != expected['sha256'] or path.stat().st_size != expected['bytes']:
            raise ValueError('Snapshot checksum mismatch: ' + name)
    meta = json.loads((directory / 'grant-library-manifest.json').read_text())
    if not re.fullmatch(r'grant_library_[a-f0-9]{16}', meta['table']):
        raise ValueError('Invalid snapshot table.')
    return meta


def obsolete_tables(names, active, previous):
    keep = {active, previous}
    return sorted(name for name in names if re.fullmatch(r'grant_library_[a-f0-9]{16}', name) and name not in keep)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--local', action='store_true')
    mode.add_argument('--remote', action='store_true')
    parser.add_argument('--active-manifest-output', type=Path)
    args = parser.parse_args()
    command = [str(Path('node_modules/.bin/wrangler')), 'd1', 'execute', 'DB', '--local' if args.local else '--remote']

    def query(sql):
        run = subprocess.run([*command, '--command', sql, '--json'], check=True, capture_output=True, text=True)
        results = json.loads(run.stdout)
        if any(result.get('success') is False for result in results):
            raise RuntimeError('D1 query failed.')
        return results[0]['results']

    def active():
        if not query("SELECT name FROM sqlite_master WHERE name='grant_library_meta'"):
            return None
        rows = query("SELECT value FROM grant_library_meta WHERE key='active'")
        return json.loads(rows[0]['value']) if rows else None

    previous = active()
    if args.active_manifest_output:
        args.active_manifest_output.parent.mkdir(parents=True, exist_ok=True)
        if previous:
            args.active_manifest_output.write_text(json.dumps(previous, indent=2) + '\n')
        return
    meta = verify_snapshot(args.directory)
    if previous and meta['observedThrough'] < previous['observedThrough']:
        raise ValueError('Refusing to replace the active snapshot with an older observation.')
    subprocess.run([*command, '--file', str(args.directory / 'grant-library.sql'), '--yes'], check=True)
    if active()['table'] != meta['table']:
        raise RuntimeError('Active snapshot did not change to the imported version.')
    actual = query(f"SELECT count(*) AS count FROM {meta['table']}")[0]['count']
    if actual != meta['statistics']['awards']:
        raise RuntimeError('Imported award count does not match the manifest; cleanup skipped.')
    names = [row['name'] for row in query("SELECT name FROM sqlite_master WHERE type='table'")]
    # Keep the prior active table, even when re-running the same import.
    if previous and previous['table'] != meta['table']:
        for table in obsolete_tables(names, meta['table'], previous['table']):
            query(f'DROP TABLE IF EXISTS {table}_fts; DROP TABLE IF EXISTS {table};')
    print(f"Active: {meta['table']} ({actual:,} awards); previous active snapshot retained.")


if __name__ == '__main__':
    main()
