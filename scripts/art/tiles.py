"""Battlefield tiles and battle-scene backdrops for the four biomes."""
from __future__ import annotations

import math
from multiprocessing import Pool
import numpy as np
from PIL import Image

from pixel import Canvas, mix, ramp, rgb, save_indexed
from palettes import BOOT, INK, STEEL, TEAMS, WHITE, WOOD
from weapons import GOLD

T = 32
COLS = 8
FRAMES = {
    'ground': [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]], 'decor': [[6, 0], [7, 0], [6, 1], [7, 1]],
    'forest': [[0, 1], [1, 1], [2, 1], [3, 1]], 'shrub': [[4, 1], [5, 1]],
    'water': [[0, 2], [1, 2], [2, 2], [3, 2]], 'bridge-ew': [4, 2], 'bridge-ns': [5, 2], 'crate': [6, 2], 'rune': [7, 2],
    'shore': [[0, 3], [1, 3], [2, 3], [3, 3]], 'shore-corner': [[4, 3], [5, 3], [6, 3], [7, 3]],
    'town': [0, 4], 'shop': [1, 4], 'tavern': [2, 4], 'ruin': [3, 4], 'beacon': [4, 4], 'beacon-lit': [[5, 4], [6, 4]], 'banner': [7, 4],
    'castle': [0, 5, 2, 2], 'fortress': [2, 5, 2, 2], 'stronghold': [4, 5, 2, 2], 'mountain-massif': [6, 5, 2, 2],
    'mountain-range': [0, 7, 3, 2], 'mountain': [[3, 7], [4, 7], [5, 7]], 'cliff': [3, 8],
}
ROWS = 9
BIOMES = {
    'field': dict(ground=['#6fb04c', '#64a344', '#7fc058', '#93d066', '#589338'], leaf=ramp('#12301c', '#1f5c2c', '#36873a', '#62b34a', '#a2dc6a'),
                  rock=ramp('#2b2630', '#5a5058', '#857a7c', '#b4aba4', '#e2dccc'), snow=False, flower=['#fff6c0', '#ff9cb0', '#ffffff'],
                  water=['#2f74c4', '#3f8ad8', '#6cb4f0', '#c4ecff'], bank=['#8a6a3c', '#c8a860', '#589338']),
    'snow': dict(ground=['#dfeaf6', '#d0dff0', '#eef5fc', '#ffffff', '#b7cce4'], leaf=ramp('#0e2430', '#1d4a50', '#2f7068', '#5f9c8c', '#a6d0c0'),
                 rock=ramp('#252c40', '#4c5a7c', '#7c8cb0', '#b8c8e0', '#f4faff'), snow=True, flower=['#b8d8f8', '#ffffff', '#a0c0e8'],
                 water=['#3c86b8', '#54a0cc', '#86c8e4', '#e0f8ff'], bank=['#8ca8c8', '#c4d8ec', '#ffffff']),
    'plains': dict(ground=['#c2b04e', '#b6a344', '#d0c05c', '#e4d674', '#9e8c36'], leaf=ramp('#38160c', '#8a3a18', '#c8682a', '#ec9c40', '#ffd478'),
                   rock=ramp('#30241e', '#6a5444', '#987c62', '#c8ac84', '#f0dcb0'), snow=False, flower=['#fff0a0', '#f07850', '#ffffff'],
                   water=['#3a78b0', '#4c90c4', '#78b8dc', '#c8ecf8'], bank=['#7c5c30', '#b89850', '#9e8c36']),
    'desert': dict(ground=['#e2c07c', '#d8b46e', '#ecce8e', '#f8e0a8', '#c49a54'], leaf=ramp('#14301c', '#2c6434', '#4c9044', '#84b858', '#c4e080'),
                   rock=ramp('#3a1c14', '#7c4028', '#b0643c', '#dc9458', '#f8c888'), snow=False, flower=['#c49a54', '#f8e0a8', '#b88844'],
                   water=['#1f8c9c', '#34a8b0', '#6cd0c8', '#d0fcf0'], bank=['#a87840', '#e8cc90', '#c49a54']),
}


class Sheet:
    def __init__(self, biome):
        self.b, self.name = BIOMES[biome], biome
        self.image = Image.new('RGBA', (COLS * T, ROWS * T))
        self.rng = np.random.default_rng(sum(map(ord, biome)))

    def put(self, cell, canvas):
        self.image.paste(canvas.image() if isinstance(canvas, Canvas) else canvas, (cell[0] * T, cell[1] * T))


