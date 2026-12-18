#!/usr/bin/env python3
"""Refresh selected biome frames in place, without touching overlays or the Field atlas."""
from pathlib import Path
import random

from PIL import Image, ImageDraw

BIOMES = Path(__file__).resolve().parents[1] / 'src' / 'assets' / 'biomes'
CELL = 32
WATER_X = (32, 64, 96)
FIELD_RIPPLE = ((0, 152, 248), (0, 176, 248), (0, 192, 248), (0, 224, 248), (112, 248, 248))
WATER_PALETTES = {
    'snow': ('#4e92b7', '#599fc0', '#69b5d0', '#91cee0', '#c4eaf0'),
    'plains': ('#2f85ad', '#3898bc', '#4bafc8', '#76c9db', '#aee0e5'),
}
SAND = '#e8c180'
SAND_SHADE = '#e1b777'
SAND_LIGHT = '#efca8d'
SPECK = '#e5bd7b'
# Low-contrast, broken ripple accents, rather than a vegetation/shore edge.
RIPPLES = (
    (),
    (((2, 5), (4, 4), (7, 4)), ((10, 12), (12, 11), (14, 11))),
    (((2, 12), (5, 11), (8, 11)), ((9, 5), (12, 4), (14, 4))),
    (((3, 7), (6, 6), (10, 6), (12, 7)), ((4, 12), (6, 11), (9, 11))),
)


def recolor_ripples(field, atlas, palette):
    """Reuse the Field pattern; every pixel is water, even along the frame edges."""
    colors = dict(zip(FIELD_RIPPLE, (tuple(bytes.fromhex(c[1:])) + (255,) for c in palette)))
    for x in WATER_X:
        tile = field.crop((x, CELL, x + CELL, 2 * CELL))
        rgba = tile.tobytes()
        tile.putdata([colors[tuple(rgba[i:i + 3])] for i in range(0, len(rgba), 4)])
        atlas.paste(tile, (x, CELL))


def sand_tile(index):
    """Draw a full-bleed 16 px tile and scale it to the 32 px atlas grid."""
    tile = Image.new('RGBA', (16, 16), SAND)
    draw = ImageDraw.Draw(tile)
    rng = random.Random(851 + index)
    for _ in range(22):
        x, y = rng.randrange(16), rng.randrange(16)
        draw.point((x, y), rng.choice((SPECK, SPECK, SAND_LIGHT)))
    for points in RIPPLES[index]:
        draw.line(points, fill=SAND_SHADE)
        draw.line([(x, y - 1) for x, y in points], fill=SAND_LIGHT)
    return tile.resize((CELL, CELL), Image.Resampling.NEAREST)


def open_atlas(name):
    with Image.open(BIOMES / (name + '.png')) as png:
        assert png.size == (256, 224), (name, png.size)
        return png.convert('RGBA')


def main():
    field = open_atlas('field')
    for name, palette in WATER_PALETTES.items():
        atlas = open_atlas(name)
        recolor_ripples(field, atlas, palette)
        atlas.save(BIOMES / (name + '.png'), optimize=True)
    desert = open_atlas('desert')
    for i in range(4):
        desert.paste(sand_tile(i), (i * CELL, 0))
    desert.save(BIOMES / 'desert.png', optimize=True)


if __name__ == '__main__':
    main()
