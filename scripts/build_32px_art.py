#!/usr/bin/env python3
"""Build 32×32 biome sheets and the unit animation atlas from the 16px sources."""
from __future__ import annotations

import argparse
import colorsys
from pathlib import Path

from PIL import Image
from build_weapon_icons import WEAPON_ROW_Y, add_weapon_icons, save_weapon_preview, weapon_frames

ROOT = Path(__file__).resolve().parents[1]
SRC_BIOMES = ROOT / "src" / "assets" / "biomes"
SRC_SPRITES = ROOT / "src" / "assets" / "sprites"
SRC_REF = ROOT / "src" / "assets" / "reference"
ATTACH = Path("/home/workdir/attachments")
PREVIEW = ROOT / "docs" / "unit-atlas-preview.png"

CELL = 32
IDLE_FRAMES = 3
ATTACK_FRAMES = 5
CLASSES = ("warrior", "healer", "archer", "knight", "heavy-infantry")
TEAMS = ("blue", "red")


def ref_path(name: str) -> Path:
    """Prefer a live attachment, then a copy checked into the repo."""
    for p in (ATTACH / name, SRC_REF / name):
        if p.exists():
            return p
    return ATTACH / name


# Map-sprite 16×16 origins (sheet pixels), chosen from the labeled Map regions.
# Knight idle uses the three right-facing walk chips so every frame stays in profile.
MAP_FRAMES = {
    "healer": {
        "path": ref_path("healer.png"),
        "bg": (0, 57, 206),
        "idle": [(77, 96), (97, 96), (117, 96)],
        "attack": [(150, 96), (172, 96), (194, 96), (170, 119), (189, 119)],
        "size": (16, 16),
    },
    "archer": {
        "path": ref_path("archer.png"),
        "bg": (0, 0, 132),
        "idle": [(172, 384), (193, 384), (216, 384)],
        "attack": [(172, 431), (196, 431), (219, 431), (173, 454), (197, 454)],
        "size": (16, 16),
    },
    "heavy-infantry": {
        "path": ref_path("heavyInfantry.png"),
        "bg": (8, 132, 123),
        "idle": [(9, 595), (33, 595), (57, 595)],
        "attack": [(102, 595), (130, 595), (155, 595), (9, 620), (36, 620)],
        "size": (16, 16),
    },
    "knight": {
        "path": ref_path("knight.png"),
        "bg": (0, 57, 206),
        # Full battle silhouettes, not the 16px map chips. Map chips clip the
        # rider's helmet at the top of a 32×32 cell. These side-view frames
        # keep the whole horse + head and stay in profile.
        "idle": [
            # Compact standing side-view (horse + rider face right).
            # ~40×47 battle frames scale to fill a 32×31 inner box so the
            # helmet is inside the cell instead of flush-clipped.
            (809, 101, 43, 47),
            (858, 102, 41, 45),
            (906, 101, 40, 47),
        ],
        "attack": [
            (551, 46, 44, 47),   # sword raise
            (620, 27, 58, 65),   # swing
            (702, 20, 46, 75),   # peak
            (757, 47, 57, 47),   # follow-through
            (894, 42, 60, 47),   # recover
        ],
        "size": (64, 48),
        "keep_full": True,
    },
    "warrior": {
        "path": ref_path("warrior.png"),
        "bg": (187, 12, 3),
        "idle": [(159, 1239), (181, 1239), (202, 1239)],
        "attack": [(160, 1260), (183, 1259), (206, 1260), (156, 1280), (180, 1279)],
        "size": (16, 16),
    },
}


def near(c, bg, tol=18):
    return abs(c[0] - bg[0]) <= tol and abs(c[1] - bg[1]) <= tol and abs(c[2] - bg[2]) <= tol


