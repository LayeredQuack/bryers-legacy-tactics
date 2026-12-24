"""Tiny pixel-art renderer: shaded primitives, tone ramps, and per-part outlines.

Every shape is rasterized without anti-aliasing. A shape picks one tone per pixel from a short color
ramp (index 0 is the outline), then paints a one-pixel outline around itself, so overlapping parts of
a figure stay readable at any size.
"""
from __future__ import annotations

import math
import numpy as np
from PIL import Image

LIGHT = np.array([-0.45, -0.72, 0.53])
LIGHT = LIGHT / np.linalg.norm(LIGHT)


def rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip('#')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def ramp(*colors: str) -> list[tuple[int, int, int]]:
    """Outline, shadow, middle, light, highlight."""
    return [rgb(c) for c in colors]


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


class Canvas:
    def __init__(self, width: int, height: int):
        self.w, self.h = width, height
        self.px = np.zeros((height, width, 4), np.uint8)
        self.yy, self.xx = np.mgrid[0:height, 0:width]
        self.xx = self.xx + 0.5
        self.yy = self.yy + 0.5

    # -- painting -----------------------------------------------------------
    def paint(self, mask, tones, colors, outline=True, clip=None):
        """Fill mask with ramp colors chosen by tones (a 1..n integer array)."""
        if clip is not None:
            mask = mask & clip
        if not mask.any():
            return mask
        if outline:
            grown = mask.copy()
            grown[1:] |= mask[:-1]
            grown[:-1] |= mask[1:]
            grown[:, 1:] |= mask[:, :-1]
            grown[:, :-1] |= mask[:, 1:]
            if clip is not None:
                grown &= clip
            self.px[grown & ~mask] = (*colors[0], 255)
        table = np.array([(*c, 255) for c in colors], np.uint8)
        self.px[mask] = table[np.clip(tones, 1, len(colors) - 1)][mask]
        return mask

    @staticmethod
    def tone(shade, levels=4, bias=0.0):
        """Map a -1..1 light value to a ramp index 1..levels."""
        edges = {4: (0.02, 0.48, 0.86), 3: (0.12, 0.72), 2: (0.4,)}[levels]
        t = np.ones(shade.shape, int)
        for e in edges:
            t += (shade + bias) > e
        return t

    # -- primitives ---------------------------------------------------------
    def limb(self, a, b, ra, rb, colors, outline=True, bias=0.0, clip=None):
        """A tapered capsule, shaded as a cylinder."""
        ax, ay = a
        bx, by = b
        dx, dy = bx - ax, by - ay
        length2 = dx * dx + dy * dy or 1e-6
        t = np.clip(((self.xx - ax) * dx + (self.yy - ay) * dy) / length2, 0, 1)
        ox, oy = self.xx - (ax + t * dx), self.yy - (ay + t * dy)
        r = ra + (rb - ra) * t
        d = np.hypot(ox, oy)
        mask = d <= r
        nx, ny = ox / np.maximum(r, .01), oy / np.maximum(r, .01)
        nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
        shade = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
        return self.paint(mask, self.tone(shade, len(colors) - 1, bias), colors, outline, clip)

    def ball(self, c, rx, ry, colors, angle=0.0, outline=True, bias=0.0, clip=None):
        """An ellipse shaded as a rounded volume."""
        ca, sa = math.cos(angle), math.sin(angle)
        ox, oy = self.xx - c[0], self.yy - c[1]
        u, v = (ox * ca + oy * sa) / rx, (-ox * sa + oy * ca) / ry
        d2 = u * u + v * v
        mask = d2 <= 1
        nz = np.sqrt(np.clip(1 - d2, 0, 1))
        nx, ny = u * ca - v * sa, u * sa + v * ca
        shade = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]
        return self.paint(mask, self.tone(shade, len(colors) - 1, bias), colors, outline, clip)

    def inside(self, points):
        mask = np.zeros((self.h, self.w), bool)
        n = len(points)
        j = n - 1
        for i in range(n):
            xi, yi = points[i]
            xj, yj = points[j]
            crosses = (yi > self.yy) != (yj > self.yy)
            with np.errstate(divide='ignore', invalid='ignore'):
                edge = (xj - xi) * (self.yy - yi) / ((yj - yi) or 1e-9) + xi
            mask ^= crosses & (self.xx < edge)
            j = i
        return mask

    def poly(self, points, colors, outline=True, tone=None, axis=(-0.55, -0.83), spread=None, bias=0.0, clip=None):
        """A polygon. A fixed tone paints it flat; otherwise tones fall off along the light axis."""
        mask = self.inside(points)
        if tone is not None:
            tones = np.full(mask.shape, tone)
        else:
            cx = sum(p[0] for p in points) / len(points)
            cy = sum(p[1] for p in points) / len(points)
            reach = spread or max(math.hypot(p[0] - cx, p[1] - cy) for p in points) or 1
            shade = ((self.xx - cx) * axis[0] + (self.yy - cy) * axis[1]) / reach * .8 + .42
            tones = self.tone(shade, len(colors) - 1, bias)
        return self.paint(mask, tones, colors, outline, clip)

    def line(self, a, b, color, width=1.0, clip=None):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length2 = dx * dx + dy * dy or 1e-6
        t = np.clip(((self.xx - a[0]) * dx + (self.yy - a[1]) * dy) / length2, 0, 1)
        d = np.hypot(self.xx - (a[0] + t * dx), self.yy - (a[1] + t * dy))
        mask = d <= width / 2 + .08
        if clip is not None:
            mask &= clip
        self.px[mask] = (*color, 255)
        return mask

    def path(self, points, color, width=1.0, clip=None):
        for a, b in zip(points, points[1:]):
            self.line(a, b, color, width, clip)

    def dot(self, x, y, color, w=1, h=1):
        x, y = int(round(x)), int(round(y))
        x0, y0, x1, y1 = max(0, x), max(0, y), min(self.w, x + w), min(self.h, y + h)
        if x1 > x0 and y1 > y0:
            self.px[y0:y1, x0:x1] = (*color, 255)

    def alpha(self):
        return self.px[..., 3] > 0

    # -- finishing ----------------------------------------------------------
    def rim(self, color):
        """Recolor only the outermost silhouette outline."""
        solid = self.alpha()
        inner = solid.copy()
        inner[1:] &= solid[:-1]
        inner[:-1] &= solid[1:]
        inner[:, 1:] &= solid[:, :-1]
        inner[:, :-1] &= solid[:, 1:]
        self.px[solid & ~inner] = (*color, 255)

    def image(self) -> Image.Image:
        return Image.fromarray(self.px, 'RGBA')


