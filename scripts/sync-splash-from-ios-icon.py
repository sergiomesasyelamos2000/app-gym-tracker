"""Bake native splash logos from assets/ios-icon.png."""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "ios-icon.png"
BG = (255, 255, 255, 255)

ANDROID_SIZES = {
    "drawable-mdpi": 288,
    "drawable-hdpi": 432,
    "drawable-xhdpi": 576,
    "drawable-xxhdpi": 864,
    "drawable-xxxhdpi": 1152,
}


def fit_on_canvas(src: Image.Image, size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), BG)
    fitted = src.copy()
    fitted.thumbnail((size, size), Image.Resampling.LANCZOS)
    x = (size - fitted.width) // 2
    y = (size - fitted.height) // 2
    canvas.alpha_composite(fitted, (x, y))
    return canvas.convert("RGBA")


def main() -> None:
    src = Image.open(SRC).convert("RGBA")

    # Keep Expo asset in sync for any leftover references.
    splash_asset = fit_on_canvas(src, max(src.size))
    splash_asset.save(ROOT / "assets" / "splash-icon.png")

    android_res = ROOT / "android" / "app" / "src" / "main" / "res"
    for folder, size in ANDROID_SIZES.items():
        out = android_res / folder / "splashscreen_logo.png"
        fit_on_canvas(src, size).save(out)
        print(f"wrote {out.relative_to(ROOT)} ({size}x{size})")

    ios_set = (
        ROOT
        / "ios"
        / "EvoFit"
        / "Images.xcassets"
        / "SplashScreenLegacy.imageset"
    )
    ios_img = fit_on_canvas(src, 1536)
    for name in ("image.png", "image@2x.png", "image@3x.png"):
        out = ios_set / name
        ios_img.save(out)
        print(f"wrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