def crop_transparent(im: Image.Image, box, bg, pad=1, keep_full=False) -> Image.Image:
    x, y, w, h = box
    x0, y0 = max(0, x - pad), max(0, y - pad)
    x1, y1 = min(im.size[0], x + w + pad), min(im.size[1], y + h + pad)
    region = im.crop((x0, y0, x1, y1)).convert("RGBA")
    px = region.load()
    out = Image.new("RGBA", region.size, (0, 0, 0, 0))
    op = out.load()
    minx, miny, maxx, maxy = region.size[0], region.size[1], 0, 0
    found = False
    for yy in range(region.size[1]):
        for xx in range(region.size[0]):
            r, g, b, a = px[xx, yy]
            if a == 0 or near((r, g, b), bg):
                continue
            op[xx, yy] = (r, g, b, 255)
            found = True
            if xx < minx:
                minx = xx
            if yy < miny:
                miny = yy
            if xx > maxx:
                maxx = xx
            if yy > maxy:
                maxy = yy
    if not found:
        return Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    trimmed = out.crop((minx, miny, maxx + 1, maxy + 1))
    return fit_cell(trimmed, keep_full=keep_full)


def fit_cell(sprite: Image.Image, cell=CELL, keep_full=False) -> Image.Image:
    tw, th = sprite.size
    # Infantry map chips are authored at 16×16. Extra height is usually a lance
    # or ear, clipped from the top so 2× NEAREST stays pixel-perfect.
    # Mounted units are taller because the rider's head sits above the horse —
    # never clip the top for those; scale the full silhouette into the cell.
    if not keep_full and tw <= 18 and th <= 24:
        src = sprite
        if th > 16:
            src = sprite.crop((0, th - 16, tw, th))
            tw, th = src.size
        if tw > 16:
            x0 = (tw - 16) // 2
            src = src.crop((x0, 0, x0 + 16, th))
            tw, th = src.size
        chip16 = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        chip16.paste(src, ((16 - tw) // 2, 16 - th), src)
        sprite, tw, th = chip16, 16, 16
    # keep_full (mounted): 1 px top margin so the helmet is never flush/clipped.
    margin_top = 1 if keep_full else 0
    max_w, max_h = cell, cell - margin_top
    scale = min(max_w / tw, max_h / th)
    if abs(scale - round(scale)) < 0.02 and round(scale) >= 1:
        scale = max(1, int(round(scale)))
        nw, nh = tw * scale, th * scale
        scaled = sprite if scale == 1 else sprite.resize((nw, nh), Image.NEAREST)
    else:
        nw = max(1, min(max_w, int(round(tw * scale))))
        nh = max(1, min(max_h, int(round(th * scale))))
        scaled = sprite.resize((nw, nh), Image.NEAREST)
    canvas = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    x = (cell - nw) // 2
    y = cell - nh
    if y < margin_top:
        y = margin_top
    canvas.paste(scaled, (x, y), scaled)
    return canvas


def extract_frame(spec, xy) -> Image.Image:
    im = Image.open(spec["path"]).convert("RGBA")
    keep_full = bool(spec.get("keep_full"))
    if len(xy) == 4:
        x, y, w, h = xy
    else:
        w, h = spec["size"]
        x, y = xy
    pad = 6 if keep_full else 1
    return crop_transparent(im, (x, y, w, h), spec["bg"], pad=pad, keep_full=keep_full)


def is_skin(r, g, b) -> bool:
    if r < 90 or g < 50 or b < 30:
        return False
    return r >= g - 8 and g >= b - 10 and r - b >= 20 and r > 110


def is_outline(r, g, b) -> bool:
    return r + g + b < 110


def is_metal(r, g, b) -> bool:
    mx = max(r, g, b)
    mn = min(r, g, b)
    return mx - mn < 28 and mx > 70


def team_recolor(im: Image.Image, team: str, class_name: str) -> Image.Image:
    """Shift cloth / armor toward Azure or Crimson while keeping skin, metal, outline."""
    out = im.copy()
    px = out.load()
    for y in range(out.size[1]):
        for x in range(out.size[0]):
            r, g, b, a = px[x, y]
            if a == 0 or is_outline(r, g, b) or is_skin(r, g, b) or is_metal(r, g, b):
                continue
            mx = max(r, g, b)
            mn = min(r, g, b)
            if mx - mn < 18:
                continue
            lum = int(0.3 * r + 0.5 * g + 0.2 * b)
            # Keep yellow horse coats / gold trim somewhat warm.
            if class_name == "knight" and r > 140 and g > 90 and b < 90 and r > b + 40:
                continue
            if team == "blue":
                # Azure cloth / enamel
                nr = clamp(int(lum * 0.35 + 20))
                ng = clamp(int(lum * 0.55 + 40))
                nb = clamp(int(lum * 0.95 + 70))
            elif team == "king":
                nr, ng, nb = royal_purple_from_lum(lum)
            else:
                nr = clamp(int(lum * 0.95 + 70))
                ng = clamp(int(lum * 0.28 + 18))
                nb = clamp(int(lum * 0.28 + 22))
            px[x, y] = (nr, ng, nb, a)
    return out


def royal_purple_from_lum(lum: int) -> tuple[int, int, int]:
    """Deep royal purple with a cool highlight, distinct from crimson."""
    return (
        clamp(int(lum * 0.58 + 38)),
        clamp(int(lum * 0.12 + 4)),
        clamp(int(lum * 0.92 + 72)),
    )


def is_crimson_cloth(r: int, g: int, b: int) -> bool:
    """True for red-team enamel, including bright reds that look like skin."""
    if r + g + b < 110:
        return False
    if min(r, g, b) > 180:
        return False
    if r > 180 and g > 180 and b < 120:
        return False
    if g >= 90 and r > 140 and abs(r - g) < 80 and b < 140:
        return False
    mx, mn = max(r, g, b), min(r, g, b)
    if mx - mn < 28:
        return False
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    if s < 0.28 or v < 0.18:
        return False
    return h <= 0.08 or h >= 0.90


def king_recolor(im: Image.Image) -> Image.Image:
    """Turn crimson cloth into royal purple. Skin, metal, gold, and outlines stay."""
    out = im.copy()
    px = out.load()
    for y in range(out.size[1]):
        for x in range(out.size[0]):
            r, g, b, a = px[x, y]
            if a == 0 or not is_crimson_cloth(r, g, b):
                continue
            lum = int(0.3 * r + 0.5 * g + 0.2 * b)
            nr, ng, nb = royal_purple_from_lum(lum)
            px[x, y] = (nr, ng, nb, a)
    return out


def clamp(v):
    return 0 if v < 0 else 255 if v > 255 else v


def greyscale_wait(im: Image.Image) -> Image.Image:
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    sp, dp = im.load(), out.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b, a = sp[x, y]
            if a == 0:
                continue
            v = int(0.22 * r + 0.48 * g + 0.30 * b)
            v = clamp(int(v * 0.78 + 28))
            dp[x, y] = (v, v + 3, min(255, v + 12), a)
    return out


def offset_frame(im: Image.Image, dx: int, dy: int) -> Image.Image:
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (dx, dy), im)
    return out


def ensure_count(frames, n, lunge=False):
    frames = [f for f in frames if f.getextrema()[-1][1] > 0]
    if not frames:
        frames = [Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))]
    while len(frames) < n:
        base = frames[len(frames) % len(frames)]
        if lunge:
            step = (len(frames) % 3) - 1
            frames.append(offset_frame(base, step * 2, 0 if step >= 0 else -1))
        else:
            bob = (0, -1, 0)[len(frames) % 3]
            frames.append(offset_frame(frames[0], 0, bob))
    return frames[:n]


