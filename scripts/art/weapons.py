"""Weapon art. One set of shapes draws both the 32 px inventory icon and the battle-scene strip.

Local space: the grip is the origin, +x points to the tip, and +y is the leading edge of a swing.
"""
from __future__ import annotations

import math
from PIL import Image

from pixel import Canvas, ramp, save_indexed
from palettes import LEATHER, WOOD

ICON = 32
STRIP_W, STRIP_H, GRIP_X, GRIP_Y = 96, 52, 34, 26
TIERS = ('stone', 'bronze', 'iron', 'steel', 'titanium', 'mythril', 'adamantine', 'orichalcum', 'starforged', 'aetherium', 'dragonsteel')
TYPES = ('sword', 'axe', 'lance', 'bow', 'staff')
METAL = {
    'stone': ramp('#23211f', '#57524c', '#837c72', '#aca496', '#d2cab8'),
    'bronze': ramp('#2c160a', '#7c4418', '#b8742c', '#e4a64c', '#ffdc94'),
    'iron': ramp('#1c1f28', '#4c5464', '#7a8496', '#a8b4c4', '#dce6f0'),
    'steel': ramp('#1a2236', '#566a8c', '#8ea6c6', '#c8dcf0', '#ffffff'),
    'titanium': ramp('#1d2030', '#6a6c88', '#a6a4bc', '#dcdae8', '#ffffff'),
    'mythril': ramp('#0a2636', '#1f6f90', '#3fb0c8', '#8ae8ec', '#e4fffc'),
    'adamantine': ramp('#0c2418', '#1f6a40', '#38a862', '#82e08c', '#dcffd4'),
    'orichalcum': ramp('#34180a', '#a04c14', '#e88a24', '#ffc850', '#fff4b4'),
    'starforged': ramp('#12123c', '#3a3ca8', '#6a74f0', '#b0c0ff', '#ffffff'),
    'aetherium': ramp('#2c0c3c', '#7c2ca0', '#c05ce4', '#f0a8ff', '#fff0ff'),
    'dragonsteel': ramp('#24060a', '#7c1020', '#d02c2c', '#ff7440', '#ffe08c'),
}
GOLD = ramp('#3a2410', '#8f6018', '#d8a030', '#ffdc6c', '#fff8cc')
BONE = ramp('#2c2420', '#8c7c68', '#c4b498', '#ece0c4', '#fffcec')
DARK = ramp('#0c0a14', '#262238', '#423c5c', '#6a628c', '#9c94c0')
GEM = {'mythril': '#ffffff', 'adamantine': '#f8e060', 'orichalcum': '#e03848', 'starforged': '#ffe880', 'aetherium': '#7cf0ff', 'dragonsteel': '#40e8d0'}


class Tool:
    """Map weapon-local shapes onto a canvas with separate length and width scales."""

    def __init__(self, canvas, origin, angle=0.0, length=1.0, width=1.0):
        self.c, self.o = canvas, origin
        a = math.radians(angle)
        self.ca, self.sa, self.lx, self.wy = math.cos(a), math.sin(a), length, width

    def at(self, x, y):
        x, y = x * self.lx, y * self.wy
        return (self.o[0] + x * self.ca - y * self.sa, self.o[1] + x * self.sa + y * self.ca)

    def poly(self, pts, colors, **kw):
        self.c.poly([self.at(*p) for p in pts], colors, **kw)

    def limb(self, a, b, ra, rb, colors, **kw):
        self.c.limb(self.at(*a), self.at(*b), ra * self.wy, rb * self.wy, colors, **kw)

    def ball(self, p, r, colors, **kw):
        self.c.ball(self.at(*p), r * self.wy, r * self.wy, colors, **kw)

    def line(self, a, b, color, w=1.0):
        self.c.line(self.at(*a), self.at(*b), color, w)

    def gem(self, p, color, r=2.0):
        base = ramp(color, color, color, color, '#ffffff')
        self.c.ball(self.at(*p), max(1.4, r * self.wy), max(1.4, r * self.wy), [(24, 16, 36), base[1], base[2], base[3], base[4]], bias=.1)


def look(tier):
    i = TIERS.index(tier)
    fancy = GOLD if i >= 5 else METAL[tier] if i >= 3 else LEATHER
    return i, METAL[tier], fancy, GEM.get(tier)


