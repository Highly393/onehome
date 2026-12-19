# Original score + sound design for OneHome Reels v20 (from the v17 score; key and seed vary per cut), synthesised from scratch with numpy.
# No samples, loops or third-party recordings are used, so the result is wholly owned.
# 120 BPM, A minor (Am F C G), 20 s, 44.1 kHz stereo -> music.wav
import numpy as np, wave, sys
CUT=sys.argv[2] if len(sys.argv)>2 else 'morning'
KEY={'morning':2,'chats':0,'plan':-3}[CUT]
SEED={'morning':201,'chats':202,'plan':203}[CUT]
SR=44100; DUR=20.0; N=int(SR*DUR)
rng=np.random.default_rng(SEED)
L=np.zeros(N); R=np.zeros(N)
BEAT=0.5
def T(n): return np.arange(n)/SR
def add(sig,t0,gain=1.0,pan=0.0):
    i=int(t0*SR)
    if i>=N: return
    if i<0: sig=sig[-i:]; i=0
    n=min(len(sig),N-i)
    l=np.cos((pan+1)*np.pi/4); r=np.sin((pan+1)*np.pi/4)
    L[i:i+n]+=sig[:n]*gain*l*1.414; R[i:i+n]+=sig[:n]*gain*r*1.414
def env(n,a=0.003,d=0.2,curve=6):
    t=T(n); e=np.minimum(1,t/max(a,1e-5))*np.exp(-curve*np.maximum(0,t-a)/max(d,1e-5)); return e
def lp(x,fc):
    # one-pole lowpass, fc scalar or per-sample array
    fc=np.broadcast_to(np.asarray(fc,float),x.shape)
    a=1-np.exp(-2*np.pi*fc/SR); y=np.empty_like(x); z=0.0
    for i in range(len(x)):
        z+=a[i]*(x[i]-z); y[i]=z
    return y
def hp(x,fc): return x-lp(x,fc)
def mtof(m): return 440*2**((m+KEY-69)/12)
def saw(f,n,detune=0.0):
    t=T(n); ph=(f*(1+detune))*t; return 2*(ph-np.floor(ph+0.5))
# ---------- instruments ----------
def kick(n=int(0.45*SR),punch=1.0):
    t=T(n); f=45+120*np.exp(-t*28); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-t*7.5)*punch+0.3*np.sin(ph*2)*np.exp(-t*40)
def clap():
    n=int(0.3*SR); t=T(n); x=rng.standard_normal(n)
    e=np.zeros(n)
    for k,o in enumerate([0,0.011,0.022]): e+=np.where(t>=o,np.exp(-(t-o)*(60 if k<2 else 16)),0)
    return hp(x,900)*e*0.8
def hat(open_=False):
    n=int((0.22 if open_ else 0.06)*SR); x=rng.standard_normal(n); return hp(x,7000)*env(n,0.001,0.05 if open_ else 0.012,4)
def pluck(m,dur=0.35,bright=1.0):
    n=int(dur*SR); f=mtof(m); t=T(n)
    x=0.6*saw(f,n)+0.4*saw(f,n,0.007); x=lp(x,1500+4500*bright*np.exp(-t*12))
    return x*env(n,0.002,dur*0.5,5)
def bell(m,dur=0.9):
    n=int(dur*SR); t=T(n); f=mtof(m)
    return (np.sin(2*np.pi*f*t)+0.35*np.sin(2*np.pi*f*2.76*t)*np.exp(-t*8)+0.2*np.sin(2*np.pi*f*5.4*t)*np.exp(-t*14))*env(n,0.001,dur*0.6,5)
def blip(m,dur=0.12):
    n=int(dur*SR); t=T(n); f=mtof(m)*(1+0.5*np.exp(-t*60)); return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,0.001,dur*0.5,6)
def noise_sweep(dur,f0,f1,rev=False):
    n=int(dur*SR); x=rng.standard_normal(n); t=np.linspace(0,1,n)
    fc=f0*(f1/f0)**t; y=lp(x,fc)-lp(x,fc*0.25)
    e=np.sin(np.pi*t)**1.2 if not rev else t**2.5
    return y*e
def boom(dur=1.4):
    n=int(dur*SR); t=T(n); f=38+60*np.exp(-t*6); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*2.4)
def crash(dur=1.6):
    n=int(dur*SR); x=rng.standard_normal(n); return hp(x,4000)*env(n,0.002,dur*0.5,4)*0.6
def click():
    n=int(0.03*SR); t=T(n); return (np.sin(2*np.pi*2400*t)+rng.standard_normal(n)*0.5)*np.exp(-t*300)
def thwack(m=45):
    n=int(0.25*SR); t=T(n); f=mtof(m)*(1+2*np.exp(-t*50))
    return (np.tanh(3*np.sin(2*np.pi*np.cumsum(f)/SR))*np.exp(-t*14)*0.7+hp(rng.standard_normal(n),2000)*np.exp(-t*40)*0.4)