def ground(s, k):
    """Quiet base color with a few soft marks kept off the tile border, so seams never show."""
    c = Canvas(T, T)
    base, dark, light, pale, deep = map(rgb, s.b['ground'])
    c.px[:] = (*base, 255)
    r = s.rng
    if s.name == 'desert':
        for _ in range(1 + k % 3):
            x, y, w = r.integers(3, 14), r.integers(4, 28), r.integers(8, 15)
            c.path([(x, y), (x + w * .5, y - 1.6), (x + w, y)], light, 1)
            c.path([(x + 1, y + 1), (x + w * .5, y - .6), (x + w - 1, y + 1)], dark, 1)
    elif s.name == 'snow':
        for _ in range(2 + k % 2):
            x, y, w = r.integers(3, 18), r.integers(5, 28), r.integers(4, 10)
            c.path([(x, y), (x + w, y)], dark, 1)
            c.dot(x + 1, y - 1, pale, w - 2)
    else:
        for _ in range(3 + k):
            x, y = r.integers(2, 27), r.integers(4, 28)
            c.dot(x, y, dark, 1, 2)
            c.dot(x + 2, y - 1, dark, 1, 3)
            c.dot(x + 1, y - 1, light, 1, 2)
        for _ in range(k % 3):
            x, y = r.integers(3, 27), r.integers(3, 28)
            c.dot(x, y, light, 3, 1)
    return c


def decor(s, k):
    c = Canvas(T, T)
    base, dark, light, pale, deep = map(rgb, s.b['ground'])
    r = s.rng
    if k == 0:
        for _ in range(4):
            x, y = r.integers(4, 26), r.integers(6, 27)
            col = rgb(s.b['flower'][r.integers(0, 3)])
            c.dot(x, y + 1, deep, 1, 2)
            c.dot(x - 1, y, col, 3, 1)
            c.dot(x, y - 1, col, 1, 3)
            c.dot(x, y, rgb('#f0b030'))
    elif k == 1:
        for x, y, rr in ((9, 20, 3.4), (15, 23, 2.6), (22, 12, 2.4)):
            c.ball((x, y), rr * 1.2, rr, s.b['rock'])
    elif k == 2:
        for x, y in ((8, 14), (21, 23), (24, 9)):
            for dx, h in ((-2, 4), (0, 6), (2, 4)):
                c.line((x + dx * .4, y), (x + dx, y - h), deep if s.name != 'snow' else rgb('#7c98b4'))
    else:
        x = 14
        c.path([(x - 6, 20), (x, 18), (x + 8, 20)], deep, 1)
        c.path([(x + 2, 10), (x + 8, 9)], deep, 1)
    return c


def tree(c, s, x, y, r, tall=1.0):
    """One tree; y is the trunk base."""
    leaf = s.b['leaf']
    shadow = mix(rgb(s.b['ground'][0]), (20, 30, 50), .38)
    c.ball((x + 1, y), r * 1.05, r * .34, [shadow] * 5, outline=False)
    if s.name == 'snow':
        c.limb((x, y - 3), (x, y), 1.5, 1.8, BOOT)
        for k, (w, h) in enumerate(((1.05, 0), (.82, .62), (.56, 1.2))):
            yy = y - 3 - h * r * tall
            c.poly([(x - r * w, yy), (x, yy - r * 1.15), (x + r * w, yy), (x + r * w * .4, yy + 1.6), (x - r * w * .4, yy + 1.6)], leaf, spread=r)
            c.path([(x - r * w * .8, yy - 1.4), (x - 1, yy - r * .95)], (255, 255, 255), 1.7)
    elif s.name == 'desert':
        c.path([(x, y), (x + 1.6, y - r * .8), (x + .6, y - r * 1.7)], WOOD[0], 4)
        c.path([(x, y), (x + 1.6, y - r * .8), (x + .6, y - r * 1.7)], WOOD[3], 2)
        top = (x + .6, y - r * 1.8)
        for a in (-172, -140, -100, -62, -28, 4):
            t = math.radians(a)
            tip = (top[0] + math.cos(t) * r * 1.15, top[1] + math.sin(t) * r * .6 + 4.4)
            m = (top[0] + math.cos(t) * r * .7, top[1] + math.sin(t) * r * .66 - 1)
            c.poly([top, (m[0], m[1] - 2), tip, (m[0], m[1] + 1.8)], leaf, spread=r * .7)
    else:
        c.limb((x, y - 5), (x, y), 1.8, 2.2, BOOT)
        cy = y - r * 1.2 * tall
        c.ball((x, cy), r, r * .95, leaf)
        c.ball((x - r * .5, cy + r * .42), r * .56, r * .5, leaf, outline=False, bias=-.1)
        c.ball((x + r * .5, cy + r * .4), r * .56, r * .5, leaf, outline=False, bias=-.3)
        c.ball((x - r * .28, cy - r * .34), r * .56, r * .5, leaf, outline=False, bias=.1)
        for dx, dy in ((-.5, -.5), (.1, -.7), (-.7, 0), (.4, -.1), (-.1, .3)):
            c.dot(x + dx * r, cy + dy * r, leaf[4] if dx < 0 else leaf[3], 2, 1)


