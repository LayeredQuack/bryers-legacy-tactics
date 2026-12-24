"""Battle-scene fighters: posed skeletons rendered to 128 x 112 cells, facing right.

Weapons are not baked in. Each frame exports hand anchors so the game can draw the exact weapon a
unit carries, then cover the grip with a glove.
"""
from __future__ import annotations

import json
import math
from multiprocessing import Pool
from PIL import Image

from pixel import Canvas, bend, mix, save_indexed
from palettes import BOOT, COATS, COAT_TEAMS, HAIR, INK, LEATHER, SKIN, STEEL, TEAMS, WHITE, WOOD

CELL_W, CELL_H, GROUND = 128, 112, 104
CLASSES = ('warrior', 'archer', 'knight', 'healer', 'heavy-infantry')


def lerp(a, b, t):
    if isinstance(a, dict):
        return {k: lerp(a[k], b[k], t) for k in a}
    if isinstance(a, (tuple, list)):
        return tuple(lerp(x, y, t) for x, y in zip(a, b))
    return a + (b - a) * t


# Angles are degrees, clockwise from pointing right. Feet and hands are absolute cell positions.
def pose(hip, lean, foot_f, foot_b, hand, angle, off, head=0, sway=0, lift=0, draw=0):
    return dict(hip=hip, lean=lean, ff=foot_f, fb=foot_b, hand=hand, angle=angle, off=off, head=head,
                sway=sway, lift=lift, draw=draw)


IDLE = pose((50, 72), 4, (61, 103), (40, 103), (68, 67), -52, (58, 70))
IDLE2 = pose((50, 73.4), 6, (61, 103), (40, 103), (67.5, 68.6), -49, (57.5, 71.4), sway=1.6)
SWING = [
    pose((46, 74), -8, (58, 103), (36, 103), (52, 50), -118, (62, 62), sway=-1),
    pose((43, 75), -15, (57, 103), (33, 103), (37, 42), -158, (64, 58), sway=-2),
    pose((56, 75), 14, (70, 103), (38, 103), (66, 38), -74, (52, 66), sway=4),
    pose((63, 79), 27, (81, 103), (40, 103), (88, 66), 16, (50, 70), sway=8),
    pose((63, 80), 30, (81, 103), (41, 103), (83, 82), 52, (48, 68), sway=7),
    pose((58, 77), 18, (74, 103), (40, 103), (77, 78), 24, (52, 70), sway=4),
    pose((52, 73), 8, (64, 103), (40, 103), (70, 70), -34, (57, 70), sway=2),
]
THRUST = [
    pose((46, 75), -4, (60, 103), (34, 103), (48, 66), -8, (66, 62), sway=-1),
    pose((42, 77), -9, (59, 103), (30, 103), (38, 66), -3, (62, 62), sway=-2),
    pose((58, 77), 16, (76, 103), (36, 103), (76, 62), -2, (56, 66), sway=5),
    pose((66, 80), 25, (87, 103), (40, 103), (93, 62), 0, (58, 68), sway=9),
    pose((60, 78), 16, (78, 103), (40, 103), (78, 64), -4, (56, 68), sway=5),
    pose((53, 74), 8, (66, 103), (40, 103), (70, 67), -28, (57, 70), sway=2),
]
SHOOT = [
    pose((50, 73), 0, (62, 103), (39, 103), (72, 60), 0, (62, 60)),
    pose((49, 74), -3, (63, 103), (37, 103), (77, 53), 0, (58, 53), draw=.5),
    pose((48, 75), -6, (64, 103), (36, 103), (79, 50), 0, (49, 51), draw=1),
    pose((48, 75), -6, (64, 103), (36, 103), (79, 50), 0, (46, 51), draw=1),
    pose((49, 74), -3, (63, 103), (37, 103), (78, 51), 4, (42, 56), draw=0, sway=2),
    pose((50, 73), 2, (62, 103), (39, 103), (72, 62), 18, (54, 66), draw=0, sway=1),
]
CAST = [
    pose((50, 72), 0, (59, 103), (42, 103), (64, 58), -82, (58, 66)),
    pose((49, 71), -5, (59, 103), (41, 103), (62, 48), -92, (68, 58), head=-3, sway=-2),
    pose((50, 69), -7, (60, 103), (41, 103), (64, 40), -88, (76, 50), head=-5, sway=3),
    pose((53, 71), 8, (63, 103), (41, 103), (80, 52), -58, (72, 60), head=0, sway=6),
    pose((53, 71), 8, (63, 103), (41, 103), (81, 53), -56, (72, 61), head=0, sway=5),
    pose((51, 72), 3, (61, 103), (41, 103), (70, 62), -66, (60, 68), sway=2),
]
# A critical begins with this flourish, then plays the ordinary strike.
FLOURISH = [
    pose((48, 82), 16, (64, 103), (33, 103), (60, 80), 160, (62, 84), sway=-3),
    pose((52, 56), -10, (62, 78), (40, 84), (48, 24), -108, (66, 40), sway=-8, lift=16),
    pose((56, 50), 10, (70, 74), (42, 80), (62, 18), -80, (60, 46), sway=-10, lift=22),
]
HIT = pose((42, 74), -22, (60, 102), (32, 103), (52, 56), -108, (30, 58), head=-6, sway=-6)


