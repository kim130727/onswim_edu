"""Build a local review map. --refresh reads active Korean publications only."""
import argparse, base64, csv, json, os, re
from pathlib import Path
from collections import Counter
D = Path(__file__).resolve().parent
ROOT = D.parents[1]
FIELDS = 'problem_id revision grade route stage symbol skill title note'.split()


def unique(rows):
    by_id = {r['problem_id']: r for r in rows}
    if len(by_id) != len(rows) or '' in by_id:
        raise ValueError('문항 ID 중복 또는 누락')
    return by_id


def reconcile(mapping, published):
    known = unique(mapping)
    matched, pending = [], []
    for pid, row in unique(published).items():
        old = known.get(pid)
        if old and all(old[k] == str(row[k]) for k in ('revision', 'grade')):
            matched.append(old)
        else:
            pending.append({**row, 'note': '개정 확인' if old else '신규 분류'})
    return matched, pending


def read_public():
    import psycopg
    from psycopg.rows import dict_row
    url = os.environ.get('DATABASE_URL')
    if not url:
        url = next(s.partition('=')[2].strip().strip('"').strip("'") for s in
                   (ROOT/'.env').read_text(encoding='utf-8-sig').splitlines() if s.startswith('DATABASE_URL='))
    with psycopg.connect(url, row_factory=dict_row, connect_timeout=10) as conn:
        conn.read_only = True
        return conn.execute("""select problem_id, public_content->>'revision' as revision,
            grade, title from public.published_problems
            where language='ko' and is_active order by problem_id""").fetchall()


def assets():
    src = (ROOT/'apps/mobile/src/assets/openPeepsPresets.ts').read_text(encoding='utf8')
    for line in src.splitlines():
        if line.startswith('export const OPEN_PEEP'):
            svg = json.loads(line.split(' = ')[1].split('];')[0]+']')[0]['faces']['happy']
            svg = re.sub(r'fill="#(?!000|fff)[a-f0-9]{6}"', 'fill="#fff"', svg, flags=re.I)
            yield 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()


def build(refresh):
    with (D/'mapping.csv').open(encoding='utf-8-sig', newline='') as f:
        source = list(csv.DictReader(f))
    if any(not all(row[k] for k in FIELDS[:-1]) for row in source):
        raise ValueError('빈 분류 필드')
    catalog = read_public() if refresh else source
    rows, pending = reconcile(source, catalog)
    stages = {}
    for row in source:
        key = row['stage']
        stage = stages.setdefault(key, dict(name=key, route=row['route'], icon=row['symbol'], items=[]))
        if stage['route'] != row['route'] or stage['icon'] != row['symbol']:
            raise ValueError(key)
    if list(Counter(s['route'] for s in stages.values()).values()) != [4]*6:
        raise ValueError('지도 배치 확인 필요')
    for row in rows:
        stages[row['stage']]['items'].append([row[k] for k in ('problem_id','grade','skill','title','note')])
    tutor, student = assets()
    base = (D.parent/'skills.tpl').read_text(encoding='utf-8-sig').split('</style>')[0]
    tokens = (ROOT/'packages/student-renderer/src/tokens.css').read_text(encoding='utf8')
    base = base.replace('TOKENS',''.join(re.findall(r'--mm-color-(?:primary|text-primary|text-secondary): [^;]+;',tokens)[:3]))
    body = (D/'map.tpl').read_text(encoding='utf-8-sig').replace('TUTOR', tutor).replace('STUDENT',student)
    group = (ROOT/'apps/mobile/src/components/learning-group.png').read_bytes()
    body = body.replace('GROUP_IMAGE', 'data:image/png;base64,' + base64.b64encode(group).decode())
    data = json.dumps([list(stages.values()),pending],ensure_ascii=False).replace('<',r'\u003c')
    (D/'index.html').write_text(base+body.replace('BANK_DATA',data), encoding='utf8')
    if refresh:
        with (D/'pending.csv').open('w',encoding='utf-8-sig',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=FIELDS)
            writer.writeheader()
            writer.writerows(pending)
    print(len(catalog), len(rows), len(pending), Counter(r['route'] for r in rows),
          len({r['skill'] for r in rows}), Counter(r['grade'] for r in rows))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh',action='store_true')
    build(parser.parse_args().refresh)

