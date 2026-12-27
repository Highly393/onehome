# Renders the website's opening: a dollhouse that turns, by day and by night, and the objects that fly past it.
# Needs Blender's Python module (pip install bpy) and ffmpeg.
#   python scripts/render-website-hero.py house day 0 760 64 /tmp/h.png     (kind, light, angle in degrees, width, samples, output)
#   python scripts/render-website-hero.py ball day 0 420 64 /tmp/ball.png   (ball, star, apple, letter, key, crayon)
import bpy, bmesh, math, random, sys
from mathutils import Vector
kind, phase, angle, W, SAMPLES, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
night = phase == 'night'
random.seed(5)
def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return tuple((x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root); root.rotation_euler[2] = math.radians(angle)

def mat(name, col, rough=.7, emit=0, metal=0, coat=0, sss=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(col); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Subsurface Weight'].default_value = sss
    if emit: b.inputs['Emission Color'].default_value = lin(col); b.inputs['Emission Strength'].default_value = emit
    return m
def mesh(vs, fs, m, loc=(0, 0, 0), rot=(0, 0, 0), bev=0, smooth=False, parent=root):
    me = bpy.data.meshes.new('m'); me.from_pydata(vs, [], fs); me.update()
    o = bpy.data.objects.new('o', me); sc.collection.objects.link(o); me.materials.append(m)
    o.location = loc; o.rotation_euler = rot; o.parent = parent
    if smooth: me.shade_smooth()
    if bev: d = o.modifiers.new('b', 'BEVEL'); d.width = bev; d.segments = 3
    return o
def box(x, y, z, w, d, h, m, bev=.03, rot=(0, 0, 0)):
    a, b = w/2, d/2
    vs = [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a, -b, h), (a, -b, h), (a, b, h), (-a, b, h)]
    return mesh(vs, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, (x, y, z), rot, bev)
def bm_obj(fn, m, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), smooth=True):
    b = bmesh.new(); fn(b); me = bpy.data.meshes.new('p'); b.to_mesh(me); b.free()
    if smooth: me.shade_smooth()
    me.materials.append(m); o = bpy.data.objects.new('p', me); sc.collection.objects.link(o)
    o.location = loc; o.scale = scale; o.rotation_euler = rot; o.parent = root
    return o
def cone(r1, r2, h, n=64): return lambda b: bmesh.ops.create_cone(b, cap_ends=True, segments=n, radius1=r1, radius2=r2, depth=h)
def ball(r, s=4): return lambda b: bmesh.ops.create_icosphere(b, subdivisions=s, radius=r)
def bevel(o, w, s=4):
    d = o.modifiers.new('b', 'BEVEL'); d.width = w; d.segments = s; d.limit_method = 'ANGLE'; return o
def lamp(loc, energy, col, size=.3, parent=root):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = energy; l.color = lin(col)[:3]; l.shadow_soft_size = size
    o = bpy.data.objects.new('l', l); o.location = loc; o.parent = parent; sc.collection.objects.link(o)
def area(loc, tgt, energy, col, size):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = energy; l.color = lin(col)[:3]; l.size = size
    o = bpy.data.objects.new('a', l); o.location = loc; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)

