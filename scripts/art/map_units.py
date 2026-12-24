"""32 px battlefield units, facing right: idle, walk, attack, and a gray 'action spent' pose."""
from __future__ import annotations

import math
from PIL import Image

from pixel import Canvas, save_indexed
from palettes import BOOT, COATS, COAT_TEAMS, HAIR, INK, LEATHER, SKIN, STEEL, TEAMS, WHITE, WOOD

W, H, PAD_X, PAD_Y = 52, 40, 10, 7  # Cells overflow the 32 px tile so weapons and crowns are never clipped.


class Cell(Canvas):
    """A canvas whose 0..32 coordinates are the board tile."""

    def __init__(self):
        super().__init__(W, H)
        self.xx, self.yy = self.xx - PAD_X, self.yy - PAD_Y

    def dot(self, x, y, color, w=1, h=1):
        super().dot(x + PAD_X, y + PAD_Y, color, w, h)


CLASSES = ('warrior', 'healer', 'archer', 'knight', 'heavy-infantry')
TEAM_ORDER = ('blue', 'red', 'king', 'vip')
# (state, bob, step, reach): step swings the legs, reach drives the weapon arm from -1 (back) to 1 (forward).
FRAMES = [('idle', 0, 0, 0), ('idle', 0, 0, 0), ('idle', 1, 0, 0), ('idle', 1, 0, 0),
          ('walk', 0, 1, 0), ('walk', -1, 0, 0), ('walk', 0, -1, 0), ('walk', -1, 0, 0),
          ('attack', 1, 0, -1), ('attack', 0, .6, -.5), ('attack', 0, 1, 1), ('attack', 0, 1, .8), ('attack', 0, .4, .2),
          ('wait', 1, 0, 0)]


def crown(c, x, y):
    gold = TEAMS['king']['trim']
    c.poly([(x - 5, y + 1), (x - 6, y - 5), (x - 2.6, y - 2), (x, y - 6), (x + 2.6, y - 2), (x + 6, y - 5), (x + 5, y + 1)], gold, spread=6)
    c.dot(x - 1, y - 1, (216, 48, 72), 2, 1)


def eyes(c, x, y):
    c.dot(x + 1, y, INK, 1, 3)
    c.dot(x + 5, y, INK, 1, 3)
    c.dot(x - 1, y + 3, (240, 150, 120), 2, 1)


def feet(c, x, bob, step, boot, hip=24):
    for side, dark in ((-1, -.3), (1, 0)):
        fx = x + side * 3 + side * step * 2.6
        fy = 29.6 - max(0, side * step) * 1.2
        c.limb((x + side * 2.2, hip + bob), (fx, fy - 1), 2.1, 2, boot, bias=dark)
        c.ball((fx + .8, fy), 2.8, 1.8, boot, bias=dark)


def weapon_line(c, hand, angle, length, blade, width=2, back=3):
    a = math.radians(angle)
    ux, uy = math.cos(a), math.sin(a)
    tip = (hand[0] + ux * length, hand[1] + uy * length)
    tail = (hand[0] - ux * back, hand[1] - uy * back)
    c.line(tail, tip, blade[0], width + 2)
    return tail, tip, (ux, uy)


def sword_arm(c, hand, angle, metal=STEEL):
    tail, tip, (ux, uy) = weapon_line(c, hand, angle, 12, metal, 2.2)
    c.line((hand[0] + ux * 2, hand[1] + uy * 2), tip, metal[3], 2.2)
    c.line((hand[0] + ux * 3 - uy * .6, hand[1] + uy * 3 + ux * -.6), tip, metal[4], 1)
    c.line((hand[0] + ux * 2 - uy * 2.4, hand[1] + uy * 2 + ux * 2.4), (hand[0] + ux * 2 + uy * 2.4, hand[1] + uy * 2 - ux * 2.4), (217, 166, 58), 1.6)


