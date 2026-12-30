# Renders the little 3D scenes (assets/images/scenes/<scene>/<layer>.webp): each object on its own
# glowing tile, cut into layers so the app can build the scene piece by piece.
# The "clouds" scene goes to assets/images/hero/cloud-*.webp, cropped with -vf crop=480:240:0:110.
# Same clay look and light as the Home picture. Needs Blender's Python module: pip install bpy
#   python scripts/render-scenes.py /tmp/scenes [scene ...]
#   then, for each picture: ffmpeg -i in.png -c:v libwebp -quality 86 -pix_fmt yuva420p assets/images/scenes/<scene>/<layer>.webp
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector
OUT=sys.argv[1]; ONLY=sys.argv[2:]; SIZE=480; SAMPLES=48

def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def reset():
    global sc,_m; _m={}
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    r=sc.render; r.engine='CYCLES'; sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5
    r.resolution_x=r.resolution_y=SIZE; r.film_transparent=True; sc.view_settings.view_transform='Standard'
    r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=lin('#DCE6FF'); b.inputs[1].default_value=.62
    def light(kind,loc,en,col,size=3):
        l=bpy.data.lights.new('l',kind); l.energy=en; l.color=lin(col)[:3]
        if kind=='AREA': l.size=size
        else: l.angle=.25
        o=bpy.data.objects.new('l',l); o.location=loc; o.rotation_euler=(Vector((0,0,.5))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
    light('SUN',(-3,-4,6),2.6,'#FFE9CF'); light('AREA',(5,-1,3),90,'#FFB98A'); light('AREA',(-4,4,4),120,'#B9A6FF')
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=5.3; o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); sc.camera=o
    t=Vector((0,0,.82)); o.location=t+Vector((8,-8,6.9)); o.rotation_euler=(t-o.location).to_track_quat('-Z','Y').to_euler()
def mat(col,rough=.55,emit=0):
    k=(col,rough,emit)
    if k in _m: return _m[k]
    m=bpy.data.materials.new(col); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=lin(col); b.inputs['Roughness'].default_value=rough
    if emit: b.inputs['Emission Color'].default_value=lin(col); b.inputs['Emission Strength'].default_value=emit
    _m[k]=m; return m
LAYER=None; layers={}
def add(me,m,loc=(0,0,0),rot=(0,0,0),scale=(1,1,1),bev=0,smooth=True):
    me.materials.append(m)
    if smooth: me.shade_smooth()
    o=bpy.data.objects.new('o',me); o.location=loc; o.rotation_euler=rot; o.scale=scale; sc.collection.objects.link(o)
    if bev:
        d=o.modifiers.new('b','BEVEL'); d.width=bev; d.segments=5; d.limit_method='ANGLE'
        me.shade_smooth()
        n=o.modifiers.new('n','WEIGHTED_NORMAL'); n.keep_sharp=False
    layers.setdefault(LAYER,[]).append(o); return o
def bm(fn):
    b=bmesh.new(); fn(b); me=bpy.data.meshes.new('m'); b.to_mesh(me); b.free(); return me
def box(x,y,z,w,d,h,col,bev=.05,rot=(0,0,0),**k):
    me=bm(lambda b:bmesh.ops.create_cube(b,size=1)); me.transform(Matrix.Diagonal((w,d,h,1)))
    return add(me,mat(col,**k),(x,y,z+h/2),rot,bev=bev)
def cyl(x,y,z,r1,h,col,r2=None,rot=(0,0,0),seg=48,bev=.04,caps=True,**k):
    me=bm(lambda b:bmesh.ops.create_cone(b,cap_ends=caps,segments=seg,radius1=r1,radius2=r1 if r2 is None else r2,depth=h))
    return add(me,mat(col,**k),(x,y,z+h/2),rot,bev=bev)
def ball(x,y,z,r,col,s=(1,1,1),**k):
    return add(bm(lambda b:bmesh.ops.create_icosphere(b,subdivisions=5,radius=r)),mat(col,**k),(x,y,z),scale=s)