def build_biomes():
    for name in ("field", "snow", "plains", "desert"):
        src = Image.open(SRC_BIOMES / f"{name}.png")
        if src.size == (256, 224):
            print(f"biome {name}: already 32 px ({src.size})")
            continue
        if src.size != (128, 112):
            raise SystemExit(f"unexpected {name} sheet size {src.size}")
        out = src.resize((256, 224), Image.NEAREST)
        dest = SRC_BIOMES / f"{name}.png"
        out.save(dest, "PNG", optimize=True)
        print(f"biome {name}: {src.size} -> {out.size}")


LEGACY_FX = ROOT / "dist" / "assets" / "sprites" / "blt-sprites.png"

def copy_legacy_fx(atlas: Image.Image, old: Image.Image):
    """Keep the effects strip, accepting either the current or original atlas layout."""
    fy = 10 * CELL
    if old.height >= fy + CELL and old.width >= 208:
        atlas.paste(old.crop((0, fy, 208, fy + CELL)), (0, fy))
        return atlas
    slots = [
        (0, 128, 16, 16),    # sword
        (16, 128, 16, 16),   # staff
        (32, 128, 16, 16),   # axe
        (48, 128, 16, 16),   # lance
        (64, 128, 16, 16),   # bow
        (80, 128, 16, 16),   # arrow
        (96, 128, 16, 16),   # arrow-counter
        (112, 128, 16, 16),  # slash
        (128, 128, 16, 16),  # slash-counter
        (144, 128, 16, 16),  # heal
        (160, 128, 16, 16),  # crown
    ]
    x = 0
    for sx, sy, sw, sh in slots:
        chip = old.crop((sx, sy, sx + sw, sy + sh))
        atlas.paste(chip, (x, fy))
        x += 16
    plate = old.crop((192, 128, 224, 160))
    atlas.paste(plate, (176, fy))
    return atlas