# ---------- harmony ----------
CH={'Am':[57,60,64,69],'F':[53,57,60,65],'C':[48,55,60,64],'G':[55,59,62,67]}
ROOT={'Am':33,'F':29,'C':36,'G':31}
bars=[(2,'Am'),(4,'F'),(6,'C'),(8,'G'),(10,'Am'),(12,'F'),(14,'C'),(16,'G')]
GROOVE=(2.0,17.3)
# drums
for b in range(int((GROOVE[1]-GROOVE[0])/BEAT)+1):
    t=GROOVE[0]+b*BEAT
    if t>=GROOVE[1]: break
    if 5.0<=t<6.25: # breakdown under the bubbles/drawing: kicks only on 1
        if abs(t-5.0)<1e-6: add(kick(),t,0.9)
        continue
    add(kick(),t,0.8)
    if b%2==1: add(clap(),t,0.55,0.05)
    add(hat(),t+0.25,0.22,0.3)
    add(hat(),t+0.125,0.08,-0.3); add(hat(),t+0.375,0.08,-0.3)
    if b%4==3: add(hat(True),t+0.25,0.12,0.35)
# snare-ish build into the tiles drop
for i in range(16):
    t=15.0+i*0.0625
    add(clap(),t,0.08+0.25*(i/16),0)
# sidechain envelope from the kick grid
sc=np.ones(N)
for b in range(int((GROOVE[1]-GROOVE[0])/BEAT)+1):
    t=GROOVE[0]+b*BEAT
    if 5.0<t<6.25 or t>=GROOVE[1]: continue
    i=int(t*SR); n=int(0.32*SR); k=1-0.75*np.exp(-T(n)*14)[:min(n,N-i)]
    sc[i:i+len(k)]=np.minimum(sc[i:i+len(k)],k)
# bass: offbeat 8ths + root on 1
bass=np.zeros(N)
for t0,c in bars:
    for k in range(8):
        t=t0+k*0.25
        if t>=GROOVE[1] or (5.0<=t<6.25 and k%4!=0): continue
        m=ROOT[c]+(12 if k in (3,6) else 0)
        n=int(0.22*SR); f=mtof(m); x=0.7*saw(f,n)+0.5*np.sin(2*np.pi*f*T(n))
        i=int(t*SR); seg=x*env(n,0.004,0.18,3); bass[i:i+n][:len(seg[:N-i])]+=seg[:N-i]
bass=lp(bass,900)*sc
L+=bass*0.42; R+=bass*0.42
# pad (intro in, under everything, swells at the end)
pad=np.zeros(N); padR=np.zeros(N)
def padchord(notes,t0,dur,gain):
    n=int(dur*SR); t=T(n); e=np.minimum(1,t/0.35)*np.minimum(1,(dur-t)/0.4).clip(0,1)
    xl=sum(saw(mtof(m),n,-0.004)+saw(mtof(m),n,0.006) for m in notes)
    xr=sum(saw(mtof(m),n,0.004)+saw(mtof(m),n,-0.006) for m in notes)
    i=int(t0*SR); n2=min(n,N-i); pad[i:i+n2]+=(xl*e*gain)[:n2]; padR[i:i+n2]+=(xr*e*gain)[:n2]
padchord(CH['Am'],0.0,2.05,0.05)
for t0,c in bars:
    if t0>=17.3: continue
    padchord(CH[c],t0,min(2.05,17.4-t0),0.06)
cut=np.full(N,1800.0); cut[:int(2*SR)]=np.linspace(300,1800,int(2*SR))
pad=lp(pad,cut)*sc; padR=lp(padR,cut)*sc
L+=pad*1.1; R+=padR*1.1
# chord stabs on the syncopation (on "and" of 2 and on 4-and)
for t0,c in bars:
    for off in (0.75,1.25,1.75):
        t=t0+off
        if t>=GROOVE[1] or 5.0<=t<6.25: continue
        for j,m in enumerate(CH[c]): add(pluck(m+12,0.28,0.8),t,0.17,(-0.4+0.27*j))
# arp lead in the feature section (8..14) and phone (16..17.3)
arp=[0,2,3,2,1,2,3,1]
for t0,c in bars:
    for k in range(16):
        t=t0+k*0.125
        if t>=GROOVE[1]: break
        if 14<=t<15 or 5.0<=t<6.25: continue
        m=CH[c][arp[k%8]]+24
        add(pluck(m,0.18,1.0),t,(0.13 if t>=8 else 0.08),0.5*np.sin(k))