class Figure:
    """Draw one posed fighter and record its anchors."""

    def __init__(self, team, p, king=False):
        self.c = Canvas(CELL_W, CELL_H)
        self.t = TEAMS[team]
        self.p, self.king = p, king
        a = math.radians(p['lean'])
        self.up = (math.sin(a), -math.cos(a))
        self.fw = (math.cos(a), math.sin(a))

    def at(self, along, across, origin=None):
        ox, oy = origin or self.p['hip']
        return (ox + self.up[0] * along + self.fw[0] * across, oy + self.up[1] * along + self.fw[1] * across)

    def leg(self, hip, foot, upper, boot, r=(5.4, 4.2, 3.4), length=(14.8, 15), boot_top=.38, bias=0.0):
        if 'hoofs' in self.p:
            # In the saddle only the near leg shows, bent into the stirrup.
            if foot == self.p['ff']:
                self.stirrup_leg(upper, boot, r[0] - .4)
            return
        knee, end = bend(hip, (foot[0] - 1, foot[1] - 4), *length, side=-1)
        self.c.limb(hip, knee, r[0], r[1], upper, bias=bias)
        self.c.limb(knee, end, r[1], r[2], upper, bias=bias)
        cuff = (knee[0] + (end[0] - knee[0]) * boot_top, knee[1] + (end[1] - knee[1]) * boot_top)
        self.c.limb(cuff, end, r[1] + .3, r[2] + .5, boot, bias=bias)
        x, y = end
        self.c.poly([(x - 4, y - 2.5), (x + 3, y - 3), (x + 8.5, y + 1.2), (x + 8.5, y + 4), (x - 4.4, y + 4)], boot, bias=bias)

    def stirrup_leg(self, upper, boot, r=5):
        x, y = self.p['hip']
        knee, toe = (x + 12, y + 11), (x + 8, y + 25)
        self.c.limb((x + 1, y + 2), knee, r, r - .8, upper)
        self.c.limb(knee, toe, r - 1, r - 1.8, boot)
        self.c.poly([(toe[0] - 3, toe[1] - 1), (toe[0] + 4, toe[1] - 1), (toe[0] + 9, toe[1] + 2.4), (toe[0] + 8, toe[1] + 4.6), (toe[0] - 3.4, toe[1] + 4)], boot)

    def arm(self, shoulder, hand, upper, fore, glove, r=(4.4, 3.6, 3), length=(12.5, 12.5), side=1, bias=0.0):
        elbow, end = bend(shoulder, hand, *length, side=side)
        self.c.limb(shoulder, elbow, r[0], r[1], upper, bias=bias)
        self.c.limb(elbow, end, r[1], r[2], fore, bias=bias)
        self.c.ball(end, r[2] + .5, r[2] + .3, glove, bias=bias)
        return end

    def cape(self, colors, length=42, width=13, fur=False):
        s = self.p['sway']
        top_f, top_b = self.at(21, 3), self.at(22, -8)
        drop = min(GROUND - 3, top_b[1] + length + 6)
        mid = (top_b[0] - 5 - s * .6, (top_b[1] + drop) / 2)
        self.c.poly([top_f, top_b, mid, (top_b[0] - 9 - s * 1.5, drop - 2), (top_b[0] - 1 - s * 1.4, drop + 1),
                     (top_b[0] + width - s, drop - 3), (self.p['hip'][0] + 3, self.p['hip'][1])], colors, spread=30)
        for k in (.32, .62):
            a = lerp(top_b, top_f, k)
            b = (top_b[0] - 8 - s * 1.4 + (width + 7) * k, drop - 3)
            self.c.line((a[0], a[1] + 9), b, colors[1])

    def crown(self, head):
        x, y = head
        gold = TEAMS['king']['trim']
        self.c.poly([(x - 8, y - 4), (x - 9, y - 13), (x - 4.6, y - 8.6), (x - .4, y - 15), (x + 3.4, y - 8.8), (x + 8.4, y - 13),
                     (x + 8, y - 4)], gold, spread=9)
        self.c.dot(x - 1, y - 7, (216, 48, 72), 2, 2)
        self.c.dot(x - 6, y - 6, (90, 190, 240))
        self.c.dot(x + 5, y - 6, (90, 190, 240))

    def face(self, head, hurt=False):
        x, y = head
        # Three-quarter view: the far eye sits near the profile edge.
        self.c.dot(x + 1, y - 2, INK, 3, 1)
        self.c.dot(x + 6, y - 2, INK, 2, 1)
        if hurt:
            self.c.dot(x + 2, y, INK, 2, 1)
            self.c.dot(x + 6, y, INK, 1, 1)
            self.c.dot(x + 4, y + 4, (150, 50, 46), 3, 2)
        else:
            self.c.dot(x + 2, y - 1, (255, 255, 255), 2, 2)
            self.c.dot(x + 3, y - 1, INK, 1, 2)
            self.c.dot(x + 6, y - 1, INK, 1, 2)
            self.c.dot(x + 4, y + 4, (150, 76, 58), 3, 1)

    def head(self, along=31, across=1.5):
        a = math.radians(self.p['head'] * 2)
        base = self.at(along, across)
        return (base[0] + math.sin(a) * 4, base[1] + abs(math.sin(a)) * 1)

    def skull(self, head):
        x, y = head
        self.c.ball((x, y), 8, 8.6, SKIN, bias=.12)
        self.c.poly([(x - 3, y + 2), (x + 8, y), (x + 7.4, y + 6), (x + 3, y + 9.4), (x - 2, y + 7)], SKIN, outline=False, tone=3)