def build_unit_atlas():
    fx_src = LEGACY_FX if LEGACY_FX.exists() and Image.open(LEGACY_FX).size == (256, 160) else None
    old = Image.open(fx_src or SRC_SPRITES / "blt-sprites.png").convert("RGBA")
    cols = IDLE_FRAMES + ATTACK_FRAMES + 1  # + wait
    rows = len(CLASSES) * len(TEAMS) + 1    # + fx row
    atlas = Image.new("RGBA", (cols * CELL, rows * CELL), (0, 0, 0, 0))
    layout = {}
    row = 0
    for cls in CLASSES:
        spec = MAP_FRAMES[cls]
        idle = ensure_count([extract_frame(spec, xy) for xy in spec["idle"]], IDLE_FRAMES)
        attack = ensure_count(
            [extract_frame(spec, xy) for xy in spec["attack"]], ATTACK_FRAMES, lunge=True
        )
        for team in TEAMS:
            rec_idle = [team_recolor(f, team, cls) for f in idle]
            rec_atk = [team_recolor(f, team, cls) for f in attack]
            wait = greyscale_wait(rec_idle[0])
            frames = rec_idle + rec_atk + [wait]
            layout[f"{cls}:{team}"] = []
            for col, frame in enumerate(frames):
                atlas.paste(frame, (col * CELL, row * CELL), frame)
                layout[f"{cls}:{team}"].append(
                    {"x": col * CELL, "y": row * CELL, "w": CELL, "h": CELL}
                )
            row += 1
    copy_legacy_fx(atlas, old)
    save_atlas(atlas)
    return atlas, layout


