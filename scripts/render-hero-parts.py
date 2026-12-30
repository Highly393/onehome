# Renders the moving parts of the Home picture (assets/images/hero/car-*.webp) and measures where the road,
# lamps, chimney and windows are, for src/features/home/house-map.ts. Builds the same street as render-hero.py.
#   python scripts/render-hero-parts.py dusk 1600 48 /tmp/car-dusk.png     (phase, width, samples, output)
#   ffmpeg -i /tmp/car-dusk.png -c:v libwebp -quality 88 -pix_fmt yuva420p assets/images/hero/car-dusk.webp
# It prints the measurements as JSON: x and y are shares of the picture, scale is 1 where the car was rendered.
import os
_street=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'render-hero.py')).read()
exec(_street.split("sc.render.engine='CYCLES'")[0])
from bpy_extras.object_utils import world_to_camera_view as W2C
from mathutils import Matrix
import json
sc.render.engine='CYCLES'; sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True; sc.view_settings.view_transform='Standard'
sc.render.resolution_x=W; sc.render.resolution_y=int(W*1.6); sc.render.resolution_percentage=100
bpy.context.view_layer.update()
def P2(x,y,z):
    v=W2C(sc,co,Vector((x,y,z))); return (round(v.x,4),round(1-v.y,4),v.z)
info={}
lane=lambda y:rd(y)-1.0
ref=P2(lane(6),6,.5)[2]
info['road']=[(y,*P2(lane(y),y,gz(lane(y),y)+.45)[:2],round(ref/P2(lane(y),y,.5)[2],3)) for y in range(76,-15,-6)]
info['lamps']=[(*P2(rd(y)+2.7,y,gz(rd(y)+2.7,y)+3)[:2],round(ref/P2(rd(y)+2.7,y,3)[2],3)) for y in range(-10,84,9)]
hw=lambda x,y,z:(lambda q:P2(q.x,q.y,z)[:2])(wp(x,y))
info['chimney']=hw(1.7,1.2,8.4)
def rect(x0,x1,y,z0,z1): return [hw(x0,y,z0),hw(x1,y,z0),hw(x1,y,z1),hw(x0,y,z1)]
info['wins']=dict(downL=rect(-2.475,-1.025,f-.1,.95,2.3),upL=rect(-2.2,-1.0,f-.1,3.05,4.3),upR=rect(1.0,2.2,f-.1,3.05,4.3),attic=rect(-.4,.4,f-.1,5.25,6.05),wing=rect(3.95,5.85,.9-2.3,.85,2.15))
print(json.dumps(info))
# the car, alone
for o in list(sc.objects):
    if o.type=='MESH': o.visible_camera=False
y0=6; t=Vector((rd(y0-1)-rd(y0+1),-2)).normalized(); ang=math.atan2(t.y,t.x)
E=bpy.data.objects.new('car',None); sc.collection.objects.link(E); E.location=(lane(y0),y0,.06); E.rotation_euler[2]=ang
body=mat('cb','#FFC64A',.35); dark=mat('cd','#1C2546',.15); tyre=mat('ct','#20222B',.7); rim=mat('cr','#E9EDF5',.4)
lamp=mat('cl','#FFE9A8',.4,9 if phase!='day' else 1.2)
box(0,0,.28,3.0,1.45,.62,body,parent=E,bev=.2); box(-.2,0,.82,1.7,1.25,.62,body,parent=E,bev=.16)
box(-.2,0,.98,1.76,.98,.28,dark,parent=E,bev=.06); box(-.2,0,.98,1.2,1.3,.28,dark,parent=E,bev=.06)
for sx in (-.95,.95):
    for sy in (-.68,.68):
        for r,mm,off in ((.34,tyre,0),(.18,rim,.1)):
            import bmesh as BM
            b=BM.new(); BM.ops.create_cone(b,cap_ends=True,segments=28,radius1=r,radius2=r,depth=.24); me=bpy.data.meshes.new('t'); b.to_mesh(me); b.free(); me.materials.append(mm)
            o=bpy.data.objects.new('t',me); sc.collection.objects.link(o); o.parent=E; o.location=(sx,sy+math.copysign(off,sy),.34); o.rotation_euler[0]=math.pi/2
for sy in (-.45,.45): box(1.48,sy,.52,.1,.3,.2,lamp,parent=E,bev=.04)
sc.render.film_transparent=True
for o in sc.objects:
    if o.type=='MESH' and not o.visible_camera: o.hide_render=True
fl=bpy.data.lights.new('fl','AREA'); fl.energy={'dawn':260,'day':200,'dusk':260,'night':130}[phase]; fl.size=3; fl.color=lin({'dawn':'#FFD9B0','day':'#FFFFFF','dusk':'#FFB08A','night':'#AFC0FF'}[phase])[:3]
fo=bpy.data.objects.new('fl',fl); fo.location=(lane(y0)-3,y0-5,5); fo.rotation_euler=(Vector((lane(y0),y0,.6))-fo.location).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(fo)
c_=P2(lane(y0),y0,.6); r=sc.render; r.use_border=True; r.use_crop_to_border=True
hw_=.06; hh=hw_/1.6
r.border_min_x=c_[0]-hw_; r.border_max_x=c_[0]+hw_; r.border_min_y=1-c_[1]-hh; r.border_max_y=1-c_[1]+hh
r.resolution_percentage=100; r.filepath=out; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'
bpy.ops.render.render(write_still=True)
