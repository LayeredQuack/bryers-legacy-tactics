"""96 px bust portraits: five classes in three team colors with four faces each, plus eight Instructor Kings.

Kings also get blink and talk frames for dialogue. Faces are original fantasy characters.
"""
from __future__ import annotations

from multiprocessing import Pool
from PIL import Image

from pixel import Canvas, mix, ramp, save_indexed
from palettes import HAIR, INK, LEATHER, STEEL, TEAMS, WHITE
from weapons import GOLD

P = 96
CLASSES = ('warrior', 'archer', 'knight', 'healer', 'heavy-infantry')
TEAM_ORDER = ('blue', 'red', 'vip')
SKINS = {'fair': ramp('#4a2420', '#c8846c', '#eeb494', '#fcd4b4', '#ffeeda'), 'tan': ramp('#3c1c14', '#a0643c', '#cc8e58', '#e8b480', '#fcd8ac'),
         'brown': ramp('#28120c', '#6a3c24', '#925a38', '#b87c50', '#dca478'), 'deep': ramp('#1a0c0a', '#48281c', '#6a402c', '#8c5c40', '#b4845c')}
FACES = [dict(skin='fair', hair='brown', style='short', eye='#3868b0'), dict(skin='brown', hair='black', style='long', eye='#5c3818'),
         dict(skin='tan', hair='blond', style='tail', eye='#3c8858'), dict(skin='deep', hair='red', style='swept', eye='#7c4c18')]
KINGS = [dict(skin='fair', hair='gray', style='swept', eye='#3868b0', beard='full', brow=1.4, cls='heavy-infantry'),
         dict(skin='brown', hair='black', style='short', eye='#5c3818', beard='goatee', brow=1, cls='knight', scar=True),
         dict(skin='fair', hair='white', style='long', eye='#507890', beard=None, brow=1.2, cls='healer', lines=True),
         dict(skin='tan', hair='red', style='swept', eye='#3c8858', beard='full', brow=1.3, cls='warrior'),
         dict(skin='deep', hair='gray', style='long', eye='#a07020', beard=None, brow=.8, cls='archer', lines=True, patch=True),
         dict(skin='tan', hair='red', style='tail', eye='#3c8858', beard=None, brow=.8, cls='knight'),
         dict(skin='brown', hair='black', style='swept', eye='#5c3818', beard=None, brow=.8, cls='archer', scar=True),
         dict(skin='fair', hair='teal', style='long', eye='#8848b0', beard='goatee', brow=1.2, cls='healer')]


