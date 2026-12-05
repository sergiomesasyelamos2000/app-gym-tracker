"""Compose Google Play screenshots: full Android emulator capture inside an Android phone case.

Important: use contain (not cover) so the bottom tab bar is never cropped.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "store-assets" / "screenshots" / "google-play" / "raw"
OUT = ROOT / "store-assets" / "screenshots" / "google-play" / "phone"
OUT.mkdir(parents=True, exist_ok=True)

W, H = 1080, 1920
# Realistic phone size on the canvas (not edge-to-edge)
FRAME_W, FRAME_H = 640, 1340

SLIDES = [
    {
        "src": "01-inicio.png",
        "out": "01-tu-progreso-claro.png",
        "title": "Tu progreso, claro",
        "subtitle": "Resumen semanal y sesiones reales",
    },
    {
        "src": "02-entreno.png",
        "out": "02-rutinas-a-tu-medida.png",
        "title": "Rutinas a tu medida",
        "subtitle": "Organiza tus entrenos como quieras",
    },
    {
        "src": "03-entreno-detalle.png",
        "out": "03-registra-cada-serie.png",
        "title": "Registra cada serie",
        "subtitle": "Pesos, reps y descanso al momento",
    },
    {
        "src": "05-macros.png",
        "out": "04-nutricion-bajo-control.png",
        "title": "Nutrición bajo control",
        "subtitle": "Calorías y macros con tu objetivo",
    },
    {
        "src": "04-nutricion.png",
        "out": "05-coach-nutricion-ava.png",
        "title": "Tu coach de nutrición",
        "subtitle": "Pregunta a Ava y mejora tu dieta",
    },
    {
        "src": "06-perfil.png",
        "out": "06-tu-perfil-evofit.png",
        "title": "Todo en EvoFit",
        "subtitle": "Entreno, nutrición y Premium",
    },
]


def load_font(size: int, bold: bool = False):
    candidates = [
        r"C:\Windows\Fonts\seguisb.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def make_background() -> Image.Image:
    img = Image.new("RGB", (W, H))
    px = img.load()
    top = (124, 58, 196)
    mid = (76, 29, 149)
    bot = (30, 10, 70)
    for y in range(H):
        t = y / (H - 1)
        c = lerp(top, mid, t / 0.45) if t < 0.45 else lerp(mid, bot, (t - 0.45) / 0.55)
        for x in range(W):
            px[x, y] = c

    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for cx, cy, r, color in [
        (180, 220, 260, (180, 120, 255, 55)),
        (920, 380, 220, (255, 180, 255, 35)),
        (200, 1600, 280, (90, 40, 180, 45)),
        (900, 1500, 240, (140, 90, 230, 40)),
    ]:
        od.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
    overlay = overlay.filter(ImageFilter.GaussianBlur(80))
    return Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")


def rounded_mask(size, radius: int) -> Image.Image:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255
    )
    return mask


def fit_contain(im: Image.Image, box, fill=(0, 0, 0)) -> Image.Image:
    """Scale full screenshot into box without cropping (letterbox if needed)."""
    bw, bh = box
    scale = min(bw / im.width, bh / im.height)
    nw, nh = max(1, int(im.width * scale + 0.5)), max(1, int(im.height * scale + 0.5))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (bw, bh), fill)
    canvas.paste(resized, ((bw - nw) // 2, (bh - nh) // 2))
    return canvas


def wrap_lines(draw, text, font, max_width):
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font) <= max_width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines or [text]


def draw_android_case(
    canvas: Image.Image,
    shot: Image.Image,
    frame_x: int,
    frame_y: int,
) -> Image.Image:
    """Android phone chassis with punch-hole camera; full capture inside."""
    outer_r = 52
    bezel = 14
    screen_w = FRAME_W - bezel * 2
    screen_h = FRAME_H - bezel * 2
    screen_r = 40

    base = canvas.convert("RGBA")

    # Soft shadow
    shadow = Image.new("RGBA", (FRAME_W + 120, FRAME_H + 120), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (35, 45, FRAME_W + 85, FRAME_H + 95),
        radius=outer_r + 10,
        fill=(0, 0, 0, 115),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    base.alpha_composite(shadow, (frame_x - 60, frame_y - 30))

    # Chassis
    body = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    bd.rounded_rectangle(
        (0, 0, FRAME_W - 1, FRAME_H - 1),
        radius=outer_r,
        fill=(28, 28, 30, 255),
    )
    bd.rounded_rectangle(
        (3, 3, FRAME_W - 4, FRAME_H - 4),
        radius=outer_r - 2,
        fill=(12, 12, 14, 255),
    )
    bd.rounded_rectangle(
        (0, 0, FRAME_W - 1, FRAME_H - 1),
        radius=outer_r,
        outline=(120, 120, 128, 220),
        width=2,
    )
    base.alpha_composite(body, (frame_x, frame_y))

    # Full screenshot, no crop — keep bottom tabs
    # Prefer matching the dark letterbox to the app status area; use near-black
    screen_rgb = fit_contain(shot.convert("RGB"), (screen_w, screen_h), fill=(8, 8, 10))
    screen = screen_rgb.convert("RGBA")
    screen.putalpha(rounded_mask((screen_w, screen_h), screen_r))
    base.alpha_composite(screen, (frame_x + bezel, frame_y + bezel))

    # Screen rim
    rim = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle(
        (bezel - 1, bezel - 1, bezel + screen_w, bezel + screen_h),
        radius=screen_r,
        outline=(255, 255, 255, 28),
        width=2,
    )
    base.alpha_composite(rim, (frame_x, frame_y))

    # Punch-hole camera (Android style, top center)
    hole = Image.new("RGBA", base.size, (0, 0, 0, 0))
    hd = ImageDraw.Draw(hole)
    hx = frame_x + FRAME_W // 2
    hy = frame_y + bezel + 18
    r = 9
    hd.ellipse((hx - r - 2, hy - r - 2, hx + r + 2, hy + r + 2), fill=(0, 0, 0, 255))
    hd.ellipse((hx - r, hy - r, hx + r, hy + r), fill=(18, 22, 35, 255))
    hd.ellipse((hx - 3, hy - 3, hx + 3, hy + 3), fill=(55, 80, 130, 180))
    base.alpha_composite(hole)

    # Side buttons
    buttons = Image.new("RGBA", base.size, (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(buttons)
    metal = (75, 75, 82, 255)
    bdraw.rounded_rectangle(
        (frame_x - 8, frame_y + 220, frame_x + 1, frame_y + 310),
        radius=3,
        fill=metal,
    )
    bdraw.rounded_rectangle(
        (frame_x - 8, frame_y + 330, frame_x + 1, frame_y + 430),
        radius=3,
        fill=metal,
    )
    bdraw.rounded_rectangle(
        (frame_x + FRAME_W - 1, frame_y + 280, frame_x + FRAME_W + 8, frame_y + 420),
        radius=3,
        fill=metal,
    )
    base.alpha_composite(buttons)

    return base.convert("RGB")


def compose(slide: dict) -> Path:
    canvas = make_background()
    draw = ImageDraw.Draw(canvas)
    title_font = load_font(64, bold=True)
    sub_font = load_font(28, bold=False)

    y = 88
    for line in wrap_lines(draw, slide["title"], title_font, W - 100):
        tw = draw.textlength(line, font=title_font)
        draw.text(((W - tw) / 2 + 2, y + 3), line, fill=(20, 8, 40), font=title_font)
        draw.text(((W - tw) / 2, y), line, fill=(255, 255, 255), font=title_font)
        y += 74

    y += 4
    for line in wrap_lines(draw, slide["subtitle"], sub_font, W - 120):
        tw = draw.textlength(line, font=sub_font)
        draw.text(((W - tw) / 2, y), line, fill=(228, 216, 255), font=sub_font)
        y += 40

    frame_x = (W - FRAME_W) // 2
    frame_y = min(max(y + 40, 300), H - FRAME_H - 60)

    shot = Image.open(RAW / slide["src"])
    canvas = draw_android_case(canvas, shot, frame_x, frame_y)

    out_path = OUT / slide["out"]
    canvas.save(out_path, "PNG", optimize=True)
    print(f"wrote {out_path} (shot {shot.size})")
    return out_path


def main() -> None:
    for slide in SLIDES:
        src = RAW / slide["src"]
        if not src.exists():
            raise SystemExit(f"Missing raw capture: {src}")
        compose(slide)
    print(f"done -> {OUT}")


if __name__ == "__main__":
    main()
