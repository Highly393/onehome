import subprocess, numpy as np, wave
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W,H,FPS=1080,1920,30
BG=(11,11,13);FG=(245,245,247);MUTED=(170,171,180);ORANGE=(232,97,60);BLUE=(143,192,255)
F="/usr/share/fonts/opentype/inter/"
font=lambda n,s:ImageFont.truetype(F+n,s)
g=Image.new("RGB",(W,H),BG);d=ImageDraw.Draw(g)
d.ellipse((W-700,-350,W+350,700),fill=(40,58,88));d.ellipse((-400,H-700,600,H+400),fill=(60,30,22))
g=g.filter(ImageFilter.GaussianBlur(170))
logo=Image.open("social/screens/logo.png").convert("RGBA")
def centre(d,t,y,f,c): d.text(((W-d.textlength(t,font=f))/2,y),t,font=f,fill=c)
def hook():
    i=g.copy();d=ImageDraw.Draw(i)
    centre(d,"HOLIDAY BRAIN?",560,font("Inter-Medium.otf",46),ORANGE)
    big=font("InterDisplay-Bold.otf",128)
    centre(d,"“Wait, what",660,big,FG);centre(d,"day is it?”",810,big,BLUE)
    centre(d,"Get your family back on track.",1060,font("Inter-Regular.otf",46),MUTED)
    return i
def screen(name,a,b):
    i=g.copy();d=ImageDraw.Draw(i)
    big=font("InterDisplay-Bold.otf",72)
    centre(d,a,230,big,FG);centre(d,b,320,big,BLUE)
    s=Image.open(f"social/screens/{name}.png").convert("RGB")
    sh=1180;sw=int(s.width*sh/s.height);s=s.resize((sw,sh),Image.LANCZOS)
    m=Image.new("L",(sw,sh),0);ImageDraw.Draw(m).rounded_rectangle((0,0,sw,sh),46,fill=255)
    x,y=(W-sw)//2,460
    d.rounded_rectangle((x-10,y-10,x+sw+10,y+sh+10),54,fill=(44,44,50));i.paste(s,(x,y),m)
    return i
def end():
    i=g.copy();d=ImageDraw.Draw(i)
    l=logo.resize((300,int(logo.height*300/logo.width)),Image.LANCZOS);i.paste(l,((W-300)//2,560),l)
    big=font("InterDisplay-Bold.otf",92)
    centre(d,"New year.",900,big,FG);centre(d,"Everyone on track.",1010,big,BLUE)
    centre(d,"Coming soon · @onehome491",1200,font("Inter-Medium.otf",42),MUTED)
    return i
scenes=[(hook(),1.6),(screen("aievent","The dentist?","Just tell OneHome AI."),2.2),
 (screen("calendar","Every plan,","one calendar."),2.0),(screen("tasks","Every job","gets a name."),2.0),(end(),2.2)]
total=sum(t for _,t in scenes)
# original soft pluck loop
sr=44100;a=np.zeros(int(sr*total))
notes=[261.63,329.63,392.0,523.25,293.66,349.23,440.0,587.33,220.0,329.63,440.0,523.25,196.0,293.66,392.0,493.88]
step=0.25;k=0
while k*step<total:
    t=np.arange(int(sr*0.6))/sr;f=notes[k%16]
    n=(np.sin(2*np.pi*f*t)+0.3*np.sin(4*np.pi*f*t))*np.exp(-t*7)*np.minimum(1,t/0.005)
    s=int(k*step*sr);e=min(len(a),s+len(n));a[s:e]+=n[:e-s];k+=1
a*=0.35/np.abs(a).max();fade=int(sr*0.6);a[-fade:]*=np.linspace(1,0,fade)
with wave.open("m.wav","w") as w: w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((a*32767).astype(np.int16).tobytes())
p=subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i","m.wav","-c:v","libx264","-pix_fmt","yuv420p","-crf","20","-c:a","aac","-ar","44100","-b:a","128k","-movflags","+faststart","-shortest","reel.mp4"],stdin=subprocess.PIPE)
prev=None
for idx,(im,dur) in enumerate(scenes):
    n=round(dur*FPS)
    for f in range(n):
        z=1+0.035*f/n
        fr=im.resize((int(W*z),int(H*z)),Image.BICUBIC);x=(fr.width-W)//2;y=(fr.height-H)//2
        fr=fr.crop((x,y,x+W,y+H))
        if prev is not None and f<6: fr=Image.blend(prev,fr,(f+1)/7)
        p.stdin.write(fr.tobytes())
    prev=fr
p.stdin.close();p.wait()
c=Image.new("RGB",(W*5//3+40,H//3),"red")
for i,(im,_) in enumerate(scenes): c.paste(im.resize((W//3,H//3)),(i*(W//3+10),0))
c.save("reelsheet.jpg")