def lance_arm(c, hand, angle, length=15):
    tail, tip, (ux, uy) = weapon_line(c, hand, angle, length, WOOD, 1.2, 9)
    c.line(tail, tip, WOOD[3], 1.4)
    p = (hand[0] + ux * (length - 3), hand[1] + uy * (length - 3))
    c.poly([(p[0] - uy * 2.4, p[1] + ux * 2.4), (p[0] + ux * 6, p[1] + uy * 6), (p[0] + uy * 2.4, p[1] - ux * 2.4)], STEEL, spread=4)


def warrior(c, t, king, bob, step, reach):
    x = 14 + (reach * 2 if reach > 0 else reach)
    if king:
        c.poly([(x - 2, 17 + bob), (x - 9 - step, 29), (x + 1, 29)], t['cape'], spread=8)
    feet(c, x, bob, step, BOOT)
    c.limb((x - 4, 19 + bob), (x - 5.6 - reach, 23.4 + bob), 2, 1.9, SKIN, bias=-.3)
    c.poly([(x - 5, 17 + bob), (x + 5, 17 + bob), (x + 6, 26 + bob), (x - 6, 26 + bob)], t['cloth'], spread=7)
    c.poly([(x - 4, 17 + bob), (x + 4, 17 + bob), (x + 3.4, 22 + bob), (x - 3.6, 22 + bob)], LEATHER, spread=6)
    hx, hy = x + 1, 11 + bob
    c.ball((hx, hy), 6.6, 6.4, SKIN, bias=.15)
    hair = HAIR['white' if king else 'brown']
    c.poly([(hx + 6, hy - 1), (hx + 2, hy - 1.6), (hx - 2, hy + .4), (hx - 4, hy + 5), (hx - 8, hy + 4), (hx - 7.6, hy - 3), (hx - 6, hy - 8), (hx - 1, hy - 9), (hx + 5, hy - 7.4)], hair, spread=8)
    if king:
        crown(c, hx, hy - 5)
    else:
        c.poly([(hx - 7.4, hy - 3), (hx + 6.4, hy - 3.6), (hx + 6.6, hy - 1), (hx - 7.4, hy)], t['cloth'], spread=8)
        c.poly([(hx - 7, hy - 2), (hx - 12, hy + 1), (hx - 7, hy + 1)], t['cloth'], spread=4)
    eyes(c, hx, hy + .4)
    angle, hand = {-1: (-140, (x - 1, 15 + bob)), -.5: (-95, (x + 4, 14)), 1: (28, (x + 8, 21)), .8: (44, (x + 8, 22)), .2: (-10, (x + 7, 21))}.get(reach, (-62, (x + 6.4, 22 + bob)))
    sword_arm(c, hand, angle)
    c.limb((x + 3.6, 18.6 + bob), hand, 2.3, 2, SKIN)
    c.ball((x + 3.4, 18.4 + bob), 2.9, 2.6, t['armor'])