def body(c, cls, t, king):
    if king:
        c.poly([(2, 98), (8, 74), (30, 64), (70, 64), (90, 74), (96, 98)], t['cape'], spread=36)
        for x in range(12, 88, 7):
            y = 74 - (18 - abs(x - 49) * .42) * .5
            c.ball((x, y + 3), 5, 4.6, WHITE)
            c.dot(x, y + 3, INK, 2, 3)
    if cls == 'healer':
        c.poly([(8, 98), (16, 76), (36, 68), (62, 68), (82, 76), (90, 98)], WHITE, spread=34)
        c.poly([(38, 68), (60, 68), (58, 98), (42, 98)], t['cloth'], spread=24)
        for a, b in (((36, 68), (42, 98)), ((62, 68), (58, 98))):
            c.path([a, b], GOLD[0], 4.6)
            c.path([a, b], GOLD[3], 2.4)
        c.ball((50, 85), 4.6, 4.6, GOLD)
        c.ball((50, 85), 2.4, 2.4, ramp('#0c4c4c', '#1c9c94', '#50e0cc', '#b0fff0', '#ffffff'))
    elif cls in ('knight', 'heavy-infantry'):
        wide = 3 if cls == 'heavy-infantry' else 0
        c.poly([(20, 98), (24, 74), (74, 74), (78, 98)], t['armor'], spread=30)
        c.path([(49, 76), (49, 98)], t['armor'][1], 1.6)
        c.path([(28, 88), (49, 94), (70, 88)], t['trim'][2], 1.8)
        for s, b in ((-1, .06), (1, -.22)):
            c.ball((49 + s * (30 + wide), 85), 14 + wide, 13 + wide, t['armor'], bias=b)
            c.ball((49 + s * (28 + wide), 79), 12 + wide, 8 + wide, t['armor'], bias=b)
            c.dot(48 + s * (30 + wide), 80, t['trim'][3], 3, 3)
        c.poly([(33, 76), (36, 66), (62, 66), (66, 76), (50, 82)], t['armor'], spread=17, bias=-.1)
        c.path([(33, 76), (50, 82), (66, 76)], t['trim'][3], 1.6)
    elif cls == 'archer':
        c.poly([(10, 98), (18, 77), (36, 69), (62, 69), (80, 77), (88, 98)], t['cloth'], spread=34)
        c.poly([(40, 68), (58, 68), (50, 88)], WHITE, spread=12)
        c.path([(22, 75), (70, 98)], LEATHER[0], 8)
        c.path([(22, 75), (70, 98)], LEATHER[2], 5.6)
        c.ball((46, 86.5), 3.4, 3.4, GOLD)
        c.poly([(14, 98), (14, 82), (26, 74), (34, 80), (30, 98)], LEATHER, spread=16)
        for dx in (0, 6):
            c.path([(8 + dx, 62), (16 + dx, 84)], ramp('#2a180c', '#6b4220', '#9a6632', '#c89050', '#e8bc80')[2], 2)
            c.poly([(4 + dx, 56), (9 + dx, 55), (12 + dx, 66), (7 + dx, 67)], WHITE if dx else t['trim'], spread=8)
    else:
        c.poly([(8, 98), (15, 77), (36, 69), (62, 69), (83, 77), (90, 98)], t['cloth'], spread=34)
        c.poly([(28, 98), (30, 74), (44, 78), (56, 78), (68, 74), (70, 98)], LEATHER, spread=26)
        for x in (36, 50, 62):
            c.dot(x, 90, GOLD[3], 2, 2)
        c.ball((18, 83), 13, 11, t['armor'])
        c.ball((18, 79), 9, 5, t['armor'], bias=.2, outline=False)
        c.poly([(34, 76), (38, 66), (62, 66), (66, 76), (50, 83)], t['cape'], spread=16)


def back_hair(c, look, hair):
    if look['style'] == 'long':
        c.poly([(28, 34), (72, 34), (76, 64), (70, 82), (58, 76), (38, 78), (26, 84), (22, 62)], hair, spread=34, bias=-.35)
    elif look['style'] == 'tail':
        c.poly([(33, 30), (20, 34), (12, 48), (14, 66), (20, 74), (22, 58), (32, 48)], hair, spread=24, bias=-.1)
        c.ball((31, 35), 3.6, 3.6, GOLD)