def sword(t, tier, special=None):
    i, metal, guard, gem = look(tier)
    blade = 41 if i < 3 else 43 if i < 7 else 45
    w = 3.4 if i < 3 else 3.8 if i < 7 else 4.2
    t.limb((-8, 0), (4, 0), 1.7, 1.7, DARK if i >= 5 else LEATHER)
    t.ball((-9.4, 0), 2.5, guard)
    if special == 'rapier':
        t.poly([(5, -1.9), (46, -.6), (49, 0), (46, .8), (5, 2)], metal, axis=(0, -1), spread=2.4)
        t.poly([(2, -7), (7, -5), (9, 0), (7, 5), (2, 7), (-5, 5), (-7, 2.4), (0, 3.4), (4, 0), (0, -3)], GOLD, spread=8)
        t.gem((5, 0), '#ff5068')
        return
    if special == 'twin':
        t.poly([(5, -1), (30, -3), (45, -9.4), (34, -8.6), (14, -6.2), (5, -5)], metal, axis=(0, -1), spread=5)
        t.poly([(5, 1), (30, 3), (45, 9.4), (34, 8.6), (14, 6.2), (5, 5)], metal, axis=(0, -1), spread=5)
        t.poly([(2, -8), (6, -6), (6, 6), (2, 8), (-1, 0)], GOLD, spread=8)
        t.gem((3.4, 0), '#8cff7c', 2.4)
        return
    if i == 0:
        pts = [(5, -w), (18, -w - .6), (22, -w + .8), (33, -w), (blade - 3, -1.6), (blade, 1), (blade - 6, w), (28, w - .8), (22, w + .8), (12, w - .4), (5, w)]
    elif i < 5:
        pts = [(5, -w), (blade - 7, -w), (blade, 0), (blade - 7, w), (5, w)]
    elif i < 7:
        pts = [(5, -w + .8), (20, -w + 1), (blade - 11, -w - 1), (blade, 0), (blade - 11, w + 1), (20, w - 1), (5, w - .8)]
    elif i < 10:
        pts = [(6, -w), (11, -w - 2.4), (15, -w + .6), (blade - 12, -w), (blade - 8, -w - 1.4), (blade, 0), (blade - 8, w + 1.4), (blade - 12, w), (15, w - .6), (11, w + 2.4), (6, w)]
    else:
        pts = [(6, -w), (13, -w - 2.4), (16, -w), (24, -w - 2.4), (27, -w), (36, -w - 1.6), (blade + 2, 1), (36, w + 1.6), (27, w), (24, w + 2.4), (16, w), (13, w + 2.4), (6, w)]
    t.poly(pts, metal, axis=(0, -1), spread=w * 1.5)
    if i >= 2:
        t.line((8, 0), (blade - 10, 0), metal[1] if i < 9 else metal[4])
    if i < 3:
        t.poly([(3, -6), (6, -6), (6, 6), (3, 6)], guard, spread=7)
    elif i < 7:
        t.poly([(2, -8), (6, -7), (7, 0), (6, 7), (2, 8), (3, 0)], guard, spread=8)
    else:
        t.poly([(8, -11), (7, -4), (8, 0), (7, 4), (8, 11), (1, 6), (1, -6)], guard, spread=10)
    if gem:
        t.gem((4.4, 0), gem, 2.2 if i < 9 else 2.8)


def axe(t, tier, special=None):
    i, metal, fancy, gem = look(tier)
    t.limb((-13, 0), (31, 0), 1.7, 1.7, WOOD if i < 9 else DARK)
    for x in (-6, -3, 0, 3):
        t.line((x, -1.6), (x + 1.4, 1.6), LEATHER[1])
    t.ball((-14, 0), 2.2, fancy)
    if special == 'hammer':
        t.poly([(18, -11), (34, -11), (34, 11), (18, 11)], METAL['steel'], spread=14)
        t.poly([(17, -13), (35, -13), (35, -9), (17, -9)], GOLD, spread=9)
        t.poly([(17, 9), (35, 9), (35, 13), (17, 13)], GOLD, spread=9)
        t.gem((26, 0), '#ffb03c', 3)
        return
    if special == 'throwing':
        t.poly([(18, 1), (32, -1), (37, 6), (32, 15), (26, 12), (19, 9)], metal, axis=(-.2, -1), spread=11)
        t.poly([(22, -1), (30, -1), (28, -7)], metal, spread=5)
        t.limb((-13, 0), (-20, 4), 1.2, 1, [(40, 10, 16), (150, 30, 40), (220, 60, 60), (250, 110, 90), (255, 170, 140)])
        return
    if special == 'devil':
        t.poly([(14, 1), (22, 3), (33, -2), (42, 8), (39, 17), (31, 22), (32, 15), (24, 19), (25, 12), (15, 13)], METAL['dragonsteel'], axis=(-.2, -1), spread=15)
        t.poly([(18, -1), (30, -2), (38, -12), (28, -9), (23, -15), (22, -7), (14, -10)], DARK, spread=12)
        t.ball((25, 1), 4.4, BONE)
        t.line((24, 0), (24, 1), (180, 20, 30), 1.6)
        t.line((27, 0), (27, 1), (180, 20, 30), 1.6)
        return
    big = 13 if i < 3 else 15 if i < 7 else 17
    if i == 0:
        t.poly([(20, 1), (30, 0), (33, 5), (32, 11), (26, 13), (19, 10)], metal, axis=(-.2, -1), spread=10)
    else:
        t.poly([(20, 1), (30, 1), (37, big - 4), (33, big), (25, big + 1), (17, big - 1), (14, big - 5)], metal, axis=(-.2, -1), spread=big * .8)
        t.line((16, big - 3), (34, big - 2.4), metal[4])
    if 3 <= i < 7:
        t.poly([(21, -1), (29, -1), (31, -8), (25, -6), (19, -8)], metal, spread=7)
    elif i >= 7:
        t.poly([(20, -1), (30, -1), (37, -big + 5), (32, -big + 1), (25, -big), (17, -big + 2), (14, -big + 6)], metal, axis=(-.2, -1), spread=big * .8)
    t.poly([(30, -1.8), (39 if i < 9 else 43, 0), (30, 1.8)], metal, spread=5)
    t.poly([(20, -3), (30, -3), (30, 3), (20, 3)], fancy, spread=6)
    if gem:
        t.gem((25, 0), gem, 2.4)


