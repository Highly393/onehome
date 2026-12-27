# Renders the Home hero (assets/images/hero/*.webp): one house and street, four kinds of light.
# Needs Blender's Python module: pip install bpy
#   python scripts/render-hero.py dusk 936 48 /tmp/dusk.png     (phase, width, samples, output)
#   ffmpeg -i /tmp/dusk.png -c:v libwebp -quality 90 assets/images/hero/dusk.webp
import bpy, math, random, sys
from mathutils import Vector
phase, W, SAMPLES, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
P = {
 'dawn': dict(top='#4E6FA8', mid='#F2A98A', hor='#FFD9A0', sun=(4.2,'#FFC08A',7,-62), amb=.55, lit=.45, glow=5, fog='#FFD3A6'),
 'day':  dict(top='#2C7BE0', mid='#6DB6F7', hor='#CFEBFF', sun=(4.6,'#FFF3DC',46,-48), amb=.75, lit=.0, glow=0, fog='#CFE6F7'),
 'dusk': dict(top='#2A1A5E', mid='#A8386F', hor='#FF9C62', sun=(3.0,'#FF8A55',5,58), amb=.5, lit=.75, glow=9, fog='#F08F78'),
 'night':dict(top='#070A1E', mid='#141A40', hor='#3B3F78', sun=(.55,'#9FB4FF',38,-40), amb=.42, lit=.8, glow=12, fog='#262C5C'),
}[phase]
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def mat(name,col,rough=.8,emit=0):
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=lin(col); b.inputs['Roughness'].default_value=rough
    if emit: b.inputs['Emission Color'].default_value=lin(col); b.inputs['Emission Strength'].default_value=emit
    # aerial haze by camera distance
    nt=m.node_tree; o=nt.nodes['Material Output']; mix=nt.nodes.new('ShaderNodeMixShader'); e=nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value=lin(P['fog']); cd=nt.nodes.new('ShaderNodeCameraData'); mr=nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value=38; mr.inputs['From Max'].default_value=190; mr.inputs['To Max'].default_value=.88
    lp=nt.nodes.new('ShaderNodeLightPath'); mu=nt.nodes.new('ShaderNodeMath'); mu.operation='MULTIPLY'
    nt.links.new(cd.outputs['View Distance'],mr.inputs['Value']); nt.links.new(mr.outputs['Result'],mu.inputs[0]); nt.links.new(lp.outputs['Is Camera Ray'],mu.inputs[1])
    nt.links.new(mu.outputs[0],mix.inputs[0]); nt.links.new(b.outputs[0],mix.inputs[1]); nt.links.new(e.outputs[0],mix.inputs[2]); nt.links.new(mix.outputs[0],o.inputs['Surface'])
    return m
def mesh(name,vs,fs,m,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); me.update(); ob=bpy.data.objects.new(name,me); sc.collection.objects.link(ob); me.materials.append(m)
    if smooth: me.shade_smooth()
    return ob
def box(x,y,z,w,d,h,m,rot=0,bev=0,parent=None):
    a,b=w/2,d/2
    vs=[(-a,-b,0),(a,-b,0),(a,b,0),(-a,b,0),(-a,-b,h),(a,-b,h),(a,b,h),(-a,b,h)]
    o=mesh('b',vs,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)
    o.location=(x,y,z); o.rotation_euler[2]=rot; o.parent=parent
    if bev: md=o.modifiers.new('b','BEVEL'); md.width=bev; md.segments=3
    return o
def gable(x,y,z,w,d,h,m,over=.35,parent=None,th=.22):
    a,b=w/2+over,d/2+over; k=h*(1+over/(w/2)); z0=z+h-k
    vs=[(-a,-b,z0),(0,-b,z+h),(a,-b,z0),(-a,b,z0),(0,b,z+h),(a,b,z0)]
    vs+=[(p[0],p[1],p[2]+th) for p in vs]
    f=[(0,1,4,3),(1,2,5,4),(6,9,10,7),(7,10,11,8),(0,6,7,1),(1,7,8,2),(3,4,10,9),(4,5,11,10),(0,3,9,6),(2,8,11,5)]
    o=mesh('r',vs,f,m); o.location=(x,y,0); o.parent=parent
    return o
def tri(x,y,z,w,h,m,parent,face):
    o=mesh('g',[(-w/2,0,z),(w/2,0,z),(0,0,z+h)],[(0,1,2)],m); o.location=(x,y,0); o.parent=parent; return o