def healer(c, t, king, bob, step, reach):
    x = 15 + max(0, reach)
    hem = 30
    c.poly([(x - 4, 17 + bob), (x + 4, 17 + bob), (x + 7.4 + step * .6, hem), (x - 7.6 - step, hem)], WHITE, spread=11)
    c.poly([(x + .6, 18 + bob), (x + 3.4, 18 + bob), (x + 5, hem - 1), (x + .6, hem - 1)], t['cloth'], spread=9, outline=False)
    c.poly([(x - 7.4 - step, hem - 2), (x + 7.4 + step * .6, hem - 2), (x + 7.6 + step * .6, hem), (x - 7.8 - step, hem)], t['trim'], spread=8, outline=False)
    hx, hy = x + 1, 11.4 + bob
    c.ball((hx - 1, hy), 8, 7.8, t['cape'] if king else t['cloth'])
    c.ball((hx + .6, hy + .6), 6, 5.8, SKIN, bias=.15)
    hair = HAIR['white' if king else 'blond']
    c.poly([(hx + 6.4, hy - 1.6), (hx + 2, hy - 1), (hx - 1, hy - .6), (hx - 4, hy + 5), (hx - 6, hy + 2), (hx - 5, hy - 4), (hx, hy - 6), (hx + 5, hy - 5)], hair, spread=7)
    if king:
        crown(c, hx - .6, hy - 5.6)
    eyes(c, hx, hy + .6)
    lift = 4 if reach > 0 else 2 if reach < 0 else 0
    hand = (x + 7, 21 + bob - lift)
    c.line((hand[0], hand[1] + 9 - lift * .3), (hand[0], hand[1] - 9), WOOD[0], 3)
    c.line((hand[0], hand[1] + 9 - lift * .3), (hand[0], hand[1] - 9), WOOD[3], 1.2)
    gem = [(20, 60, 60), (40, 150, 150), (80, 220, 200), (180, 255, 230), (255, 255, 255)] if reach <= 0 else [(120, 90, 20), (240, 190, 60), (255, 230, 120), (255, 250, 200), (255, 255, 255)]
    c.ball((hand[0], hand[1] - 10.4), 3 + (reach > 0), 3 + (reach > 0), gem)
    c.limb((x + 3, 19 + bob), hand, 2.3, 2.1, WHITE)
    c.ball(hand, 1.7, 1.7, SKIN)


def archer(c, t, king, bob, step, reach):
    x = 13 + (1 if reach > 0 else 0)
    c.limb((x - 6.6, 15 + bob), (x - 4, 24 + bob), 2.2, 2, LEATHER)
    c.dot(x - 9, 11 + bob, (255, 255, 255), 2, 2)
    feet(c, x, bob, step, LEATHER)
    c.poly([(x - 4.6, 17 + bob), (x + 4.6, 17 + bob), (x + 5.6, 25.6 + bob), (x - 5.6, 25.6 + bob)], t['cloth'], spread=7)
    c.line((x - 4, 18 + bob), (x + 4, 24 + bob), LEATHER[3], 1.6)
    hx, hy = x + 1, 11 + bob
    c.ball((hx, hy), 6.4, 6.2, SKIN, bias=.15)
    c.poly([(hx + 5, hy - 2), (hx - 1, hy - 1), (hx - 3, hy + 5), (hx - 7, hy + 4), (hx - 7, hy - 3)], HAIR['gray' if king else 'blond'], spread=6)
    if king:
        crown(c, hx, hy - 4.6)
    else:
        c.poly([(hx - 8, hy - 1.4), (hx - 6, hy - 7), (hx, hy - 9), (hx + 5, hy - 7), (hx + 10, hy - 2), (hx + 3, hy - 3)], t['cloth'], spread=9)
        c.poly([(hx - 4, hy - 7), (hx - 10, hy - 10), (hx - 6, hy - 4.6)], t['trim'], spread=4)
    eyes(c, hx, hy + .4)
    draw = {-1: .6, -.5: 1}.get(reach, 0)
    bx, by = x + 9 + (1 if reach else 0), 20 + bob
    for a, b in (((bx - 2, by - 9), (bx + 1.6, by - 5)), ((bx + 1.6, by - 5), (bx + 2.4, by)), ((bx + 2.4, by), (bx + 1.6, by + 5)), ((bx + 1.6, by + 5), (bx - 2, by + 9))):
        c.line(a, b, WOOD[0], 3.4)
    for a, b in (((bx - 2, by - 9), (bx + 1.6, by - 5)), ((bx + 1.6, by - 5), (bx + 2.4, by)), ((bx + 2.4, by), (bx + 1.6, by + 5)), ((bx + 1.6, by + 5), (bx - 2, by + 9))):
        c.line(a, b, WOOD[3], 1.5)
    pull = (bx - 2 - draw * 7, by)
    c.path([(bx - 2, by - 9), pull, (bx - 2, by + 9)], (240, 240, 250), 1)
    if draw:
        c.line(pull, (bx + 5, by), WOOD[4], 1)
        c.dot(bx + 5, by - 1, STEEL[4], 2, 2)
    c.limb((x + 3.4, 19 + bob), (bx + .6, by), 2, 1.8, LEATHER)
    c.limb((x - 2, 19 + bob), (pull[0], pull[1]) if draw else (x + 4, 23 + bob), 2, 1.8, SKIN)


