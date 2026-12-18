#!/usr/bin/env python3
"""Paint the weapon atlas row from original pixel shapes. No external art required."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
WEAPON_ROW_Y = 16 * 32  # after all unit and effect rows
WEAPON_TYPES = ('sword', 'lance', 'axe', 'bow', 'staff')
OUTLINE = '#20283b'


def sword(d):
    """High-key steel blade and a crossguard across the lower-left end."""
    # Blade silhouette, bevel, center plane, and a near-white cutting edge.
    d.polygon([(8, 19), (21, 6), (28, 3), (29, 4), (27, 11), (14, 24)], fill=OUTLINE)
    d.polygon([(10, 19), (22, 7), (27, 5), (26, 10), (13, 23)], fill='#a7b6c9')
    d.polygon([(10, 19), (22, 7), (27, 5), (25, 8), (12, 21)], fill='#f4f8fa')
    d.polygon([(12, 21), (25, 8), (26, 9), (13, 22)], fill='#d2deea')
    d.line([(15, 19), (22, 12)], fill='#f4f8fa')
    # Short grip and pommel; paint the brass crossguard last so its outline reads.
    d.polygon([(9, 20), (13, 24), (7, 30), (4, 30), (2, 27)], fill=OUTLINE)
    d.polygon([(9, 22), (11, 24), (6, 29), (4, 27)], fill='#6b3949')
    d.line([(7, 24), (9, 26)], fill='#b67062')
    d.polygon([(3, 25), (7, 28), (5, 30), (2, 29), (1, 27)], fill=OUTLINE)
    d.line([(2, 27), (5, 28)], fill='#dfab55', width=2)
    d.polygon([(6, 16), (8, 16), (16, 24), (16, 26), (14, 27), (4, 18)], fill=OUTLINE)
    d.polygon([(6, 17), (8, 18), (15, 25), (14, 26), (5, 18)], fill='#dc9a4b')
    d.line([(6, 17), (13, 24)], fill='#ffe2a0')


def lance(d):
    """A long wooden shaft running down to a narrow dark-silver point."""
    # Keep the shaft thin and let it run uninterrupted across most of the icon.
    d.polygon([(1, 2), (2, 1), (3, 1), (22, 20), (22, 22), (21, 23), (1, 3)], fill=OUTLINE)
    d.line([(2, 2), (21, 21)], fill='#a7734e')
    d.line([(3, 2), (19, 18)], fill='#d8a76e')
    d.line([(2, 3), (17, 18)], fill='#744839')
    # Dark silver socket and faceted head share the same lower-right axis.
    d.polygon([(16, 18), (18, 16), (24, 22), (22, 24)], fill=OUTLINE)
    d.line([(17, 18), (21, 22)], fill='#738297', width=2)
    d.line([(18, 17), (22, 21)], fill='#b4c0cc')
    d.polygon([(19, 21), (21, 19), (25, 20), (28, 25), (30, 30), (25, 28), (20, 25)], fill=OUTLINE)
    d.polygon([(20, 21), (21, 20), (24, 21), (27, 25), (28, 28), (25, 27), (21, 24)], fill='#596579')
    d.polygon([(21, 20), (24, 21), (27, 25), (28, 28), (21, 22)], fill='#8491a4')
    d.line([(21, 21), (27, 27)], fill='#aab7c3')
    d.line([(22, 24), (25, 26)], fill='#485368')


def axe(d):
    """Paint the double-bladed reference axe in its pre-rotation drawing coordinates."""
    # A slender shaft widens into the grip; the crossed ties stay warm against the steel.
    d.polygon([(2, 14), (22, 14), (24, 12), (28, 12), (30, 14), (30, 18), (28, 20),
               (24, 19), (22, 18), (2, 18)], fill=OUTLINE)
    d.polygon([(3, 15), (23, 15), (25, 13), (28, 13), (29, 14), (29, 18), (27, 19),
               (24, 18), (22, 17), (3, 17)], fill='#a36b46')
    d.line((14, 15, 23, 15), fill='#dba56a')
    d.line((14, 17, 22, 17), fill='#724637')
    d.polygon([(24, 14), (28, 13), (29, 15), (29, 18), (26, 18), (23, 17)], fill='#663c39')
    d.line([(24, 14), (28, 18)], fill='#d29a64')
    d.line([(25, 18), (29, 14)], fill='#dfac75')
    d.point((27, 16), fill='#f0c48c')
    d.line((23, 15, 23, 17), fill='#dca15f')

    # The reference has two opposed edges and a compact central eye. The lower blade
    # is slightly larger, keeping the silhouette from reading as a symmetric hammer.
    d.polygon([(3, 11), (4, 8), (6, 6), (9, 5), (12, 6), (14, 8), (15, 11),
               (14, 13), (12, 14), (7, 15), (5, 13)], fill=OUTLINE)
    d.polygon([(4, 11), (5, 8), (7, 6), (9, 6), (12, 7), (14, 10), (14, 11),
               (11, 13), (7, 14)], fill='#536d8d')
    d.polygon([(5, 9), (7, 7), (9, 6), (12, 7), (14, 9), (13, 10), (11, 9),
               (9, 8), (7, 9), (5, 11)], fill='#b7cddd')
    d.line([(6, 8), (8, 7), (10, 7), (12, 8)], fill='#eff6f9')
    d.line([(8, 12), (12, 10)], fill='#7995b0')

    d.polygon([(5, 17), (11, 17), (13, 18), (14, 20), (14, 23), (12, 26), (9, 27),
               (6, 26), (3, 23), (2, 20), (3, 18)], fill=OUTLINE)
    d.polygon([(4, 18), (10, 18), (12, 19), (13, 21), (13, 23), (11, 25), (9, 26),
               (6, 25), (4, 23), (3, 20)], fill='#4d6886')
    d.polygon([(3, 20), (5, 21), (7, 23), (9, 24), (11, 23), (13, 22), (13, 23),
               (11, 25), (9, 26), (6, 25), (4, 23)], fill='#c3d7e4')
    d.line([(4, 22), (6, 24), (9, 25), (11, 24)], fill='#f2f8fc')
    d.line([(6, 19), (8, 21), (11, 22)], fill='#7d9bb6')

    # Dark socket, blue face plate, and one small brass rivet.
    d.polygon([(1, 14), (4, 12), (11, 12), (14, 14), (14, 18), (11, 20), (4, 19),
               (1, 17)], fill=OUTLINE)
    d.polygon([(2, 15), (4, 13), (11, 13), (13, 15), (13, 17), (11, 19), (4, 18),
               (2, 17)], fill='#4b617c')
    d.line((4, 13, 10, 13), fill='#9fb8cc')
    d.line((3, 17, 11, 18), fill='#354963')
    d.rectangle((6, 14, 8, 17), fill='#bc864d')
    d.point((6, 14), fill='#eec085')
    d.point((7, 15), fill='#694434')


def bow(d):
    """Amber recurved limbs and a straight, visible string."""
    d.line([(8, 5), (8, 27)], fill='#54536c', width=2)
    d.line([(8, 7), (8, 25)], fill='#c7bec3')
    d.polygon([(5, 2), (11, 2), (14, 4), (19, 6), (23, 10), (25, 14), (25, 18), (23, 22),
               (19, 26), (14, 28), (11, 30), (5, 30), (4, 28), (9, 25), (14, 23),
               (17, 20), (19, 17), (19, 15), (17, 12), (14, 9), (9, 7), (4, 4)], fill=OUTLINE)
    d.polygon([(6, 3), (11, 3), (18, 7), (22, 11), (24, 15), (24, 17), (22, 21), (18, 25),
               (11, 29), (6, 29), (10, 26), (15, 24), (19, 20), (20, 17), (20, 15),
               (19, 12), (15, 8), (10, 6)], fill='#d6944b')
    d.line([(7, 3), (11, 4), (17, 7), (21, 11), (23, 15), (23, 17), (21, 21), (17, 25), (11, 28), (7, 29)], fill='#ffdb81')
    d.rectangle((20, 14, 24, 18), fill='#744234')
    d.line([(20, 15), (23, 15)], fill='#ab6d4c')
    d.line([(20, 17), (23, 17)], fill='#ab6d4c')
    # A single nocked arrow reinforces the open D-shaped silhouette.
    d.line([(7, 16), (25, 16)], fill=OUTLINE, width=2)
    d.line([(9, 16), (25, 16)], fill='#deb775')
    d.polygon([(24, 13), (29, 16), (24, 19), (23, 17), (23, 15)], fill=OUTLINE)
    d.polygon([(24, 15), (27, 16), (24, 17)], fill='#cdd8dd')


def staff(d):
    """A gold setting around a glowing teal healing gem."""
    d.polygon([(15, 11), (19, 13), (17, 21), (14, 28), (12, 30), (9, 28), (11, 24), (12, 19)], fill=OUTLINE)
    d.polygon([(15, 13), (18, 14), (15, 24), (12, 29), (10, 28), (13, 22)], fill='#a16c45')
    d.line([(15, 17), (14, 22), (11, 28)], fill='#e4b671')
    d.line([(12, 22), (15, 23)], fill='#55374a')
    d.line([(11, 25), (14, 26)], fill='#613c4b')
    d.polygon([(10, 5), (15, 1), (20, 1), (24, 4), (25, 9), (23, 14), (19, 17), (15, 16),
               (11, 13), (9, 9)], fill=OUTLINE)
    d.polygon([(11, 5), (15, 2), (20, 2), (23, 5), (24, 9), (22, 13), (19, 16), (15, 15), (11, 12), (10, 8)], fill='#d49b4d')
    d.line([(11, 5), (15, 2), (20, 2), (22, 4)], fill='#ffdfa0')
    d.polygon([(13, 5), (16, 3), (20, 4), (22, 7), (22, 10), (19, 13), (15, 13), (12, 10), (12, 7)], fill='#176668')
    d.polygon([(14, 5), (17, 4), (20, 5), (21, 8), (19, 11), (15, 11), (13, 9), (13, 7)], fill='#3abfae')
    d.polygon([(14, 6), (17, 4), (19, 5), (19, 7), (16, 9), (13, 8)], fill='#83ebd2')
    d.point((16, 6), fill='#f2fff4')
    d.point((15, 7), fill='#cbffed')
    d.line([(11, 11), (15, 14), (19, 15), (22, 12)], fill='#ffdf90')


# Hand-hinted board glyphs: preserve each silhouette at 10 px instead of downsampling.
# '.' is transparent; all other pixels are assigned opaque colors below.
COMPACT = {
    'sword': (
        '.......##.', '......#L#.', '.....#LL#.', '....#LL#..', '...#LL#...',
        '..#LL#....', '.#G##.....', '..#GG#....', '.#R#......', '.##.......',
    ),
    'lance': (
        '#H........', '.#H.......', '..#H......', '...#H.....', '....#H....',
        '.....#H...', '.....#MM..', '......#DM#', '.......#D#', '.........#',
    ),
    'axe': (
        '..........', '..........', '..SS......', '.#SB#.....', '##BB######',
        '#H#BHHHHH#', '.#BB######', '.#SB#.....', '..SS#.....', '..........',
    ),
    'bow': (
        '..##......', '..#HG#....', '..T.#HG...', '..T..#HG..', '..T...#H..',
        '..TAAA#H..', '..T..#HG..', '..T.#HG...', '..#HG#....', '..##......',
    ),
    'staff': (
        '....##....', '...#EG#...', '..#EWEG#..', '..#EEEG#..', '...#GG#...',
        '....#H....', '...#H#....', '...#H.....', '..#H#.....', '..##......',
    ),
}
COMPACT_COLORS = {
    '#': OUTLINE, 'L': '#eff6fc', 'G': '#d8913b', 'R': '#975d50',
    'M': '#acb8c7', 'D': '#65748a', 'S': '#b9d5e6', 'B': '#518fbd',
    'H': '#ac7043', 'T': '#656078', 'A': '#875b46', 'E': '#29aa93', 'W': '#caffed',
}
DRAW = {'sword': sword, 'lance': lance, 'axe': axe, 'bow': bow, 'staff': staff}


def weapon_frames():
    """Return atlas keys and source rectangles for panels and board badges."""
    for i, name in enumerate(WEAPON_TYPES):
        yield (f'weapon-{name}', 32 * i, WEAPON_ROW_Y, 32, 32)
        yield (f'weapon-small-{name}', 176 + 10 * i, WEAPON_ROW_Y, 10, 10)


def add_weapon_icons(atlas):
    """Add the new row without changing any unit or effect pixels."""
    height = WEAPON_ROW_Y + 32
    if atlas.height < height:
        grown = Image.new('RGBA', (atlas.width, height))
        grown.paste(atlas, (0, 0))
        atlas = grown
    for i, name in enumerate(WEAPON_TYPES):
        image = Image.new('RGBA', (32, 32))
        DRAW[name](ImageDraw.Draw(image))
        small = Image.new('RGBA', (10, 10))
        draw_small = ImageDraw.Draw(small)
        assert len(COMPACT[name]) == 10 and all(len(row) == 10 for row in COMPACT[name])
        for y, row in enumerate(COMPACT[name]):
            for x, pixel in enumerate(row):
                if pixel != '.':
                    draw_small.point((x, y), fill=COMPACT_COLORS[pixel])
        if name == 'axe':
            # Turn both square frames clockwise without resampling: head up, grip down.
            image = image.transpose(Image.Transpose.ROTATE_270)
            small = small.transpose(Image.Transpose.ROTATE_270)
        atlas.paste(image, (32 * i, WEAPON_ROW_Y))
        atlas.paste(small, (176 + 10 * i, WEAPON_ROW_Y))
    return atlas


def save_weapon_preview(atlas, path):
    """A contact sheet showing the five designs, including the actual badge silhouettes."""
    preview = Image.new('RGBA', (900, 290), '#1a2436')
    d = ImageDraw.Draw(preview)
    heading = ImageFont.load_default(size=27)
    label = ImageFont.load_default(size=17)
    small = ImageFont.load_default(size=14)
    d.text((30, 20), 'BRYER’S LEGACY TACTICS  /  WEAPON ICONS', font=heading, fill='#fcf1d7')
    d.text((31, 59), '32 × 32 sprites and hand-drawn 10 px battlefield badges, shown enlarged', font=small, fill='#bfcbe1')
    for i, (name, title) in enumerate(zip(WEAPON_TYPES, ('Sword', 'Lance', 'Axe', 'Bow', 'Healing staff'))):
        x = 30 + i * 171
        d.rounded_rectangle((x, 88, x + 154, 269), radius=9, fill='#273650', outline='#465875')
        d.rectangle((x + 29, 105, x + 124, 200), fill='#f9ebcb')
        a = atlas.crop((32*i, WEAPON_ROW_Y, 32*i+32, WEAPON_ROW_Y+32))
        preview.alpha_composite(a.resize((96, 96), Image.Resampling.NEAREST), (x+29, 105))
        d.text((x+77, 223), title, font=label, fill='#fcf1d7', anchor='mm')
        d.rectangle((x+60, 235, x+93, 268), fill='#1a2436')
        d.rectangle((x+62, 237, x+91, 266), fill='#f9ebcb')
        b = atlas.crop((176+10*i, WEAPON_ROW_Y, 186+10*i, WEAPON_ROW_Y+10))
        preview.alpha_composite(b.resize((30, 30), Image.Resampling.NEAREST), (x+62, 237))
    preview.convert('RGB').save(path, 'PNG', optimize=True)


def main():
    path = ROOT / 'src' / 'assets' / 'sprites' / 'blt-sprites.png'
    with Image.open(path) as source:
        atlas = add_weapon_icons(source.convert('RGBA'))
    atlas.save(path, 'PNG', optimize=True)
    save_weapon_preview(atlas, ROOT / 'docs' / 'weapon-icons-preview.png')


if __name__ == '__main__':
    main()
