# make_icons.py draws FontSwap's toolbar icons with Pillow (Python's image library).
# Run it again after tweaking colours:  python tools/make_icons.py
#
# Concept: a type specimen "Aa", the classic way font foundries show a typeface.
# The capital A is set in a serif (Georgia) and the lowercase a in JetBrains Mono,
# so the icon itself shows one font being swapped for another.
#   ON  = white A, violet a, on near-black (lit up)
#   OFF = both letters dim grey on dark grey (greyed out)
# Each is drawn big (512px) and shrunk, which gives smoother edges than
# drawing at 16px directly.

import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "fontswap", "icons")
SERIF = r"C:\Windows\Fonts\georgiab.ttf"  # Georgia Bold, ships with Windows
MONO = os.path.join(os.environ["LOCALAPPDATA"], "Microsoft", "Windows", "Fonts", "JetBrainsMono-Bold.ttf")
BIG = 512
SIZES = [16, 32, 48, 128]  # sizes Chrome asks for (toolbar, menus, store)


def draw_icon(bg, cap_ink, low_ink):
    icon = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
    d = ImageDraw.Draw(icon)
    d.rounded_rectangle((0, 0, BIG - 1, BIG - 1), radius=int(BIG * 0.22), fill=bg)

    size = int(BIG * 0.62)
    serif = ImageFont.truetype(SERIF, size)
    mono = ImageFont.truetype(MONO, size)

    # Measure both letters, then centre the pair as one word.
    # anchor="ls" = left edge, sitting on the baseline, so both share a baseline.
    gap = int(BIG * 0.01)
    a_box = d.textbbox((0, 0), "A", font=serif, anchor="ls")
    b_box = d.textbbox((0, 0), "a", font=mono, anchor="ls")
    a_w, b_w = a_box[2] - a_box[0], b_box[2] - b_box[0]
    total = a_w + gap + b_w
    x = (BIG - total) / 2
    # The capital's height sets the vertical centre (its top is a_box[1], above the baseline).
    baseline = (BIG - a_box[1]) / 2

    d.text((x - a_box[0], baseline), "A", font=serif, fill=cap_ink, anchor="ls")
    d.text((x + a_w + gap - b_box[0], baseline), "a", font=mono, fill=low_ink, anchor="ls")
    return icon


def save(icon, name):
    for s in SIZES:
        icon.resize((s, s), Image.LANCZOS).save(os.path.join(OUT, f"{name}-{s}.png"))


os.makedirs(OUT, exist_ok=True)
save(draw_icon((17, 17, 19, 255), (250, 250, 250, 255), (139, 116, 255, 255)), "on")
save(draw_icon((58, 58, 62, 255), (128, 128, 134, 255), (128, 128, 134, 255)), "off")
print("icons written to", os.path.normpath(OUT))
