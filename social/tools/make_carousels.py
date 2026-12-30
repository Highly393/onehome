"""Builds OneHome Instagram carousel slides (1080x1350 JPEG) from app screenshots.

Usage: python3 make_carousels.py social/screens social/screens/logo.png <out_dir>
"""
# OneHome is NOT end-to-end encrypted (removed 2026-12-23). Never write that it is, never mention a
# safe phrase or say nobody else can read it. See "Privacy wording" in social/RUNBOOK.md.
import json, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SCREENS, LOGO, OUT = sys.argv[1:4]
W, H = 1080, 1350
BG = (11, 11, 13)
FG = (245, 245, 247)
MUTED = (150, 151, 160)
ORANGE = (232, 97, 60)
BLUE = (143, 192, 255)
F = "/usr/share/fonts/opentype/inter/"
def font(name, size): return ImageFont.truetype(F + name, size)

# id: (kicker, headline lines, sub, [(screen, caption), ...])
CAROUSELS = {
    "before-midnight": ("LAST DAYS OF 2026", ["4 things to do", "before midnight."], "A ten minute family wrap-up, before the new year begins.",
                 [("mem", "1. Save your favourite day of the year"), ("tasks", "2. Tick off the job you keep putting off"), ("child", "3. Let the kids claim a reward"), ("calendar", "4. Add your first plan of 2027")]),
    "school-bag": ("BEFORE SCHOOL STARTS", ["What's hiding in", "the school bag?"], "4 things every parent finds at the bottom, and where they go instead.",
                 [("snapres", "The crumpled letter? Just snap it"), ("chatdocs", "The trip form? Send it in the family chat"), ("calendar", "The swim kit? Check the calendar"), ("aishop", "The empty lunchbox? Just tell the AI")]),
    "ai":       ("ONEHOME AI", ["Just say it.", "It's sorted."], "Type or say what you need. OneHome AI adds the event, the shopping, the reminder.",
                 [("ai", "Ask anything about your family's week"), ("aievent", "\"Dentist for Adam, Tuesday 4pm\" becomes an event"), ("aishop", "\"Add milk, eggs and bread\" lands on the list")]),
    "vote":     ("FAMILY VOTE", ["What's for", "dinner?"], "Stop the 6pm debate. Everyone votes, the family decides.",
                 [("vote", "Suggest a dish, everyone votes"), ("votekid", "Kids get a say too")]),
    "rewards":  ("CHORE REWARDS", ["Chores that", "kids want to do."], "Points for every job done. Treats they choose. Parents approve.",
                 [("child", "Kids see their points and claim rewards"), ("parent", "Parents approve with one tap")]),
    "snap":     ("SNAP A DOCUMENT", ["School letter?", "Snap it."], "OneHome reads it and adds the dates and to-dos for you.",
                 [("snapres", "Dates and tasks, added in one tap")]),
    "memories": ("FAMILY MEMORIES", ["Your best days,", "kept together."], "Photos from trips and weekends, shared only with your family.",
                 [("mem", "A private album for the whole family")]),
    "roles":    ("FOR EVERY AGE", ["One app.", "A view for each."], "Kids see their jobs and points. Parents see what needs an OK. Everyone gets a say.",
                 [("child", "Kids see their own points and rewards"), ("parent", "Parents approve what's done"), ("votekid", "Everyone votes on dinner")]),
    "chatdocs": ("FAMILY CHAT", ["The family chat,", "finally organised."], "Share forms, budgets and plans right where you talk.",
                 [("chatdocs", "Send PDFs, Word and Excel files in chat"), ("chat", "Plans and quick questions, all in one chat")]),
    "home":     ("ONE HOME SCREEN", ["Your whole family,", "at a glance."], "Who's home, what's next, what's for dinner. One screen.",
                 [("home", "Everything today, in one place"), ("homedark", "Beautiful in dark mode too")]),
    "meals":    ("MEAL PLANNER", ["A week of meals,", "in one tap."], "Fitted to everyone's diet. Indian, Arabic, healthy and more.",
                 [("meals", "Plans that fit the whole family"), ("lists", "Ingredients go straight to the list")]),
    "calendar": ("FAMILY CALENDAR", ["One calendar.", "Every plan."], "Swimming lessons, dentist visits, school trips. All in one place.",
                 [("calendar", "Everyone's plans, side by side"), ("tasks", "Plus tasks for who's doing what")]),
    "map":      ("FAMILY MAP", ["Know they", "got home."], "See where the family is, only when they choose to share.",
                 [("map", "Exact or approximate, your choice"), ("weather", "Plus the day's forecast with family tips")]),
    "tasks":    ("TASKS", ["Who's doing", "what? Sorted."], "Everyone's jobs in one place: what's due, what's overdue, what's done.",
                 [("tasks", "Everyone's jobs, with what's overdue"), ("child", "Kids see their jobs and points")]),
    "lists":    ("SHARED LISTS", ["One list.", "Everyone shops it."], "No more lost \"grab milk\" texts. Add it once, the whole family sees it.",
                 [("lists", "One list the whole family adds to"), ("aishop", "Or just tell OneHome AI what to add")]),
    "weather":  ("WEATHER", ["Know the day", "before it starts."], "The day's forecast with family tips, right in the app.",
                 [("weather", "The day's forecast with family tips")]),
    "everything": ("ALL IN ONE", ["Ten apps.", "Or OneHome."], "Chat, map, calendar, meals, lists, rewards, memories and more.",
                 [("more", "Everything your family needs"), ("home", "Everyone. One home.")]),
}