def bend(a, b, l1, l2, side=1):
    """Two-bone joint: return the elbow or knee between a and b, bending toward side."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = math.hypot(dx, dy) or 1e-6
    d2 = min(d, l1 + l2 - .01)
    k = (l1 * l1 - l2 * l2 + d2 * d2) / (2 * d2)
    h = math.sqrt(max(0, l1 * l1 - k * k)) * side
    ux, uy = dx / d, dy / d
    end = (a[0] + ux * d2, a[1] + uy * d2)
    return (a[0] + ux * k - uy * h, a[1] + uy * k + ux * h), end


def save_indexed(image: Image.Image, path, colors=255):
    """Write a compact palette PNG; pixel art rarely needs more than 255 colors plus transparency."""
    rgba = np.array(image.convert('RGBA'))
    flat = rgba.reshape(-1, 4)
    flat[flat[:, 3] == 0] = 0
    unique = np.unique(flat, axis=0)
    if len(unique) <= 256:
        lut = {tuple(c): i for i, c in enumerate(unique)}
        keys = (flat[:, 0].astype(np.int64) << 24) | (flat[:, 1].astype(np.int64) << 16) \
            | (flat[:, 2].astype(np.int64) << 8) | flat[:, 3]
        ukeys = (unique[:, 0].astype(np.int64) << 24) | (unique[:, 1].astype(np.int64) << 16) \
            | (unique[:, 2].astype(np.int64) << 8) | unique[:, 3]
        index = np.searchsorted(ukeys, keys)
        out = Image.fromarray(index.reshape(rgba.shape[:2]).astype(np.uint8), 'P')
        out.putpalette(unique[:, :3].astype(np.uint8).tobytes())
        out.save(path, optimize=True, transparency=bytes(unique[:, 3].astype(np.uint8)))
        assert lut
        return
    # Too many colors for one palette: keep the most common and snap the rest to the nearest of them.
    colors_, counts = np.unique(flat, axis=0, return_counts=True)
    order = np.argsort(-counts)
    clear = colors_[:, 3] == 0
    keep = np.concatenate([np.flatnonzero(clear), [i for i in order if not clear[i]]]).astype(int)[:256]
    near = keep[np.argmin(((colors_[:, None].astype(int) - colors_[keep][None].astype(int)) ** 2).sum(-1), axis=1)]
    snapped = {tuple(a): colors_[b] for a, b in zip(colors_, near)}
    lookup = np.array([snapped[tuple(c)] for c in unique], dtype=np.uint8)
    _, inverse = np.unique(flat, axis=0, return_inverse=True)
    save_indexed(Image.fromarray(lookup[inverse.ravel()].reshape(rgba.shape), 'RGBA'), path)
