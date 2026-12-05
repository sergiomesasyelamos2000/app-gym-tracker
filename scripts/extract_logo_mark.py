"""Extract EF glyph from app icon and save brand-purple transparent mark."""

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "icon.png"
OUT = ROOT / "assets" / "logo-mark.png"
BRAND = np.array([0x6C, 0x3B, 0xAA], dtype=np.uint8)


def main() -> None:
    img = Image.open(SRC).convert("RGBA")
    arr = np.array(img)
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    a = arr[:, :, 3].astype(np.int16)
    lum = (r + g + b) / 3.0

    # Purple app-icon fill (exclude from glyph)
    is_purple = (b > r) & (r > 60) & (b > 140) & (lum < 205)

    # Light glyph + soft AA shading (not purple)
    is_glyph = (
        (lum > 145)
        & (a > 180)
        & ~is_purple
        & (np.abs(r - g) < 55)
        & (np.abs(g - b) < 55)
    )

    strength = np.clip((lum - 130) / (255 - 130), 0, 1)
    mask = is_glyph.astype(np.float32) * strength.astype(np.float32)

    # Keep the two largest blobs (E/bicep + F make the monogram)
    try:
        from scipy import ndimage

        labeled, n = ndimage.label(mask > 0.2)
        if n:
            sizes = [
                (i, float(ndimage.sum(mask > 0.2, labeled, [i])[0]))
                for i in range(1, n + 1)
            ]
            sizes.sort(key=lambda item: item[1], reverse=True)
            keep_ids = {item[0] for item in sizes[:2]}
            keep = np.isin(labeled, list(keep_ids))
            mask = mask * keep
            print(f"components={n} kept={sorted(keep_ids)} sizes={sizes[:2]}")
    except Exception as exc:  # noqa: BLE001
        print(f"skip connected-components: {exc}")

    ys, xs = np.where(mask > 0.15)
    if len(xs) == 0:
        raise SystemExit("No glyph pixels found")

    pad = 28
    y0, y1 = max(0, int(ys.min()) - pad), min(arr.shape[0], int(ys.max()) + pad + 1)
    x0, x1 = max(0, int(xs.min()) - pad), min(arr.shape[1], int(xs.max()) + pad + 1)
    print(f"crop=({x0},{y0})-({x1},{y1}) pixels={len(xs)}")

    cropped = mask[y0:y1, x0:x1]
    out_arr = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
    out_arr[:, :, 0] = BRAND[0]
    out_arr[:, :, 1] = BRAND[1]
    out_arr[:, :, 2] = BRAND[2]
    out_arr[:, :, 3] = (np.clip(cropped, 0, 1) * 255).astype(np.uint8)

    alpha = out_arr[:, :, 3]
    ys2, xs2 = np.where(alpha > 8)
    pad2 = 12
    y0t = max(0, int(ys2.min()) - pad2)
    y1t = min(out_arr.shape[0], int(ys2.max()) + pad2 + 1)
    x0t = max(0, int(xs2.min()) - pad2)
    x1t = min(out_arr.shape[1], int(xs2.max()) + pad2 + 1)
    mark = Image.fromarray(out_arr[y0t:y1t, x0t:x1t], "RGBA")

    w, h = mark.size
    side = max(w, h)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(mark, ((side - w) // 2, (side - h) // 2), mark)
    square = square.resize((512, 512), Image.Resampling.LANCZOS)
    square.save(OUT)
    opaque = float((np.array(square)[:, :, 3] > 10).mean())
    print(f"saved {OUT} opaque={opaque:.3f}")


if __name__ == "__main__":
    main()