def leaves(cx, cy, cz, r, mats, n, size=.13):
    """A bush or tree crown: a dark core with small leaves standing off it."""
    bm_obj(ball(r*.86, 3), mats[0], (cx, cy, cz))
    for m in mats:
        vs, fs = [], []
        for _ in range(n//len(mats)):
            d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
            p = Vector((cx, cy, cz)) + d*r*random.uniform(.82, 1.08)
            u = d.cross(Vector((random.random(), random.random(), random.random()))).normalized(); v = (d*.55+d.cross(u)*.8).normalized()
            s = size*random.uniform(.7, 1.3); i = len(vs)
            vs += [p-u*s*.5, p+v*s, p+u*s*.5, p-v*s*.6]; fs.append((i, i+1, i+2, i+3))
        mesh([tuple(v) for v in vs], fs, m)

def house():
    wall = mat('wall', '#FFF4E2', .6); trim = mat('trim', '#FFFFFF', .45); roof = [mat('r%d' % i, c, .55) for i, c in enumerate(['#EF6236', '#E4552B', '#F4754A', '#DB4E27'])]
    door = mat('door', '#2B5FE0', .35, coat=.5); brass = mat('brass', '#E9B44C', .25, metal=1); wood = mat('wood', '#B98452', .6); stone = mat('stone', '#D9D2C6', .8)
    brick = [mat('b%d' % i, c, .85) for i, c in enumerate(['#B9674A', '#A9573C', '#C67A5C'])]
    pane = mat('pane', '#FFB74D', .4, 7) if night else mat('pane', '#7FB6E8', .08, coat=1)
    curtain = mat('curtain', '#FFE3B0', .8, 2.2) if night else mat('curtain', '#FDF6EA', .8)
    green = [mat('g%d' % i, c, .7, sss=.05) for i, c in enumerate(['#3F8F47', '#58A84E', '#7BC05A'])]
    petals = [mat('p%d' % i, c, .6) for i, c in enumerate(['#FF7AA8', '#FFC94D', '#FFFFFF'])]
    grass = mat('grass', '#6DB84F', .9); soil = mat('soil', '#8A5A3B', .9)
    w, d, h, rh = 5.2, 4.8, 5.6, 3.7
    # the round of garden it stands on
    bevel(bm_obj(cone(4.55, 4.7, .5, 128), soil, (0, 0, -.42)), .12); bevel(bm_obj(cone(4.72, 4.72, .22, 128), grass, (0, 0, -.1)), .09)
    vs, fs = [], []
    for _ in range(15000):
        r, t = 4.62*math.sqrt(random.random()), random.uniform(0, 6.283); x, y = r*math.cos(t), r*math.sin(t)
        if abs(x-1.15) < .62 and y < -d/2: continue
        a = random.uniform(0, 3.14); s = random.uniform(.02, .035); g = random.uniform(.08, .2); i = len(vs)
        vs += [(x-s*math.cos(a), y-s*math.sin(a), 0), (x+s*math.cos(a), y+s*math.sin(a), 0), (x+random.uniform(-.06, .06), y+random.uniform(-.06, .06), g)]; fs.append((i, i+1, i+2))
    mesh(vs, fs, green[2])
    # walls, with clapboards
    f = -d/2
    vs = [(-w/2, f, 0), (w/2, f, 0), (w/2, f, h), (0, f, h+rh), (-w/2, f, h)]; vs += [(x, -y, z) for x, y, z in vs]
    mesh(vs, [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (4, 9, 5, 0)], wall)
    n = 34
    for i in range(n):
        z = .25+i*(h+rh-.5)/n; ww = w if z+.2 < h else w*(1-(z+.2-h)/rh)
        if ww < .5: continue
        for s in (-1, 1): box(0, s*(d/2+.02), z, ww, .06, .235, wall, .012, (s*.09, 0, 0))
        if z+.2 < h:
            for s in (-1, 1): box(s*(w/2+.02), 0, z, .06, d, .235, wall, .012, (0, -s*.09, 0))
    box(0, 0, 0, w+.3, d+.3, .3, stone, .05)
    for sx in (-1, 1):
        for sy in (-1, 1): box(sx*w/2, sy*d/2, .3, .26, .26, h-.3, trim, .03)
    # roof: rows of separate tiles on both slopes
    over = .55; slope = math.hypot(w/2, rh); ang = math.atan2(rh, w/2); length = slope*(1+over/(w/2)); rows, cols = 15, 17
    ux, uz = math.cos(ang), math.sin(ang); dl = d+1.1
    for s in (-1, 1):
        for r in range(rows):
            t = (r+.5)/rows*length
            for c in range(cols):
                y = -dl/2+(c+(.5 if r % 2 else 0)+.25)*dl/(cols+.0); y = min(max(y, -dl/2+.12), dl/2-.12)
                cx, cz = s*(w/2+over-t*ux), h-over*rh/(w/2)+t*uz+.12
                o = box(0, 0, -.05, length/rows*1.35, dl/cols*.95, .1, random.choice(roof), .03)
                o.location = (cx, y, cz); o.rotation_euler = (0, s*(ang-.09), 0)
        # gable boards
        for sy in (-1, 1):
            t = length/2; o = box(0, 0, -.24, length, .14, .42, trim, .03); o.location = (s*(w/2+over-t*ux), sy*(dl/2+.12), h-over*rh/(w/2)+t*uz-.02); o.rotation_euler = (0, s*ang, 0)
    o = bm_obj(cone(.17, .17, dl+.05, 24), roof[1], (0, 0, h+rh+.2), rot=(math.pi/2, 0, 0))
    # chimney
    cx, cy = 1.35, .9
    for r in range(12):
        for k in range(4):
            a = [( -.2, -.3, .4), (.23, -.3, .4), (-.23, .3, .4), (.2, .3, .4)][k]
            box(cx+a[0]+(.04 if r % 2 else 0), cy+a[1], h+1.55+r*.2, a[2], .3, .18, random.choice(brick), .02)
    box(cx, cy, h+1.5, .78, .8, 2.45, mat('mortar', '#D8C8B8', .9), .01); box(cx, cy, h+3.95, 1.05, 1.05, .16, stone, .04)
    bm_obj(cone(.2, .17, .4, 32), roof[3], (cx, cy, h+4.3))
    # windows
    def win(px, z, ww, hh, face='f', sill=True):
        def P(u, off, zz, a, b, c, m, bv=.02):  # u along the wall, off out of it
            if face == 'f': box(px+u, f-off, zz, a, b, c, m, bv)
            else: box((w/2+off)*(1 if face == 'r' else -1), px+u, zz, b, a, c, m, bv)
        P(0, .05, z, ww, .06, hh, pane, 0)
        for s in (-1, 1): P(s*ww*.36, .1, z, ww*.24, .03, hh, curtain, .01)
        for s in (-1, 1): P(s*(ww/2+.07), .12, z-.07, .16, .18, hh+.2, trim)
        P(0, .12, z+hh, ww+.34, .22, .16, trim); P(0, .13, z-.12, ww+.4, .3, .13, trim)
        P(0, .11, z, .07, .1, hh, trim, .01); P(0, .11, z+hh*.52, ww, .1, .07, trim, .01)
        if sill:
            P(0, .3, z-.42, ww+.2, .34, .3, wood)
            for i in range(10):
                u = (i/9-.5)*ww*1.05; X, Y = (px+u, f-.32) if face == 'f' else ((w/2+.32)*(1 if face == 'r' else -1), px+u)
                bm_obj(ball(.13, 2), green[i % 3], (X, Y, z-.08)); bm_obj(ball(.085, 2), petals[i % 3], (X+random.uniform(-.05, .05), Y-.07, z+.05+random.uniform(-.03, .07)))
    win(-1.2, 1.15, 1.35, 1.5); win(-1.3, 3.75, 1.1, 1.35); win(1.3, 3.75, 1.1, 1.35)
    for face in ('l', 'r'):
        for y in (-1.15, 1.15): win(y, 1.15, 1.0, 1.45, face); win(y, 3.75, 1.0, 1.3, face, False)
    # round attic window
    for r1, m, off in ((.62, trim, .06), (.47, pane, .13)): bm_obj(cone(r1, r1, .16, 48), m, (0, f-off, h+1.35), rot=(math.pi/2, 0, 0))
    box(0, f-.22, h+.88, .07, .06, .94, trim, .01); box(0, f-.22, h+1.315, .94, .06, .07, trim, .01)
    # door, porch, steps, lantern
    X = 1.15
    box(X, f-.05, .3, 1.5, .14, 2.65, trim); box(X, f-.12, .3, 1.16, .12, 2.4, door)
    for sx in (-.27, .27):
        for z, hh in ((.5, .75), (1.4, .55)): box(X+sx, f-.19, z, .4, .05, hh, door, .02)
    box(X, f-.18, 2.12, .94, .06, .4, pane, .01); bm_obj(ball(.075, 3), brass, (X+.44, f-.27, 1.35))
    box(X, f-.75, 0, 2.1, 1.5, .3, wood, .04); box(X, f-1.65, 0, 1.6, .4, .15, stone, .04)
    for i in range(4): bm_obj(cone(.4, .42, .07, 7), stone, (X+(.1 if i % 2 else -.1), f-2.05-i*.0, .02)) if i == 0 else None
    for sx in (-.92, .92): bevel(box(X+sx, f-1.3, .3, .15, .15, 2.55, trim), .02)
    o = box(X, f-.75, 2.9, 2.5, 1.75, .16, trim, .03)
    for r in range(5):
        for c in range(9): b = box(X-1.12+c*.28, f-1.55+r*.36, 3.08+r*.1, .27, .42, .08, random.choice(roof), .025, (.27, 0, 0))
    lm = mat('lamp', '#FFC46B', .4, 26 if night else .6)
    bm_obj(ball(.13, 3), lm, (X-.72, f-.25, 2.2)); box(X-.72, f-.25, 2.33, .3, .3, .07, brass, .01); box(X-.72, f-.25, 2.02, .22, .22, .06, brass, .01)
    # garden
    leaves(-2.5, f-.75, .42, .62, green, 1100); leaves(-1.55, f-.85, .32, .48, green, 800); leaves(-.65, f-.75, .3, .42, green, 650); leaves(2.95, f-.35, .42, .55, green, 900)
    bm_obj(cone(.16, .11, 2.4, 16), mat('bark', '#7A5036', .9), (-3.45, .9, 1.1)); leaves(-3.45, .9, 3.0, 1.05, green, 3200, .16); leaves(-3.0, .5, 2.4, .6, green, 1100, .15)
    leaves(3.4, 1.4, .8, .85, green, 1800)
    for i in range(16):
        t = random.uniform(3.4, 6.0); r = random.uniform(3.6, 4.4); x, y = r*math.cos(t), r*math.sin(t)
        if abs(x-X) < .8: continue
        bm_obj(cone(.012, .012, .34, 6), green[0], (x, y, .17)); bm_obj(ball(.075, 2), petals[i % 3], (x, y, .36))
    # letterbox and a ball left out on the grass
    box(3.05, f-1.35, 0, .11, .11, 1.0, wood, .02); box(3.05, f-1.35, 1.0, .36, .56, .36, door, .1); box(3.27, f-1.3, 1.15, .04, .06, .34, mat('flag', '#FFC94D', .4), .01)
    bm_obj(ball(.27, 4), mat('toy', '#FFC94D', .35, coat=.6), (-.35, f-1.6, .27))
    if night:
        lamp((X-.72, f-.7, 2.2), 60, '#FFB45E'); lamp((-1.2, f-1.2, 1.7), 42, '#FFA94A', .5); lamp((-1.3, f-1.1, 4.3), 22, '#FFA94A', .5); lamp((1.3, f-1.1, 4.3), 22, '#FFA94A', .5)
        for s in (-1, 1): lamp((s*(w/2+1.0), 0, 2), 34, '#FFA94A', .5)

def football():
    white, black, seam = mat('w', '#FFFFFF', .35, coat=.4), mat('k', '#1B2A6B', .35, coat=.4), mat('s', '#C9CFDC', .6)
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=1, radius=1)
    bmesh.ops.bevel(b, geom=b.verts[:], offset=33.333, offset_type='PERCENT', segments=1, affect='VERTICES')
    bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=.01); b.normal_update()
    for fc in b.faces: fc.material_index = 1 if len(fc.verts) == 5 else 0
    faces = b.faces[:]; r = bmesh.ops.inset_individual(b, faces=faces, thickness=.025, depth=0)
    for fc in r['faces']: fc.material_index = 2
    top = set(faces)
    bmesh.ops.triangulate(b, faces=b.faces[:]); bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=5, use_grid_fill=True)
    for v in b.verts:
        k = any(fc.material_index == 2 for fc in v.link_faces); v.co = v.co.normalized()*(.985 if k else 1.0)
    me = bpy.data.meshes.new('ball'); b.to_mesh(me); b.free(); me.shade_smooth()
    for m in (white, black, seam): me.materials.append(m)
    o = bpy.data.objects.new('ball', me); sc.collection.objects.link(o); o.rotation_euler = (.5, .3, .2); o.parent = root