def heavy(c, t, king, bob, step, reach):
    x = 15 + max(0, reach) * 2
    if king:
        c.poly([(x - 3, 16 + bob), (x - 11 - step, 29), (x + 1, 29)], t['cape'], spread=8)
    feet(c, x, bob, step, t['armor'])
    angle, hand = {-1: (-10, (x - 5, 20 + bob)), -.5: (-6, (x - 1, 20)), 1: (0, (x + 7, 20)), .8: (4, (x + 6, 20.4)), .2: (-20, (x + 2, 20))}.get(reach, (-74, (x - 8, 20 + bob)))
    lance_arm(c, hand, angle, 13)
    c.poly([(x - 7, 16.4 + bob), (x + 7, 16.4 + bob), (x + 7, 26.4 + bob), (x - 7, 26.4 + bob)], t['armor'], spread=9)
    c.ball((x - 7, 18 + bob), 3.8, 3.6, t['armor'], bias=-.1)
    c.ball(hand, 2.2, 2.2, STEEL)
    hx, hy = x + .6, 11 + bob
    if not king:
        c.poly([(hx, hy - 7), (hx - 5, hy - 10), (hx - 11, hy - 6), (hx - 10, hy + 1), (hx - 6, hy - 3)], t['cloth'], spread=7)
    c.ball((hx, hy), 7, 6.8, t['armor'])
    c.dot(hx, hy - 1, INK, 7, 2)
    c.dot(hx + 2, hy - 1, (255, 226, 130))
    c.dot(hx + 5, hy - 1, (255, 226, 130))
    c.line((hx + 3, hy + 2), (hx + 3, hy + 6), t['armor'][0])
    c.path([(hx - 3, hy - 6), (hx + 4, hy - 5)], t['trim'][3], 1.4)
    if king:
        crown(c, hx, hy - 5)
    sx, sy = x + 6 + (reach * -2 if reach > 0 else 0), 21.6 + bob
    c.poly([(sx - 5, sy - 6), (sx, sy - 7.4), (sx + 5, sy - 6), (sx + 4.6, sy + 3), (sx, sy + 8), (sx - 4.6, sy + 3)], t['trim'], spread=9)
    c.poly([(sx - 3, sy - 4.4), (sx, sy - 5.4), (sx + 3, sy - 4.4), (sx + 2.8, sy + 2), (sx, sy + 5), (sx - 2.8, sy + 2)], t['cloth'], spread=7, outline=False)
    c.dot(sx - .5, sy - 4, t['trim'][3], 1, 8)


def knight(c, t, king, bob, step, reach):
    x = 14 + (reach * 2 if reach > 0 else reach)
    if king:
        c.poly([(x - 2, 17 + bob), (x - 9 - step, 29), (x + 1, 29)], t['cape'], spread=8)
    feet(c, x, bob, step, t['armor'])
    c.limb((x - 4, 19 + bob), (x - 5.4 - reach, 23.4 + bob), 2, 1.9, t['armor'], bias=-.3)
    c.poly([(x - 5.4, 16.6 + bob), (x + 5.4, 16.6 + bob), (x + 5.6, 26 + bob), (x - 5.6, 26 + bob)], t['armor'], spread=8)
    c.poly([(x - 1, 17.6 + bob), (x + 3.6, 17.6 + bob), (x + 4, 27.4 + bob), (x - 1, 27.4 + bob)], t['cloth'], spread=8, outline=False)
    hx, hy = x + 1, 11 + bob
    rider_head(c, t, 'knight', king, hx, hy, 1.24)
    angle, hand = {-1: (-10, (x - 4, 20 + bob)), -.5: (-6, (x, 20)), 1: (0, (x + 8, 20)), .8: (4, (x + 7, 20.4)), .2: (-20, (x + 4, 20))}.get(reach, (-66, (x + 6.4, 22 + bob)))
    lance_arm(c, hand, angle, 13)
    c.limb((x + 3.6, 18.6 + bob), hand, 2.3, 2, t['armor'])
    c.ball((x + 3.4, 18.4 + bob), 3, 2.7, t['armor'])


