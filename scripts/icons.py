# Draws the extension icons from the same pixel map the game uses (needs Pillow).
from PIL import Image, ImageDraw

ORANGE, DARK = "#d46b51", "#2a1712"
BODY = [(7,0,1,1),(7,1,1,1),(8,0,1,1),(5,2,4,1),(4,3,6,1),(3,4,8,6),(4,10,6,1),(1,7,2,1),(11,7,2,1),(4,11,2,2),(8,11,2,2)]
EYES = [(5,5,1,2),(9,5,1,2)]

# 14 x 13 art, centred on a square
art = Image.new("RGBA", (14, 14), (0, 0, 0, 0))
d = ImageDraw.Draw(art)
for colour, rects in ((ORANGE, BODY), (DARK, EYES)):
    for x, y, w, h in rects:
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=colour)

# size: scale of one art pixel
for size, k in ((16, 1), (32, 2), (48, 3), (128, 8)):
    icon = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    big = art.resize((14 * k, 14 * k), Image.NEAREST)
    icon.paste(big, ((size - 14 * k) // 2, (size - 13 * k) // 2))
    icon.save(f"extension/icons/{size}.png")