def star():
    vs = []
    for i in range(10): r = 1.08 if i % 2 == 0 else .56; a = math.pi/2+i*math.pi/5; vs.append((r*math.cos(a), 0, r*math.sin(a)))
    n = 10; pts = [(x, -.17, z) for x, _, z in vs]+[(x, .17, z) for x, _, z in vs]+[(0, -.42, 0), (0, .42, 0)]
    fs = [(i, (i+1) % n, 20) for i in range(n)]+[(n+(i+1) % n, n+i, 21) for i in range(n)]+[(i, n+i, n+(i+1) % n, (i+1) % n) for i in range(n)]
    o = mesh(pts, fs, mat('gold', '#FFC02E', .28, coat=.8), rot=(.1, .2, .35)); bevel(o, .09, 5).data.shade_smooth()
def apple():
    b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=64, v_segments=40, radius=1)
    for v in b.verts:
        z = v.co.z; r = math.hypot(v.co.x, v.co.y); dip = math.exp(-(r/.32)**2)
        v.co.z = z*.92-(.36*dip if z > 0 else -.2*dip); k = 1+.1*z; a = math.atan2(v.co.y, v.co.x); k *= 1+(.03*math.cos(5*a) if z < 0 else 0)*abs(z); v.co.x *= k; v.co.y *= k
    me = bpy.data.meshes.new('apple'); b.to_mesh(me); b.free(); me.shade_smooth(); me.materials.append(mat('red', '#E8323C', .22, coat=.8, sss=.06))
    o = bpy.data.objects.new('apple', me); sc.collection.objects.link(o); o.parent = root; o.rotation_euler = (.35, .2, 0)
    s = bm_obj(cone(.045, .07, .55, 12), mat('stem', '#6B4A2E', .8), (.14, -.24, .92), rot=(.35, .35, 0))
    leaf = mesh([(0, 0, 0), (.22, -.12, .1), (.55, 0, .16), (.22, .14, .1), (.25, 0, .05)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], mat('leaf', '#4FAE4A', .4), (.18, -.3, .98), (.2, -.4, .2)); leaf.data.shade_smooth()
    d = leaf.modifiers.new('s', 'SUBSURF'); d.render_levels = 3; d = leaf.modifiers.new('t', 'SOLIDIFY'); d.thickness = .03
