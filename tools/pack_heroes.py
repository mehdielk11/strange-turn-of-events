"""Packs the painted parts of the two heroes into public/art/heroes.webp, and writes src/render/heroAtlas.ts with the
place of each part and its joints, and with how light all pictures are. Run it from the project's folder after a change to a picture or to the table below:

    python tools/pack_heroes.py

Needs Pillow. The game's build does not need it: both results are committed.
"""

import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance

SOURCE = Path("art-source")
PICTURE = Path("public/art/heroes.webp")
TABLE = Path("src/render/heroAtlas.ts")

# Pixels in the atlas for each unit of the drawing; there are 100 units to the metre. A hero is about 400 pixels tall.
DETAIL = 5
GAP = 4
# The heroes have to stand out from the night, so they are painted a little lighter than they came.
LIGHTER = {"wren": 1.24, "bodkin": 1.3}
BACKDROPS = ["tower", "tower-low", "belfry", "cellar", "dawn"]

# Places are pixels in the picture. `at` is the joint by which a part hangs and `to` the next one, or the end of what is
# soft. `long` is how many units lie between them. Without `to`, `scale` says how many units a pixel is.
# `keep` cuts out a piece: the outline of what stays. `round` rounds off a cut at a joint: middle and radius.
PARTS = {
    "wren": {
        "head": dict(file="wren-head", at=(272, 365), scale=0.075),
        "hat": dict(file="wren-hat", at=(330, 220), to=(150, 20), scale=0.076),
        "torso": dict(file="wren-torso", at=(208, 520), to=(205, 95), long=25),
        "cloak": dict(file="wren-cloak", at=(425, 80), to=(290, 590), scale=0.064),
        "cape": dict(
            file="wren-cloak", at=(425, 80), scale=0.064,
            keep=[(180, 0), (568, 0), (568, 235), (548, 243), (524, 262), (508, 268), (497, 225), (478, 160), (463, 140), (452, 180),
                  (438, 268), (425, 275), (392, 262), (378, 235), (372, 258), (330, 248), (300, 232), (296, 214), (275, 224), (248, 212), (205, 228), (180, 215)],
        ),
        "upper": dict(file="wren-upper-arm", at=(78, 50), to=(64, 215), long=12.5, keep=[(0, 0), (144, 0), (144, 215), (0, 215)], round=((68, 215), 44)),
        "fore": dict(file="wren-forearm", at=(62, 195), to=(158, 385), long=13, keep=[(0, 195), (204, 195), (204, 436), (0, 436)], round=((62, 195), 45)),
        "thigh": dict(file="wren-thigh", at=(76, 52), to=(56, 285), long=15.5),
        "shin": dict(file="wren-lower-leg", at=(88, 215), to=(66, 505), long=15.5, keep=[(0, 215), (248, 215), (248, 400), (110, 440), (0, 440)], round=((88, 215), 45)),
        "foot": dict(file="wren-lower-leg", at=(66, 505), scale=0.059, keep=[(0, 398), (22, 428), (55, 421), (92, 434), (100, 416), (135, 400), (248, 440), (248, 632), (0, 632)]),
        "lantern": dict(file="wren-lantern", at=(88, 14), to=(90, 350), long=21),
    },
    "bodkin": {
        "head": dict(file="bodkin-head", at=(172, 372), scale=0.06),
        "hat": dict(file="bodkin-plume", at=(258, 170), to=(20, 120), scale=0.068),
        "torso": dict(file="bodkin-torso", at=(215, 612), to=(228, 96), long=30),
        "shoulder": dict(file="bodkin-shoulder", at=(135, 130), to=(72, 268), scale=0.058),
        "upper": dict(file="bodkin-upper-arm", at=(66, 66), to=(66, 345), long=16),
        "fore": dict(file="bodkin-forearm", at=(104, 62), to=(125, 470), long=20),
        "thigh": dict(file="bodkin-thigh", at=(82, 62), to=(76, 390), long=21),
        "shin": dict(file="bodkin-lower-leg", at=(110, 100), to=(72, 522), long=26, keep=[(0, 0), (328, 0), (328, 200), (140, 500), (112, 532), (78, 560), (54, 562), (14, 524), (0, 500)]),
        "foot": dict(file="bodkin-lower-leg", at=(72, 522), scale=0.0616, keep=[(0, 540), (30, 505), (120, 500), (328, 520), (328, 632), (0, 632)]),
    },
}


def cut(part):
    picture = Image.open(SOURCE / f"{part['file']}.png").convert("RGBA")
    if "keep" in part:
        mask = Image.new("L", picture.size, 0)
        draw = ImageDraw.Draw(mask)
        draw.polygon(part["keep"], fill=255)
        if "round" in part:
            (x, y), r = part["round"]
            draw.ellipse((x - r, y - r, x + r, y + r), fill=255)
        picture.putalpha(ImageChops.multiply(picture.getchannel("A"), mask))
    return picture