def rider_head(c, t, cls, king, x, y, k=1.0):
    """Class headgear at a chosen scale, shared by riders and the Knight on foot."""
    at = lambda *points: [(x + u * k, y + v * k) for u, v in points]
    if cls == 'healer':
        c.ball((x - k, y), 6.4 * k, 6.2 * k, t['cape'] if king else t['cloth'])
    if cls == 'heavy-infantry':
        if not king:
            c.poly(at((0, -5), (-3, -8.4), (-9, -6), (-8, 1), (-5, -3)), t['cloth'], spread=6)
        c.ball((x, y), 5.6 * k, 5.4 * k, t['armor'])
        c.dot(x, y - 1, INK, 5, 2)
        c.dot(x + 1, y - 1, (255, 226, 130))
        c.dot(x + 4, y - 1, (255, 226, 130))
        if king:
            crown(c, x, y - 3)
        return
    c.ball((x, y), 5 * k, 4.8 * k, SKIN, bias=.15)
    if cls == 'knight':
        c.poly(at((5, -1.4), (0, -1), (-1.6, 4.4), (-5.6, 3), (-5.6, -3), (-1, -6), (4, -4.6)), t['armor'], spread=6)
        if not king:
            c.poly(at((0, -5), (-3, -8.6), (-9, -6), (-8, 0), (-5, -4)), t['cloth'], spread=6)
    else:
        hair = HAIR['white' if king else 'brown' if cls == 'warrior' else 'blond']
        c.poly(at((4.6, -1.4), (0, -1), (-2, 4), (-5.6, 3), (-5.6, -3), (-1, -6.4), (4, -5)), hair, spread=6)
        if cls == 'warrior' and not king:
            c.poly(at((-5.6, -2.6), (5, -3), (5, -1), (-5.6, -.4)), t['cloth'], spread=6)
            c.poly(at((-5, -2), (-9.4, .6), (-5, .8)), t['cloth'], spread=4)
        elif cls == 'archer' and not king:
            c.poly(at((-6.4, -1), (-5, -5.4), (0, -7), (4, -5.4), (8, -1.6), (2.4, -2.4)), t['cloth'], spread=7)
            c.poly(at((-3, -5.4), (-8, -8), (-5, -3.6)), t['trim'], spread=4)
    if king:
        crown(c, x, y - 3)
    c.dot(x + 1, y, INK, 1, 2)
    c.dot(x + 4, y, INK, 1, 2)


