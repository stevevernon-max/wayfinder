"""Calculate sRGB contrast for opaque tokens. This does not inspect rendered pixels."""
import argparse
import re


def luminance(h):
    if not re.fullmatch(r"#?[0-9a-fA-F]{6}", h):
        raise ValueError("Use a six-digit opaque colour, with transparency already composited")
    h = h.lstrip("#")
    def channel(pos):
        v = int(h[pos:pos+2], 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126*channel(0) + 0.7152*channel(2) + 0.0722*channel(4)


def ratio(first, second):
    a, b = sorted([luminance(first), luminance(second)])
    return (b + 0.05)/(a + 0.05)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("foreground")
    parser.add_argument("background")
    parser.add_argument("--graphic", action="store_true")
    args = parser.parse_args()
    threshold = 3 if args.graphic else 4.5
    try:
        value = ratio(args.foreground, args.background)
    except ValueError as exc:
        parser.error(str(exc))
    print(f"{value:.3f}:1 against {threshold}:1", "meets target" if value >= threshold else "review")
    raise SystemExit(int(value < threshold))
