"""아이콘 원본(scripts/PmIcons.kt, 예전 안드로이드 앱의 24×24 라인 아이콘) → src/icons.gen.ts.

`val Name = stroke("id", width, path...)` · `fill("id", path...)` 정의를 읽어 SVG 경로로 바꿉니다.
circle() · rect() · ellipse() 도우미와 상수(FOLDER 등)는 여기서 같은 식으로 계산합니다.
"""
import json
import os
import re
import shutil

here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'PmIcons.kt')
android = os.path.join(here, '..', '..', 'app', 'src', 'main', 'java', 'com', 'drivepic', 'app', 'ui', 'theme', 'PmIcons.kt')
if os.path.exists(android):
    shutil.copyfile(android, src)
text = open(src, encoding='utf-8').read()


def num(x):
    s = ('%f' % x).rstrip('0').rstrip('.')
    return s if s not in ('', '-0') else '0'


def circle(cx, cy, r):
    return f"M{num(cx - r)},{num(cy)}A{num(r)},{num(r)} 0 1,0 {num(cx + r)},{num(cy)}A{num(r)},{num(r)} 0 1,0 {num(cx - r)},{num(cy)}Z"


def rect(x, y, w, h, r):
    return (f"M{num(x + r)},{num(y)}H{num(x + w - r)}A{num(r)},{num(r)} 0 0,1 {num(x + w)},{num(y + r)}V{num(y + h - r)}"
            f"A{num(r)},{num(r)} 0 0,1 {num(x + w - r)},{num(y + h)}H{num(x + r)}A{num(r)},{num(r)} 0 0,1 {num(x)},{num(y + h - r)}"
            f"V{num(y + r)}A{num(r)},{num(r)} 0 0,1 {num(x + r)},{num(y)}Z")


def ellipse(cx, cy, rx, ry):
    return f"M{num(cx - rx)},{num(cy)}A{num(rx)},{num(ry)} 0 1,0 {num(cx + rx)},{num(cy)}A{num(rx)},{num(ry)} 0 1,0 {num(cx - rx)},{num(cy)}Z"


consts = {}
for m in re.finditer(r'private const val (\w+)\s*=\s*\n?\s*"([^"]*)"', text):
    consts[m.group(1)] = m.group(2)


def evaluate(expr):
    """Kotlin 인자 하나(문자열 이어 붙이기 · 도우미 호출 · 상수)를 계산합니다."""
    e = expr.strip()
    e = re.sub(r'(\d+(?:\.\d+)?)f\b', r'\1', e)
    env = {'circle': circle, 'rect': rect, 'ellipse': ellipse}
    env.update(consts)
    return eval('(' + e + ')', {'__builtins__': {}}, env)


def split_args(s):
    args, depth, cur, in_str = [], 0, '', False
    for ch in s:
        if ch == '"':
            in_str = not in_str
        if not in_str:
            if ch == '(':
                depth += 1
            elif ch == ')':
                depth -= 1
            elif ch == ',' and depth == 0:
                args.append(cur)
                cur = ''
                continue
        cur += ch
    if cur.strip():
        args.append(cur)
    return [a for a in (x.strip() for x in args) if a]


icons = {}
for m in re.finditer(r'val (\w+)\s*=\s*(stroke|fill)\(', text):
    name, kind = m.group(1), m.group(2)
    i, depth = m.end(), 1
    while depth:
        if text[i] == '(':
            depth += 1
        elif text[i] == ')':
            depth -= 1
        i += 1
    args = split_args(text[m.end():i - 1])
    args = [a for a in args if not a.startswith('join')]
    if kind == 'stroke':
        width = float(args[1].rstrip('f'))
        paths = [evaluate(a) for a in args[2:]]
        icons[name] = {'w': width, 'p': paths}
    else:
        icons[name] = {'f': [evaluate(a) for a in args[1:]]}

speaker = consts.get('SPEAKER', '')
icons['Muted'] = {'f': [speaker], 'w': 2.2, 'p': ['M16 9.5l5 5M21 9.5l-5 5']}
icons['SoundOn'] = {'f': [speaker], 'w': 2.2, 'p': ['M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11']}

dst = os.path.join(here, '..', 'src', 'icons.gen.ts')
with open(dst, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// 자동 생성(scripts/gen_icons.py) — 24×24 라인 아이콘(w = 선 굵기, p = 선, f = 채움)\n')
    f.write('export type IconDef = { w?: number; p?: string[]; f?: string[] }\n')
    f.write('export const ICONS = ' + json.dumps(icons, ensure_ascii=False, indent=1) + ' satisfies Record<string, IconDef>\n')
print(len(icons), 'icons')
