"""문구 원본(scripts/strings.xml, 예전 안드로이드 앱의 res/values/strings.xml) → src/strings.gen.ts.

안드로이드 앱이 아직 있으면 그 파일을 먼저 복사해 옵니다(같은 키 · 같은 문구).
"""
import json
import os
import re
import shutil

here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'strings.xml')
android = os.path.join(here, '..', '..', 'app', 'src', 'main', 'res', 'values', 'strings.xml')
if os.path.exists(android):
    shutil.copyfile(android, src)

text = open(src, encoding='utf-8').read()
out = {}
for m in re.finditer(r'<string name="([^"]+)"[^>]*>(.*?)</string>', text, re.S):
    v = m.group(2)
    v = v.replace("\\'", "'").replace('\\"', '"').replace('\\n', '\n').replace('\\@', '@')
    v = v.replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&')
    out[m.group(1)] = v

dst = os.path.join(here, '..', 'src', 'strings.gen.ts')
with open(dst, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// 자동 생성(scripts/gen_strings.py) — 직접 고치지 말고 scripts/strings.xml 을 고친 뒤 npm run gen\n')
    f.write('export const S = ' + json.dumps(out, ensure_ascii=False, indent=1) + ' as const\n')
print(len(out), 'strings')