def write_manifests(atlas: Image.Image, layout: dict, *, include_biomes=True):
    # The effects strip remains between the standard unit rows and the King rows.
    fy = 10 * CELL
    # Flat keys so existing drawBoardSprite('unit-warrior-blue') still works (idle 0).
    key_map = {
        "warrior": "warrior",
        "healer": "healer",
        "archer": "archer",
        "knight": "knight",
        "heavy-infantry": "heavy-infantry",
    }
    lines = [
        "/* 32 × 32 unit animation atlas. Source rectangles are pixels, not board coordinates. */",
        "globalThis.BLT.spriteSheetUrl = 'assets/sprites/blt-sprites.png';",
        f"globalThis.BLT.spriteSheetSize = Object.freeze({{ width: {atlas.size[0]}, height: {atlas.size[1]} }});",
        "globalThis.BLT.sprites = Object.freeze({",
    ]
    anim_lines = ["globalThis.BLT.unitAnims = Object.freeze({"]
    all_teams = ("blue", "red", "king", "vip")
    for cls in CLASSES:
        anim_lines.append(f"  '{cls}': Object.freeze({{")
        for team in all_teams:
            if f"{cls}:{team}" not in layout:
                continue
            frames = layout[f"{cls}:{team}"]
            idle, atk, wait = frames[:3], frames[3:8], frames[8]
            flat = f"unit-{cls}-{team}"
            r = frames[0]
            lines.append(
                f"  '{flat}': Object.freeze({{ x: {r['x']}, y: {r['y']}, w: {r['w']}, h: {r['h']} }}),"
            )
            def arr(fs):
                return ", ".join(
                    f"Object.freeze({{ x: {f['x']}, y: {f['y']}, w: {f['w']}, h: {f['h']} }})"
                    for f in fs
                )
            anim_lines.append(f"    {team}: Object.freeze({{")
            anim_lines.append(f"      idle: Object.freeze([{arr(idle)}]),")
            anim_lines.append(f"      attack: Object.freeze([{arr(atk)}]),")
            anim_lines.append(
                f"      wait: Object.freeze({{ x: {wait['x']}, y: {wait['y']}, w: {wait['w']}, h: {wait['h']} }})"
            )
            anim_lines.append("    }),")
        anim_lines.append("  }),")
    for name, x, y, w, h in weapon_frames():
        lines.append(f"  '{name}': Object.freeze({{ x: {x}, y: {y}, w: {w}, h: {h} }}),")
    fx = [
        ("effect-arrow", 80),
        ("effect-arrow-counter", 96),
        ("effect-slash", 112),
        ("effect-slash-counter", 128),
        ("effect-heal", 144),
        ("effect-crown", 160),
    ]
    for name, x in fx:
        lines.append(f"  '{name}': Object.freeze({{ x: {x}, y: {fy}, w: 16, h: 16 }}),")
    lines.append(f"  'effect-damage-plate': Object.freeze({{ x: 176, y: {fy}, w: 32, h: 32 }}),")
    lines.append("});")
    anim_lines.append("});")
    text = "\n".join(lines + [""] + anim_lines) + "\n"
    (ROOT / "src" / "assets" / "sprite-manifest.js").write_text(text)
    print("wrote sprite-manifest.js")
    if not include_biomes:
        return

    biome = '''/* Four interchangeable 32 px biome sheets. Structures and mountain formations include multi-tile frames. */
const biomeUrls = {};
biomeUrls.field = 'assets/biomes/field.png';
biomeUrls.snow = 'assets/biomes/snow.png';
biomeUrls.plains = 'assets/biomes/plains.png';
biomeUrls.desert = 'assets/biomes/desert.png';
globalThis.BLT.biomeUrls = Object.freeze(biomeUrls);

// Shared pixel rectangles keep all four atlas layouts interchangeable. Coordinates are 32 px tiles.
const biomeFrames = {
  "ground": [[0, 0, 32, 32], [32, 0, 32, 32], [64, 0, 32, 32], [96, 0, 32, 32]],
  "forest": [[128, 0, 32, 32], [160, 0, 32, 32]],
  "mountain": [[192, 0, 32, 32], [224, 0, 32, 32], [0, 32, 32, 32]],
  "mountain-massif": [0, 160, 64, 64],
  "mountain-range": [64, 160, 96, 64],
  "water": [[32, 32, 32, 32], [64, 32, 32, 32], [96, 32, 32, 32]],
  "bridge-ew": [128, 32, 32, 32],
  "bridge-ns": [160, 32, 32, 32],
  "town": [192, 32, 32, 32],
  "shop": [224, 32, 32, 32],
  "tavern": [0, 64, 32, 32],
  "ruin": [32, 64, 32, 32],
  "castle": [0, 96, 64, 64],
  "fortress": [64, 96, 64, 64],
  "stronghold": [128, 96, 64, 64],
};
globalThis.BLT.biomeFrames = Object.freeze(biomeFrames);
globalThis.BLT.biomeSheetSize = Object.freeze({ width: 256, height: 224 });
'''
    (ROOT / "src" / "assets" / "biome-manifest.js").write_text(biome)
    print("wrote biome-manifest.js")


