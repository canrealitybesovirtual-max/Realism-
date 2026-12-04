# Sign faces drawn from scratch (our own work, CC0): FIA-style rally control boards, stage
# chevron boards and Vienna-convention road signs. Output: assets/signs/<id>.webp (RGBA, 512 px)
# + assets/signs/signs.json (physical size in metres, use). python3 tools/make_signs.py
import json, math, os
from PIL import Image, ImageDraw, ImageFont
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'signs'); os.makedirs(OUT, exist_ok=True)
S = 1024                      # draw at 2x, downsample to 512 (anti-aliasing)
RED, YEL, BEIGE, WHITE, BLACK, BLUE = (198, 30, 38), (250, 204, 21), (222, 205, 160), (247, 247, 242), (22, 22, 22), (20, 70, 160)
def font(px):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, px)
    return ImageFont.load_default()
meta = {}
def save(id, im, size_m, use):
    im.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, id + '.webp'), 'WEBP', quality=90)
    meta[id] = {'size_m': size_m, 'use': use}
def canvas(): return Image.new('RGBA', (S, S), (0, 0, 0, 0))
def disc(bg, ring=None):
    im = canvas(); d = ImageDraw.Draw(im); d.ellipse([16, 16, S - 16, S - 16], fill=ring or bg)
    if ring: d.ellipse([70, 70, S - 70, S - 70], fill=bg)
    return im, d
def clock(d, c=BLACK, r=260):
    x = y = S // 2; d.ellipse([x - r, y - r, x + r, y + r], outline=c, width=48)
    for k in range(12):
        a = k * math.pi / 6; r0, r1 = r - 70, r - 40
        d.line([x + r0 * math.sin(a), y - r0 * math.cos(a), x + r1 * math.sin(a), y - r1 * math.cos(a)], fill=c, width=18)
    d.line([x, y, x, y - r + 90], fill=c, width=34); d.line([x, y, x + 150, y + 40], fill=c, width=34)
def flag(d, chequer=False, c=BLACK):
    d.rectangle([300, 230, 330, 800], fill=c)                                 # pole
    x0, y0, w, h = 330, 230, 400, 280
    if not chequer: d.polygon([(x0, y0), (x0 + w, y0 + 30), (x0 + w - 20, y0 + h), (x0, y0 + h - 30)], fill=c)
    else:
        n = 5; cw, ch = w / n, h / 4
        d.rectangle([x0, y0, x0 + w, y0 + h], outline=c, width=10)
        for i in range(n):
            for j in range(4):
                if (i + j) % 2 == 0: d.rectangle([x0 + i * cw, y0 + j * ch, x0 + (i + 1) * cw, y0 + (j + 1) * ch], fill=c)
def bars(d, c=BLACK):
    for k in (-1, 0, 1):
        o = k * 170; d.polygon([(250 + o, 820), (380 + o, 820), (780 + o, 200), (650 + o, 200)], fill=c)