def draw_warrior(team, p, king=False, hurt=False):
    f = Figure(team, p, king)
    c, t = f.c, f.t
    pants = LEATHER
    if king:
        f.cape(t['cape'])
    sh_f, sh_b = f.at(20, 5.5), f.at(20, -7)
    f.arm(sh_b, p['off'], t['cloth'], SKIN, LEATHER, side=1, bias=-.22)
    f.leg(f.at(0, -3.5), p['fb'], pants, BOOT, bias=-.2)
    f.leg(f.at(0, 4), p['ff'], pants, BOOT)
    # Tunic skirt, split at the front.
    hip = p['hip']
    s = p['sway']
    c.poly([f.at(6, -8.5), f.at(6, 9), (hip[0] + 13 - s * .3, hip[1] + 13), (hip[0] + 4 - s * .3, hip[1] + 11), (hip[0] + 1, hip[1] + 8),
            (hip[0] - 3 - s * .5, hip[1] + 13), (hip[0] - 13 - s * .8, hip[1] + 12)], t['cloth'], spread=17)
    c.poly([f.at(2, -8.4), f.at(5, -10), f.at(21, -10.5), f.at(25, -4), f.at(25, 5), f.at(20, 11), f.at(5, 9.4), f.at(2, 8.8)], t['cloth'], spread=17)
    # Leather breastplate with a strap and buckle.
    c.poly([f.at(8, -7), f.at(20, -8), f.at(23, -2), f.at(22, 6), f.at(17, 10), f.at(8, 8.4)], LEATHER, spread=13)
    c.line(f.at(21, -6), f.at(8, 7), t['trim'][2], 2)
    c.poly([f.at(3, -9.2), f.at(6.6, -9.8), f.at(6.6, 9.6), f.at(3, 9.2)], BOOT, spread=12)
    c.dot(*f.at(5.6, 2.4), t['trim'][3], 3, 3)
    c.limb(f.at(24, 1), f.at(28, 1.4), 3.6, 3.4, SKIN, bias=-.3)
    h = f.head()
    f.skull(h)
    hair = HAIR['white' if king else 'brown' if team == 'blue' else 'blond' if team == 'vip' else 'black']
    x, y = h
    c.poly([(x + 7, y - 4), (x + 3, y - 3), (x - 1, y - 2.4), (x - 3, y + 4), (x - 7, y + 7), (x - 6.4, y + 3), (x - 11, y + 4),
            (x - 9.6, y - .6), (x - 12.4, y - 2.6), (x - 10, y - 6), (x - 11, y - 12), (x - 6, y - 10.6), (x - 4, y - 15), (x, y - 11.4),
            (x + 4, y - 14), (x + 5.4, y - 10.4), (x + 10, y - 10), (x + 8.4, y - 5)], hair, spread=13)
    if king:
        f.crown((x, y - 1))
        c.poly([(x + 1, y + 4), (x + 8, y + 3), (x + 7, y + 8), (x + 4, y + 13), (x, y + 9)], hair, spread=7)
    else:
        c.poly([(x - 9, y - 6), (x + 8.4, y - 7), (x + 8.6, y - 4), (x - 9, y - 3)], t['cloth'], spread=11)
        w = p['sway']
        c.poly([(x - 8, y - 5), (x - 15 - w * .5, y - 3 + w * .2), (x - 19 - w, y + 2), (x - 13 - w * .6, y), (x - 8, y - 2.4)], t['cloth'], spread=9)
    f.face(h, hurt)
    hand = f.arm(sh_f, p['hand'], t['cloth'], SKIN, LEATHER)
    c.ball(f.at(21.5, 5.5), 6.8, 6, t['armor'], angle=math.radians(p['lean']))
    c.line(f.at(18, 1), f.at(17.6, 10), t['trim'][2], 1)
    return c, hand, p['off']


def draw_archer(team, p, king=False, hurt=False):
    f = Figure(team, p, king)
    c, t = f.c, f.t
    s = p['sway']
    # Quiver behind the shoulder.
    q0, q1 = f.at(24, -13), f.at(5, -7)
    for k in (-2.4, 0, 2.6):
        tip = (q0[0] - 4 + k, q0[1] - 8 + abs(k) * .4)
        c.line((q0[0] + k, q0[1]), tip, WOOD[3])
        c.dot(tip[0] - 1, tip[1] - 2, t['cloth'][4], 2, 4)
    c.limb(q1, q0, 3.6, 4.4, LEATHER)
    f.cape(t['cape'] if king else t['cloth'], length=40 if king else 21, width=9)
    sh_f, sh_b = f.at(20, 5), f.at(20, -6)
    f.leg(f.at(0, -3), p['fb'], LEATHER, BOOT, r=(4.8, 3.9, 3.1), boot_top=.05, bias=-.2)
    f.leg(f.at(0, 3.6), p['ff'], LEATHER, BOOT, r=(4.8, 3.9, 3.1), boot_top=.05)
    # Bow arm (the front hand holds the bow, the off hand draws the string across the chest).
    hip = p['hip']
    c.poly([f.at(5, -7), f.at(5, 7.6), (hip[0] + 10.6 - s * .3, hip[1] + 10), (hip[0] + 1, hip[1] + 7), (hip[0] - 11 - s * .6, hip[1] + 10)], t['cloth'], spread=14)
    c.poly([f.at(1, -7), f.at(5, -7.4), f.at(20, -8.6), f.at(24.6, -4), f.at(24.6, 4), f.at(20, 9), f.at(5, 7.6), f.at(1, 7.4)], t['cloth'], spread=16)
    c.poly([f.at(6, 1), f.at(22, 0), f.at(22, 6), f.at(17, 8.6), f.at(6, 7)], LEATHER, spread=11)
    c.line(f.at(22, 4), f.at(6, -6), t['trim'][2], 2)
    c.poly([f.at(2.4, -7.6), f.at(5.4, -7.8), f.at(5.4, 8), f.at(2.4, 7.8)], BOOT, spread=10)
    c.dot(*f.at(4.6, 1.6), t['trim'][3], 2, 2)
    c.limb(f.at(23, .8), f.at(27, 1.2), 3.2, 3, SKIN, bias=-.3)
    h = f.head()
    f.skull(h)
    x, y = h
    hair = HAIR['gray' if king else 'blond' if team == 'blue' else 'red' if team == 'vip' else 'brown']
    c.poly([(x + 7.6, y - 6), (x + 3, y - 1.6), (x + 1, y - 3), (x - 1, y + 2), (x - 5, y + 8), (x - 9, y + 5), (x - 9, y - 6)], hair, spread=10)
    if king:
        f.crown((x, y - 1))
    else:
        # Feathered cap.
        c.poly([(x - 10, y - 3.6), (x - 9.4, y - 9), (x - 3, y - 13), (x + 5, y - 11.6), (x + 9, y - 6.4), (x + 15, y - 3.6), (x + 5, y - 4.6)], t['cloth'], spread=13)
        c.poly([(x - 6, y - 9), (x - 14 - s * .4, y - 16), (x - 20 - s * .7, y - 15), (x - 13 - s * .3, y - 10), (x - 7, y - 6)], t['trim'], spread=9)
    f.face(h, hurt)
    if p['draw'] > 0 or p['off'][1] < 62:
        hand = f.arm(sh_f, p['hand'], t['cloth'], LEATHER, LEATHER, r=(3.8, 3.2, 2.7), side=1)
        off = f.arm(sh_b, p['off'], t['cloth'], SKIN, LEATHER, r=(3.8, 3.2, 2.7), side=-1)
    else:
        off = f.arm(sh_b, p['off'], t['cloth'], SKIN, LEATHER, r=(3.8, 3.2, 2.7), bias=-.1)
        hand = f.arm(sh_f, p['hand'], t['cloth'], LEATHER, LEATHER, r=(3.8, 3.2, 2.7))
    c.ball(f.at(21, 4.4), 4.8, 4.2, LEATHER)
    return c, hand, off