def frame_slots(row: int):
    n = IDLE_FRAMES + ATTACK_FRAMES + 1
    return [{"x": col * CELL, "y": row * CELL, "w": CELL, "h": CELL} for col in range(n)]


def load_current_atlas():
    """Rebuild layout metadata from class×team rows (and king rows if present)."""
    path = SRC_SPRITES / "blt-sprites.png"
    atlas = Image.open(path).convert("RGBA")
    layout = {}
    row = 0
    for cls in CLASSES:
        for team in TEAMS:
            layout[f"{cls}:{team}"] = frame_slots(row)
            row += 1
    king_start = len(CLASSES) * len(TEAMS) + 1  # skip effects row
    if atlas.size[1] >= (king_start + len(CLASSES)) * CELL:
        for i, cls in enumerate(CLASSES):
            layout[f"{cls}:king"] = frame_slots(king_start + i)
    return atlas, layout


def paste_frames(atlas: Image.Image, dest_frames: list, frames: list):
    blank = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    for col, frame in enumerate(frames):
        x, y = dest_frames[col]["x"], dest_frames[col]["y"]
        atlas.paste(blank, (x, y))
        atlas.paste(frame, (x, y), frame)


def patch_class_from_sheet(atlas: Image.Image, layout: dict, cls: str):
    """Replace one class's idle/attack/wait frames when its reference sheet is present."""
    spec = MAP_FRAMES[cls]
    if not spec["path"].exists():
        return False
    idle = ensure_count([extract_frame(spec, xy) for xy in spec["idle"]], IDLE_FRAMES)
    attack = ensure_count(
        [extract_frame(spec, xy) for xy in spec["attack"]], ATTACK_FRAMES, lunge=True
    )
    for team in TEAMS:
        rec_idle = [team_recolor(f, team, cls) for f in idle]
        rec_atk = [team_recolor(f, team, cls) for f in attack]
        wait = greyscale_wait(rec_idle[0])
        paste_frames(atlas, layout[f"{cls}:{team}"], rec_idle + rec_atk + [wait])
    print(f"patched {cls} from {spec['path']}")
    return True


def save_atlas(atlas: Image.Image):
    dest = SRC_SPRITES / "blt-sprites.png"
    atlas.save(dest, "PNG", optimize=True)
    print(f"atlas {dest} {atlas.size}")
    preview = Image.new("RGBA", (atlas.size[0] * 2 + 16, atlas.size[1] * 2 + 16), (30, 42, 70, 255))
    zoom = atlas.resize((atlas.size[0] * 2, atlas.size[1] * 2), Image.NEAREST)
    preview.paste(zoom, (8, 8), zoom)
    PREVIEW.parent.mkdir(parents=True, exist_ok=True)
    preview.save(PREVIEW, "PNG")
    print(f"preview {PREVIEW}")
    return dest