_c={}
def prim(kind,m,loc,scale,smooth=False):
    k=(kind,m.name)
    if k not in _c:
        import bmesh
        b=bmesh.new()
        if kind=='cyl': bmesh.ops.create_cone(b,cap_ends=True,segments=8,radius1=1,radius2=1,depth=1)
        elif kind=='cone': bmesh.ops.create_cone(b,cap_ends=True,segments=14,radius1=1,radius2=0,depth=1)
        else: bmesh.ops.create_icosphere(b,subdivisions=3,radius=1)
        me=bpy.data.meshes.new(kind); b.to_mesh(me); b.free(); me.materials.append(m)
        if smooth: me.shade_smooth()
        _c[k]=me
    o=bpy.data.objects.new(kind,_c[k]); o.location=loc; o.scale=scale; sc.collection.objects.link(o); return o
grass=mat('grass','#5E8F4A' if phase!='night' else '#3F6650'); field=mat('field','#86A85A' if phase!='night' else '#48684F')
road=mat('road','#6A6E78'); path=mat('path','#D8CBB2'); trunk=mat('trunk','#6B4A34'); white=mat('white','#F6EFE4',.6)
walls=[mat('w%d'%i,c) for i,c in enumerate(['#E9E1D3','#D9C7B0','#C9D3DA','#E6D2C4','#CFC6BC'])]
roofs=[mat('r%d'%i,c) for i,c in enumerate(['#5B6472','#7A5A4C','#4C5563','#6E6A66','#83604F'])]
hroof=mat('hroof','#E8613C',.65); hwall=mat('hwall','#FBF4E8',.7); door=mat('door','#2B6F8A',.5); wood=mat('wood','#A9764A')
leaf=[mat('l%d'%i,c) for i,c in enumerate((['#4F8A43','#6BA04C','#3E7A4A','#88AE50'] if phase!='night' else ['#2F5B45','#3A6A4A','#284E44','#44704B']))]
glassd=mat('gd','#7FA3BF' if phase!='night' else '#1C2546',.15); lit=mat('lit','#FFC46B',.5,max(P['glow']*.55,.01)); hlit=mat('hlit','#FFB650',.5,P['glow']) if P['glow'] else mat('hlit','#9CC3DE',.12)
# ground, with a gentle roll into far hills
N=120; vs=[];fs=[]
def gz(x,y):
    d=max(0,(y-46)/60); return min(d,2.2)**1.4*(5+3.2*math.sin(x*.045+1)+2*math.sin(x*.11+y*.03))
for j in range(N+1):
    for i in range(N+1):
        x=-170+340*i/N; y=-40+260*j/N; vs.append((x,y,gz(x,y)))
for j in range(N):
    for i in range(N): a=j*(N+1)+i; fs.append((a,a+1,a+N+2,a+N+1))
mesh('ground',vs,fs,grass,True)
def ribbon(pts,w,m,z=.03):
    v=[];f=[]
    for i,p in enumerate(pts):
        q=pts[min(i+1,len(pts)-1)]; r=pts[max(i-1,0)]; t=Vector((q[0]-r[0],q[1]-r[1])).normalized(); n=(-t.y,t.x)
        for s in (-1,1): x=p[0]+n[0]*w/2*s; y=p[1]+n[1]*w/2*s; v.append((x,y,gz(x,y)+z))
    for i in range(len(pts)-1): f.append((2*i,2*i+2,2*i+3,2*i+1))
    mesh('rib',v,f,m)
rd=lambda y: 9.5+5*math.sin(y*.045-.4)
ribbon([(rd(y),y) for y in range(-38,120,2)],4.2,road)
cross=lambda x: 21+2.5*math.sin(x*.06)
ribbon([(x,cross(x)) for x in range(-90,90,2)],3.4,road,.04)
def tree(x,y,s,kind=None):
    z=gz(x,y); kind=kind if kind is not None else random.random()
    prim('cyl',trunk,(x,y,z+.7*s),(.16*s,.16*s,1.4*s))
    m=random.choice(leaf)
    if kind<.3:
        for k in range(3):
            prim('cone',m,(x,y,z+(1.7+k*.95)*s),((1.25-.3*k)*s,(1.25-.3*k)*s,1.7*s))
    else:
        for k in range(5):
            r=(.75+random.random()*.45)*s; prim('ico',m,(x+random.uniform(-.65,.65)*s,y+random.uniform(-.65,.65)*s,z+(1.9+random.uniform(-.3,.9))*s),(r,r,r),True)