def draw_healer(team, p, king=False, hurt=False):
    f = Figure(team, p, king)
    c, t = f.c, f.t
    s, hip = p['sway'], p['hip']
    lift = p['lift']
    mounted = 'hoofs' in p
    f.cape(t['cape'] if king else t['cloth'], length=30 if mounted else 44, width=8)
    if mounted:
        f.stirrup_leg(WHITE, BOOT)
    sh_f, sh_b = f.at(19, 4.6), f.at(19, -5.6)
    off = f.arm(sh_b, p['off'], WHITE, WHITE, SKIN, r=(4, 4.6, 2.6), bias=-.3)
    hem = hip[1] + 17 if mounted else GROUND - 1 - lift * .8
    # Floor-length robe with a colored front panel.
    robe = [f.at(5, -7), f.at(5, 7.4), (hip[0] + 11, hip[1] + 14), (hip[0] + 15 - s * .3, hem), (hip[0] - 15 - s * .9, hem), (hip[0] - 11, hip[1] + 14)]
    c.poly(robe, WHITE, spread=26)
    c.poly([f.at(4, 0), f.at(4, 6), (hip[0] + 8, hip[1] + 14), (hip[0] + 10 - s * .3, hem), (hip[0] + 1 - s * .5, hem), (hip[0] + 1, hip[1] + 14)],
           t['cloth'], spread=24, clip=c.inside(robe))
    c.path([(hip[0] - 7, hip[1] + 8), (hip[0] - 9 - s * .6, hem - 2)], WHITE[1])
    c.poly([(hip[0] - 15 - s * .9, hem - 5), (hip[0] + 15 - s * .3, hem - 5), (hip[0] + 15.6 - s * .3, hem), (hip[0] - 15.6 - s * .9, hem)], t['trim'], spread=17)
    c.poly([f.at(1, -7), f.at(5, -7), f.at(20, -8), f.at(24, -3.6), f.at(24, 4), f.at(19, 8.4), f.at(5, 7.4), f.at(1, 7.4)], WHITE, spread=16)
    c.poly([f.at(24, -2), f.at(24, 4), f.at(8, 5), f.at(8, 1)], t['cloth'], spread=12)
    c.poly([f.at(3, -7.6), f.at(6, -7.6), f.at(6, 7.8), f.at(3, 7.8)], t['trim'], spread=10)
    h = f.head(along=30)
    x, y = h
    hair = HAIR['white' if king else 'blond' if team == 'blue' else 'teal' if team == 'vip' else 'red']
    # Hood behind the face, bangs in front.
    c.ball((x - 2, y - .6), 11, 11.6, WHITE if not king else t['cape'])
    c.poly([(x - 10, y + 4), (x - 1, y + 9), (x + 6, y + 10), (x + 4, y + 15), (x - 12, y + 13)], WHITE if not king else t['cape'], spread=12)
    f.skull(h)
    c.poly([(x + 8, y - 5), (x + 4, y - 1), (x + 2, y - 3), (x - 1, y + 1), (x - 4, y - 1), (x - 6, y + 9), (x - 9, y + 6), (x - 8, y - 6), (x, y - 10), (x + 6, y - 9)], hair, spread=11)
    if king:
        f.crown((x, y - 1))
    else:
        c.poly([(x - 10, y - 7), (x - 3, y - 12.6), (x + 5, y - 11), (x + 9, y - 6), (x + 5, y - 7.6), (x - 2, y - 8.6)], t['cloth'], spread=11)
    f.face(h, hurt)
    hand = f.arm(sh_f, p['hand'], WHITE, WHITE, SKIN, r=(4.4, 5, 2.8))
    elbow, _ = bend(sh_f, p['hand'], 12.5, 12.5)
    cuff = lerp(elbow, hand, .72)
    c.ball(cuff, 4.8, 4.8, t['cloth'])
    c.ball(hand, 3, 2.8, SKIN)
    c.ball(f.at(20, 4.6), 5, 4.4, t['cloth'])
    return c, hand, off