def lance(t, tier, special=None):
    i, metal, fancy, gem = look(tier)
    t.limb((-30, 0), (34, 0), 1.5, 1.5, WOOD if i < 9 else DARK)
    t.ball((-31, 0), 2, fancy)
    if special == 'javelin':
        t.poly([(32, -3), (50, 0), (32, 3), (35, 0)], metal, axis=(0, -1), spread=4)
        t.poly([(-30, 0), (-22, -5), (-16, -5), (-20, 0), (-16, 5), (-22, 5)], [(40, 10, 16), (150, 30, 40), (220, 60, 60), (250, 110, 90), (255, 170, 140)], spread=8)
        return
    if special == 'pike':
        t.poly([(30, -2.4), (46, -2), (56, 0), (46, 2), (30, 2.4)], metal, axis=(0, -1), spread=3.4)
        t.poly([(30, -2), (38, -10), (36, -3), (42, -2), (42, 2), (36, 3), (38, 10), (30, 2)], metal, spread=9)
        t.poly([(26, -3.4), (32, -3.4), (32, 3.4), (26, 3.4)], GOLD, spread=6)
        t.gem((29, 0), '#5cb8ff', 2.2)
        return
    if i == 0:
        t.poly([(32, -3.6), (40, -4.4), (49, .6), (41, 4), (32, 3)], metal, axis=(0, -1), spread=5)
    elif i < 3:
        t.poly([(33, -2.4), (39, -5), (52, 0), (39, 5), (33, 2.4)], metal, axis=(0, -1), spread=6)
    elif i < 7:
        t.poly([(32, -2), (36, -8), (40, -4.4), (54, 0), (40, 4.4), (36, 8), (32, 2)], metal, axis=(0, -1), spread=7)
    elif i < 10:
        t.poly([(31, -2), (30, -9), (38, -5), (44, -5.4), (57, 0), (44, 5.4), (38, 5), (30, 9), (31, 2)], metal, axis=(0, -1), spread=8)
    else:
        t.poly([(31, -2), (29, -11), (37, -6), (40, -9), (44, -5), (59, 0), (44, 5), (40, 9), (37, 6), (29, 11), (31, 2)], metal, axis=(0, -1), spread=9)
    if i >= 2:
        t.line((37, 0), (49, 0), metal[1] if i < 9 else metal[4])
    t.poly([(28, -3), (33, -3), (33, 3), (28, 3)], fancy, spread=5)
    if gem:
        t.gem((30.6, 0), gem, 2)


# The string is drawn by the game so it can follow the drawing hand. Icons draw it here.
def bow(t, tier, special=None, string=False):
    i, metal, fancy, gem = look(tier)
    body = WOOD if i in (0,) else metal
    if string:
        t.line((-6.6, -21), (-6.6, 21), (236, 232, 220))
    reach = 5.4 + min(i, 8) * .3
    curve = [(-7, 21), (-1, 17), (3.6, 10), (reach, 3)]
    for s in (-1, 1):
        for k, (a, b) in enumerate(zip(curve, curve[1:])):
            r = (1.1, 1.7, 2.3, 2.6)
            t.limb((a[0], a[1] * s), (b[0], b[1] * s), r[k], r[k + 1], body)
        if i >= 5:
            t.poly([(-7, 21 * s), (-12, 23 * s), (-8, 17 * s)], fancy, spread=5)
        if i >= 7:
            t.poly([(3, 11 * s), (9.6, 13 * s), (5.6, 6 * s)], fancy, spread=5)
        if i == 10:
            t.poly([(0, 16 * s), (6, 20 * s), (3.4, 12 * s)], fancy, spread=5)
    if special == 'longbow':
        t.poly([(4, -6), (13, 0), (4, 6)], GOLD, spread=7)
    if special == 'skirmish':
        t.poly([(4, -4), (17, -1.4), (17, 1.4), (4, 4)], METAL['steel'], axis=(0, -1), spread=5)
    t.limb((reach + .2, -4), (reach + .2, 4), 2.6, 2.6, LEATHER if i < 5 else DARK)
    if gem:
        t.gem((reach + 1.6, 0), gem, 2)