def mounted(c, t, cls, king, coat, bob, step, reach):
    """Horse and rider share one scale in every frame; attacks gather, leap, and strike."""
    coat, mane = COATS[coat]
    dx = {-1: -2, -.5: 0, 1: 2, .8: 2, .2: 1}.get(reach, 0)
    rear = {-1: 5, -.5: 9}.get(reach, 0)
    x, y = 13 + dx, 21 + (bob if not rear else 0) - (1 if reach in (1, .8) else 0)
    a = math.radians(-rear * 1.6)
    def at(u, v):
        return (x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a))
    gallop = step if reach >= 0 else 0
    legs = [((-6, 3), -7 - gallop * 3), ((-4, 3), -4 + gallop * 1.4), ((5, 3), 5 - gallop * 1.4 + (2 if rear else 0)), ((7, 3), 8 + gallop * 3 + (2 if rear else 0))]
    for k, (top, foot) in enumerate(legs):
        front = k > 1
        fy = 29.6 - (rear * .75 if front else 0) - (1.6 if abs(gallop) > .5 and k in (0, 3) else 0)
        tp = at(*top)
        c.limb(tp, (x + foot, fy), 1.9, 1.3, coat, bias=-.3 if k in (1, 2) else 0)
        c.dot(x + foot - 1, fy, BOOT[1], 3, 2)
    tb = at(-9, -2)
    c.poly([tb, (tb[0] - 4 - abs(gallop) * 1.6, tb[1] + 1), (tb[0] - 4 - abs(gallop) * 2, tb[1] + 7), (tb[0], tb[1] + 4)], mane, spread=5)
    c.ball(at(-1, 0), 9.6, 4.8, coat, angle=a)
    n = at(12.4, -9)
    c.poly([at(4, -3), (n[0] - 4, n[1] - 1), (n[0] + 1, n[1]), at(10, 1)], coat, spread=7)
    c.poly([(n[0] - 4, n[1] - 1), (n[0] - 2, n[1] - 5), (n[0] + .6, n[1] - 2), (n[0] + 6, n[1] + 3), (n[0] + 5, n[1] + 6), (n[0] - 1, n[1] + 4)], coat, spread=6)
    c.dot(n[0] + 1, n[1], INK, 1, 2)
    c.poly([(n[0] - 4.6, n[1] - 3), (n[0] - 2.4, n[1] - 3), (n[0] - 4, n[1] + 4), at(4, -4), at(2, -5)], mane, spread=6)
    c.poly([at(-10, -4), at(-4, -5), at(-4, 4), at(-10, 5)], t['cloth'], spread=6)
    c.poly([at(4, -4), at(8, -3), at(9.4, 3), at(4, 5)], t['cloth'], spread=6)
    # Rider.
    rx, ry = at(-1, -5)
    body = {'warrior': t['cloth'], 'archer': t['cloth'], 'healer': WHITE}.get(cls, t['armor'])
    if king:
        c.poly([(rx - 2, ry - 6), (rx - 10 - abs(gallop) * 2, ry + 4), (rx - 1, ry + 3)], t['cape'], spread=7)
    lean = {-1: -1.6, -.5: -1, 1: 2, .8: 1.6}.get(reach, 0)
    c.limb((rx + .6, ry), (rx + 2.6, ry + 6), 2, 1.8, LEATHER if cls in ('warrior', 'archer') else body)
    c.poly([(rx - 3.4 + lean, ry - 6), (rx + 3.6 + lean, ry - 6), (rx + 3.2, ry + 1), (rx - 3.4, ry + 1)], body, spread=5)
    if cls == 'warrior':
        c.poly([(rx - 2.6 + lean, ry - 5), (rx + 2.6 + lean, ry - 5), (rx + 2.2, ry - 1), (rx - 2.4, ry - 1)], LEATHER, spread=4, outline=False)
    elif cls == 'healer':
        c.poly([(rx + lean, ry - 5), (rx + 2.4 + lean, ry - 5), (rx + 2.4, ry + 1), (rx, ry + 1)], t['cloth'], spread=4, outline=False)
    rider_head(c, t, cls, king, rx + .6 + lean * 1.4, ry - 9.6)
    shoulder = (rx + 2 + lean, ry - 4.6)
    if cls == 'archer':
        draw = {-1: .6, -.5: 1}.get(reach, 0)
        bx, by = rx + 8 + lean, ry - 3
        limbs = [(bx - 2, by - 7), (bx + 1.4, by - 4), (bx + 2, by), (bx + 1.4, by + 4), (bx - 2, by + 7)]
        c.path(limbs, WOOD[0], 3.2)
        c.path(limbs, WOOD[3], 1.4)
        pull = (bx - 2 - draw * 6, by)
        c.path([limbs[0], pull, limbs[-1]], (240, 240, 250), 1)
        if draw:
            c.line(pull, (bx + 5, by), WOOD[4], 1)
        c.limb(shoulder, (bx + .4, by), 1.9, 1.7, LEATHER)
        return
    if cls == 'healer':
        hand = (rx + 5 + lean, ry - 2 - (3 if reach > 0 else 0))
        c.line((hand[0], hand[1] + 6), (hand[0], hand[1] - 8), WOOD[0], 3)
        c.line((hand[0], hand[1] + 6), (hand[0], hand[1] - 8), WOOD[3], 1.2)
        gem = [(20, 60, 60), (40, 150, 150), (80, 220, 200), (180, 255, 230), (255, 255, 255)]
        c.ball((hand[0], hand[1] - 9), 2.8 + (reach > 0), 2.8 + (reach > 0), gem)
        c.limb(shoulder, hand, 2, 1.8, WHITE)
        return
    if cls == 'warrior':
        angle, hand = {-1: (-140, (rx - 2, ry - 7)), -.5: (-95, (rx + 3, ry - 8)), 1: (28, (rx + 7, ry - 2)), .8: (44, (rx + 7, ry - 1)), .2: (-10, (rx + 6, ry - 2))}.get(reach, (-58, (rx + 4, ry - 1)))
        sword_arm(c, hand, angle)
        c.limb(shoulder, hand, 2, 1.8, SKIN)
        return
    angle, hand = {-1: (-16, (rx - 2, ry - 2)), -.5: (-20, (rx - 1, ry - 3)), 1: (4, (rx + 7, ry - 2)), .8: (6, (rx + 6, ry - 2)), .2: (-20, (rx + 4, ry - 2))}.get(reach, (-52, (rx + 3, ry - 1.4)))
    lance_arm(c, hand, angle, 13 if reach <= 0 else 14)
    c.limb(shoulder, hand, 2, 1.8, t['armor'])
    if cls == 'heavy-infantry':
        sx, sy = rx + 1 + lean, ry - 1
        c.poly([(sx - 3.6, sy - 4), (sx, sy - 5), (sx + 3.6, sy - 4), (sx + 3.2, sy + 2), (sx, sy + 5.4), (sx - 3.2, sy + 2)], t['trim'], spread=6)
        c.poly([(sx - 2, sy - 3), (sx + 2, sy - 3), (sx + 1.8, sy + 1.4), (sx, sy + 3.4), (sx - 1.8, sy + 1.4)], t['cloth'], spread=4, outline=False)