def draw_heavy(team, p, king=False, hurt=False):
    f = Figure(team, p, king)
    c, t = f.c, f.t
    s = p['sway']
    if king:
        f.cape(t['cape'], width=15)
    sh_f, sh_b = f.at(19, 8), f.at(19, -9)
    f.leg(f.at(0, -5), p['fb'], t['armor'], t['armor'], r=(6.8, 5.6, 5), bias=-.25)
    f.leg(f.at(0, 5.4), p['ff'], t['armor'], t['armor'], r=(6.8, 5.6, 5))
    hip = p['hip']
    c.poly([f.at(5, -11), f.at(5, 12), (hip[0] + 15 - s * .2, hip[1] + 11), (hip[0] + 6, hip[1] + 14), (hip[0], hip[1] + 9), (hip[0] - 6, hip[1] + 14), (hip[0] - 15 - s * .5, hip[1] + 10)],
           t['armor'], spread=19)
    c.poly([f.at(4, -3), f.at(4, 5), (hip[0] + 6, hip[1] + 18), (hip[0] + 1, hip[1] + 21), (hip[0] - 4, hip[1] + 18)], t['cloth'], spread=15)
    c.poly([f.at(2, -11), f.at(8, -12.6), f.at(20, -14), f.at(26, -7), f.at(26, 7), f.at(20, 14.4), f.at(8, 12.6), f.at(2, 11.4)], t['armor'], spread=20)
    c.poly([f.at(25, -3), f.at(25, 5), f.at(12, 8), f.at(7, 2), f.at(12, -5)], t['cloth'], spread=13)
    c.path([f.at(24, 1), f.at(8, 2)], t['trim'][3], 2)
    c.poly([f.at(2, -11.6), f.at(5.4, -12), f.at(5.4, 12.4), f.at(2, 11.8)], t['trim'], spread=16)
    h = f.head(along=30, across=2)
    x, y = h
    # Closed helm with a visor slit and a crest.
    if not king:
        c.poly([(x - 1, y - 11), (x - 6 - s * .2, y - 18), (x - 15 - s * .5, y - 17), (x - 20 - s * .9, y - 8), (x - 19 - s, y + 1), (x - 13 - s * .4, y - 7), (x - 6, y - 8)], t['cloth'], spread=14)
    c.ball((x, y - 1), 9.4, 10, t['armor'])
    c.poly([(x - 7, y + 3), (x + 9.4, y + 1), (x + 9, y + 8), (x + 3, y + 11), (x - 6, y + 9)], t['armor'], spread=11)
    c.poly([(x + 0, y - 3), (x + 10, y - 4), (x + 10, y - .6), (x + 0, y + .8)], [INK, INK, INK], outline=False, tone=1)
    if not hurt:
        c.dot(x + 3, y - 2, (255, 226, 130), 2, 1)
        c.dot(x + 7, y - 3, (255, 226, 130), 2, 1)
    c.path([(x + 5, y + 2), (x + 5, y + 9)], t['armor'][0], 1)
    c.path([(x - 3, y - 11), (x + 6, y - 9), (x + 9, y - 5)], t['trim'][3], 2)
    if king:
        f.crown((x, y - 2))
    hand = f.arm(sh_f, p['hand'], t['armor'], t['armor'], STEEL, r=(5.4, 5, 4.2), length=(13, 12.5))
    c.ball(f.at(21, 8), 9.6, 8.4, t['armor'], angle=math.radians(p['lean'] + 12))
    c.path([f.at(15, 2), f.at(14, 9), f.at(16, 15)], t['trim'][3], 2)
    # Tower shield on the off arm, carried in front.
    sx, sy = p['off'][0] + 5, p['off'][1] + 4
    tilt = math.radians(p['lean'] * .5)
    def sh(u, v):
        return (sx + u * math.cos(tilt) - v * math.sin(tilt), sy + u * math.sin(tilt) + v * math.cos(tilt))
    c.poly([sh(-10, -17), sh(0, -20), sh(10, -17), sh(10.6, 8), sh(6, 17), sh(0, 22), sh(-6, 17), sh(-10.6, 8)], t['trim'], spread=24)
    c.poly([sh(-7, -14), sh(0, -16.6), sh(7, -14), sh(7.6, 7), sh(4, 14), sh(0, 18), sh(-4, 14), sh(-7.6, 7)], t['cloth'], spread=22)
    c.poly([sh(-1.6, -14), sh(1.6, -14), sh(1.6, 15), sh(-1.6, 15)], t['trim'], tone=3, outline=False)
    c.poly([sh(-6.4, -5), sh(6.4, -5), sh(6.4, -2), sh(-6.4, -2)], t['trim'], tone=3, outline=False)
    c.ball(sh(0, -3.4), 3.6, 3.6, t['armor'])
    return c, hand, p['off']