def forest(s, k):
    c = Canvas(T, T)
    layouts = [[(10, 17, 7), (22, 20, 7.4), (13, 30, 8)], [(21, 16, 7), (9, 22, 7.6), (22, 30, 8)],
               [(16, 17, 7.4), (8, 29, 7.2), (24, 29, 7.4)], [(9, 16, 6.6), (24, 18, 7), (16, 30, 8.6)]]
    for x, y, r in layouts[k]:
        tree(c, s, x, y, r)
    return c


def shrub(s, k):
    c = Canvas(T, T)
    for x, y, r in (((12, 24, 5), (20, 25, 4)), ((18, 20, 5), (10, 23, 3.6)))[k]:
        c.ball((x, y), r, r * .8, s.b['leaf'])
        c.dot(x - 2, y - 2, s.b['leaf'][4], 2, 1)
    return c


def water(s, k):
    c = Canvas(T, T)
    deep, mid, light, foam = map(rgb, s.b['water'])
    c.px[:] = (*deep, 255)
    # Four frames of the same drifting ripples; offsets wrap inside the tile.
    ripples = ((3, 5, 9), (18, 10, 8), (8, 17, 11), (21, 23, 7), (5, 28, 8))
    for i, (x, y, w) in enumerate(ripples):
        x = (x + k * 2 * (1 if i % 2 else -1)) % 32
        grow = (0, 1, 2, 1)[(k + i) % 4]
        for px in range(int(x), int(x + w + grow)):
            c.dot(px % 32, y, mid)
            c.dot((px + 2) % 32, y + 1, mid)
        for px in range(int(x) + 2, int(x + w - 2)):
            c.dot(px % 32, y, light)
        if (k + i) % 4 == 0:
            c.dot((x + 3) % 32, y - 1, foam, 2)
    return c


def shore(s, side):
    """Bank overlay for a water tile whose neighbor on this side is land: north, east, south, west."""
    c = Canvas(T, T)
    edge, sand, grass = map(rgb, s.b['bank'])
    foam = rgb(s.b['water'][3])
    base = rgb(s.b['ground'][0])
    for i in range(T):
        d = 4 + int(round(1.1 * math.sin(i * math.tau / 32 * 2 + side) + .7 * math.sin(i * math.tau / 32 * 5)))
        for j in range(d + 3):
            col = base if j < d - 2 else grass if j == d - 2 else sand if j == d - 1 else edge if j == d else None
            if j == d + 1:
                col = foam if i % 7 < 5 else None
            if col is None:
                continue
            x, y = [(i, j), (T - 1 - j, i), (i, T - 1 - j), (j, i)][side]
            c.dot(x, y, col)
    return c


def shore_corner(s, k):
    """Bank overlay where only a diagonal neighbor is land: NE, SE, SW, NW."""
    c = Canvas(T, T)
    edge, sand, grass = map(rgb, s.b['bank'])
    base = rgb(s.b['ground'][0])
    cx, cy = [(32, 0), (32, 32), (0, 32), (0, 0)][k]
    d = np.hypot(c.xx - cx, c.yy - cy)
    for r, col in ((6.4, rgb(s.b['water'][3])), (5.4, edge), (4.4, sand), (3.2, grass), (2.2, base)):
        c.px[d <= r] = (*col, 255)
    return c


def bridge(s, ns):
    c = Canvas(T, T)
    if ns:
        for y in range(0, 32, 5):
            c.poly([(5, y), (27, y), (27, y + 5), (5, y + 5)], WOOD, tone=3 if y % 2 else 2)
        for x in (4, 26):
            c.poly([(x, -2), (x + 3, -2), (x + 3, 34), (x, 34)], WOOD, tone=4)
            for y in (3, 19):
                c.poly([(x - 1, y), (x + 4, y), (x + 4, y + 5), (x - 1, y + 5)], WOOD, tone=2)
    else:
        for x in range(0, 32, 5):
            c.poly([(x, 6), (x + 5, 6), (x + 5, 27), (x, 27)], WOOD, tone=3 if x % 2 else 2)
        for y in (5, 25):
            c.poly([(-2, y), (34, y), (34, y + 3), (-2, y + 3)], WOOD, tone=4)
            for x in (3, 19):
                c.poly([(x, y - 2), (x + 5, y - 2), (x + 5, y + 4), (x, y + 4)], WOOD, tone=2)
    return c