def house(x,y,rot,s=1):
    e=bpy.data.objects.new('h',None); sc.collection.objects.link(e); e.location=(x,y,gz(x,y)); e.rotation_euler[2]=rot; e.scale=(s,s,s)
    w,d,h=random.uniform(4.2,5.4),random.uniform(5,6.4),random.uniform(2.6,3.8); wm=random.choice(walls); rh=random.uniform(1.6,2.3)
    box(0,0,0,w,d,h,wm,parent=e); tri(0,-d/2,h,w,rh,wm,e,-1); tri(0,d/2,h,w,rh,wm,e,1); gable(0,0,h,w,d,rh,random.choice(roofs),parent=e)
    on=lambda: lit if random.random()<P['lit']*.55 else glassd
    for sx in (-1,1):
        box(sx*w*.25,-d/2-.02,h*.42,.95,.06,1.05,on(),parent=e)
        for k in (-1,0,1): box(sx*(w/2+.02),k*d*.29,h*.42,.06,.95,1.05,on(),parent=e)
# hero home
e=bpy.data.objects.new('hero',None); sc.collection.objects.link(e); e.location=(-.6,3,0); e.rotation_euler[2]=math.radians(24); 
w,d,h=6.4,6.8,4.7
box(0,0,0,w,d,h,hwall,parent=e); tri(0,-d/2,h,w,2.9,hwall,e,-1); tri(0,d/2,h,w,2.9,hwall,e,1); gable(0,0,h,w,d,2.9,hroof,over=.5,parent=e,th=.28)
# side wing
box(4.9,.9,0,3.8,4.4,2.7,hwall,parent=e)
o=gable(0,0,2.7,4.4,3.8,1.5,hroof,over=.4,parent=e); o.location=(4.9,.9,0); o.rotation_euler[2]=math.pi/2
tri2=mesh('g',[(0,-2.2,2.7),(0,2.2,2.7),(0,0,4.2)],[(0,1,2)],hwall); tri2.location=(6.8,.9,0); tri2.parent=e
box(1.7,1.2,6.2,.9,.9,2.2,mat('brick','#B9674A'),parent=e)
def win(x,y,z,ww,hh,side,m=hlit):
    if side=='f':
        box(x,y-.03,z-.09,ww+.24,.1,hh+.24-.06,white,parent=e); box(x,y-.07,z,ww,.08,hh,m,parent=e); box(x,y-.13,z,.07,.05,hh,white,parent=e); box(x,y-.13,z+hh*.5,ww,.05,.07,white,parent=e)
    else:
        box(x+.03,y,z-.09,.1,ww+.24,hh+.18,white,parent=e); box(x+.07,y,z,.08,ww,hh,m,parent=e); box(x+.13,y,z,.05,.07,hh,white,parent=e); box(x+.13,y,z+hh*.5,.05,ww,.07,white,parent=e)
f=-d/2
win(-1.75,f,.95,1.45,1.35,'f'); win(-1.6,f,3.05,1.2,1.25,'f'); win(1.6,f,3.05,1.2,1.25,'f'); win(0,f,5.25,.8,.8,'f')
win(w/2,-2.2,3.05,1.2,1.25,'s'); win(4.9,.9-2.2,.85,1.9,1.3,'f'); win(6.8,.9,.85,1.5,1.3,'s')
box(1.55,f-.04,0,1.25,.12,2.25,door,parent=e); box(1.55,f-.8,0,2.2,1.6,.16,wood,parent=e)
box(1.55,f-.75,2.55,2.4,1.7,.16,hroof,parent=e)
for sx in (.55,2.55): box(sx,f-1.45,.16,.13,.13,2.4,white,parent=e)
# garden path, hedge, fence
import mathutils
R=mathutils.Matrix.Rotation(math.radians(24),2)
wp=lambda x,y:(R@Vector((x,y)))+Vector((-.6,3))
p0,p1=wp(1.55,f-1.6),Vector((rd(-7),-7))
ribbon([tuple(p0.lerp(p1,t/10)+Vector((0,-1.0*math.sin(math.pi*t/10)))) for t in range(11)],1.15,path,.05)
for k in range(17):
    q=wp(-7.5,-6.8+k*.8); box(q.x,q.y,0,.12,.12,1.0,white,math.radians(24))
    q=wp(-7.5+k*.62,-6.8); 
    if k<13: box(q.x,q.y,0,.12,.12,1.0,white,math.radians(24))
for a,b,l,ho in ((-7.5,-.4,13,1),(-3.8,-6.8,7.4,0)):
    q=wp(a,b)
    for zz in (.35,.75): box(q.x,q.y,zz,.07 if ho else l,l if ho else .07,.1,white,math.radians(24))