def horse(c, t, hx, hy, legs, neck=0, tail=0, coat='bay', rear=0):
    """A right-facing warhorse. hx, hy is the withers; legs are four hoof positions."""
    def body(u, v):
        a = math.radians(-rear)
        return (hx + u * math.cos(a) - v * math.sin(a), hy + u * math.sin(a) + v * math.cos(a))
    coat, mane = COATS[coat]
    def leg(top, hoof, back, bias=0.0):
        knee, end = bend(top, (hoof[0], hoof[1] - 3), 12.2, 12.2, side=1 if back else -1)
        c.limb(top, knee, 5 if back else 4.2, 2.9, coat, bias=bias)
        c.limb(knee, end, 2.7, 2.2, coat, bias=bias)
        c.poly([(end[0] - 3, end[1] - 1), (end[0] + 2.6, end[1] - 1), (end[0] + 4.4, end[1] + 3.6), (end[0] - 3.2, end[1] + 3.6)], BOOT, bias=bias)
    tb = body(-27, 0)
    c.poly([tb, (tb[0] - 8 - tail, tb[1] + 3), (tb[0] - 13 - tail * 1.6, tb[1] + 16), (tb[0] - 10 - tail * 1.5, tb[1] + 29), (tb[0] - 6 - tail, tb[1] + 20),
            (tb[0] - 2, tb[1] + 9)], mane, spread=17)
    leg(body(-19, 7), legs[1], True, -.3)
    leg(body(11, 8), legs[3], False, -.3)
    c.ball(body(-3, 3), 26, 12.4, coat, angle=math.radians(-rear))
    leg(body(-21, 6), legs[0], True)
    leg(body(14, 7), legs[2], False)
    n = math.radians(neck)
    base, poll = body(17, 0), body(17 + 15 * math.cos(-.92 + n), 15 * 1.55 * math.sin(-.92 + n))
    c.poly([body(6, -8), (poll[0] - 6, poll[1] - 3), (poll[0] + 3, poll[1] - 2), (poll[0] + 5, poll[1] + 7), body(24, 1), body(20, 10), body(8, 6)], coat, spread=20)
    # Head, ears, bridle.
    m = (poll[0] + 14.4, poll[1] + 11 + neck * .1)
    c.poly([(poll[0] - 4, poll[1] - 4), (poll[0] + 4, poll[1] - 5), (m[0] + 1, m[1] - 5), (m[0] + 3.4, m[1]), (m[0] - 1, m[1] + 3.4), (poll[0] + 5, poll[1] + 7), (poll[0] - 2, poll[1] + 5)], coat, spread=12)
    c.poly([(poll[0] - 3, poll[1] - 4), (poll[0] - 2.4, poll[1] - 11), (poll[0] + 1.6, poll[1] - 5)], coat, spread=5)
    c.dot(poll[0] + 5, poll[1] - 1, INK, 2, 2)
    c.dot(m[0], m[1] - 1, INK)
    c.path([(poll[0] + 7, poll[1] - 3), (poll[0] + 5, poll[1] + 7)], t['trim'][3], 1)
    c.path([(poll[0] + 5, poll[1] + 5), body(4, -8)], t['trim'][2], 1)
    c.poly([(poll[0] - 5, poll[1] - 6), (poll[0] + 1, poll[1] - 6), (poll[0] - 4, poll[1] + 3), body(7, -7), body(2, -10), (poll[0] - 11, poll[1] + 4)], mane, spread=14)
    # Caparison over the flanks and chest.
    c.poly([body(-26, -7), body(-10, -10), body(-9, 12), body(-15, 17), body(-20, 12), body(-26, 16), body(-29, 4)], t['cloth'], spread=18)
    c.path([body(-9, 11), body(-15, 16), body(-20, 11), body(-26, 15)], t['trim'][3], 1.4)
    c.poly([body(5, -9), body(16, -8), body(25, 2), body(22, 13), body(14, 15), body(5, 12)], t['cloth'], spread=17)
    c.path([body(24, 2), body(21, 12), body(14, 14), body(6, 11)], t['trim'][3], 1.4)
    c.poly([body(-12, -11), body(7, -11), body(6, -5), body(-11, -5)], LEATHER, spread=11)
    return body


# Knight poses add hooves: rear near, rear far, front near, front far, plus pitch and neck.
def mount(p, hoofs, rear=0, neck=0, tail=0, lift=0):
    q = dict(p)
    q.update(hoofs=hoofs, rear=rear, neck=neck, tail=tail, lift=lift)
    return q


STAND = [(33, 103), (40, 103), (68, 103), (74, 103)]
KNIGHT_IDLE = [
    mount(pose((49, 62), 3, (0, 0), (0, 0), (66, 56), -58, (62, 54)), STAND),
    mount(pose((49, 63), 5, (0, 0), (0, 0), (65.6, 57.6), -55, (62, 55)), STAND, neck=5, tail=1.4),
]
GALLOP = [(20, 100), (28, 103), (82, 97), (90, 101)]
GATHER = [(38, 101), (46, 103), (62, 100), (70, 103)]
KNIGHT_SWING = [
    mount(pose((47, 63), -8, (0, 0), (0, 0), (54, 34), -112, (62, 54)), GATHER, rear=4, tail=2),
    mount(pose((44, 60), -16, (0, 0), (0, 0), (38, 28), -150, (58, 50)), [(34, 103), (42, 103), (66, 86), (76, 80)], rear=16, neck=-8, tail=4),
    mount(pose((52, 62), 10, (0, 0), (0, 0), (66, 26), -70, (64, 54)), GALLOP, rear=5, tail=9),
    mount(pose((55, 65), 26, (0, 0), (0, 0), (84, 60), 24, (66, 58)), GALLOP, rear=-3, neck=10, tail=11),
    mount(pose((54, 65), 26, (0, 0), (0, 0), (76, 74), 62, (66, 58)), [(26, 103), (34, 101), (76, 103), (84, 103)], rear=-2, neck=8, tail=8),
    mount(pose((51, 64), 14, (0, 0), (0, 0), (74, 66), 18, (64, 56)), GATHER, tail=4),
    mount(pose((49, 62), 5, (0, 0), (0, 0), (67, 58), -44, (62, 54)), STAND, tail=2),
]
KNIGHT_THRUST = [
    mount(pose((47, 63), -4, (0, 0), (0, 0), (52, 56), -12, (62, 54)), GATHER, rear=4, tail=2),
    mount(pose((44, 60), -10, (0, 0), (0, 0), (40, 54), -10, (58, 50)), [(34, 103), (42, 103), (66, 86), (76, 80)], rear=16, neck=-8, tail=4),
    mount(pose((53, 63), 14, (0, 0), (0, 0), (68, 56), 2, (64, 54)), GALLOP, rear=4, tail=9),
    mount(pose((56, 65), 26, (0, 0), (0, 0), (84, 60), 6, (66, 58)), GALLOP, rear=-3, neck=10, tail=12),
    mount(pose((53, 64), 16, (0, 0), (0, 0), (74, 60), 2, (64, 56)), [(26, 103), (34, 101), (76, 103), (84, 103)], neck=5, tail=7),
    mount(pose((49, 62), 5, (0, 0), (0, 0), (67, 57), -40, (62, 54)), STAND, tail=2),
]
KNIGHT_FLOURISH = [
    mount(pose((48, 65), 12, (0, 0), (0, 0), (62, 66), 40, (64, 56)), GATHER, rear=-4, neck=8, tail=1),
    mount(pose((40, 54), -20, (0, 0), (0, 0), (40, 18), -112, (54, 42)), [(36, 103), (45, 103), (74, 62), (82, 72)], rear=30, neck=-12, tail=7),
    mount(pose((41, 54), -14, (0, 0), (0, 0), (52, 14), -86, (56, 42)), [(36, 103), (45, 103), (78, 58), (84, 68)], rear=32, neck=-14, tail=9),
]
KNIGHT_HIT = mount(pose((42, 62), -26, (0, 0), (0, 0), (44, 46), -120, (54, 50), head=-6), [(30, 103), (38, 103), (66, 96), (72, 102)], rear=9, neck=-10, tail=6)


