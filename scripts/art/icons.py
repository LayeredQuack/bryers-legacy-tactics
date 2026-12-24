"""32 px inventory icons for relics, consumables, card families, and omens."""
from __future__ import annotations

import math
from PIL import Image

import weapons
from pixel import Canvas, ramp, save_indexed
from palettes import COATS, HORSE, INK, LEATHER, MANE, STEEL, TEAMS, WHITE, WOOD
from weapons import BONE, DARK, GOLD, METAL

RED = ramp('#30060e', '#84142a', '#cc2c3c', '#f4645c', '#ffb8a0')
BLUE = ramp('#0c1838', '#1f4a9c', '#3478d8', '#6cb4f8', '#c8ecff')
GREEN = ramp('#0a2816', '#1c6a34', '#34a04c', '#7cd86c', '#d4ffb4')
VIOLET = ramp('#1c0c38', '#50248c', '#8444cc', '#bc84f4', '#ecd0ff')
TEAL = ramp('#08262c', '#146474', '#24a0a8', '#64dcd0', '#ccfff0')
PINK = ramp('#380c28', '#9c2c6c', '#e058a0', '#ff9ccc', '#ffe0f0')
SILVER = METAL['steel']
STONE = METAL['stone']
SUN = ramp('#3c1c04', '#b05c08', '#f49c1c', '#ffd84c', '#fffcc0')
YELLOW = ramp('#3c2c04', '#b08c10', '#f0cc28', '#ffec70', '#ffffd0')


def chain(c, top=4, color=GOLD):
    for k in range(9):
        a = math.pi * (.08 + .84 * k / 8)
        c.dot(16 - math.cos(a) * 10, top + 9 - math.sin(a) * 9, color[3 if k % 2 else 2], 2, 2)


def amulet(gem, frame=GOLD, big=False):
    def draw(c):
        chain(c, 2, frame)
        r = 8 if big else 6.6
        c.ball((16, 20), r, r, frame)
        c.ball((16, 20), r - 3, r - 3, gem, bias=.08)
        if big:
            for a in range(0, 360, 45):
                c.dot(15.5 + math.cos(math.radians(a)) * 9.4, 19.5 + math.sin(math.radians(a)) * 9.4, frame[4], 2, 2)
    return draw


def torque(gem, frame, wide):
    def draw(c):
        for k in range(26):
            a = math.radians(-60 + 300 * k / 25)
            c.ball((16 + math.cos(a) * 10, 15 + math.sin(a) * 10), 2.4 + wide, 2.4 + wide, frame, outline=True)
        for k in range(26):
            a = math.radians(-60 + 300 * k / 25)
            c.dot(15.5 + math.cos(a) * 10, 14.5 + math.sin(a) * 10, frame[3 if k % 3 else 1], 2, 1)
        c.ball((16 + math.cos(math.radians(-62)) * 10, 15 - 9), 3.4, 3.4, gem)
        c.ball((16 - math.cos(math.radians(-62)) * 10, 15 - 9), 3.4, 3.4, gem)
        if wide:
            c.ball((16, 25), 4, 3.6, gem)
    return draw


def boots(main, trim, wing=None, spikes=False, wave=False):
    def draw(c):
        for dx, bias in ((-7, -.25), (3, 0)):
            c.poly([(9 + dx, 5), (18 + dx, 5), (17 + dx, 17), (24 + dx, 20), (25 + dx, 25), (8 + dx, 25)], main, spread=13, bias=bias)
            c.poly([(8 + dx, 4), (19 + dx, 4), (18.6 + dx, 8), (8.6 + dx, 8)], trim, spread=7, bias=bias)
            c.poly([(7.6 + dx, 25), (25.4 + dx, 25), (25 + dx, 27.6), (8 + dx, 27.6)], DARK, spread=9)
            if spikes:
                for x in (9, 14, 19, 23):
                    c.poly([(x + dx, 27), (x + dx + 3, 27), (x + dx + 1.5, 31)], STEEL, spread=3)
        if wing:
            for k in range(3):
                c.poly([(11, 10 + k * 3), (2 - k * .5, 4 + k * 4), (1 + k, 9 + k * 4), (10, 14 + k * 3)], wing, spread=7)
        if wave:
            for y in (18, 21):
                c.path([(4, y), (8, y - 2), (12, y), (16, y - 2)], TEAL[4], 1.4)
    return draw


