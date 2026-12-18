"""Make public copies of the Conformance Clock screenshots.

Crops each one to the app (no Jira navigation, sidebar or avatar) and covers the signer's
or reporter's display name with a plain bar. Originals are not changed.
Usage: python cc_public_shots.py <conformance-clock dir>
"""
import os
import shutil
import sys
from PIL import Image, ImageDraw

root = sys.argv[1]
src = os.path.join(root, "evidence", "screenshots")
out = os.path.join(root, "evidence", "screenshots-public")
os.makedirs(out, exist_ok=True)

PAGE = (262, 46, 1556, 744)      # project page content, right of the sidebar and under the top bar
ROVO = (1212, 46, 1556, 744)     # the Rovo chat panel only
ISSUE = (262, 48, 1306, 694)     # the issue view


def lozenges(im):
    """Find the green 'Signed by' lozenges by their background colour."""
    px = im.load()
    w, h = im.size
    def is_bg(p):
        r, g, b = p[:3]
        return 195 <= r <= 235 and 222 <= g <= 250 and 145 <= b <= 210 and g - r >= 10 and g - b >= 30
    rows = {}
    for y in range(h):
        xs = [x for x in range(w) if is_bg(px[x, y])]
        if len(xs) >= 25:
            rows[y] = (min(xs), max(xs))
    boxes = []
    ys = sorted(rows)
    i = 0
    while i < len(ys):
        j = i
        while j + 1 < len(ys) and ys[j + 1] - ys[j] <= 2:
            j += 1
        if ys[j] - ys[i] >= 8:
            grp = ys[i:j + 1]
            x0 = sorted(rows[y][0] for y in grp)[len(grp) // 2]
            x1 = sorted(rows[y][1] for y in grp)[len(grp) // 2]
            boxes.append((x0, ys[i], x1, ys[j]))
        i = j + 1
    return boxes


def cover_lozenge_names(im):
    d = ImageDraw.Draw(im)
    n = 0
    for (x0, y0, x1, y1) in lozenges(im):
        w = x1 - x0
        d.rounded_rectangle((x0 + int(w * 0.44), y0 + 3, x1 - 4, y1 - 3), radius=3, fill=(74, 103, 31))
        n += 1
    return n


def bar(im, box, fill):
    ImageDraw.Draw(im).rounded_rectangle(box, radius=4, fill=fill)


report = []
for name in sorted(os.listdir(src)):
    if not name.endswith(".jpg"):
        continue
    im = Image.open(os.path.join(src, name)).convert("RGB")
    note = ""
    if name.startswith("9-"):
        im = im.crop(ROVO)
    elif name.startswith("10-"):
        bar(im, (956, 261, 1066, 285), (221, 224, 229))      # reporter avatar and name
        im = im.crop(ISSUE)
        note = "reporter covered"
    elif name.startswith("11-"):
        bar(im, (889, 623, 968, 640), (150, 157, 166))        # signer's name in the statement
        note = "signer covered"
    else:
        # Only the two statement pictures carry "Signed by" lozenges.
        n = cover_lozenge_names(im) if name.startswith(("4-", "12-")) else 0
        im = im.crop(PAGE)
        note = f"{n} lozenges covered" if n else ""
    im.save(os.path.join(out, name), quality=90)
    report.append(f"{name} {im.size} {note}")

# The site's own picture of the signed rows.
site_img = os.path.join(root, "site", "img", "signed.jpg")
backup_dir = os.path.join(root, "evidence", "site-img-original")
os.makedirs(backup_dir, exist_ok=True)
backup = os.path.join(backup_dir, "signed.jpg")
if not os.path.exists(backup):
    shutil.copy2(site_img, backup)
im = Image.open(backup).convert("RGB")
n = cover_lozenge_names(im)
im.save(site_img, quality=90)
report.append(f"site/img/signed.jpg {im.size} {n} lozenges covered")
print("\n".join(report))
