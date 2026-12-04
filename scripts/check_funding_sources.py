"""Check reviewed sources for changes; never infer eligibility or renew review dates.

Writes a review queue atomically. Exit 0: unchanged, 1: review needed, 2: fetch failed.
Only configured official information pages are fetched; no forms are submitted.
"""
import argparse
import datetime as dt
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import urllib.request

MAX_BYTES = 8 * 1024 * 1024


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'noscript', 'svg'):
            self.hidden += 1
        if tag == 'a' and not self.hidden:
            href = dict(attrs).get('href', '')
            if href and '/cdn-cgi/l/email-protection' not in href and not href.startswith(('#', 'mailto:', 'tel:', 'javascript:')):
                self.parts.append('[link:' + href + ']')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript', 'svg'):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def source_digest(body, content_type):
    if 'application/pdf' in content_type and body.startswith(b'%PDF-'):
        return hashlib.sha256(body).hexdigest()
    if 'text/html' not in content_type:
        raise ValueError('Expected official HTML or PDF, received ' + content_type)
    parser = VisibleText()
    parser.feed(body.decode('utf-8', errors='replace'))
    visible = ' '.join(' '.join(parser.parts).split())
    if len(visible) < 250:
        raise ValueError('Page has too little readable content; manual review needed.')
    return hashlib.sha256(visible.encode()).hexdigest()


def fetch_digest(url):
    if not url.startswith('https://'):
        raise ValueError('Only HTTPS sources are supported.')
    request = urllib.request.Request(url, headers={'User-Agent': 'CharityPeerFinder/0.1 (source freshness check)'})
    with urllib.request.urlopen(request, timeout=20) as response:
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError('Source exceeds the 8 MB check limit.')
        return source_digest(body, response.headers.get_content_type())


def check_sources(catalogue, now, fetch=fetch_digest):
    fetched = {}
    rows = []
    for programme in catalogue:
        url = programme['sourceUrl']
        if url not in fetched:
            try:
                fetched[url] = {'sha256': fetch(url)}
            except Exception as error:
                fetched[url] = {'error': f'{type(error).__name__}: {error}'}
        result = fetched[url]
        review = dt.date.fromisoformat(programme['reviewedAt'])
        due = review + dt.timedelta(days=programme['reviewWithinDays'])
        reasons = []
        if 'error' in result:
            reasons.append('source_unavailable')
        elif not programme.get('sourceSha256'):
            reasons.append('no_reviewed_hash')
        elif result['sha256'] != programme['sourceSha256']:
            reasons.append('source_changed')
        if now.date() >= due or now.date() < review:
            reasons.append('review_due')
        deadline = programme.get('deadlineAt')
        if deadline and now >= dt.datetime.fromisoformat(deadline.replace('Z', '+00:00')) and programme['status'] != 'closed':
            reasons.append('deadline_passed')
        rows.append({'id': programme['id'], 'sourceUrl': url, 'reviewedAt': programme['reviewedAt'],
                     'reviewDue': due.isoformat(), 'reasons': reasons, **result})
    return {'checkedAt': now.isoformat(), 'hashVersion': 1, 'programmes': rows}


def review_summary(report):
    pending = [row for row in report['programmes'] if row['reasons']]
    lines = ['# Funding programme review queue', '',
             f"Checked {report['checkedAt']}. {len(pending)} of {len(report['programmes'])} programmes need review.", '',
             'Review the official guidance, then update the programme facts (including structured conditions), reviewedAt and sourceSha256 together. '
             'A changed page can be navigation noise; a successful fetch does not confirm applications are open.', '']
    for row in pending:
        lines += [f"## {row['id']}", '', f"Source: <{row['sourceUrl']}>", '',
                  f"Reasons: {', '.join(row['reasons'])}. Last reviewed: {row['reviewedAt']}. Review due: {row['reviewDue']}.", '']
    if not pending:
        lines += ['No source changes or overdue reviews were detected. Existing review dates were not extended.', '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalogue', type=Path, default=Path('src/lib/data/opportunities.json'))
    parser.add_argument('--output', type=Path, default=Path('reports/funding-review.json'))
    parser.add_argument('--summary', type=Path, default=Path('reports/funding-review.md'))
    args = parser.parse_args()
    report = check_sources(json.loads(args.catalogue.read_text()), dt.datetime.now(dt.timezone.utc))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix('.tmp')
    temporary.write_text(json.dumps(report, indent=2) + '\n')
    temporary.replace(args.output)
    args.summary.parent.mkdir(parents=True, exist_ok=True)
    args.summary.write_text(review_summary(report))
    for row in report['programmes']:
        print(row['id'] + ': ' + (', '.join(row['reasons']) or 'unchanged; review date NOT extended'))
    print('Review queue: ' + str(args.output))
    if any('error' in row for row in report['programmes']):
        raise SystemExit(2)
    if any(row['reasons'] for row in report['programmes']):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
