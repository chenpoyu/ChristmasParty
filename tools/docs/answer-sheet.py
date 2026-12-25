"""由 config/QUESTION-BANK.json 產生主持人題庫答案表（只讀題庫，不修改）。用法：python -I tools/docs/answer-sheet.py <輸出.md>"""
import json, sys, hashlib
src = 'config/QUESTION-BANK.json'
raw = open(src, 'rb').read()
b = json.loads(raw.decode('utf-8'))
D = {'low': '低', 'mid': '中', 'high': '高'}
R = {'warmup': '暖身', 'recommended': '正式', 'backup': '備用'}
plan_z = 'W00 M01 S01 N01 M02 S03 N03 M03 S04 N05 M05 S05 N06'.split()
plan_q = 'Q01 Q07 Q14 Q08 Q03 Q09 Q16 Q04 Q17 Q05 Q11 Q18'.split()
def order(items, plan):
    idx = {k: i for i, k in enumerate(plan)}
    return sorted(items, key=lambda x: (idx.get(x['id'], 99), x['id']))
L = ['# 題庫答案表（主持人專用・請勿投影）', '',
     f'來源：`{src}`（SHA-256 `{hashlib.sha256(raw).hexdigest()[:16]}…`），共 {len(b["zhuyin"])} + {len(b["quiz"])} = {len(b["zhuyin"]) + len(b["quiz"])} 題。本表由程式產生，題意與答案未修改。',
     '依建議出題順序排列；「備用」用於同分決勝或替換。彩排時請逐題確認注音讀音（見 REHEARSAL-CHECKLIST）。', '',
     '## 第二關｜聖誕密碼・注音積分戰', '',
     '| 順序 | 題號 | 類型 | 難度・分 | 注音 | 答案 | 故事提示 | 追加提示 |', '|---|---|---|---|---|---|---|---|']
for i, q in enumerate(order(b['zhuyin'], plan_z)):
    n = plan_z.index(q['id']) if q['id'] in plan_z else '—'
    pts = '暖身不計分' if q.get('role') == 'warmup' else f"{D[q['difficulty']]}・{q['points']}"
    L.append(f"| {n} | {q['id']} | {R.get(q.get('role'), q.get('role'))} | {pts} | {' '.join(q['code'])} | **{q['answer']}** | {q.get('hint','')} | {q.get('extraHint','') or '—'} |")
L += ['', '## 第三關｜歡樂聖誕・知識搶答王', '',
      '| 順序 | 題號 | 類型 | 難度・分 | 題目 | 選項 | 正解 |', '|---|---|---|---|---|---|---|']
for q in order(b['quiz'], plan_q):
    n = plan_q.index(q['id']) + 1 if q['id'] in plan_q else '—'
    opts = '　'.join(f"{o['key']}. {o['text']}" for o in q['options'])
    ans = next(o['text'] for o in q['options'] if o['key'] == q['correctKey'])
    L.append(f"| {n} | {q['id']} | {R.get(q.get('role'), q.get('role'))} | {D[q['difficulty']]}・{q['points']} | {q['prompt']} | {opts} | **{q['correctKey']}. {ans}** |")
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print(len(b['zhuyin']), len(b['quiz']))