def face(c, look, frame):
    skin = SKINS[look['skin']]
    c.limb((48, 58), (48, 74), 8.4, 10, skin, bias=-.45)
    c.ball((31.6, 47), 4.4, 6, skin, bias=-.1)
    c.poly([(31, 34), (36, 24), (50, 20), (62, 23), (68, 33), (69, 46), (67, 55), (60, 64), (54, 67), (47, 65), (37, 58), (32, 48)], skin, spread=30, bias=.32)
    # Cheek and jaw shading keeps the head round.
    c.poly([(32, 46), (36, 48), (41, 58), (48, 65), (43, 63), (36, 57)], skin, tone=2, outline=False)
    c.dot(39, 53, mix(skin[2], (232, 96, 88), .3), 4, 2)
    c.dot(62, 53, mix(skin[2], (232, 96, 88), .3), 4, 2)
    eye = ramp(look['eye'])[0]
    blink = frame == 'blink'
    for x, w in ((41, 8), (57, 7)):
        if blink:
            c.path([(x, 47), (x + w / 2, 48), (x + w, 47)], skin[0], 1.6)
        else:
            c.dot(x, 44, (250, 250, 252), w, 5)
            c.dot(x, 48, skin[1], 1, 1)
            c.dot(x + w - 1, 48, skin[1], 1, 1)
            ix = x + (3 if w == 8 else 2)
            c.dot(ix, 44, eye, 4, 5)
            c.dot(ix + 1, 45, INK, 2, 3)
            c.dot(ix + 1, 44, (255, 255, 255), 1, 2)
            c.path([(x - 1, 44), (x + 1, 43), (x + w - 1, 43), (x + w, 44.4)], INK, 1.5)
            c.dot(x + 1, 49, skin[1], w - 2, 1)
    hair = HAIR[look['hair']]
    b = look.get('brow', .6)
    c.path([(40, 39.6 - b * .6), (45, 38), (49.4, 39.4 + b)], hair[1], 2)
    c.path([(56.6, 39.4 + b), (60, 38), (65, 39.4 - b * .6)], hair[1], 2)
    c.path([(54, 44), (56, 51), (55, 53), (52, 53)], skin[1], 1)
    c.dot(53, 47, skin[4], 1, 4)
    if look.get('lines'):
        c.path([(40, 52), (44, 53)], skin[1], 1)
        c.path([(47, 54), (45, 59)], skin[1], 1)
        c.path([(46, 32), (57, 32)], skin[1], 1)
    if look.get('scar'):
        c.path([(60, 38), (64, 53)], mix(skin[1], (200, 60, 60), .4), 1.4)
    if frame == 'talk':
        c.poly([(48, 57), (58, 57), (56, 62), (50, 62)], [skin[0], (110, 28, 36), (110, 28, 36), (110, 28, 36), (110, 28, 36)], spread=6)
        c.dot(50, 57, (255, 255, 255), 6, 1)
    else:
        c.path([(48, 58.4), (52, 59.2), (57, 58)], skin[0], 1.3)
        c.dot(51, 61, skin[1], 4, 1)
    beard = look.get('beard')
    if beard == 'full':
        open_mouth = frame == 'talk'
        c.poly([(33, 48), (36, 52), (42, 55), (47, 55.6), (58, 55.6), (63, 54), (67, 48), (68, 58), (64, 70), (54, 79), (44, 74), (36, 64)], hair, spread=22, clip=~((c.yy > 57) & (c.yy < (63 if open_mouth else 60)) & (c.xx > 48) & (c.xx < 58)))
        for x in (42, 49, 56, 62):
            c.path([(x, 63), (x + 1, 71 - abs(x - 52) * .3)], hair[1], 1)
        c.path([(45, 55), (52, 54), (60, 55)], hair[3], 2)
    elif beard == 'goatee':
        c.poly([(47, 62), (59, 62), (57, 70), (53, 75), (48, 69)], hair, spread=9)
        c.path([(46, 56.4), (52, 54.8), (59, 56.4)], hair[2], 1.8)
    if look.get('patch'):
        c.path([(34, 32), (68, 50)], INK, 2)
        c.poly([(55, 41), (66, 41), (65, 50), (60, 52), (56, 49)], LEATHER, spread=9, bias=-.4)


def front_hair(c, look, hair, covered):
    style = 'short' if covered and look['style'] == 'swept' else look['style']
    top = 14 if not covered else 22
    if style == 'short':
        c.poly([(29, 46), (28, 32), (34, 19), (47, top - 1), (62, 16), (71, 27), (70, 40), (66, 32), (60, 29), (56, 34), (51, 29), (45, 35), (40, 30), (35, 38), (33, 46)], hair, spread=26)
    elif style == 'long':
        c.poly([(24, 62), (26, 34), (34, 19), (48, top - 1), (63, 17), (72, 29), (75, 60), (70, 62), (67, 40), (60, 28), (52, 26), (44, 32), (36, 44), (32, 62)], hair, spread=28)
    elif style == 'tail':
        c.poly([(30, 44), (28, 31), (36, 18), (50, top - 1), (64, 17), (71, 29), (69, 42), (65, 32), (57, 26), (47, 27), (38, 32), (34, 44)], hair, spread=26)
        c.poly([(56, 24), (66, 27), (69, 46), (65, 52), (64, 38)], hair, spread=14)
    else:
        c.poly([(28, 48), (24, 34), (30, 20), (42, top - 3), (56, 10), (70, 15), (76, 25), (71, 40), (67, 31), (58, 28), (66, 24), (52, 26), (42, 33), (36, 40), (33, 49)], hair, spread=28)
    for a, b in (((40, 20), (35, 31)), ((49, 17), (46, 27)), ((60, 19), (63, 28))):
        c.path([a, b], hair[1], 1)
    c.path([(38, 21), (45, 17.6), (52, 17)], hair[4], 1.4)