def staff(t, tier, special=None):
    i, metal, fancy, gem = look(tier)
    t.limb((-26, 0), (24, 0), 1.5, 1.6, WOOD if i < 9 else DARK)
    t.ball((-27, 0), 1.9, fancy)
    glow = {0: '#a8d0a0', 1: '#ffd080', 2: '#9cc8ff', 3: '#70e0ff', 4: '#c4b0ff'}.get(i, gem or '#70e0ff')
    if special == 'far':
        t.poly([(22, -2), (26, -10), (36, -12), (30, -5), (32, 0), (30, 5), (36, 12), (26, 10), (22, 2)], GOLD, spread=11)
        t.gem((34, 0), '#ffa8e8', 5)
        return
    if i < 3:
        t.poly([(22, -2), (26, -6), (35, -7), (30, -3), (30, 3), (35, 7), (26, 6), (22, 2)], metal, spread=8)
    elif i < 7:
        t.poly([(22, -2), (25, -8), (34, -10), (41, -5), (36, -6), (30, -4), (29, 0), (30, 4), (36, 6), (41, 5), (34, 10), (25, 8), (22, 2)], metal, spread=11)
    else:
        t.poly([(20, -2), (22, -12), (28, -7), (35, -12), (44, -6), (36, -6), (30, -4), (29, 0), (30, 4), (36, 6), (44, 6), (35, 12), (28, 7), (22, 12), (20, 2)], metal, spread=12)
    t.gem((34, 0), glow, 4.2 if i < 5 else 5)
    t.poly([(19, -2.6), (23, -2.6), (23, 2.6), (19, 2.6)], fancy, spread=5)


DRAW = dict(sword=sword, axe=axe, lance=lance, bow=bow, staff=staff)
# Special weapons grow with the campaign; their look is fixed.
SPECIAL = {
    'keen-rapier': ('sword', 'steel', 'rapier'), 'twinfang-blade': ('sword', 'mythril', 'twin'),
    'throwing-axe': ('axe', 'iron', 'throwing'), 'warhammer': ('axe', 'steel', 'hammer'), 'devils-cleaver': ('axe', 'dragonsteel', 'devil'),
    'javelin': ('lance', 'iron', 'javelin'), 'horsebane-pike': ('lance', 'titanium', 'pike'),
    'storm-longbow': ('bow', 'mythril', 'longbow'), 'skirmishers-bow': ('bow', 'bronze', 'skirmish'), 'farmend-staff': ('staff', 'orichalcum', 'far'),
}
# Icon framing per type: grip position, length scale, width scale.
FRAMING = dict(sword=((8.2, 23.8), .70, .88), axe=((8.2, 23), .60, .74), lance=((13.6, 18.4), .43, .84), bow=((17, 15), .62, .66), staff=((12.6, 19.4), .52, .76))


def icon(kind, tier, special=None):
    c = Canvas(ICON, ICON)
    origin, length, width = FRAMING[kind]
    t = Tool(c, origin, -45, length, width)
    if kind == 'bow':
        bow(t, tier, special, string=True)
    else:
        DRAW[kind](t, tier, special)
    return c.image()


def strip(kind, tier, special=None):
    c = Canvas(STRIP_W, STRIP_H)
    DRAW[kind](Tool(c, (GRIP_X, GRIP_Y)), tier, special)
    return c.image()


def catalog():
    """(item id, kind, tier, special) for every weapon in the game."""
    out = [(f'{tier}-{kind}', kind, tier, None) for tier in TIERS for kind in TYPES]
    return out + [(name, *spec) for name, spec in SPECIAL.items()]


def build(path):
    items = catalog()
    cols = 10
    rows = math.ceil(len(items) / cols)
    sheet = Image.new('RGBA', (cols * STRIP_W, rows * STRIP_H))
    frames = {}
    for k, (name, kind, tier, special) in enumerate(items):
        x, y = k % cols * STRIP_W, k // cols * STRIP_H
        sheet.paste(strip(kind, tier, special), (x, y))
        frames[name] = [x, y]
    save_indexed(sheet, path)
    return dict(w=STRIP_W, h=STRIP_H, gripX=GRIP_X, gripY=GRIP_Y, frames=frames)