def add_king_rows(atlas: Image.Image, layout: dict):
    """Write uniquely colored royal-purple king rows after the effects row."""
    fx_rows = 1
    unit_rows = len(CLASSES) * len(TEAMS)
    king_start = unit_rows + fx_rows
    new_h = (king_start + len(CLASSES)) * CELL
    if atlas.size[1] < new_h or atlas.size[0] < 9 * CELL:
        new_atlas = Image.new("RGBA", (max(atlas.size[0], 9 * CELL), max(atlas.size[1], new_h)), (0, 0, 0, 0))
        new_atlas.paste(atlas, (0, 0))
        atlas = new_atlas
    for i, cls in enumerate(CLASSES):
        red_frames = layout[f"{cls}:red"]
        dest_y = (king_start + i) * CELL
        king_frames = []
        rec_idle0 = None
        for col, fr in enumerate(red_frames):
            chip = atlas.crop((fr["x"], fr["y"], fr["x"] + CELL, fr["y"] + CELL))
            if col < IDLE_FRAMES + ATTACK_FRAMES:
                chip = king_recolor(chip)
                if col == 0:
                    rec_idle0 = chip
            else:
                chip = greyscale_wait(rec_idle0 or chip)
            blank = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            atlas.paste(blank, (col * CELL, dest_y))
            atlas.paste(chip, (col * CELL, dest_y), chip)
            king_frames.append({"x": col * CELL, "y": dest_y, "w": CELL, "h": CELL})
        layout[f"{cls}:king"] = king_frames
        print(f"king row {cls}: y={dest_y}")
    return atlas, layout


def vip_recolor(chip: Image.Image, *, spent=False) -> Image.Image:
    """Recolor Azure enamel to emerald, keeping class art and transparency intact."""
    out = chip.copy()
    pixels = out.load()
    for y in range(CELL):
        for x in range(CELL):
            r, g, b, alpha = pixels[x, y]
            if not alpha:
                continue
            if b >= 110 and b - g >= 20 and b - r >= 38:
                shade = (b - 110) / 145
                r, g, b = round(18 + 88 * shade ** 2), round(86 + 159 * shade), round(47 + 69 * shade)
            if spent:
                # Distinguish a spent action without making the most important unit gray.
                gray = (r * .22 + g * .48 + b * .30)
                r, g, b = tuple(round((n * .67 + gray * .33) * .84 + 6) for n in (r, g, b))
            pixels[x, y] = (r, g, b, alpha)
    return out


def add_vip_rows(atlas: Image.Image, layout: dict):
    """Append five green rows after the weapon row; do not move any existing frame."""
    start = WEAPON_ROW_Y // CELL + 1
    min_height = (start + len(CLASSES)) * CELL
    if atlas.height < min_height:
        grown = Image.new("RGBA", (atlas.width, min_height))
        grown.paste(atlas, (0, 0))
        atlas = grown
    for i, cls in enumerate(CLASSES):
        azure = layout[f"{cls}:blue"]
        dest = frame_slots(start + i)
        for col, target in enumerate(dest):
            # Spent is a muted green idle frame, not a recolor of the other teams' gray frames.
            spent = col == IDLE_FRAMES + ATTACK_FRAMES
            frame = azure[0 if spent else col]
            chip = atlas.crop((frame["x"], frame["y"], frame["x"] + CELL, frame["y"] + CELL))
            atlas.paste(vip_recolor(chip, spent=spent), (target["x"], target["y"]))
        layout[f"{cls}:vip"] = dest
    return atlas, layout


def attachments_available() -> bool:
    return all(spec["path"].exists() for spec in MAP_FRAMES.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--vip-only', action='store_true', help='Append VIP frames to the current atlas without rebuilding other art')
    args = parser.parse_args()
    if args.vip_only:
        atlas, layout = add_vip_rows(*load_current_atlas())
        save_atlas(atlas)
        write_manifests(atlas, layout, include_biomes=False)
        return
    build_biomes()
    if attachments_available():
        atlas, layout = build_unit_atlas()
    else:
        print("not all reference sheets present; patching available classes onto the current atlas")
        atlas, layout = load_current_atlas()
        patched = False
        for cls in CLASSES:
            patched = patch_class_from_sheet(atlas, layout, cls) or patched
        if patched:
            save_atlas(atlas)
    atlas, layout = add_king_rows(atlas, layout)
    atlas = add_weapon_icons(atlas)
    atlas, layout = add_vip_rows(atlas, layout)
    save_atlas(atlas)
    save_weapon_preview(atlas, ROOT / "docs" / "weapon-icons-preview.png")
    write_manifests(atlas, layout)


if __name__ == "__main__":
    main()