def shadow_of(s):
    return mix(rgb(s.b['ground'][0]), (20, 24, 50), .4)


ROOFS = {'town': ramp('#16301c', '#2a6a38', '#40964a', '#78c460', '#c0ec8c'), 'shop': ramp('#101c40', '#24509c', '#3c7cd4', '#78b4f4', '#c4e8ff'),
         'tavern': ramp('#24103c', '#5c2c8c', '#8a4cc0', '#bc84ec', '#e8ccff')}
WALL = ramp('#3a2a24', '#a08468', '#d4b890', '#f0dcb4', '#fff6dc')


def house(s, kind):
    c = Canvas(T, T)
    roof = ROOFS[kind]
    c.ball((16, 29), 14, 3, [shadow_of(s)] * 5, outline=False)
    c.poly([(5, 15), (27, 15), (27, 29), (5, 29)], WALL, spread=16)
    for x in (5, 15, 26):
        c.line((x + .5, 16), (x + .5, 28), BOOT[2])
    c.line((6, 21.5), (26, 21.5), BOOT[2])
    c.poly([(1, 16), (6, 5), (26, 5), (31, 16)], roof, spread=17)
    for y in (8, 11, 14):
        for x in range(4 + (y % 2) * 2, 29, 4):
            if c.px[y, x, 3] and tuple(c.px[y, x, :3]) != roof[0]:
                c.dot(x, y, roof[1], 2, 1)
    c.line((6, 5.5), (26, 5.5), roof[4])
    c.poly([(21, 0), (25, 0), (25, 8), (21, 8)], s.b['rock'], spread=5)
    c.poly([(13, 21), (19, 21), (19, 29), (13, 29)], WOOD, spread=7)
    c.dot(17, 25, GOLD[4])
    for x in (7, 21):
        c.dot(x, 18, INK, 4, 4)
        c.dot(x + 1, 18, (255, 222, 120), 2, 3)
    if kind != 'town':
        c.line((27, 16), (31, 16), WOOD[1], 1.4)
        c.poly([(23, 17), (32, 17), (32, 26), (23, 26)], WOOD, tone=4)
        if kind == 'shop':
            c.dot(25, 19, INK, 6, 2)
            c.dot(27, 21, INK, 2, 2)
            c.dot(26, 23, INK, 4, 1)
        else:
            c.dot(25, 20, GOLD[2], 4, 4)
            c.dot(25, 19, (255, 255, 255), 4, 1)
            c.dot(29, 21, GOLD[2], 1, 2)
    if s.b['snow']:
        c.poly([(3, 12), (6, 4), (26, 4), (29, 12), (25, 9), (20, 11), (15, 8), (9, 11)], WHITE, spread=14)
    return c


def ruin(s):
    c = Canvas(T, T)
    c.ball((16, 28), 14, 4, [shadow_of(s)] * 5, outline=False)
    rock = s.b['rock']
    c.poly([(4, 29), (4, 13), (7, 16), (9, 11), (11, 18), (11, 29)], rock, spread=11)
    c.poly([(20, 29), (20, 17), (23, 19), (26, 14), (28, 20), (28, 29)], rock, spread=11)
    c.poly([(9, 25), (24, 23), (25, 26), (10, 28.6)], WOOD, spread=9, bias=-.3)
    c.poly([(12, 18), (22, 28), (20, 29.4), (10, 20)], WOOD, spread=9, bias=-.3)
    for x, y, r in ((7, 28, 3), (14, 29, 2.6), (24, 28.6, 3), (18, 27, 2)):
        c.ball((x, y), r, r * .8, rock)
    c.path([(15, 14), (13, 9), (16, 5), (14, 1)], (130, 126, 138), 1.6)
    return c


def crate(s):
    c = Canvas(T, T)
    c.ball((16, 28), 11, 3, [shadow_of(s)] * 5, outline=False)
    c.poly([(6, 14), (26, 14), (26, 28), (6, 28)], WOOD, spread=14)
    c.poly([(5, 10), (27, 10), (27, 16), (5, 16)], WOOD, spread=13, bias=.2)
    c.path([(7, 26), (24, 17)], WOOD[1], 2)
    for x in (9, 22):
        c.poly([(x, 10), (x + 3, 10), (x + 3, 28), (x, 28)], STEEL, spread=9)
    c.poly([(14, 13), (19, 13), (19, 19), (14, 19)], GOLD, spread=5)
    c.poly([(16, 9), (9, 1), (16, 4), (23, 1)], TEAMS['blue']['cloth'], spread=7)
    return c