def draw_knight(team, p, king=False, hurt=False):
    f = Figure(team, p, king)
    c, t = f.c, f.t
    hip = p['hip']
    if king:
        f.cape(t['cape'], length=34, width=6)
    sh_f, sh_b = f.at(18, 5.4), f.at(18, -6)
    off = f.arm(sh_b, p['off'], t['armor'], t['armor'], STEEL, r=(4.2, 3.8, 3.2), length=(11, 11), bias=-.25)
    f.leg(f.at(0, -3.6), p['fb'], t['armor'], STEEL, r=(5.4, 4.4, 3.8), bias=-.25)
    f.leg(f.at(0, 4), p['ff'], t['armor'], STEEL, r=(5.4, 4.4, 3.8))
    c.poly([f.at(5, -8), f.at(5, 8), (hip[0] + 12, hip[1] + 7), (hip[0] + 2, hip[1] + 9), (hip[0] - 10, hip[1] + 6)], t['cloth'], spread=13)
    c.poly([f.at(0, -8), f.at(5, -8.6), f.at(18, -9.8), f.at(23.6, -4), f.at(23.6, 4.6), f.at(18, 10), f.at(5, 8.8), f.at(0, 8.4)], t['armor'], spread=16)
    c.poly([f.at(22, -1), f.at(22, 4), f.at(9, 6), f.at(6, 1), f.at(10, -3)], t['cloth'], spread=10)
    c.poly([f.at(2, -8.6), f.at(5, -8.8), f.at(5, 9), f.at(2, 8.8)], t['trim'], spread=11)
    h = f.head(along=28.6)
    x, y = h
    f.skull(h)
    if not king:
        s = p.get('tail', 0) * .5 + p['sway']
        c.poly([(x - 1, y - 9), (x - 5, y - 17), (x - 14 - s, y - 18), (x - 21 - s * 1.4, y - 9), (x - 19 - s * 1.6, y), (x - 13 - s, y - 8), (x - 6, y - 6)], t['cloth'], spread=14)
    # Open-faced helm.
    c.poly([(x + 8, y - 4), (x + 3, y - 3), (x + 0, y - 1), (x - 1, y + 8), (x - 6, y + 9), (x - 9.6, y + 3), (x - 9.6, y - 5), (x - 5, y - 11), (x + 2, y - 12), (x + 8, y - 8)], t['armor'], spread=13)
    c.path([(x - 8, y - 6), (x - 1, y - 6), (x + 8, y - 5)], t['trim'][3], 1.4)
    if king:
        f.crown((x, y - 3))
    f.face(h, hurt)
    hand = f.arm(sh_f, p['hand'], t['armor'], t['armor'], STEEL, r=(4.4, 4, 3.4), length=(12, 12))
    c.ball(f.at(19.6, 5.4), 7, 6, t['armor'], angle=math.radians(p['lean'] + 10))
    c.path([f.at(16, 1), f.at(15, 6), f.at(17, 11)], t['trim'][3], 1.4)
    return c, hand, off


DRAW = {'warrior': draw_warrior, 'archer': draw_archer, 'healer': draw_healer, 'heavy-infantry': draw_heavy, 'knight': draw_knight}


def idle_cycle(a, b):
    return [a, lerp(a, b, .5), b, lerp(a, b, .5)]


def lerp_mount(a, b, t):
    out = lerp({k: v for k, v in a.items() if k != 'hoofs'}, {k: v for k, v in b.items() if k != 'hoofs'}, t)
    out['hoofs'] = [lerp(x, y, t) for x, y in zip(a['hoofs'], b['hoofs'])]
    return out


def frames_for(cls):
    """Named frame list. 'swing' and the others are chosen in the game by the weapon in hand."""
    out = dict(idle=idle_cycle(IDLE, IDLE2), swing=SWING, crit=FLOURISH, hit=[HIT])
    if cls == 'archer':
        rest = pose((50, 72), 3, (61, 103), (40, 103), (69, 66), 24, (56, 70))
        breath = pose((50, 73.4), 5, (61, 103), (40, 103), (68.4, 67.6), 26, (55.6, 71.4), sway=1.4)
        out.update(idle=idle_cycle(rest, breath), shoot=SHOOT)
        aim = pose((49, 74), -4, (63, 103), (37, 103), (76, 46), -34, (58, 52), draw=.6, sway=3)
        out['crit'] = [pose((48, 80), 10, (64, 103), (34, 103), (66, 74), 40, (56, 78), sway=-2), aim,
                       pose((48, 75), -10, (64, 103), (36, 103), (75, 42), -30, (47, 50), draw=1, sway=5)]
    elif cls == 'healer':
        rest = pose((50, 72), 2, (59, 103), (42, 103), (66, 65), -84, (57, 69))
        breath = pose((50, 73), 3, (59, 103), (42, 103), (65.6, 66.2), -83, (56.6, 70.2), sway=1.6)
        out.update(idle=idle_cycle(rest, breath), cast=CAST)
        out['crit'] = [pose((50, 74), 8, (60, 103), (41, 103), (66, 66), -76, (60, 66), head=3),
                       pose((50, 64), -8, (60, 95), (41, 95), (60, 32), -92, (72, 38), head=-6, sway=-5, lift=8),
                       pose((50, 60), -6, (60, 91), (41, 91), (62, 27), -90, (74, 34), head=-6, sway=-8, lift=12)]
    else:
        out['thrust'] = THRUST
    if cls == 'heavy-infantry':
        out['crit'] = [FLOURISH[0], lerp(FLOURISH[0], FLOURISH[1], .8), lerp(FLOURISH[1], FLOURISH[2], .5)]
    return out