def letter():
    paper = mat('paper', '#FFF7EA', .6); flap = mat('flap', '#F3E2C8', .6); red = mat('seal', '#EF6236', .3, coat=.6)
    box(0, 0, -.68, 2.1, .1, 1.36, paper, .04)
    mesh([(-1.03, -.06, .66), (1.03, -.06, .66), (0, -.12, -.16), (-1.03, -.075, .66), (1.03, -.075, .66), (0, -.15, -.16)], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], flap, bev=.012)
    bevel(bm_obj(cone(.2, .2, .09, 40), red, (0, -.17, -.1), rot=(math.pi/2, 0, 0)), .03); root.rotation_euler = (.15, .3, .45+math.radians(angle))
def key():
    m = mat('brass', '#F2B63C', .22, metal=1)
    b = bpy.data.curves.new('ring', 'CURVE'); b.dimensions = '3D'; b.bevel_depth = .15; b.bevel_resolution = 8
    s = b.splines.new('BEZIER'); s.bezier_points.add(3); s.use_cyclic_u = True
    for i, p in enumerate(s.bezier_points): a = i*math.pi/2; p.co = (.46*math.cos(a), 0, .72+.46*math.sin(a)); p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('ring', b); b.materials.append(m); sc.collection.objects.link(o); o.parent = root
    bm_obj(cone(.12, .12, 1.45, 32), m, (0, 0, -.42)); bevel(bm_obj(cone(.19, .19, .14, 32), m, (0, 0, .16)), .04)
    for z, l in ((-.98, .42), (-.7, .3)): box(l/2, 0, z, l, .16, .17, m, .03)
    root.rotation_euler = (.1, .6, .4)