def rune(s):
    c = Canvas(T, T)
    glow, soft = rgb('#c8a0ff'), rgb('#8a58dc')
    for r, col in ((13.4, soft), (12.4, glow), (9.4, soft)):
        d = np.hypot(c.xx - 16, c.yy - 16)
        c.px[(np.abs(d - r) < .62)] = (*col, 255)
    for turn in (0, 45):
        c.path([(16 + math.cos(math.radians(a + turn)) * 9, 16 + math.sin(math.radians(a + turn)) * 9) for a in (0, 90, 180, 270, 0)], glow, 1)
    c.poly([(16, 11), (19, 16), (16, 21), (13, 16)], [soft, soft, glow, (236, 214, 255), (255, 255, 255)], spread=5)
    for a in range(0, 360, 60):
        c.dot(15.5 + math.cos(math.radians(a)) * 11, 15.5 + math.sin(math.radians(a)) * 11, (255, 255, 255), 2, 2)
    return c


def beacon(s, lit, frame=0):
    c = Canvas(T, T)
    c.ball((16, 29), 12, 3, [shadow_of(s)] * 5, outline=False)
    c.poly([(8, 29), (10, 17), (22, 17), (24, 29)], s.b['rock'], spread=11)
    c.line((10, 23), (22, 23), s.b['rock'][0])
    c.poly([(6, 13), (26, 13), (23, 19), (9, 19)], STEEL, spread=11)
    if lit:
        f = frame * 2
        c.poly([(8, 14), (6 + f, 7), (11, 9), (13 - f * .5, 0), (17, 6), (21 + f * .4, 1), (21, 9), (26 - f, 6), (24, 14)], ramp('#7c1c08', '#d8481c', '#f88c24', '#ffd048', '#fff8c0'), axis=(0, 1), spread=10)
        c.poly([(12, 14), (12 + f * .5, 8), (16, 5), (19 - f * .5, 9), (20, 14)], ramp('#f88c24', '#ffd048', '#fff080', '#ffffd8', '#ffffff'), axis=(0, 1), spread=6, outline=False)
    else:
        c.poly([(9, 14), (13, 9), (23, 13), (20, 15)], WOOD, spread=7, bias=-.3)
        c.poly([(23, 14), (18, 8), (10, 12), (12, 15)], WOOD, spread=7, bias=-.3)
    return c


def flag(s):
    c = Canvas(T, T)
    c.path([(10, 3), (10, 30)], WOOD[0], 4)
    c.path([(10, 3), (10, 30)], WOOD[3], 2)
    c.ball((10, 3), 2.4, 2.4, GOLD)
    c.poly([(12, 5), (28, 7), (24, 12), (28, 18), (12, 19)], TEAMS['blue']['cloth'], spread=12)
    c.poly([(17, 9), (21, 9), (21, 13), (19, 16), (17, 13)], GOLD, spread=5)
    return c