def wrap(draw, text, fnt, maxw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=fnt) <= maxw: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def glow(img):
    g = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(g)
    d.ellipse((W - 700, -350, W + 350, 600), fill=(40, 58, 88))
    d.ellipse((-400, H - 500, 500, H + 400), fill=(60, 30, 22))
    return g.filter(ImageFilter.GaussianBlur(160))

logo = Image.open(LOGO).convert("RGBA")
def paste_logo(img, width, y, center=True):
    l = logo.resize((width, int(logo.height * width / logo.width)), Image.LANCZOS)
    x = (W - width) // 2 if center else 80
    img.paste(l, (x, y), l)

def cover(kicker, lines, sub, n):
    img = glow(None); d = ImageDraw.Draw(img)
    paste_logo(img, 150, 90, center=False)
    d.text((80, 470), kicker, font=font("Inter-Medium.otf", 34), fill=ORANGE)
    big = font("InterDisplay-Bold.otf", 112); y = 530
    for i, ln in enumerate(lines):
        d.text((76, y), ln, font=big, fill=FG if i == 0 else BLUE); y += 130
    y += 30
    for ln in wrap(d, sub, font("Inter-Regular.otf", 40), W - 160):
        d.text((80, y), ln, font=font("Inter-Regular.otf", 40), fill=MUTED); y += 56
    d.text((80, H - 120), f"Swipe  →   {n} screen{"" if n == 1 else "s"}", font=font("Inter-Medium.otf", 30), fill=MUTED)
    return img

def screen_slide(name, caption, i, n):
    img = glow(None); d = ImageDraw.Draw(img)
    fnt = font("InterDisplay-SemiBold.otf", 50); y = 80
    for ln in wrap(d, caption, fnt, W - 160):
        tw = d.textlength(ln, font=fnt); d.text(((W - tw) / 2, y), ln, font=fnt, fill=FG); y += 62
    shot = Image.open(os.path.join(SCREENS, name + ".png")).convert("RGB")
    sh = H - y - 150; sw = int(shot.width * sh / shot.height)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    mask = Image.new("L", (sw, sh), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw, sh), 46, fill=255)
    x, top = (W - sw) // 2, y + 40
    d.rounded_rectangle((x - 10, top - 10, x + sw + 10, top + sh + 10), 54, fill=(44, 44, 50))
    img.paste(shot, (x, top), mask)
    d.text((80, H - 80), "OneHome", font=font("InterDisplay-SemiBold.otf", 28), fill=MUTED)
    t = f"{i}/{n}"; d.text((W - 80 - d.textlength(t, font=font("Inter-Medium.otf", 28)), H - 80), t, font=font("Inter-Medium.otf", 28), fill=MUTED)
    return img

if len(sys.argv) > 4: CAROUSELS = {k: CAROUSELS[k] for k in sys.argv[4:]}
manifest = {}
for cid, (kicker, lines, sub, shots) in CAROUSELS.items():
    os.makedirs(os.path.join(OUT, cid), exist_ok=True)
    n = len(shots) + 1; files = []
    slides = [cover(kicker, lines, sub, len(shots))] + [screen_slide(s, c, i + 2, n) for i, (s, c) in enumerate(shots)]
    for i, s in enumerate(slides):
        p = os.path.join(cid, f"{i + 1}.jpg"); s.save(os.path.join(OUT, p), quality=88); files.append(p)
    manifest[cid] = files
print(json.dumps(manifest))