for (x,y,s) in ((-5.2,1.5,1.35),(-5.8,-3.6,.9),(5.2,6.2,1.5),(-2.5,8.6,1.7),(8.9,-1.6,.8),(2.6,9.5,1.3)): q=wp(x,y); tree(q.x,q.y,s,.9)
for k in range(6): q=wp(-3+k*.55 if k<5 else 3,f-.5); prim('ico',leaf[1],(q.x,q.y,.25),(.38,.38,.38),True)
# neighbourhood
spots=[]
def ok(x,y,r): return all((x-a)**2+(y-b)**2>(r+c)**2 for a,b,c in spots)
spots.append((-.6,3,11))
for t in range(900):
    x=random.uniform(-75,75); y=random.uniform(-8,100)
    if abs(x-rd(y))<6 or abs(y-cross(x))<5.5 or not ok(x,y,4.2) or abs(x)>18+y*.75: continue
    if len(spots)>85: break
    spots.append((x,y,4.2)); house(x,y,random.choice([0,.3,-.4,1.57,1.2,.8]),random.uniform(.85,1.1))
n=0
for t in range(2600):
    x=random.uniform(-90,90); y=random.uniform(-14,125)
    if abs(x-rd(y))<3.2 or abs(y-cross(x))<2.8 or abs(x)>20+y*.8 or not ok(x,y,.2): continue
    tree(x,y,random.uniform(.8,1.5)); n+=1
    if n>300: break
# street lamps
if P['glow']:
    bulb=mat('bulb','#FFD9A0',.5,P['glow']*2.2)
    for y in range(-10,84,9):
        x=rd(y)+2.7; z=gz(x,y); box(x,y,z,.1,.1,2.9,trunk)
        prim('ico',bulb,(x,y,z+3),(.2,.2,.2),True)
        if y<40:
            l=bpy.data.lights.new('l','POINT'); l.energy=70; l.color=lin('#FFC27A')[:3]; l.shadow_soft_size=.3; lo=bpy.data.objects.new('l',l); lo.location=(x-.4,y,z+2.7); sc.collection.objects.link(lo)
    for x,y,en in ((1.55,f-1,60),(-1.75,f-1.3,55),(4.9,-2.6,60)):
        q=wp(x,y); l=bpy.data.lights.new('l','POINT'); l.energy=en*(1 if phase!='dawn' else .4); l.color=lin('#FFB45E')[:3]; l.shadow_soft_size=.4; lo=bpy.data.objects.new('l',l); lo.location=(q.x,q.y,1.9); sc.collection.objects.link(lo)
# sun
en,col,el,az=P['sun']; s=bpy.data.lights.new('s','SUN'); s.energy=en; s.color=lin(col)[:3]; s.angle=.04; so=bpy.data.objects.new('s',s); sc.collection.objects.link(so)
so.rotation_euler=(math.radians(90-el),0,math.radians(az))
# sky
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; nt=wd.node_tree; bg=nt.nodes['Background']
tc=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); cr=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],sp.inputs[0]); nt.links.new(sp.outputs['Z'],cr.inputs[0]); nt.links.new(cr.outputs[0],bg.inputs[0])
el_=cr.color_ramp.elements; el_[0].position=0; el_[0].color=lin(P['hor']); el_[1].position=.42; el_[1].color=lin(P['top']); m_=el_.new(.11 if phase=='dusk' else .15); m_.color=lin(P['mid'])
lp=nt.nodes.new('ShaderNodeLightPath'); mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=P['amb']*(1.6 if phase=='night' else 1.2); mr.inputs['To Max'].default_value=1; nt.links.new(lp.outputs['Is Camera Ray'],mr.inputs['Value']); nt.links.new(mr.outputs['Result'],bg.inputs[1])
# camera
c=bpy.data.cameras.new('c'); c.lens=40; c.sensor_fit='HORIZONTAL'; c.sensor_width=26.47; co=bpy.data.objects.new('c',c); sc.collection.objects.link(co); sc.camera=co
co.location=(3.5,-33,15.5); tgt=Vector((1.2,3,6.6)); co.rotation_euler=(tgt-co.location).to_track_quat('-Z','Y').to_euler(); c.shift_y=.10
sc.render.engine='CYCLES'; sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5
sc.render.resolution_x=W; sc.render.resolution_y=int(W*1.6); sc.view_settings.view_transform='Standard'
sc.render.filepath=out; sc.render.image_settings.file_format='PNG'
bpy.ops.render.render(write_still=True)