def in_saddle(p, hoofs=STAND, **horse_pose):
    """Lift a standing upper body into the saddle, keeping hands and lean."""
    dx, dy = 48 - p['hip'][0], 57 - p['hip'][1]
    moved = {k: (p[k][0] + dx, p[k][1] + dy) for k in ('hip', 'hand', 'off')}
    return mount(dict(p, lift=0, **moved), hoofs, **horse_pose)


def mounted_frames(cls):
    """The same frame names on horseback. Bows and staves keep the class's own arms; the rest charge."""
    raised = lambda poses: [dict(p, **{k: (p[k][0], p[k][1] - 5) for k in ('hip', 'hand', 'off')}) for p in poses]
    a, b = raised(KNIGHT_IDLE)
    half = lerp_mount(a, b, .5)
    out = dict(idle=[a, half, b, half], swing=raised(KNIGHT_SWING), thrust=raised(KNIGHT_THRUST), crit=raised(KNIGHT_FLOURISH), hit=raised([KNIGHT_HIT]))
    if cls in ('archer', 'healer'):
        foot = frames_for(cls)
        rear, high = (KNIGHT_THRUST[1]['hoofs'], 12), KNIGHT_FLOURISH[1]['hoofs']
        out['idle'] = [in_saddle(p, neck=n) for p, n in zip(foot['idle'], (0, 2.5, 5, 2.5))]
        key = 'shoot' if cls == 'archer' else 'cast'
        out[key] = [in_saddle(p, tail=t) for p, t in zip(foot[key], (0, 1, 2, 2, 4, 2))]
        out['crit'] = [in_saddle(foot['crit'][0], GATHER, neck=8), in_saddle(foot['crit'][1], rear[0], rear=rear[1], neck=-6, tail=5),
                       in_saddle(foot['crit'][2], rear[0], rear=rear[1] + 4, neck=-8, tail=7)]
        del out['thrust']
    return out


def horse_key(p):
    return json.dumps([p['hip'], p['hoofs'], p['rear'], p['neck'], p['tail']])


def horse_poses():
    """Every distinct horse pose, in a fixed order shared by riders and coats."""
    found = {}
    for cls in CLASSES:
        for poses in mounted_frames(cls).values():
            for p in poses:
                found.setdefault(horse_key(p), p)
    return found


COLS = 9


def pack(cells, rows_per_team, teams):
    sheet = Image.new('RGBA', (COLS * CELL_W, rows_per_team * teams * CELL_H))
    for (ti, k), image in cells.items():
        sheet.paste(image, ((k % COLS) * CELL_W, (ti * rows_per_team + k // COLS) * CELL_H))
    return sheet


def build_class(job):
    """Render one class sheet: every palette is a block of rows with the same frame order."""
    cls, mounted, out_dir = job
    sets = mounted_frames(cls) if mounted else frames_for(cls)
    order = [(name, p) for name, poses in sets.items() for p in poses]
    rows, name = math.ceil(len(order) / COLS), cls + ('-mounted' if mounted else '')
    anchors, index, cells = [], {}, {}
    for k, (key, p) in enumerate(order):
        index.setdefault(key, []).append(k)
        for ti, team in enumerate(TEAMS):
            c, hand, off = DRAW[cls](team, p, team == 'king', key == 'hit')
            cells[ti, k] = c.image()
            if ti == 0:
                anchors.append([round(hand[0], 1), round(hand[1], 1), round(p['angle'], 1), round(off[0], 1), round(off[1], 1), round(p['draw'], 2)])
    save_indexed(pack(cells, rows, len(TEAMS)), out_dir / f'{name}.png')
    data = dict(cols=COLS, rows=rows, frames=index, anchors=anchors)
    if mounted:
        at = {key: i for i, key in enumerate(horse_poses())}
        data['horse'] = [at[horse_key(p)] for _, p in order]
    return name, data


def build_horse(job):
    """Render one coat, with the caparison in each side's colors."""
    coat, out_dir = job
    poses, cells = list(horse_poses().values()), {}
    for ti, team in enumerate(COAT_TEAMS[coat]):
        for k, p in enumerate(poses):
            c = Canvas(CELL_W, CELL_H)
            horse(c, TEAMS[team], p['hip'][0] + 2, p['hip'][1] + 12, p['hoofs'], p['neck'], p['tail'], coat, p['rear'])
            cells[ti, k] = c.image()
    rows = math.ceil(len(poses) / COLS)
    save_indexed(pack(cells, rows, len(COAT_TEAMS[coat])), out_dir / f'horse-{coat}.png')
    return coat, dict(cols=COLS, rows=rows, teams=COAT_TEAMS[coat])


def build(out_dir):
    """Write one sheet per class on foot, one per class in the saddle, and one per coat. Return manifest data."""
    with Pool() as pool:
        horses = pool.map_async(build_horse, [(coat, out_dir) for coat in COATS])
        fighters = pool.map(build_class, [(cls, mounted, out_dir) for cls in CLASSES for mounted in (False, True)])
        return dict(fighters), dict(horses.get())


if __name__ == '__main__':
    import sys
    from pathlib import Path
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    build(out)
