# Turn the render-backdrops walk's screenshots into the menu backdrops:
#   arena-<id>-court / arena-<id>-wide  -> 1400x722 JPEG (centre crop of the 1400x746 frame)
#   action-<id>-0 / action-<id>-1       -> 1400x746 JPEG
# usage: python3 scripts/walk/install-backdrops.py <walk output folder> ui2/assets/img
import os, re, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
done = 0
for f in sorted(os.listdir(src)):
    m = re.match(r'^\d+-((arena|action)-[a-z]+-(court|wide|0|1))\.png$', f)
    if not m:
        continue
    name, kind = m.group(1), m.group(2)
    im = Image.open(os.path.join(src, f)).convert('RGB')
    if im.size != (1400, 746):
        im = im.resize((1400, 746), Image.LANCZOS)
    if kind == 'arena':
        im = im.crop((0, 12, 1400, 734))
    im.save(os.path.join(dst, name + '.jpg'), 'JPEG', quality=84, optimize=True, progressive=True)
    done += 1
print(f'{done} backdrops written to {dst}')