# FIA control zone discs (yellow = warning ~ 25 m before, red = control post, beige + bars = end of zone)
for col, nm in ((YEL, 'yellow'), (RED, 'red')):
    im, d = disc(col); clock(d); save(f'fia_tc_{nm}', im, [0.7, 0.7], f'time control, {nm} board')
    im, d = disc(col); flag(d); save(f'fia_stage_start_{nm}', im, [0.7, 0.7], f'special stage start, {nm} board')
    im, d = disc(col); flag(d, True); save(f'fia_flying_finish_{nm}', im, [0.7, 0.7], f'flying finish, {nm} board')
    im, d = disc(col); d.text((S // 2, S // 2), 'STOP', font=font(260), fill=BLACK, anchor='mm'); save(f'fia_stop_{nm}', im, [0.7, 0.7], f'stop point, {nm} board')
im, d = disc(BEIGE); bars(d); save('fia_end_of_zone', im, [0.7, 0.7], 'end of control zone (beige, three bars)')
# stage chevron boards (rectangular, 2:1 content centred in a square texture with transparent margin)
def chevrons(bg, fg, left, n=3):
    im = canvas(); d = ImageDraw.Draw(im); top, bot = 256, 768
    d.rectangle([0, top, S, bot], fill=bg)
    w = S / n
    for i in range(n):
        x = i * w + w * 0.18; tip = x if left else x + w * 0.64; back = x + w * 0.64 if left else x
        th = w * 0.26
        pts = [(back, top + 40), (tip, (top + bot) / 2), (back, bot - 40), (back + (th if left else -th), bot - 40), (tip + (th if left else -th), (top + bot) / 2), (back + (th if left else -th), top + 40)]
        d.polygon(pts, fill=fg)
    d.rectangle([0, top, S, bot], outline=(60, 60, 60), width=8)
    return im
for bgc, fgc, nm in ((WHITE, BLACK, 'bw'), (YEL, BLACK, 'yb'), (RED, WHITE, 'rw')):
    for left in (True, False):
        save(f'chevron_{nm}_{"left" if left else "right"}', chevrons(bgc, fgc, left), [1.2, 0.6], 'stage direction board; texture is square, board occupies v 0.25..0.75')
# caution boards used by rally organisers before hazards: ! / !! / !!! on yellow
for k in (1, 2, 3):
    im = canvas(); d = ImageDraw.Draw(im); d.rectangle([60, 60, S - 60, S - 60], fill=YEL, outline=BLACK, width=24)
    d.text((S // 2, S // 2), '!' * k, font=font(560), fill=BLACK, anchor='mm'); save(f'caution_{k}', im, [0.6, 0.6], f'hazard board, {k} exclamation marks')
# Vienna-convention warning triangles (white field, red border) with simple pictograms
def tri():
    im = canvas(); d = ImageDraw.Draw(im); a = [(S / 2, 70), (S - 50, S - 130), (50, S - 130)]
    d.polygon(a, fill=RED); b = [(S / 2, 230), (S - 210, S - 210), (210, S - 210)]; d.polygon(b, fill=WHITE); return im, d
def curve(d, left, double=False):
    import numpy as np
    pts = []
    for t in np.linspace(0, 1, 60):
        y = 760 - t * 330
        x = 512 + (-1 if left else 1) * (0 if t < 0.35 else ((t - 0.35) / 0.65) ** 1.6 * 150)
        if double: x = 512 + (-1 if left else 1) * 110 * math.sin(t * math.pi * 1.6)
        pts.append((x, y))
    d.line(pts, fill=BLACK, width=58, joint='curve')
    ex, ey = pts[-1]; px, py = pts[-6]; a = math.atan2(ey - py, ex - px)
    L = 90; d.polygon([(ex + L * math.cos(a), ey + L * math.sin(a)), (ex + 70 * math.cos(a + 2.3), ey + 70 * math.sin(a + 2.3)), (ex + 70 * math.cos(a - 2.3), ey + 70 * math.sin(a - 2.3))], fill=BLACK)
im, d = tri(); curve(d, True); save('warn_curve_left', im, [0.9, 0.79], 'bend to the left')
im, d = tri(); curve(d, False); save('warn_curve_right', im, [0.9, 0.79], 'bend to the right')
im, d = tri(); curve(d, True, True); save('warn_double_bend', im, [0.9, 0.79], 'double bend')
im, d = tri(); d.rectangle([482, 420, 542, 640], fill=BLACK); d.ellipse([480, 670, 544, 734], fill=BLACK); save('warn_danger', im, [0.9, 0.79], 'other danger')
im, d = tri()
import random; random.seed(7)
d.polygon([(330, 760), (460, 470), (500, 470), (390, 760)], fill=BLACK)                   # car on loose chippings, simplified: road + stones
for k in range(26):
    x, y = 560 + random.random() * 170, 470 + random.random() * 280; r = 10 + random.random() * 14
    if y > 470 + (x - 560) * 0.2: d.ellipse([x - r, y - r, x + r, y + r], fill=BLACK)
save('warn_loose_chippings', im, [0.9, 0.79], 'loose chippings / gravel')
im, d = tri()                                                                                # leaping deer silhouette (simplified)
d.polygon([(330, 650), (420, 560), (560, 540), (640, 470), (700, 420), (690, 470), (720, 490), (660, 520), (630, 600), (700, 700), (660, 710), (590, 620), (480, 640), (420, 720), (380, 715), (420, 640)], fill=BLACK)
d.line([(690, 430), (720, 360), (760, 350)], fill=BLACK, width=14); d.line([(700, 420), (680, 350)], fill=BLACK, width=14)
save('warn_deer', im, [0.9, 0.79], 'wild animals')
im, d = disc(RED); d.rectangle([180, 440, S - 180, S - 440], fill=WHITE); save('no_entry', im, [0.6, 0.6], 'no entry')
im, d = disc(WHITE, RED); save('road_closed', im, [0.6, 0.6], 'closed to all vehicles')
# spectator / safety signs: red-white "NO SPECTATORS" style prohibition with a person pictogram
im, d = disc(WHITE, RED)
d.ellipse([462, 250, 562, 350], fill=BLACK); d.rectangle([462, 370, 562, 600], fill=BLACK); d.rectangle([462, 600, 500, 780], fill=BLACK); d.rectangle([524, 600, 562, 780], fill=BLACK)
d.line([(220, 220), (S - 220, S - 220)], fill=RED, width=80); save('no_spectators', im, [0.6, 0.6], 'prohibited area for spectators')
json.dump(meta, open(os.path.join(OUT, 'signs.json'), 'w'), indent=1)
print(len(meta), 'signs')