# ---------- sound design locked to picture ----------
# intro: bounce blips + rising tone
for t,m in [(0.5,76),(1.0,79),(1.5,84)]: add(bell(m,0.8),t,0.6,-0.2)
add(noise_sweep(1.0,400,9000,rev=True),1.0,0.35)
add(boom(),2.0,0.5); add(crash(),2.0,0.35); add(kick(punch=1.3),2.0,0.4)
# word slams
for t in [2.0,2.5,3.0,3.25]: add(thwack(45 if t!=2.5 else 50),t,0.35)
# bubbles
pent=[69,72,74,76,79,81,84,86]
for i in range(16): add(blip(pent[(i*3)%8]+12,0.1),4.0+i*0.0625,0.22,np.sin(i*1.7)*0.7)
add(noise_sweep(0.45,8000,300),5.0,0.4)   # suck in
add(blip(72,0.15),5.4,0.35)
# drawing the mark: soft upward gliss
n=int(0.6*SR); tt=T(n); f=mtof(60)*2**(tt/0.6*1.0); add(np.sin(2*np.pi*np.cumsum(f)/SR)*np.sin(np.pi*tt/0.6)*0.5,5.5,0.18)
add(noise_sweep(0.5,300,6000,rev=True),5.75,0.3)
add(boom(1.0),6.25,0.5); add(crash(1.2),6.25,0.25)
add(thwack(40),6.85,0.3); add(noise_sweep(0.3,2000,9000),6.85,0.2)
# feature cuts: whoosh + accent
for t in [8,9,10,11,12,13]:
    add(noise_sweep(0.25,600,7000),t-0.12,0.22,0.3)
    add(thwack(52),t,0.18)
add(bell(84,0.6),8.18,0.12,0.4); add(bell(88,0.6),8.36,0.12,-0.4); add(bell(91,0.6),8.54,0.12,0.2); add(bell(93,0.6),8.72,0.1,-0.2)
add(click(),9.35,0.6); add(blip(79,0.1),9.42,0.25); add(bell(96,0.9),9.5,0.18,0.3)
for t,m in [(10.3,76),(10.42,79),(10.54,83)]: add(blip(m,0.12),t+0.16,0.3)
add(bell(88,0.7),10.68,0.15)
for t,m in [(11.05,79),(11.25,83),(11.42,86)]: add(blip(m,0.1),t,0.28,0.2)
add(thwack(38),11.66,0.3); add(click(),11.76,0.7)
for i in range(4): add(blip(76+i*3,0.1),12.65+i*0.1,0.22,(-0.6+0.4*i))
add(noise_sweep(0.6,500,5000),12.95,0.3,-0.3); add(noise_sweep(0.6,500,5000),13.1,0.25,0.3)
for i in range(6): add(noise_sweep(0.18,1500,6000),14.0+i*0.11,0.12,(-0.6+0.24*i))
add(click(),14.35,0.4)
add(boom(1.0),16.0,0.55); add(crash(1.2),16.0,0.3)
for t,m in [(16.5,81),(16.65,84),(16.8,88)]: add(blip(m,0.1),t,0.25,0.3)
# end: fall whistle, bounces, draw, final chord
n=int(0.45*SR); tt=T(n); f=mtof(96)*2**(-tt/0.45*1.5); add(np.sin(2*np.pi*np.cumsum(f)/SR)*np.sin(np.pi*tt/0.45)**0.5*0.4,17.5,0.15)
add(bell(84,0.8),17.95,0.3); add(bell(88,0.6),18.25,0.25)
n=int(0.6*SR); tt=T(n); f=mtof(64)*2**(tt/0.6); add(np.sin(2*np.pi*np.cumsum(f)/SR)*np.sin(np.pi*tt/0.6)*0.5,18.25,0.15)
add(boom(1.6),18.7,0.45); add(kick(punch=1.2),18.7,0.5)
fin=[48,55,60,64,67,71,74]  # Cmaj9
for j,m in enumerate(fin):
    n=int(1.3*SR); tt=T(n); e=np.minimum(1,tt/0.01)*np.exp(-tt*1.6)
    add((saw(mtof(m),n,0.004)+saw(mtof(m),n,-0.005))*e*0.5,18.7,0.13,-0.6+0.2*j)
    add(bell(m+24,1.3),18.7+j*0.03,0.12,-0.6+0.2*j)
# ---------- reverb (FFT convolution with a decaying noise tail) ----------
def reverb(x,seed,dec=1.1,mix=0.18):
    r=np.random.default_rng(seed); n=int(dec*SR); ir=r.standard_normal(n)*np.exp(-T(n)*5/dec); ir[:int(0.012*SR)]=0
    ir=lp(ir,6000); m=1<<int(np.ceil(np.log2(len(x)+n)))
    y=np.fft.irfft(np.fft.rfft(x,m)*np.fft.rfft(ir,m),m)[:len(x)]
    y/=np.max(np.abs(y))+1e-9; return x+y*mix*np.max(np.abs(x))
L=reverb(L,1); R=reverb(R,2)
# master: gentle glue + soft clip, fade tail
mx=max(np.max(np.abs(L)),np.max(np.abs(R)))
L/=mx; R/=mx
L=np.tanh(1.6*L)/np.tanh(1.6); R=np.tanh(1.6*R)/np.tanh(1.6)
fade=np.ones(N); fn=int(0.35*SR); fade[-fn:]=np.linspace(1,0,fn)**2
L*=fade*0.89; R*=fade*0.89
out=np.stack([L,R],1); pcm=(out*32767).astype('<i2')
with wave.open(sys.argv[1] if len(sys.argv)>1 else 'music.wav','wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('peak ok', np.max(np.abs(out)))