def headgear(c, cls, t, king):
    if king:
        c.poly([(29, 27), (25, 5), (37, 15), (49, 1), (61, 15), (74, 5), (70, 27), (50, 23)], GOLD, spread=26)
        c.poly([(29, 21), (50, 17), (70, 21), (70, 28), (50, 24), (29, 28)], GOLD, spread=22)
        for x, y, col in ((50, 20.6, ramp('#30060e', '#84142a', '#cc2c3c', '#f4645c', '#ffb8a0')), (36, 23, t['cloth']), (64, 23, t['cloth'])):
            c.ball((x, y), 3, 3, col)
        for x, y in ((25, 5), (49, 2), (74, 5)):
            c.ball((x, y + 1), 2.6, 2.6, GOLD)
    elif cls == 'healer':
        c.poly([(22, 74), (20, 38), (30, 16), (49, 8), (68, 15), (79, 37), (78, 72), (71, 62), (71, 38), (62, 22), (49, 18), (36, 23), (28, 40), (29, 64)], t['cloth'], spread=36)
        c.path([(29, 62), (28, 40), (36, 23), (49, 18), (62, 22), (71, 38), (71, 60)], GOLD[2], 1.8)
    elif cls == 'archer':
        c.poly([(18, 34), (28, 20), (44, 8), (60, 10), (72, 22), (90, 30), (70, 31), (50, 25), (32, 30)], t['cloth'], spread=34)
        c.path([(30, 27), (50, 21.6), (72, 27)], LEATHER[2], 2.6)
        c.poly([(32, 21), (18, 10), (12, 0), (24, 5), (36, 16)], t['trim'], spread=15)
    elif cls == 'warrior':
        c.poly([(27, 32), (50, 23), (73, 31), (72, 24), (50, 16.6), (29, 24)], t['cloth'], spread=24)
        c.poly([(30, 26), (20, 34), (10, 50), (19, 47), (22, 56), (31, 34)], t['cloth'], spread=18)
        c.ball((50, 20.4), 3.6, 3.4, GOLD)
    else:
        heavy = cls == 'heavy-infantry'
        c.poly([(46, 13), (38, 2), (22, 0), (8, 12), (6, 34), (14, 28), (22, 22), (30, 24)], t['cloth'], spread=26)
        c.poly([(27, 62), (24, 38), (30, 20), (48, 9), (66, 18), (75, 36), (73, 62), (68, 58), (69, 40), (62, 31), (50, 29), (38, 32), (32, 42), (33, 60)], t['armor'], spread=30)
        c.path([(32, 42), (38, 32), (50, 29), (62, 31), (69, 40)], t['trim'][3], 2)
        c.path([(48, 10), (50, 28)], t['trim'][3], 2.4)
        if heavy:
            c.poly([(52, 27), (56, 27), (56.6, 46), (54.6, 49), (53, 46)], t['armor'], spread=11)
            c.poly([(33, 58), (31, 50), (41, 56), (45, 70), (36, 66)], t['armor'], spread=11)
            c.poly([(70, 50), (69, 60), (61, 70), (61, 60)], t['armor'], spread=11, bias=-.2)


def portrait(look, cls, team, frame='rest'):
    king = team == 'king'
    t = TEAMS[team]
    hair = HAIR[look['hair']]
    c = Canvas(P, P)
    back_hair(c, look, hair)
    body(c, cls, t, king)
    face(c, look, frame)
    front_hair(c, look, hair, not king and cls != 'warrior')
    headgear(c, cls, t, king)
    return c.image()


def _draw(job):
    return portrait(*job)


def build(units_path, kings_path):
    jobs = [(FACES[v], cls, team) for team in TEAM_ORDER for cls in CLASSES for v in range(4)]
    kings = [(k, k['cls'], 'king', f) for k in KINGS for f in ('rest', 'blink', 'talk')]
    with Pool() as pool:
        art = pool.map(_draw, jobs + kings, 4)
    sheet = Image.new('RGBA', (20 * P, 3 * P))
    for k, im in enumerate(art[:len(jobs)]):
        sheet.paste(im, (k % 20 * P, k // 20 * P))
    save_indexed(sheet, units_path)
    sheet = Image.new('RGBA', (3 * P, len(KINGS) * P))
    for k, im in enumerate(art[len(jobs):]):
        sheet.paste(im, (k % 3 * P, k // 3 * P))
    save_indexed(sheet, kings_path)
    return dict(size=P, faces=4, kings=len(KINGS), classes=list(CLASSES), teams=list(TEAM_ORDER))


if __name__ == '__main__':
    import sys
    build(sys.argv[1] + '/portraits.png', sys.argv[1] + '/kings.png')