def armor(main, trim, scales=False):
    def draw(c):
        c.poly([(8, 4), (13, 7), (19, 7), (24, 4), (30, 9), (27, 16), (24, 14), (24, 27), (16, 30), (8, 27), (8, 14), (5, 16), (2, 9)], main, spread=17)
        if scales:
            for y in range(11, 27, 4):
                for x in range(10 + (y // 4 % 2) * 2, 23, 4):
                    c.path([(x - 1, y), (x + 1, y + 2), (x + 3, y)], main[1])
        c.path([(12, 7), (16, 12), (20, 7)], trim[3], 2)
        c.path([(16, 12), (16, 27)], trim[2], 1.4)
        c.path([(9, 25), (16, 28), (23, 25)], trim[3], 1.6)
    return draw


def bracer(main, trim, mark):
    def draw(c):
        c.poly([(5, 8), (22, 3), (28, 20), (24, 26), (12, 29), (7, 22)], main, spread=16)
        c.poly([(4.6, 7), (22, 2), (23, 6), (6, 11.4)], trim, spread=10)
        c.poly([(8, 23), (27.6, 18), (28.4, 22), (10, 27)], trim, spread=10)
        mark(c)
    return draw


def bolt(x, y, colors=YELLOW, s=1.0):
    def draw(c):
        c.poly([(x + 3 * s, y - 8 * s), (x - 5 * s, y + 1 * s), (x - 1 * s, y + 1 * s), (x - 4 * s, y + 9 * s), (x + 5 * s, y - 2 * s), (x + 1 * s, y - 2 * s)], colors, spread=9 * s)
    return draw


def ring(gem, band=GOLD, extra=None):
    def draw(c):
        for k in range(30):
            a = math.radians(k * 12)
            c.ball((16 + math.cos(a) * 8, 20 + math.sin(a) * 8), 2.3, 2.3, band)
        for k in range(30):
            a = math.radians(k * 12)
            c.dot(15.5 + math.cos(a) * 8, 19.5 + math.sin(a) * 8, band[3] if math.sin(a - .7) < 0 else band[2], 1, 1)
        c.poly([(9, 8), (13, 3), (19, 3), (23, 8), (16, 15)], gem, spread=8)
        c.path([(9, 8), (23, 8)], gem[4])
        if extra:
            extra(c)
    return draw


def sigil(colors, star):
    def draw(c):
        c.poly([(4, 5), (16, 2), (28, 5), (27, 18), (16, 30), (5, 18)], GOLD, spread=17)
        c.poly([(7, 7), (16, 5), (25, 7), (24, 17), (16, 26), (8, 17)], colors, spread=14)
        c.path([(10, 10), (22, 20)], SILVER[4], 2)
        c.path([(22, 10), (10, 20)], SILVER[3], 2)
        c.path([(16, 8), (16, 22)], GOLD[3], 1.4)
        if star:
            c.poly([(16, 9), (18, 13), (22, 14), (19, 17), (20, 21), (16, 19), (12, 21), (13, 17), (10, 14), (14, 13)], YELLOW, spread=7)
    return draw


def potion(liquid, size, fancy=False):
    def draw(c):
        glass = ramp('#1c2840', '#6c88a8', '#a8c8dc', '#dcf0f8', '#ffffff')
        r = size
        c.poly([(13, 4), (19, 4), (19, 14), (13, 14)], glass, spread=7)
        c.ball((16, 27 - r), r, r, glass)
        c.ball((16, 27.6 - r), r - 1.6, r - 1.8, liquid, outline=False, clip=c.yy > 27 - r - 2)
        c.dot(16 - r * .5, 27 - r * 1.5, (255, 255, 255), 2, 3)
        c.dot(17, 26 - r, liquid[4], 2, 2)
        c.poly([(12, 2), (20, 2), (20, 6), (12, 6)], WOOD, spread=5)
        if fancy:
            c.poly([(11, 12), (21, 12), (21, 15), (11, 15)], GOLD, spread=6)
            c.dot(8, 25, GOLD[4], 2, 2)
            c.dot(23, 25, GOLD[4], 2, 2)
    return draw


def crown_icon(c, colors=GOLD, gem=RED):
    c.poly([(4, 26), (3, 9), (9.6, 16), (16, 5), (22.4, 16), (29, 9), (28, 26)], colors, spread=15)
    c.poly([(4, 22), (28, 22), (28, 27.6), (4, 27.6)], colors, spread=13)
    for x, col in ((16, gem), (8, BLUE), (24, BLUE)):
        c.ball((x, 24.6), 2, 2, col)
    for x, y in ((3.4, 8), (16, 4), (28.6, 8)):
        c.ball((x, y), 2, 2, gem)


def diadem(c):
    c.path([(3, 18), (8, 11), (16, 8), (24, 11), (29, 18)], SILVER[0], 5)
    c.path([(3, 18), (8, 11), (16, 8), (24, 11), (29, 18)], SILVER[3], 3)
    c.path([(3, 17), (8, 10), (16, 7), (24, 10), (29, 17)], SILVER[4], 1)
    c.poly([(16, 5), (21, 13), (16, 24), (11, 13)], VIOLET, spread=10)
    c.poly([(8, 11), (10, 15), (8, 20), (5, 15)], BLUE, spread=6)
    c.poly([(24, 11), (27, 15), (24, 20), (22, 15)], BLUE, spread=6)


def reliquary(c):
    for a in range(0, 360, 30):
        r = math.radians(a)
        c.poly([(16 + math.cos(r - .16) * 8, 16 + math.sin(r - .16) * 8), (16 + math.cos(r) * 15, 16 + math.sin(r) * 15), (16 + math.cos(r + .16) * 8, 16 + math.sin(r + .16) * 8)], SUN, spread=5)
    c.ball((16, 16), 9, 9, GOLD)
    c.ball((16, 16), 6, 6, WHITE)
    c.poly([(16, 10), (18, 14), (22, 16), (18, 18), (16, 22), (14, 18), (10, 16), (14, 14)], SUN, spread=6)


def gloves(c):
    for dx, dy, b in ((-4, 2, -.2), (4, 0, 0)):
        c.poly([(9 + dx, 16 + dy), (8 + dx, 7 + dy), (10.6 + dx, 6 + dy), (11.4 + dx, 12 + dy), (12 + dx, 4 + dy), (14.6 + dx, 4 + dy), (15 + dx, 12 + dy), (16.4 + dx, 4.6 + dy), (19 + dx, 5 + dy), (18.4 + dx, 13 + dy),
                (21 + dx, 10 + dy), (23 + dx, 12 + dy), (19 + dx, 20 + dy), (10 + dx, 20 + dy)], DARK, spread=12, bias=b)
        c.poly([(8.6 + dx, 19 + dy), (20 + dx, 19 + dy), (21 + dx, 26 + dy), (8 + dx, 26 + dy)], RED, spread=8, bias=b)


def locket(c):
    chain(c, 1)
    c.poly([(16, 11), (23, 15), (23, 23), (16, 29), (9, 23), (9, 15)], GOLD, spread=11)
    c.poly([(16, 14), (20, 17), (20, 22), (16, 26), (12, 22), (12, 17)], VIOLET, spread=8)
    c.path([(14, 17), (17, 19), (15, 22), (18, 23)], (236, 214, 255), 1.4)


def clover(c):
    c.path([(16, 17), (17, 24), (20, 30)], GREEN[0], 4)
    c.path([(16, 17), (17, 24), (20, 30)], GREEN[2], 2)
    for x, y in ((10.6, 9), (21.4, 9), (10.6, 19), (21.4, 19)):
        c.ball((x, y), 6, 5.6, GREEN)
        c.line((x, y), (16, 14), GREEN[1])


def brooch(c):
    for a in range(0, 360, 60):
        r = math.radians(a + 30)
        c.ball((16 + math.cos(r) * 9, 16 + math.sin(r) * 9), 4.6, 4.6, GOLD)
        c.ball((16 + math.cos(r) * 9, 16 + math.sin(r) * 9), 2, 2, TEAL)
    c.poly([(16, 6), (24, 12), (24, 20), (16, 26), (8, 20), (8, 12)], PINK, spread=11)
    c.poly([(16, 10), (20, 13), (16, 16), (12, 13)], PINK, tone=4, outline=False)


def droplet(c):
    chain(c, 1, SILVER)
    c.poly([(16, 9), (23, 19), (22, 25), (16, 29), (10, 25), (9, 19)], BLUE, spread=12)
    c.dot(12, 19, (255, 255, 255), 2, 4)
    c.path([(12, 24), (16, 26), (20, 24)], BLUE[4])


def clock(c):
    c.poly([(7, 3), (25, 3), (25, 7), (7, 7)], GOLD, spread=10)
    c.poly([(7, 26), (25, 26), (25, 30), (7, 30)], GOLD, spread=10)
    glass = ramp('#1c2840', '#7c9cb8', '#b4d4e4', '#e0f4fa', '#ffffff')
    c.poly([(9, 7), (23, 7), (22, 12), (17, 16.5), (22, 21), (23, 26), (9, 26), (10, 21), (15, 16.5), (10, 12)], glass, spread=12)
    c.poly([(11, 10), (21, 10), (17, 15), (15, 15)], VIOLET, outline=False, spread=6)
    c.poly([(10.6, 25.6), (16, 20), (21.4, 25.6)], VIOLET, outline=False, spread=6)
    c.line((16, 15), (16, 21), VIOLET[3])


def hook(c):
    c.path([(3, 29), (13, 19)], WOOD[0], 5)
    c.path([(3, 29), (13, 19)], WOOD[3], 3)
    c.poly([(12, 21), (10, 17), (17, 11), (20, 14)], STEEL, spread=6)
    c.path([(17, 13), (23, 7), (28, 8), (28, 14), (24, 16)], STEEL[0], 5)
    c.path([(17, 13), (23, 7), (28, 8), (28, 14), (24, 16)], STEEL[3], 3)
    c.path([(17, 13), (14, 6), (17, 3), (21, 4)], STEEL[0], 5)
    c.path([(17, 13), (14, 6), (17, 3), (21, 4)], STEEL[2], 3)


def vambrace(c):
    bracer(BLUE, GOLD, lambda k: None)(c)
    c.poly([(12, 11), (21, 9), (22, 17), (18, 22), (13, 18)], SILVER, spread=8)
    c.path([(17, 11), (18, 19)], GOLD[3], 1.4)


def feather(c):
    c.poly([(26, 3), (28, 12), (22, 21), (12, 25), (9, 22), (12, 12), (18, 5)], SUN, spread=14)
    c.poly([(26, 3), (27, 10), (18, 16), (10, 22), (14, 12), (20, 6)], RED, spread=12)
    c.path([(25, 5), (16, 15), (5, 29)], GOLD[4], 1.4)
    for a, b in (((22, 12), (25, 14)), ((18, 16), (21, 19)), ((14, 20), (16, 23))):
        c.line(a, b, RED[0])


def mask(c):
    c.poly([(5, 6), (10, 2), (12, 8), (20, 8), (22, 2), (27, 6), (28, 16), (23, 26), (16, 30), (9, 26), (4, 16)], RED, spread=16)
    c.poly([(7, 13), (14, 15), (13, 19), (8, 18)], [INK] * 3, tone=1, outline=False)
    c.poly([(25, 13), (18, 15), (19, 19), (24, 18)], [INK] * 3, tone=1, outline=False)
    c.dot(10, 16, YELLOW[3], 2, 1)
    c.dot(20, 16, YELLOW[3], 2, 1)
    c.poly([(10, 22), (22, 22), (20, 27), (12, 27)], [INK] * 3, tone=1, outline=False)
    for x in (11, 14, 17, 20):
        c.poly([(x, 22), (x + 2.4, 22), (x + 1.2, 25)], BONE, tone=4, outline=False)


def fang(c):
    chain(c, 1, LEATHER)
    for dx in (-6, 6):
        c.poly([(12 + dx, 11), (20 + dx, 11), (18.6 + dx, 20), (15 + dx * .7, 29), (12.4 + dx, 20)], BONE, spread=11)
        c.poly([(11.6 + dx, 10), (20.4 + dx, 10), (20 + dx, 14), (12 + dx, 14)], RED, spread=6)


def dice(c):
    c.poly([(4, 13), (15, 9), (25, 14), (14, 19)], WHITE, tone=4)
    c.poly([(4, 13), (14, 19), (14, 30), (5, 24)], WHITE, tone=2)
    c.poly([(14, 19), (25, 14), (24, 25), (14, 30)], WHITE, tone=3)
    for x, y in ((14, 13), (7, 18), (11, 24), (17, 21), (21, 23), (19, 18), (18, 25)):
        c.dot(x, y, RED[2], 2, 2)
    bolt(25, 7, YELLOW, .7)(c)


def yoke(c):
    armor(STONE, GOLD)(c)
    for x in (4, 28):
        c.ball((x, 9), 4.4, 4.4, STEEL)
    c.path([(6, 6), (16, 14), (26, 6)], STEEL[0], 4)
    c.path([(6, 6), (16, 14), (26, 6)], STEEL[2], 2)


def spurs(c):
    boots(RED, GOLD)(c)
    for a in range(0, 360, 60):
        r = math.radians(a)
        c.poly([(24 + math.cos(r - .5) * 2, 8 + math.sin(r - .5) * 2), (24 + math.cos(r) * 7, 8 + math.sin(r) * 7), (24 + math.cos(r + .5) * 2, 8 + math.sin(r + .5) * 2)], SILVER, spread=4)
    c.ball((24, 8), 2.2, 2.2, GOLD)


def haste(c):
    clock(c)
    for k in range(3):
        c.poly([(8, 12 + k * 4), (0, 8 + k * 5), (1, 12 + k * 5), (8, 16 + k * 3)], WHITE, spread=5)
        c.poly([(24, 12 + k * 4), (32, 8 + k * 5), (31, 12 + k * 5), (24, 16 + k * 3)], WHITE, spread=5)


def monocle(lens, tail):
    def draw(c):
        c.path([(20, 20), (25, 26), (23, 31)], tail[0], 3)
        c.path([(20, 20), (25, 26), (23, 31)], tail[3], 1.4)
        c.ball((14, 13), 11, 11, GOLD)
        c.ball((14, 13), 8, 8, lens, bias=.1)
        c.path([(14, 6), (14, 20)], lens[4])
        c.path([(7, 13), (21, 13)], lens[4])
        c.dot(9, 8, (255, 255, 255), 3, 2)
    return draw


def hood(c):
    c.poly([(16, 2), (25, 8), (28, 20), (30, 30), (2, 30), (4, 20), (7, 8)], DARK, spread=17)
    c.poly([(16, 9), (22, 14), (21, 24), (16, 27), (11, 24), (10, 14)], [INK] * 3, tone=1, outline=False)
    c.dot(12, 17, RED[3], 3, 2)
    c.dot(18, 17, RED[3], 3, 2)
    c.path([(4, 28), (16, 30), (28, 28)], RED[2], 2)


def banner(c):
    c.path([(6, 2), (6, 31)], WOOD[0], 4)
    c.path([(6, 2), (6, 31)], WOOD[3], 2)
    c.ball((6, 3), 2.6, 2.6, GOLD)
    c.poly([(8, 5), (29, 7), (24, 13), (29, 20), (8, 22)], BLUE, spread=14)
    c.poly([(16, 9), (18, 12), (21, 13), (18.6, 15), (19, 18), (16, 16.4), (13, 18), (13.4, 15), (11, 13), (14, 12)], YELLOW, spread=5)


def purse(c):
    c.poly([(11, 9), (21, 9), (28, 20), (26, 28), (16, 30), (6, 28), (4, 20)], LEATHER, spread=15)
    c.poly([(9, 3), (14, 6), (18, 3), (23, 5), (21, 9), (11, 9)], LEATHER, spread=7)
    c.path([(10, 9), (22, 9)], RED[3], 2)
    c.ball((16, 20), 5.6, 5.6, GOLD)
    c.path([(16, 17), (16, 23)], GOLD[1], 1.6)


def duck(c):
    # The company's most reliable munition.
    c.ball((14, 21), 11, 8, YELLOW)
    c.poly([(3, 18), (0, 12), (8, 15)], YELLOW, spread=5)
    c.ball((21, 11), 6.6, 6.4, YELLOW)
    c.poly([(26, 10), (32, 12), (26, 15)], SUN, spread=5, bias=-.2)
    c.dot(22, 9, INK, 2, 2)
    c.dot(22, 9, (255, 255, 255))
    c.poly([(8, 18), (17, 18), (14, 25), (7, 23)], YELLOW, spread=7, bias=-.35)
    c.path([(19, 5), (17, 2), (13, 2)], DARK[2], 1.6)
    c.ball((12, 2.6), 2.4, 2.2, SUN)
    c.dot(11, 1, (255, 255, 255), 2, 2)


def manual(c):
    c.poly([(4, 6), (24, 3), (29, 25), (9, 29)], RED, spread=16)
    c.poly([(9, 28.6), (29, 24.6), (28.6, 27.4), (9.6, 31)], WHITE, spread=9)
    c.poly([(11, 10), (21, 8.4), (23.4, 19), (13.4, 21)], GOLD, spread=8)
    c.path([(14, 14.6), (17, 11.6), (20.6, 13.6)], RED[1], 2)
    c.path([(15, 18.6), (18, 15.6), (21.6, 17.6)], RED[1], 2)


def wrath_brew(c):
    potion(SUN, 8, True)(c)
    bolt(16, 20, RED, .7)(c)


def horse_head(name):
    return lambda c: fam_cavalry(c, *COATS[name])


def fam_cavalry(c, coat=HORSE, mane=MANE):
    c.poly([(17, 9), (19, 2), (21, 9)], coat, spread=6, bias=-.3)
    c.poly([(4, 31), (5, 21), (9, 12), (15, 7), (20, 8), (24, 13), (29, 19), (29, 23), (25, 25), (20, 22), (17, 22), (18, 31)], coat, spread=18)
    c.poly([(13, 9), (14, 1.6), (18, 8)], coat, spread=6)
    c.poly([(15, 6), (10, 7), (9, 10), (5, 11), (5.6, 14.6), (2, 17), (3, 20.6), (.6, 24), (1.6, 31), (6, 31), (7.6, 22), (11, 15), (15, 10), (18, 11.6), (18, 8)], mane, spread=14)
    c.dot(18, 13, INK, 2, 2)
    c.dot(18, 13, (255, 255, 255))
    c.dot(27, 20, coat[0], 1, 2)
    c.path([(15, 12), (17, 17), (24, 16)], GOLD[3], 1.2)
    c.path([(17, 17), (15, 21)], GOLD[2], 1.2)


def fam_precision(c):
    for r, col in ((13, RED), (9.4, WHITE), (6, RED), (2.6, YELLOW)):
        c.ball((15, 17), r, r, col)
    c.path([(16, 16), (30, 2)], WOOD[0], 4)
    c.path([(16, 16), (30, 2)], WOOD[4], 2)
    c.poly([(26, 2), (30, 0), (31, 6), (27, 7)], BLUE, spread=4)


def fam_vanguard(c):
    for flip in (1, -1):
        t = weapons.Tool(c, (16 - 9 * flip, 27), -45 if flip == 1 else -135, .62, .95)
        weapons.sword(t, 'steel')


def fam_bulwark(c):
    c.poly([(4, 4), (16, 1), (28, 4), (27, 18), (16, 31), (5, 18)], GOLD, spread=18)
    c.poly([(7, 6.4), (16, 4), (25, 6.4), (24, 17), (16, 27), (8, 17)], BLUE, spread=15)
    c.path([(16, 5), (16, 26)], GOLD[3], 3)
    c.path([(8, 12), (24, 12)], GOLD[3], 3)
    c.ball((16, 12), 3.6, 3.6, SILVER)


def fam_grace(c):
    for s in (-1, 1):
        for k in range(3):
            c.poly([(16 + 3 * s, 17 + k * 3), (16 + (14 - k * 2) * s, 6 + k * 6), (16 + (15 - k * 2) * s, 12 + k * 5), (16 + 4 * s, 22 + k * 2)], WHITE, spread=9)
    c.poly([(16, 12), (19, 8), (24, 9), (25, 15), (16, 27), (7, 15), (8, 9), (13, 8)], PINK, spread=12)
    c.dot(11, 11, (255, 255, 255), 2, 3)
    c.path([(10, 4), (16, 2.6), (22, 4), (16, 5.6), (10, 4)], YELLOW[3], 1.4)


def fam_blood(c):
    c.poly([(16, 1), (25, 15), (27, 22), (22, 29), (16, 31), (10, 29), (5, 22), (7, 15)], RED, spread=16)
    c.dot(10, 18, RED[4], 2, 5)
    c.poly([(13, 19), (19, 19), (20, 23), (18, 25), (18, 28), (14, 28), (14, 25), (12, 23)], BONE, spread=6)
    c.dot(13.4, 21, INK, 2, 2)
    c.dot(17, 21, INK, 2, 2)


def fam_fortune(c):
    for k, (x, y) in enumerate(((12, 26), (12, 22), (12, 18), (22, 26), (22, 23))):
        c.ball((x, y), 8, 4, GOLD)
    c.ball((19, 10), 8.6, 8.6, GOLD)
    c.ball((19, 10), 6, 6, SUN)
    c.poly([(19, 5), (20.6, 8.4), (24, 9), (21.6, 11.4), (22, 15), (19, 13.4), (16, 15), (16.4, 11.4), (14, 9), (17.4, 8.4)], YELLOW, tone=4)


def omen_clear(c):
    c.ball((20, 12), 7.4, 7.4, SUN)
    for a in range(0, 360, 45):
        r = math.radians(a)
        c.line((20 + math.cos(r) * 9.4, 12 + math.sin(r) * 9.4), (20 + math.cos(r) * 12, 12 + math.sin(r) * 12), SUN[3], 1.6)
    for x, y, r in ((8, 24, 5.4), (15, 21, 6.4), (23, 24, 5.4)):
        c.ball((x, y), r, r * .85, WHITE)


def omen_moon(c):
    c.ball((16, 16), 13, 13, RED)
    for x, y, r in ((11, 12, 3), (20, 20, 4), (21, 9, 2)):
        c.ball((x, y), r, r, RED, bias=-.5, outline=False)
    c.path([(4, 26), (12, 23), (20, 27), (29, 24)], DARK[1], 3)


def omen_iron(c):
    for x, b in ((7, -.2), (25, -.2), (16, 0)):
        c.ball((x, 13 + (0 if x == 16 else 2)), 6.4, 7, STEEL, bias=b)
        c.dot(x - 3, 13 + (0 if x == 16 else 2), INK, 7, 2)
        c.poly([(x - 1.4, 7), (x, -1 + (0 if x == 16 else 2)), (x + 2, 7)], RED, spread=5)
        c.poly([(x - 7, 21), (x + 7, 21), (x + 8, 31), (x - 8, 31)], STEEL, spread=9, bias=b)


def omen_fog(c):
    for y, col in ((7, VIOLET), (14, DARK), (21, VIOLET), (27, DARK)):
        c.path([(2, y), (9, y - 2), (16, y), (23, y - 2), (30, y)], col[0], 5)
        c.path([(2, y), (9, y - 2), (16, y), (23, y - 2), (30, y)], col[3], 3)
    c.ball((11, 14), 2.4, 2.4, YELLOW)
    c.ball((21, 14), 2.4, 2.4, YELLOW)


def omen_march(c):
    boots(LEATHER, BOOT_TRIM)(c)
    for x, y in ((3, 30), (28, 30), (30, 26)):
        c.ball((x, y - 1), 2.4, 1.8, STONE)


BOOT_TRIM = ramp('#201410', '#6c5038', '#a08058', '#d0b088', '#f0dcb8')


def omen_duel(c):
    fam_vanguard(c)
    bolt(16, 9, YELLOW, .9)(c)


def omen_famine(c):
    c.poly([(3, 14), (29, 14), (26, 24), (20, 28), (12, 28), (6, 24)], WOOD, spread=15)
    c.ball((16, 14), 13, 4, WOOD, bias=-.4)
    c.path([(16, 14), (22, 3)], BONE[0], 4)
    c.path([(16, 14), (22, 3)], BONE[3], 2)
    c.ball((22, 3), 2, 2, BONE)
    c.ball((24.4, 4.4), 2, 2, BONE)


def omen_horn(c):
    c.poly([(3, 6), (8, 3), (13, 13), (22, 18), (31, 14), (28, 25), (18, 26), (8, 18)], BONE, spread=16)
    c.poly([(2, 5), (9, 2), (11, 6), (4, 9)], GOLD, spread=6)
    c.poly([(27, 14), (32, 12), (30, 27), (26, 25)], GOLD, spread=8)


def omen_glass(c):
    c.poly([(16, 1), (26, 10), (22, 28), (16, 31), (9, 27), (6, 11)], TEAL, spread=17)
    c.path([(16, 2), (15, 12), (6, 11)], TEAL[4])
    c.path([(15, 12), (22, 27)], TEAL[4])
    c.path([(15, 12), (26, 10)], TEAL[4])
    c.path([(19, 8), (13, 17), (18, 20), (13, 28)], INK, 1.4)


def omen_crown(c):
    crown_icon(c)
    c.poly([(16, 13), (22, 15), (21, 22), (16, 26), (11, 22), (10, 15)], STEEL, spread=8)


def skull(c):
    c.ball((16, 13), 12, 11, BONE)
    c.poly([(9, 20), (23, 20), (22, 29), (10, 29)], BONE, spread=9)
    c.ball((11, 14), 3.6, 3.6, [INK] * 5, outline=False)
    c.ball((21, 14), 3.6, 3.6, [INK] * 5, outline=False)
    c.dot(10, 14, RED[3], 2, 2)
    c.dot(20, 14, RED[3], 2, 2)
    c.poly([(16, 17), (18, 21), (14, 21)], [INK] * 3, tone=1, outline=False)
    for x in (12, 15, 18):
        c.line((x + .5, 25), (x + .5, 29), BONE[0])


ICONS = {
    'bracelet-of-chain-lightning': bracer(VIOLET, GOLD, bolt(16, 16, YELLOW, 1.0)),
    'grapnel-bracer': hook, 'kings-crown': crown_icon, 'bulwark-vambraces': vambrace,
    'ring-of-bloodlust': ring(RED, ramp('#1c0a10', '#5c2430', '#8c3c44', '#c4686c', '#f0a8a0')),
    'clock-of-illusion': clock, 'mirrorstep-ring': ring(VIOLET, SILVER),
    'scouts-amulet': amulet(BLUE), 'horizon-amulet': amulet(TEAL, GOLD, True),
    'granite-armor': armor(STONE, SILVER), 'wyrmplate-armor': armor(GREEN, GOLD, True),
    'soldiers-torque': torque(RED, METAL['bronze'], 0), 'warlords-torque': torque(RED, GOLD, .8),
    'trailblazer-boots': boots(LEATHER, GREEN), 'galewalker-boots': boots(BLUE, SILVER, WHITE),
    'armsmasters-sigil': sigil(RED, False), 'grandmasters-sigil': sigil(VIOLET, True),
    'clover-pendant': clover, 'fortuneweavers-brooch': brooch, 'fateweavers-diadem': diadem, 'sunlit-reliquary': reliquary,
    'cutpurses-gloves': gloves, 'waystone-locket': locket,
    'thunderlash-bracer': bracer(BLUE, SILVER, bolt(16, 16)), 'titan-bracer': bracer(STONE, GOLD, bolt(16, 16, SUN)),
    'cliffstride-boots': boots(STONE, LEATHER, None, True), 'summit-striders': boots(STEEL, GOLD, None, True),
    'riverglass-pendant': droplet, 'tidewalker-greaves': boots(TEAL, GOLD, None, False, True),
    'healing-potion': potion(RED, 7.4), 'greater-healing-potion': potion(PINK, 9, False), 'elixir-of-vigor': potion(YELLOW, 9.6, True),
    # New relics and consumables.
    'berserker-mask': mask, 'leech-fang': fang, 'gamblers-die': dice, 'titans-yoke': yoke, 'phoenix-feather': feather,
    'duelists-spurs': spurs, 'hourglass-of-haste': haste, 'snipers-monocle': monocle(RED, LEATHER), 'executioners-hood': hood,
    'banner-of-valor': banner, 'merchants-purse': purse, 'scholars-lens': monocle(BLUE, GOLD),
    'duck-bomb': duck, 'veterans-manual': manual, 'wrath-brew': wrath_brew,
    'courser': horse_head('bay'), 'palfrey': horse_head('cream'), 'destrier': horse_head('slate'), 'river-cob': horse_head('dapple'), 'nightmare': horse_head('nightmare'),
    # Interface emblems.
    'family-cavalry': fam_cavalry, 'family-precision': fam_precision, 'family-vanguard': fam_vanguard, 'family-bulwark': fam_bulwark,
    'family-grace': fam_grace, 'family-blood': fam_blood, 'family-fortune': fam_fortune,
    'omen-clear-skies': omen_clear, 'omen-blood-moon': omen_moon, 'omen-iron-tide': omen_iron, 'omen-long-shadows': omen_fog,
    'omen-forced-march': omen_march, 'omen-duel-at-dawn': omen_duel, 'omen-famine': omen_famine, 'omen-early-horns': omen_horn,
    'omen-glass-field': omen_glass, 'omen-royal-guard': omen_crown, 'skull': skull,
}


# Nine-pixel weapon marks for the battlefield, small enough to sit beside an HP bar.
GLYPHS = {
    'sword': ['.......oo', '......oWo', '.....oWMo', '....oWMo.', 'oo.oWMo..', 'oGoWMo...', '.oGMo....', 'oBoGo....', 'oo.oo....'],
    'axe': ['..oooo...', '.oWMMo.oo', 'oWMMMooBo', 'oMMMMoBo.', 'oMMMoBo..', '.ooooBo..', '...oBo...', '..oBo....', '..oo.....'],
    'lance': ['.....oooo', '.....oWMo', '....ooMMo', '...oBoooo', '..oBo....', '.oBo.....', 'oBo......', 'oo.......', '.........'],
    'bow': ['.ooooo...', 'oBBBBBo..', '.oooobBo.', '.s...oBBo', '..s...oBo', '...s..oBo', '....s.oBo', '.....soBo', '......ooo'],
    'staff': ['....oooo.', '...oCWCCo', '...oCCCCo', '...oCCCCo', '...oooo..', '..oBo....', '.oBo.....', 'oBo......', 'oo.......'],
}
GLYPH_COLORS = {'o': '#1a1626', 'W': '#ffffff', 'M': '#a8bcd8', 'G': '#f0b840', 'B': '#b87838', 'b': '#b87838', 's': '#f4f0e0', 'C': '#58d8c0'}


def glyph(rows):
    c = Canvas(32, 32)
    for y, row in enumerate(rows):
        for x, key in enumerate(row):
            if key in GLYPH_COLORS:
                c.dot(x, y, ramp(GLYPH_COLORS[key])[0])
    return c.image()


def build(path):
    art = [(name, weapons.icon(kind, tier, special)) for name, kind, tier, special in weapons.catalog()]
    for name, draw in ICONS.items():
        c = Canvas(32, 32)
        draw(c)
        art.append((name, c.image()))
    art += [(f'glyph-{name}', glyph(rows)) for name, rows in GLYPHS.items()]
    cols = 12
    sheet = Image.new('RGBA', (cols * 32, math.ceil(len(art) / cols) * 32))
    frames = {}
    for k, (name, image) in enumerate(art):
        sheet.paste(image, (k % cols * 32, k // cols * 32))
        frames[name] = [k % cols * 32, k // cols * 32]
    save_indexed(sheet, path)
    return dict(width=sheet.width, height=sheet.height, frames=frames)


if __name__ == '__main__':
    import sys
    out = sys.argv[1]
    print(build(out + '/icons.png')['height'], len(weapons.build(out + '/weapons.png')['frames']))