def lighter(picture, by):
    alpha = picture.getchannel("A")
    picture = ImageEnhance.Color(ImageEnhance.Brightness(picture.convert("RGB")).enhance(by)).enhance(1.08)
    picture.putalpha(alpha)
    return picture


def sorted_colors(picture, w, h):
    """Colours of a picture made as small as that, from the darkest to the lightest, without what is transparent."""
    small = picture.convert("RGBA").resize((w, h), Image.BOX).tobytes()
    colors = [tuple(small[i : i + 3]) for i in range(0, len(small), 4) if small[i + 3] > 200]
    return sorted(colors, key=lambda c: 0.2126 * (c[0] / 255) ** 2.2 + 0.7152 * (c[1] / 255) ** 2.2 + 0.0722 * (c[2] / 255) ** 2.2)


def code(color):
    return "0x%02x%02x%02x" % tuple(color)


def main():
    pieces = []
    for hero, parts in PARTS.items():
        for name, part in parts.items():
            picture = lighter(cut(part), LIGHTER[hero])
            at, to = part["at"], part.get("to")
            units = part.get("scale") or part["long"] / ((to[0] - at[0]) ** 2 + (to[1] - at[1]) ** 2) ** 0.5
            left, top, right, bottom = picture.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
            size = units * DETAIL
            w, h = max(1, round((right - left) * size)), max(1, round((bottom - top) * size))
            small = picture.crop((left, top, right, bottom)).convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
            joint = lambda p: [round((p[0] - left) * size, 1), round((p[1] - top) * size, 1)]
            pieces.append((hero, name, small, joint(at), joint(to) if to else None))

    # Rows of pieces, the tallest first.
    width, x, y, row = 1024, 0, 0, 0
    places = {}
    for hero, name, small, at, to in sorted(pieces, key=lambda p: -p[2].height):
        if x + small.width > width:
            x, y, row = 0, y + row + GAP, 0
        places[hero, name] = (x, y)
        x, row = x + small.width + GAP, max(row, small.height)
    atlas = Image.new("RGBA", (width, y + row))
    table = {hero: {} for hero in PARTS}
    for hero, name, small, at, to in pieces:
        place = places[hero, name]
        atlas.paste(small, place)
        table[hero][name] = {"frame": [*place, *small.size], "from": at, **({"to": to} if to else {})}
    atlas.save(PICTURE, quality=88, alpha_quality=90, method=6)

    lines = [f"  {hero}: {{\n" + "".join(f"    {n}: {json.dumps(p)},\n" for n, p in parts.items()) + "  },\n" for hero, parts in table.items()]
    heroes = {}
    for hero in PARTS:
        # Each part counts by its size.
        strip = Image.new("RGBA", (width, y + row))
        for h, name, small, at, to in pieces:
            if h == hero and name != "cape":
                strip.paste(small, places[h, name])
        colors = sorted_colors(strip, strip.width // 4, strip.height // 4)
        heroes[hero] = colors[len(colors) // 2]
    backdrops = {}
    for name in BACKDROPS:
        colors = sorted_colors(Image.open(PICTURE.parent / f"{name}.webp"), 96, 54)
        backdrops[name] = [colors[len(colors) * share // 100] for share in (50, 75)]
    light = "".join(f"  {hero}: {code(c)},\n" for hero, c in heroes.items())
    dark = "".join(f"  '{name}': [{', '.join(map(code, cs))}],\n" for name, cs in backdrops.items())
    TABLE.write_text(
        "/** Made by `tools/pack_heroes.py`, which has the table to change. */\n\n"
        "/** A part's place in the picture: x, y, width and height; and its joints in there. All in pixels. */\n"
        "export type Piece = { frame: number[]; from: number[]; to?: number[] };\n\n"
        "/** Pixels for each unit of the drawing. */\n"
        f"export const DETAIL = {DETAIL};\n\n"
        f"export const ATLAS = {{\n{''.join(lines)}}} satisfies Record<string, Record<string, Piece>>;\n\n"
        "/** Half of a hero is lighter than this, and half darker. */\n"
        f"export const HERO_TONES = {{\n{light}}};\n\n"
        "/** Half of a backdrop is darker than the first colour, and three quarters of it than the second. */\n"
        f"export const BACKDROP_TONES = {{\n{dark}}};\n",
        encoding="utf-8", newline="\n",
    )
    print(f"{PICTURE}: {atlas.size[0]} x {atlas.size[1]}, {PICTURE.stat().st_size // 1024} KB")


main()