def crayon():
    c = mat('wax', '#FF7AA8', .4, coat=.3, sss=.05); p = mat('wrap', '#E8508A', .6); k = mat('band', '#0D1330', .6)
    bevel(bm_obj(cone(.27, .27, 1.7, 48), p, (0, 0, -.2)), .02); bevel(bm_obj(cone(.25, .25, 2.0, 48), c, (0, 0, -.18)), .03); bevel(bm_obj(cone(.22, .08, .42, 48), c, (0, 0, 1.0)), .03)
    for z in (.5, -.9): bm_obj(cone(.275, .275, .08, 48), k, (0, 0, z))
    root.rotation_euler = (.35, .6, 0)

{'house': house, 'ball': football, 'star': star, 'apple': apple, 'letter': letter, 'key': key, 'crayon': crayon}[kind]()

# light
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes['Background']
bg.inputs[0].default_value = lin('#22307A' if night else '#BFD9FF'); bg.inputs[1].default_value = .32 if night else .75
s = bpy.data.lights.new('s', 'SUN'); so = bpy.data.objects.new('s', s); sc.collection.objects.link(so)
if night: s.energy = .5; s.color = lin('#8FA8FF')[:3]; s.angle = .05; so.rotation_euler = (math.radians(50), 0, math.radians(35))
else: s.energy = 3.4; s.color = lin('#FFE9C4')[:3]; s.angle = .03; so.rotation_euler = (math.radians(52), 0, math.radians(-42))
hs = kind == 'house'; k = 1 if hs else .03
if night: area((9, 9, 11) if hs else (3, 3, 3), (0, 0, 5 if hs else 0), 1500*k, '#FF8A5C', 5 if hs else 2); area((-11, 6, 9) if hs else (-3, 2, 3), (0, 0, 5 if hs else 0), 1300*k, '#5B7BFF', 5 if hs else 2)
else: area((10, 7, 9) if hs else (3, 2, 3), (0, 0, 5 if hs else 0), 700*k, '#FFFFFF', 5 if hs else 2)
c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co
if hs:
    c.lens = 70; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; co.location = (0, -26.5, 7.6); tgt = Vector((0, 0, 4.62)); H = int(W*1.16)
else: c.lens = 80; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; co.location = (0, -6.2, .4); tgt = Vector((0, 0, 0)); H = W
co.rotation_euler = (tgt-co.location).to_track_quat('-Z', 'Y').to_euler()
r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6; r.film_transparent = True
r.resolution_x = W; r.resolution_y = H; sc.view_settings.view_transform = 'Standard'; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.filepath = out
bpy.ops.render.render(write_still=True)