DRAW = {'warrior': warrior, 'healer': healer, 'archer': archer, 'knight': knight, 'heavy-infantry': heavy}


def spent(image, green=False):
    """Mute a frame after the unit has acted. The escort keeps a trace of green."""
    out = image.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                v = r * .3 + g * .5 + b * .2
                k = .35 if green else .12
                px[x, y] = tuple(int(min(255, (v * (1 - k) + n * k) * .8 + 22)) for n in (r, g, b)) + (a,)
    return out


def build(path):
    """One row per class and side on foot, then one per class, side, and coat in the saddle."""
    jobs = [(cls, team, None) for cls in CLASSES for team in TEAM_ORDER]
    jobs += [(cls, team, coat) for cls in CLASSES for coat, teams in COAT_TEAMS.items() for team in teams]
    sheet = Image.new('RGBA', (len(FRAMES) * W, len(jobs) * H))
    rows = {}
    for row, (cls, team, coat) in enumerate(jobs):
        rows[f'{cls}:{team}' + (f':{coat}' if coat else '')] = row
        for k, (state, bob, step, reach) in enumerate(FRAMES):
            c = Cell()
            if coat:
                mounted(c, TEAMS[team], cls, team == 'king', coat, bob, step, reach)
            else:
                DRAW[cls](c, TEAMS[team], team == 'king', bob, step, reach)
            im = c.image()
            if state == 'wait':
                im = spent(im, team == 'vip')
            sheet.paste(im, (k * W, row * H))
    save_indexed(sheet, path)
    states = {}
    for k, f in enumerate(FRAMES):
        states.setdefault(f[0], []).append(k)
    return dict(width=sheet.width, height=sheet.height, w=W, h=H, padX=PAD_X, padY=PAD_Y, rows=rows, states=states)


if __name__ == '__main__':
    import sys
    build(sys.argv[1] + '/units.png')