def keep(s, kind):
    """64 px castle, fortress, or stronghold on a clear plaza."""
    c = Canvas(64, 64)
    stone = {'castle': ramp('#23283c', '#7484a4', '#a8b8d0', '#d8e4f0', '#ffffff'), 'fortress': s.b['rock'],
             'stronghold': ramp('#140c18', '#3a2c40', '#584660', '#806c84', '#b0a0b0')}[kind]
    roof = {'castle': TEAMS['blue']['cloth'], 'fortress': TEAMS['red']['cloth'], 'stronghold': TEAMS['red']['cape']}[kind]
    c.ball((32, 59), 29, 4.6, [shadow_of(s)] * 5, outline=False)
    def merlons(x0, x1, y, step=6):
        x = x0
        while x < x1 - 1:
            c.poly([(x, y - 4), (x + 3.4, y - 4), (x + 3.4, y + 1), (x, y + 1)], stone, tone=4)
            x += step
    def tower(x, w, top, base, cone):
        c.poly([(x, top), (x + w, top), (x + w, base), (x, base)], stone, spread=(base - top) * .55, axis=(-.9, -.4))
        for y in range(int(top) + 5, int(base) - 3, 6):
            c.dot(x + 2 + (y % 4), y, stone[1], 4, 1)
        c.poly([(x - 2, top), (x + w + 2, top), (x + w + 1, top + 4), (x - 1, top + 4)], stone, tone=4)
        if cone:
            c.poly([(x - 3, top), (x + w / 2, top - cone), (x + w + 3, top)], roof, spread=cone * .7, axis=(-.95, -.3))
            if s.b['snow']:
                c.poly([(x + w / 2 - 3.4, top - cone * .55), (x + w / 2, top - cone), (x + w / 2 + 3, top - cone * .5)], WHITE, spread=5)
            c.line((x + w / 2, top - cone - 6), (x + w / 2, top - cone), INK)
            c.poly([(x + w / 2 + 1, top - cone - 6), (x + w / 2 + 8, top - cone - 4), (x + w / 2 + 1, top - cone - 2)], roof, spread=4)
        else:
            merlons(x - 1, x + w + 2, top)
        c.dot(x + w / 2 - 1, top + 9, INK, 3, 5)
        c.dot(x + w / 2, top + 10, (255, 214, 110), 1, 3)
    if kind == 'castle':
        tower(24, 16, 20, 44, 14)
        c.poly([(10, 36), (54, 36), (54, 60), (10, 60)], stone, spread=26)
        merlons(11, 54, 36)
        tower(3, 13, 28, 61, 12)
        tower(48, 13, 28, 61, 12)
    elif kind == 'fortress':
        c.poly([(9, 33), (55, 33), (55, 60), (9, 60)], stone, spread=26)
        merlons(10, 55, 33)
        tower(2, 15, 24, 61, 0)
        tower(47, 15, 24, 61, 0)
        tower(25, 14, 20, 34, 11)
    else:
        tower(22, 20, 14, 46, 0)
        c.poly([(8, 34), (56, 34), (56, 60), (8, 60)], stone, spread=26)
        merlons(9, 56, 34)
        tower(1, 14, 26, 61, 14)
        tower(49, 14, 26, 61, 14)
        for x in (18, 42):
            c.poly([(x, 38), (x + 5, 38), (x + 5, 52), (x + 2.5, 49), (x, 52)], roof, spread=9)
        c.dot(28, 20, INK, 8, 7)
        c.dot(29, 22, (255, 70, 60), 2, 3)
        c.dot(33, 22, (255, 70, 60), 2, 3)
    c.poly([(25, 60), (25, 49), (28, 45), (36, 45), (39, 49), (39, 60)], WOOD, spread=11, bias=-.2)
    for x in (28, 32, 36):
        c.line((x, 47), (x, 60), INK)
    c.line((26, 53), (38, 53), INK)
    if kind == 'castle':
        for x in (18, 42):
            c.poly([(x, 41), (x + 5, 41), (x + 5, 54), (x + 2.5, 51), (x, 54)], roof, spread=9)
            c.dot(x + 2, 45, GOLD[3], 2, 3)
    return c


def peak(c, s, x, base, w, h, skew=0.0):
    rock = s.b['rock']
    top = (x + skew, base - h)
    L, R = (x - w / 2, base), (x + w / 2, base)
    c.poly([L, (x - w * .3, base - h * .42), (x - w * .2, base - h * .5), top, (x + w * .17, base - h * .62), (x + w * .28, base - h * .4), R], rock, tone=3)
    c.poly([top, (x + w * .17, base - h * .62), (x + w * .28, base - h * .4), R, (x + w * .1, base), (x + w * .02, base - h * .36), (x + w * .08, base - h * .6)], rock, tone=1, outline=False)
    c.poly([top, (x + w * .08, base - h * .6), (x + w * .02, base - h * .36), (x + w * .1, base), (x - w * .04, base), (x - w * .06, base - h * .5)], rock, tone=2, outline=False)
    c.poly([top, (x - w * .2, base - h * .5), (x - w * .3, base - h * .42), (x - w * .36, base - h * .16), (x - w * .16, base - h * .3), (x - w * .06, base - h * .62)], rock, tone=4, outline=False)
    if s.name != 'desert':
        d = .36 if s.b['snow'] else .24
        c.poly([top, (x + skew + w * d * .5, base - h * (1 - d)), (x + skew + w * .04, base - h * (1 - d * .8)), (x + skew - w * .02, base - h * (1 - d * 1.3)), (x + skew - w * d * .5, base - h * (1 - d * .95))], WHITE, spread=h * d)
    else:
        for k in (.3, .5, .7):
            c.path([(x - w * (.5 - k * .42), base - h * k), (x + w * (.5 - k * .5), base - h * k)], rock[1], 1)


