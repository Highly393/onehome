"""Builds OneHome Instagram story cards (1080x1920 JPEG) from app screenshots.

Usage: python3 social/tools/make_stories.py social/screens social/screens/logo.png social/stories
Each card: kicker, a two-line hook, one screenshot in a phone frame, and a prompt line.
Add new cards to STORIES with a new id; never reuse an id that was already posted.
"""
# OneHome is NOT end-to-end encrypted (removed 2026-12-23). Never write that it is, never mention a
# safe phrase or say nobody else can read it. See "Privacy wording" in social/RUNBOOK.md.
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SCREENS, LOGO, OUT = sys.argv[1:4]
W, H = 1080, 1920
BG = (11, 11, 13); FG = (245, 245, 247); MUTED = (150, 151, 160)
ORANGE = (232, 97, 60); BLUE = (143, 192, 255)
F = "/usr/share/fonts/opentype/inter/"
def font(n, s): return ImageFont.truetype(F + n, s)

# id: (kicker, [line1, line2], screen, prompt)
STORIES = {
    "s01-tasks":    ("TASKS", ["Who's doing", "what? Sorted."], "tasks", "Who forgets their chores in your house?"),
    "s02-lists":    ("SHARED LISTS", ["One list.", "Everyone shops it."], "lists", "Milk, eggs, bread... what's always missing?"),
    "s03-calendar": ("FAMILY CALENDAR", ["Every plan,", "one calendar."], "calendar", "How many activities a week? Be honest"),
    "s04-meals":    ("MEAL PLANNER", ["A week of meals", "in one tap."], "meals", "What's on the menu tonight?"),
    "s05-vote":     ("FAMILY VOTE", ["Dinner, decided", "together."], "votes", "Biryani or pasta?"),
    "s06-rewards":  ("CHORE REWARDS", ["Chores kids", "actually want to do."], "child", "Best reward for kids: screen time or ice cream?"),
    "s07-ai":       ("ONEHOME AI", ["Just say it.", "It's sorted."], "aievent", "What would you ask it first?"),
    "s08-snap":     ("SNAP A DOCUMENT", ["School letter?", "Snap it."], "snapres", "How many school letters this week?"),
    "s16-chat":     ("FAMILY CHAT", ["Just for family.", "Forms and all."], "chatdocs", "Is your family group chat chaos?"),
    "s10-map":      ("FAMILY MAP", ["Know they", "got home."], "map", "Only when they choose to share"),
    "s11-memories": ("MEMORIES", ["Your best days,", "kept together."], "mem", "Favourite family memory this year?"),
    "s12-weather":  ("WEATHER", ["Today's sky,", "with family tips."], "weather", "Beach day or indoor day?"),
    "s17-invite":   ("YOUR HOME", ["Your family,", "by invitation."], "home", "Who would you invite first?"),
    "s14-home":     ("ONE HOME SCREEN", ["Your whole family", "at a glance."], "home", "Coming soon. Follow for the launch"),
}

def bg():
    g = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(g)
    d.ellipse((W - 750, -400, W + 400, 700), fill=(40, 58, 88))
    d.ellipse((-450, H - 650, 550, H + 400), fill=(60, 30, 22))
    return g.filter(ImageFilter.GaussianBlur(180))

def rounded(img, r):
    m = Image.new("L", img.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, *img.size), r, fill=255)
    out = Image.new("RGBA", img.size); out.paste(img, (0, 0), m); return out

logo = Image.open(LOGO).convert("RGBA")
os.makedirs(OUT, exist_ok=True)
if len(sys.argv) > 4: STORIES = {k: STORIES[k] for k in sys.argv[4:]}
for sid, (kicker, lines, screen, prompt) in STORIES.items():
    img = bg(); d = ImageDraw.Draw(img)
    lw = 130; l = logo.resize((lw, int(logo.height * lw / logo.width)), Image.LANCZOS)
    img.paste(l, ((W - lw) // 2, 150), l)
    kf = font("Inter-Medium.otf", 36)
    d.text(((W - d.textlength(kicker, font=kf)) / 2, 330), kicker, font=kf, fill=ORANGE)
    big = font("InterDisplay-Bold.otf", 96); y = 390
    for i, ln in enumerate(lines):
        d.text(((W - d.textlength(ln, font=big)) / 2, y), ln, font=big, fill=FG if i == 0 else BLUE); y += 112
    s = Image.open(os.path.join(SCREENS, screen + ".png")).convert("RGB")
    sh = 1020; sw = int(s.width * sh / s.height)
    if sw > 620: sw = 620; sh = int(s.height * sw / s.width)
    s = rounded(s.resize((sw, sh), Image.LANCZOS), 48)
    top = 660
    shadow = Image.new("RGBA", (sw + 80, sh + 80), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((40, 40, sw + 40, sh + 40), 56, fill=(0, 0, 0, 170))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    img.paste(shadow, ((W - sw) // 2 - 40, top - 20), shadow)
    img.paste(s, ((W - sw) // 2, top), s)
    pf = font("Inter-Medium.otf", 40)
    d.rounded_rectangle((90, H - 210, W - 90, H - 110), 50, fill=(28, 28, 32))
    d.text(((W - d.textlength(prompt, font=pf)) / 2, H - 182), prompt, font=pf, fill=FG)
    img.save(os.path.join(OUT, sid + ".jpg"), "JPEG", quality=88)
    print(sid)
