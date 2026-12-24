"""Pixel frames for the interface. Each is a nine-slice image used through CSS border-image."""
from __future__ import annotations

import numpy as np

from pixel import Canvas, mix, ramp, rgb, save_indexed
from palettes import INK, LEATHER, STEEL, WHITE
from weapons import GOLD, METAL

CURSED = ramp('#14040c', '#4c0c2c', '#8c1c44', '#d83c5c', '#ff9c8c')


def frame(size, bands, fill, corner=None, cut=1):
    """Concentric one-pixel bands, light at the top left, dark at the bottom right."""
    c = Canvas(size, size)
    n = size - 1
    y, x = np.mgrid[0:size, 0:size]
    ring = np.minimum.reduce([x, y, n - x, n - y])
    chop = np.minimum.reduce([x + y, n - x + y, x + n - y, 2 * n - x - y])
    lit = (x + y) < n
    for k, band in enumerate(bands):
        a, b = band if isinstance(band[0], tuple) else (band, band)
        c.px[(ring == k) & lit] = (*a, 255)
        c.px[(ring == k) & ~lit] = (*b, 255)
    inner = ring >= len(bands)
    c.px[inner] = (*fill, 255)
    for k in range(cut):
        c.px[chop == cut + k] = (*bands[0][0], 255) if isinstance(bands[0][0], tuple) else (*bands[0], 255)
    c.px[chop < cut] = 0
    if corner:
        corner(c, n)
    return c, inner


def studs(color, at=5, r=2.7):
    def draw(c, n):
        for x in (at, n + 1 - at):
            for y in (at, n + 1 - at):
                c.poly([(x, y - r - .6), (x + r + .6, y), (x, y + r + .6), (x - r - .6, y)], color, spread=r * 1.4)
    return draw


def blue_panel(deep=False):
    # The middle of a frame is stretched to any size, so it must stay a flat color.
    base, line = (rgb('#1b2c58'), rgb('#3f5fae')) if not deep else (rgb('#101a36'), rgb('#2a3f78'))
    c, _ = frame(48, [INK, (GOLD[3], GOLD[1]), (GOLD[4], GOLD[2]), (GOLD[2], GOLD[1]), INK, line], base, studs(GOLD, 6), 2)
    return c


def parchment():
    c, _ = frame(48, [INK, (rgb('#c89048'), rgb('#7c4c20')), (rgb('#e8b868'), rgb('#9c642c')), rgb('#5c3418'), rgb('#cdb07c'), rgb('#e6cf9c')], rgb('#f4e4bc'), studs(GOLD, 6), 2)
    return c


def button(tones, face):
    """tones: outline, bottom lip, edge, top highlight."""
    c, inner = frame(24, [INK, (tones[3], tones[1]), (tones[2], tones[1])], face, None, 1)
    c.px[18:21, 3:21] = (*tones[1], 255)
    c.px[3:4, 3:21] = (*tones[3], 255)
    return c


def slot(edge, fill):
    c, _ = frame(24, [INK, (edge[1], edge[3]), rgb('#0b1022')], fill, None, 1)
    return c


def card(colors, fill):
    c, _ = frame(48, [INK, (colors[3], colors[1]), (colors[4], colors[2]), (colors[3], colors[1]), colors[0]], fill, studs(colors, 7, 4.2), 3)
    return c


def nameplate():
    c, _ = frame(24, [INK, (GOLD[4], GOLD[1]), (GOLD[3], GOLD[1]), INK], rgb('#7c1c2c'), None, 2)
    return c


def pointer():
    """The gauntlet that marks the highlighted command."""
    c = Canvas(28, 20)
    c.poly([(0, 5), (7, 4), (7, 17), (0, 16)], GOLD, spread=8)
    c.poly([(6, 5), (15, 3), (18, 6), (18, 15), (13, 17), (6, 16)], WHITE, spread=9)
    c.limb((15, 6.4), (25, 6.4), 2.2, 1.9, WHITE)
    for y in (10.4, 13.6):
        c.limb((14, y), (17.4, y), 1.7, 1.6, WHITE)
    c.limb((9, 4.6), (13, 3), 1.8, 1.5, WHITE)
    return c


def crest():
    """Title emblem: a crowned duck over crossed blades."""
    import icons
    import weapons
    c = Canvas(96, 88)
    for flip in (1, -1):
        weapons.sword(weapons.Tool(c, (48 - 30 * flip, 74), -45 if flip == 1 else -135, 1.55, 1.7), 'steel')
    c.poly([(20, 22), (48, 12), (76, 22), (74, 56), (48, 84), (22, 56)], GOLD, spread=40)
    c.poly([(25, 26), (48, 18), (71, 26), (69, 54), (48, 77), (27, 54)], ramp('#0a1230', '#18327c', '#2450b4', '#3c78e0', '#80b4ff'), spread=36)
    d = Canvas(32, 32)
    icons.duck(d)
    im = d.image().crop((0, 4, 32, 32)).resize((40, 35), 0)
    import numpy as np_
    a = np_.array(im)
    y0, x0 = 32, 28
    m = a[..., 3] > 0
    c.px[y0:y0 + 35, x0:x0 + 40][m] = a[m]
    k = Canvas(32, 32)
    icons.crown_icon(k)
    a = np_.array(k.image())
    m = a[..., 3] > 0
    c.px[0:32, 32:64][m] = a[m]
    return c


FRAMES = {
    'panel': blue_panel, 'panel-deep': lambda: blue_panel(True), 'parchment': parchment, 'nameplate': nameplate, 'pointer': pointer, 'crest': crest,
    'button': lambda: button(ramp('#101428', '#1c2f66', '#4468b8', '#8cb0f0'), rgb('#2c4a92')),
    'button-hover': lambda: button(ramp('#101428', '#28489c', '#74a0f0', '#d0e8ff'), rgb('#3c68c8')),
    'button-gold': lambda: button(ramp('#241408', '#8a4c10', '#f0b840', '#fff0a8'), rgb('#d08c24')),
    'button-gold-hover': lambda: button(ramp('#241408', '#a86418', '#ffe070', '#ffffe0'), rgb('#ecac38')),
    'button-red': lambda: button(ramp('#200810', '#5c1220', '#d85460', '#ffa8a0'), rgb('#a42c3c')),
    'button-off': lambda: button(ramp('#101428', '#2a2f42', '#545c74', '#7c869c'), rgb('#3f465a')),
    'slot': lambda: slot(METAL['iron'], rgb('#141d3a')), 'slot-gold': lambda: slot(GOLD, rgb('#2c2410')),
    'card-common': lambda: card(METAL['bronze'], rgb('#22305a')), 'card-rare': lambda: card(METAL['steel'], rgb('#1c3c74')),
    'card-epic': lambda: card(GOLD, rgb('#3a2468')), 'card-cursed': lambda: card(CURSED, rgb('#2a0c20')),
}


def build(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, make in FRAMES.items():
        save_indexed(make().image(), out / f'{name}.png')
    return list(FRAMES)


if __name__ == '__main__':
    import sys
    from pathlib import Path
    build(Path(sys.argv[1]) / 'ui')