def mountain(s, kind, k=0):
    if kind == 'range':
        c = Canvas(96, 64)
        peak(c, s, 66, 56, 52, 44, 2)
        peak(c, s, 28, 58, 50, 48, -1)
        peak(c, s, 50, 62, 54, 58, 1)
        peak(c, s, 80, 63, 30, 26)
        peak(c, s, 14, 63, 28, 24)
    elif kind == 'massif':
        c = Canvas(64, 64)
        peak(c, s, 44, 57, 38, 40, 2)
        peak(c, s, 26, 62, 50, 58, 0)
        peak(c, s, 50, 63, 26, 24)
    else:
        c = Canvas(T, T)
        if k == 0:
            peak(c, s, 16, 31, 30, 27)
        elif k == 1:
            peak(c, s, 21, 28, 21, 21)
            peak(c, s, 11, 31, 22, 25)
        else:
            peak(c, s, 10, 28, 18, 16)
            peak(c, s, 22, 31, 20, 20)
    return c


def build_sheet(job):
    biome, out = job
    s = Sheet(biome)
    makers = dict(ground=ground, decor=decor, forest=forest, shrub=shrub, water=water, shore=shore, mountain=lambda s, k: mountain(s, 'one', k))
    makers['shore-corner'] = shore_corner
    makers['beacon-lit'] = lambda s, k: beacon(s, True, k)
    for name, make in makers.items():
        for k, cell in enumerate(FRAMES[name]):
            s.put(cell, make(s, k))
    for name, canvas in {'bridge-ew': bridge(s, False), 'bridge-ns': bridge(s, True), 'crate': crate(s), 'rune': rune(s), 'town': house(s, 'town'), 'shop': house(s, 'shop'),
                         'tavern': house(s, 'tavern'), 'ruin': ruin(s), 'beacon': beacon(s, False), 'banner': flag(s), 'castle': keep(s, 'castle'), 'fortress': keep(s, 'fortress'),
                         'stronghold': keep(s, 'stronghold'), 'mountain-massif': mountain(s, 'massif'), 'mountain-range': mountain(s, 'range')}.items():
        s.put(FRAMES[name], canvas)
    save_indexed(s.image, out / f'{biome}.png')


# ---------------------------------------------------------------- battle backdrops
BW, BH, HORIZON = 480, 270, 132
SKIES = {'field': ['#5c9ce8', '#80b8f4', '#a8d4fc', '#d0ecff', '#f0faff'], 'snow': ['#7488b8', '#94a8d0', '#b8c8e4', '#d8e2f2', '#f4f8fe'],
         'plains': ['#c8684c', '#e48c54', '#f8b468', '#fcd890', '#fff0c4'], 'desert': ['#4c98d0', '#7cbce0', '#b4dce4', '#f0e8c4', '#fcecb8']}


def ridge(rng, base, amp, rough):
    x = np.arange(BW)
    y = np.full(BW, float(base))
    for k in range(1, 7):
        y += amp / k ** rough * np.sin(x * math.tau / BW * (k * 1.3 + rng.random()) + rng.random() * 9)
    return y