def tube(pts,r,col,cyclic=False,**k):
    c=bpy.data.curves.new('c','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=6; c.use_fill_caps=True
    s=c.splines.new('NURBS' if len(pts)>3 else 'POLY'); s.points.add(len(pts)-1); s.use_endpoint_u=True; s.use_cyclic_u=cyclic; s.order_u=4 if len(pts)>3 else 2; s.resolution_u=12
    for p,q in zip(s.points,pts): p.co=(*q,1)
    c.materials.append(mat(col,**k)); o=bpy.data.objects.new('t',c); sc.collection.objects.link(o); layers.setdefault(LAYER,[]).append(o); return o
def prism(outline,depth,col,loc=(0,0,0),rot=(0,0,0),bev=.05,**k):
    """A flat outline (x,z) pushed out along y."""
    n=len(outline); vs=[(x,-depth/2,z) for x,z in outline]+[(x,depth/2,z) for x,z in outline]
    fs=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    me=bpy.data.meshes.new('p'); me.from_pydata(vs,[],fs); me.update(); return add(me,mat(col,**k),loc,rot,bev=bev)
def star(r,q=.52):
    return [(math.sin(i*math.pi/5)*(r if i%2==0 else r*q),math.cos(i*math.pi/5)*(r if i%2==0 else r*q)) for i in range(10)]
def rounded(w,h,r,n=8):
    p=[]
    for cx,cz,a in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        p+=[(cx+r*math.cos(math.radians(a+90*i/n)),cz+r*math.sin(math.radians(a+90*i/n))) for i in range(n+1)]
    return p
FLAT=(math.radians(90),0,0)
def L(n):
    global LAYER; LAYER=n
def tile(col,rim):
    """The lit floor every scene stands on."""
    L('tile')
    prism(rounded(3.5,3.5,.55),.22,col,(0,0,-.13),FLAT,bev=.05,rough=.7)
    pts=[(x,y,0.0) for x,y in rounded(3.3,3.3,.48,6)]
    c=tube(pts,.035,rim,cyclic=True,emit=.9)

CREAM='#FFF6E8'; HEARTH='#E8613C'; INK='#3B3355'
def basket():
    tile('#F9C79F','#FF8A4C')
    L('back'); 
    box(0,.62,.05,2.3,.16,1.05,'#D9863F',.06); box(-1.07,0,.05,.16,1.4,1.05,'#D9863F',.06); box(0,0,.05,2.2,1.3,.14,'#B96A2C',.04)
    L('milk'); box(-.62,.2,.25,.55,.55,1.15,CREAM,.05); box(-.62,.2,.62,.57,.57,.34,'#4AA3E0',.03)
    g=prism([(-.29,0),(.29,0),(0,.34)],.56,CREAM,(-.62,.2,1.38),bev=.03); box(-.62,.2,1.66,.5,.09,.16,CREAM,.02)
    L('bread'); 
    o=add(bm(lambda b:bmesh.ops.create_icosphere(b,subdivisions=5,radius=.3)),mat('#D98E45'),(.12,.3,1.12),(.0,-1.05,.3),(3.0,.95,.85))
    for i in (-1,0,1): add(bm(lambda b:bmesh.ops.create_icosphere(b,subdivisions=4,radius=.1)),mat('#F6CE92'),(.12+i*.17+.06,.09,1.2+i*.27),(0,-1.05,.3),(.5,.6,1.9))
    L('apple'); ball(.62,-.08,1.0,.36,'#E5443B',(1,1,.92),rough=.3); tube([(.62,-.08,1.28),(.66,-.08,1.5)],.03,'#6B4A34'); ball(.78,-.1,1.45,.13,'#6BA04C',(1.2,.6,.4))
    L('front')
    box(0,-.62,.05,2.3,.16,1.05,'#EE9A4D',.06); box(1.07,0,.05,.16,1.4,1.05,'#EE9A4D',.06)
    box(1.07,-.62,.05,.17,.17,1.06,'#EE9A4D',.06)
    for z in (.32,.68): box(.02,-.71,z,2.34,.07,.12,'#FFC27F',.025); box(1.16,0,z,.07,1.48,.12,'#FFC27F',.025)
def gift():
    tile('#F6B9C9','#FF5C8A')
    L('box'); box(0,0,.02,1.7,1.7,1.15,'#F2577F',.07); box(0,0,.03,.34,1.74,1.15,'#FFD66B',.02); box(0,0,.03,1.74,.34,1.15,'#FFD66B',.02)
    L('star'); prism(star(.5),.24,'#FFC83D',(0,0,2.45),(0,0,math.radians(45)),bev=.07,rough=.3,emit=.25)
    L('lid'); box(0,0,1.17,1.9,1.9,.34,'#FF7698',.07); box(0,0,1.175,.36,1.94,.35,'#FFE08A',.03); box(0,0,1.175,1.94,.36,.35,'#FFE08A',.03)
    for s in (-1,1): tube([(0,0,1.55),(s*.35,0,2.05),(s*.75,0,2.0),(s*.6,0,1.62),(0,0,1.55)],.09,'#FFE08A')
    ball(0,0,1.6,.15,'#FFD66B')
def calendar():
    tile('#BFDCF7','#3E9BFF')
    a=math.radians(45)
    L('base'); 
    prism([(-.55,0),(.55,0),(.08,1.95),(-.08,1.95)],2.1,'#4A78D6',(.0,.1,.02),(0,0,math.radians(90)),bev=.05)
    lean=math.atan2(.47,1.95)
    def on(x,z,off): # a point on the front face
        return (x,.1-.55+.47*z/1.95-off*math.cos(lean),.02+z+off*math.sin(lean))
    def page(z0,h,off,col): 
        p=on(0,z0+h/2,off); return prism(rounded(1.9,h,.1),.05,col,p,(-lean,0,0),bev=.02)
    L('page'); page(.18,1.62,.05,CREAM); 
    q=prism(rounded(1.9,.42,.1),.06,HEARTH,on(0,1.62,.07),(-lean,0,0),bev=.02)
    for r in range(3):
        for c in range(4):
            if (r,c)==(1,2): continue
            prism(rounded(.26,.24,.07),.05,'#D8D3E6' ,on(-.62+c*.41,.48+r*.35,.085),(-lean,0,0),bev=.015)
    L('day'); prism(rounded(.4,.38,.12),.12,HEARTH,on(-.62+2*.41,.48+.35,.12),(-lean,0,0),bev=.04,emit=.15)
    L('rings')
    for x in (-.6,-.2,.2,.6): 
        cx,cy,cz=x,.1,1.95; tube([(cx,cy+.17*math.cos(t),cz+.2*math.sin(t)) for t in [i*math.pi/6 for i in range(12)]],.035,'#F4F1FF',cyclic=True,rough=.25)
def tasks():
    tile('#F6DFA0','#FFB400')
    a=math.radians(-20); R=(a,0,0)
    f=lambda x,z,o:(x,.35-(z)*math.tan(-a)*-1-o*math.cos(a)-.45,.1+z*1.0+o*.34)
    L('board'); prism(rounded(1.9,2.35,.2),.14,'#C07A3E',f(0,1.12,0),R,bev=.05); prism(rounded(1.62,1.95,.1),.05,CREAM,f(0,1.02,.1),R,bev=.02)
    prism(rounded(.8,.26,.1),.2,'#8C93A8',f(0,2.16,.12),R,bev=.05,rough=.3)
    for i in range(3): prism(rounded(.8,.13,.06),.05,'#D9CFC0',f(.27,1.6-i*.55,.13),R,bev=.02)
    for i in range(3): prism(rounded(.36,.36,.1),.06,'#E9DFCF',f(-.46,1.6-i*.55,.13),R,bev=.02)
    for i,c in enumerate(('#34C759','#34C759','#34C759')):
        L(f'tick{i+1}'); prism(rounded(.42,.42,.13),.12,c,f(-.46,1.6-i*.55,.19),R,bev=.04)
        k=f(-.46,1.6-i*.55,.28); prism([(-.13,.0),(-.07,.07),(-.02,.01),(.11,.15),(.17,.09),(-.02,-.12)],.06,'#FFFFFF',k,R,bev=.015,emit=.2)
def photos():
    tile('#CFC0E8','#9B6BFF')
    def pic(name,x,y,rz,sky,hill,sun,z=.06):
        L(name); R=(math.radians(-14),0,rz); from mathutils import Euler
        E=Euler(R).to_matrix(); at=lambda u,v,o:tuple(Vector((x,y,z+.92))+E@Vector((u,-o,v)))
        prism(rounded(1.5,1.75,.09),.08,'#FFFDF8',at(0,0,0),R,bev=.025)
        prism(rounded(1.24,1.2,.05),.04,sky,at(0,.16,.05),R,bev=.01)
        prism([(-.6,-.42),(.6,-.42),(.6,-.1),(.2,.12),(-.15,-.08),(-.4,.02),(-.6,-.12)],.05,hill,at(0,.16,.07),R,bev=.01)
        prism([(math.cos(t)*.16,math.sin(t)*.16) for t in [i*math.pi/12 for i in range(24)]],.05,sun,at(.3,.45,.07),R,bev=.01,emit=.3)
    pic('left',-.62,.55,math.radians(20),'#F9A8B8','#7A5BAE','#FFE08A')
    pic('right',.62,.5,math.radians(-16),'#8FCBF5','#4D9A50','#FFE9A8')
    pic('front',0,-.45,math.radians(4),'#FFB27A','#E8613C','#FFF3C4')
def bell():
    tile('#F6DFA0','#FFB400')
    prof=[(.0,1.55),(.3,1.5),(.5,1.3),(.58,.95),(.66,.5),(.86,.22),(.9,.1),(.8,.06)]
    L('clapper'); ball(0,0,.62,.2,'#E08A1E',rough=.3)
    L('bell')
    b=bmesh.new(); vs=[b.verts.new((r,0,z+.62)) for r,z in prof]
    es=[b.edges.new((vs[i],vs[i+1])) for i in range(len(vs)-1)]
    bmesh.ops.spin(b,geom=vs+es,cent=(0,0,0),axis=(0,0,1),angle=2*math.pi,steps=64); bmesh.ops.remove_doubles(b,verts=b.verts,dist=.001); bmesh.ops.recalc_face_normals(b,faces=b.faces)
    me=bpy.data.meshes.new('m'); b.to_mesh(me); b.free(); o=add(me,mat('#FFC233',.28)); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.05
    tube([(math.cos(t)*.17,0,2.26+math.sin(t)*.17) for t in [i*math.pi/6 for i in range(12)]],.06,'#FFB01F',cyclic=True,rough=.3)
    tube([(math.cos(t)*.72,math.sin(t)*.72,1.08) for t in [i*math.pi/12 for i in range(24)]],.045,'#FFE08A',cyclic=True,rough=.3)
def clock():
    tile('#C9C3F2','#6F6BFF')
    rz=math.radians(20)
    from mathutils import Euler
    E=Euler((0,0,rz)).to_matrix(); at=lambda u,v,o:tuple(Vector((0,0,1.12))+E@Vector((u,-o,v)))
    disc=lambda r,n=64:[(math.cos(2*math.pi*i/n)*r,math.sin(2*math.pi*i/n)*r) for i in range(n)]
    L('body')
    for s in (-1,1): tube([at(s*.45,-.7,0),at(s*.68,-1.06,0)],.09,'#4B47B8')
    prism(disc(.95),.55,'#5E5CE6',at(0,0,0),(0,0,rz),bev=.1,rough=.35); prism(disc(.76),.06,CREAM,at(0,0,.28),(0,0,rz),bev=.02)
    for i in range(12):
        a=i*math.pi/6; prism(disc(.035 if i%3 else .06,16),.04,INK,at(math.sin(a)*.63,math.cos(a)*.63,.32),(0,0,rz),bev=.005)
    L('hand'); prism([(-.045,-.08),(.045,-.08),(.035,.52),(-.035,.52)],.05,HEARTH,at(0,0,.36),(0,0,rz),bev=.015); 
    prism([(-.05,-.05),(.32,.2),(.28,.26),(-.05,.05)],.05,INK,at(0,0,.33),(0,0,rz),bev=.01); prism(disc(.08,24),.08,HEARTH,at(0,0,.38),(0,0,rz),bev=.02)
    L('bells')
    for s in (-1,1):
        p=at(s*.55,.93,0); add(bm(lambda b:bmesh.ops.create_icosphere(b,subdivisions=5,radius=.3)),mat('#FFC233',.3),p,(0,s*.55,rz),(1,1,.72))
    tube([at(-.3,1.12,0),at(-.2,1.42,0),at(.2,1.42,0),at(.3,1.12,0)],.045,'#FFE08A')
def books():
    tile('#BFE0B0','#4FB52B')
    def bk(n,z,w,d,h,c,rz,x=0):
        L(n); from mathutils import Euler
        E=Euler((0,0,rz)).to_matrix(); at=lambda u,v,o:tuple(Vector((x,0,z))+E@Vector((u,v,o)))
        R=(0,0,rz); box(*at(0,0,0),w,d,h,c,.04,R); box(*at(.05,-.04,.07),w-.0,d-.0,h-.14,CREAM,.02,R); box(*at(-w/2+.05,0,0),.12,d+.02,h,c,.04,R)
        box(*at(.0,0,h-.04),w,d,.06,c,.025,R); box(*at(.1,0,h+.0),w*.45,d*.4,.03,'#FFE08A',.01,R)
    bk('one',.02,2.1,1.5,.42,'#2B8A5B',math.radians(-6)); bk('two',.46,1.9,1.4,.36,HEARTH,math.radians(8)); bk('three',.84,1.7,1.25,.4,'#5E5CE6',math.radians(-10))
    L('plant'); cyl(.05,0,1.28,.24,.42,'#F4EFE6',.32)
    for i in range(7):
        a=i*2*math.pi/7; tube([(.05,0,1.65),(.05+math.cos(a)*.2,math.sin(a)*.2,2.05),(.05+math.cos(a)*.38,math.sin(a)*.38,2.15+.08*(i%2))],.07,'#4FAE5A' if i%2 else '#7CC95E')
def pot():
    tile('#BFE0B0','#4FB52B')
    L('pot'); cyl(0,0,.12,.86,.95,HEARTH,.95,bev=.1,rough=.35); cyl(0,0,1.02,1.0,.12,'#FF8A64',bev=.05,rough=.35); cyl(0,0,1.1,.86,.05,'#FFD27A',bev=.02)
    for s in (-1,1): tube([(s*.62,s*.62,.88),(s*.95,s*.95,.95),(s*.95,s*.95,.62),(s*.6,s*.6,.6)],.075,'#C94C2B')
    for x,y,c in ((-.3,-.2,'#6BA04C'),(.3,-.25,'#E5443B'),(.05,.25,'#6BA04C'),(-.05,-.45,'#FF9F43')): ball(x,y,1.15,.13,c,(1,1,.6))
    L('lid'); cyl(0,0,1.18,1.0,.14,'#FF8A64',.86,bev=.05,rough=.35); ball(0,0,1.3,.75,'#F2744C',(1,1,.34),rough=.35); ball(0,0,1.68,.16,'#FFE08A')
def chat():
    tile('#BFEBD2','#1FBF75')
    from mathutils import Euler
    def bub(n,x,y,z,w,h,c,rz,tail,dots):
        L(n); E=Euler((0,0,rz)).to_matrix(); at=lambda u,v,o:tuple(Vector((x,y,z))+E@Vector((u,-o,v))); R=(0,0,rz)
        prism(rounded(w,h,.34),.42,c,at(0,0,0),R,bev=.1,rough=.4); prism([(tail*.25,-h/2+.12),(tail*.62,-h/2+.12),(tail*.62,-h/2-.3)],.3,c,at(0,0,0),R,bev=.04,rough=.4)
        for i in range(3):
            if dots: prism([(math.cos(t)*.1,math.sin(t)*.1) for t in [i2*math.pi/10 for i2 in range(20)]],.06,'#FFFFFF',at(-.34+i*.34,0,.23),R,bev=.02,emit=.3)
            elif i<2: prism(rounded(1.0-.35*i,.13,.06),.05,'#A9DCC0',at(-.12*0-.0-.17*i,.13-i*.27,.23),R,bev=.02)
    bub('one',-.35,.55,1.62,1.75,1.0,'#FFFFFF',math.radians(28),-1,False); bub('two',.35,-.45,.82,1.75,.95,'#1FB56C',math.radians(28),1,True)

def clouds():
    for n,bs in (('one',((-1.1,0,.42),(-.45,.3,.68),(.35,.18,.56),(.95,0,.4),(0,-.1,.5))),('two',((-.8,0,.36),(-.1,.24,.56),(.65,.02,.4)))):
        L(n)
        for x,z,r in bs: ball(x*.707,x*.707,.85+z,r,'#FFFFFF',rough=.9)

def shadowed(scene):
    """The tile is rendered with everything standing on it as invisible shadow casters, softly."""
    os.makedirs(f'{OUT}/{scene}',exist_ok=True)
    for name in list(layers):
        for n,obs in layers.items():
            for o in obs:
                o.hide_render=False
                vis=n==name
                o.visible_camera=vis
                if not vis: o.visible_diffuse=o.visible_glossy=False; o.visible_shadow=(name=='tile')
                else: o.visible_diffuse=o.visible_glossy=o.visible_shadow=True
        sc.render.filepath=f'{OUT}/{scene}/{name}.png'; bpy.ops.render.render(write_still=True)
ALL=dict(basket=basket,gift=gift,calendar=calendar,tasks=tasks,photos=photos,bell=bell,clock=clock,books=books,pot=pot,chat=chat,clouds=clouds)
for n in ONLY or ALL:
    reset(); layers.clear(); ALL[n](); shadowed(n); print('done',n,list(layers),flush=True)