def backdrop(job):
    biome, out = job
    s = Sheet(biome)
    rng = np.random.default_rng(7 + sum(map(ord, biome)))
    c = Canvas(BW, BH)
    sky = [rgb(v) for v in SKIES[biome]]
    # Banded sky with ordered dithering between bands.
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16
    level = np.clip(c.yy / HORIZON, 0, .999) * (len(sky) - 1)
    pick = np.floor(level + np.tile(bayer, (BH // 4 + 1, BW // 4))[:BH, :BW] * .9).astype(int).clip(0, len(sky) - 1)
    c.px[..., :3] = np.array(sky, np.uint8)[pick]
    c.px[..., 3] = 255
    pale = mix(sky[-1], (255, 255, 255), .6)
    for _ in range(6):
        x, y, w = rng.integers(0, BW), rng.integers(14, 74), rng.integers(26, 60)
        for k in range(5):
            c.ball((x + (k - 2) * w / 5, y + abs(k - 2) * 2), w / 5.4, w / 11 + 2 - abs(k - 2) * .6, [pale] * 5, outline=False)
        c.poly([(x - w * .6, y + 3), (x + w * .6, y + 3), (x + w * .5, y + 6), (x - w * .5, y + 6)], [mix(pale, sky[1], .3)] * 5, outline=False)
    haze = sky[-1]
    rock, leaf = s.b['rock'], s.b['leaf']
    # Far peaks (mesas in the desert), softened by haze.
    far = [mix(col, haze, .52) for col in rock]
    for k in range(7):
        x, w, h = k * 80 + rng.integers(-20, 20), rng.integers(90, 150), rng.integers(42, 74)
        if biome == 'desert':
            c.poly([(x - w * .4, HORIZON + 4), (x - w * .3, HORIZON - h * .5), (x + w * .2, HORIZON - h * .52), (x + w * .34, HORIZON + 4)], far, tone=2, outline=False)
            c.poly([(x - w * .4, HORIZON + 4), (x - w * .3, HORIZON - h * .5), (x - w * .06, HORIZON - h * .5), (x - w * .1, HORIZON + 4)], far, tone=3, outline=False)
        else:
            c.poly([(x - w / 2, HORIZON + 4), (x, HORIZON - h), (x + w / 2, HORIZON + 4)], far, tone=2, outline=False)
            c.poly([(x - w / 2, HORIZON + 4), (x, HORIZON - h), (x - w * .05, HORIZON - h * .4), (x - w * .16, HORIZON + 4)], far, tone=3, outline=False)
            c.poly([(x, HORIZON - h), (x + w * .1, HORIZON - h * .78), (x + 1, HORIZON - h * .7), (x - w * .1, HORIZON - h * .78)], [mix((255, 255, 255), haze, .2)] * 5, outline=False)
    ground_c = [rgb(v) for v in s.b['ground']]
    for depth, (base, amp, t) in enumerate(((HORIZON - 2, 7, .42), (HORIZON + 5, 5, .2))):
        line = ridge(rng, base, amp, 1.1)
        c.px[c.yy > line[None, :]] = (*mix(mix(leaf[2], ground_c[1], .55), haze, t), 255)
    # Tree line.
    class Far:
        pass
    for k in range(34):
        x = k * 15 + rng.integers(-5, 5)
        if biome == 'desert' and k % 5:
            continue
        ghost = Sheet(biome)
        ghost.b = dict(s.b, leaf=[mix(col, haze, .3) for col in leaf])
        tree(c, ghost, x, HORIZON + 10 + rng.integers(-2, 3), rng.integers(7, 12))
    # Ground in receding bands, wider and richer toward the viewer.
    top = HORIZON + 8
    below = c.yy >= top
    depth = np.clip((c.yy - top) / (BH - top), 0, 1)
    band = np.floor(np.log1p(depth * 22) * 3.1).astype(int)
    wave = np.sin(c.xx / (10 + depth * 46) + band * 2.1) + .5 * np.sin(c.xx / (4 + depth * 17) + band * 1.3)
    shade = np.where(wave > .85, 2, np.where(wave < -.9, 1, 0))
    table = np.array(ground_c, np.uint8)
    c.px[below, :3] = table[shade][below]
    for _ in range(170):
        d = rng.random() ** .7
        x, y = rng.integers(0, BW), top + 3 + d * (BH - top - 4)
        h = 1 + d * 5
        if biome in ('field', 'plains'):
            for dx in (-1.6, 0, 1.6):
                c.line((x + dx * d, y), (x + dx * (1 + d), y - h), ground_c[4] if dx else ground_c[3])
        elif biome == 'snow':
            c.path([(x, y), (x + 5 + d * 16, y)], ground_c[4 if d > .5 else 1], 1)
            c.path([(x + 1, y - 1), (x + 4 + d * 14, y - 1)], ground_c[3], 1)
        else:
            c.path([(x, y), (x + 5 + d * 12, y - 1 - d), (x + 10 + d * 26, y)], ground_c[4 if d > .55 else 1], 1)
    for _ in range(9):
        d = .15 + rng.random() * .8
        x, y = rng.integers(0, BW), top + d * (BH - top)
        if abs(y - 212) < 16:
            continue
        r = 2 + d * 6
        c.ball((x, y), r * 1.3, r, rock)
    save_indexed(c.image(), out / f'{biome}.png')


def build(tile_dir, backdrop_dir):
    tile_dir.mkdir(parents=True, exist_ok=True)
    backdrop_dir.mkdir(parents=True, exist_ok=True)
    with Pool() as pool:
        a = pool.map_async(build_sheet, [(b, tile_dir) for b in BIOMES])
        b = pool.map_async(backdrop, [(b, backdrop_dir) for b in BIOMES])
        a.get(), b.get()
    def px(f):
        x, y, w, h = (*f, 1, 1)[:4]
        return [x * T, y * T, w * T, h * T]
    return dict(width=COLS * T, height=ROWS * T, frames={k: [px(f) for f in v] if isinstance(v[0], list) else px(v) for k, v in FRAMES.items()})


if __name__ == '__main__':
    import sys
    from pathlib import Path
    root = Path(sys.argv[1])
    build(root / 'biomes', root / 'backdrops')
