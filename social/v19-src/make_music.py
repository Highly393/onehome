import numpy as np, wave, sys
CUT=sys.argv[2] if len(sys.argv)>2 else 'ai'
KEY={'ai':2,'eve':-2,'wkd':0}[CUT]
SEED={'ai':191,'eve':192,'wkd':193}[CUT]
SR=44100; DUR=15.0; N=int(SR*DUR)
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
# ---------- arrangement: 120 BPM, F major (F C Dm Bb), 15 s ----------
def pad(ms,dur,gain=0.1,att=0.6):
    n=int(dur*SR); t=T(n); e=np.minimum(1,t/att)*np.minimum(1,(dur-t)/0.4).clip(0)
    x=sum(saw(mtof(m),n,0.004)+saw(mtof(m),n,-0.006) for m in ms); return lp(x*e,1800)*gain
def bass(m,dur=0.24):
    n=int(dur*SR); t=T(n); x=np.sin(2*np.pi*mtof(m)*t)+0.4*np.tanh(2*np.sin(2*np.pi*mtof(m)*t)); return x*env(n,0.003,dur*0.7,3)
CH={'F':[53,57,60,65],'C':[52,55,60,64],'Dm':[50,53,57,62],'Bb':[50,53,58,62]}
RT={'F':29,'C':36,'Dm':38,'Bb':34}
prog={'ai':['F','C','Dm','Bb'],'eve':['Dm','Bb','F','C'],'wkd':['Bb','F','C','Dm']}[CUT]
# intro: pad swell, sparkles as the dots gather, riser into the drop
add(pad(CH['F']+[72],1.6,0.08,0.9),0.0,1.0)
for i in range(14): add(bell(84+[0,2,4,7,9,12][i%6],0.4),0.12+i*0.065,0.05+0.004*i,(hash_:=((i*37)%11)/5-1))
add(noise_sweep(0.9,300,7000,rev=True),0.6,0.35)
add(boom(1.2),1.5,0.7); add(crash(1.4),1.5,0.28)
# groove 1.5 - 10.5
for b in range(18):
    t=1.5+b*0.5; ch=prog[(b//4)%4]
    add(kick(),t,0.85)
    if b%2==1: add(clap(),t,0.5,0.05)
    add(hat(),t+0.25,0.2,0.3); add(hat(),t+0.125,0.07,-0.3); add(hat(),t+0.375,0.07,-0.3)
    for e in range(2): add(bass(RT[ch]+12*(e%2)),t+e*0.25,0.32)
    notes=CH[ch]+[CH[ch][1]+12]
    for e in range(4): add(pluck(notes[(b*4+e)%5]+12,0.28,0.9),t+e*0.125,0.1,(-0.4 if e%2 else 0.4))
    if b%4==0: add(pad(CH[ch],2.0,0.045,0.2),t,1.0)
# scene changes: whoosh + light crash
for t in [3.0,4.5,6.0,7.5,9.0]:
    add(noise_sweep(0.34,600,8000),t-0.2,0.28,0.2); add(crash(0.8),t,0.08)
# per-scene sound effects, keyed to each cut's on-screen flourish
FX={'ai':['type','dots','chips','cards','scan','stars'],'eve':['dots','scramble','chips','avatars','stars','cards'],'wkd':['dots','dots','stars','avatars','cards','photos']}[CUT]
for i,k in enumerate(FX):
    a=1.5+i*1.5
    if k=='cards':
        add(blip(81),a+0.6,0.2,-0.5); add(blip(86),a+0.85,0.2,0.5)
    elif k=='dots':
        for j in range(5): add(blip(79+j*2,0.08),a+0.25+j*0.06,0.12,-0.6+0.3*j)
    elif k=='stars':
        for j in range(10): add(click(),a+0.35+j*0.06,0.18)
        for j,m in enumerate([77,81,84,89,93]): add(bell(m,0.7),a+0.35+j*0.07,0.16,-0.5+0.25*j)
    elif k=='avatars':
        for j in range(4): add(blip(74+j*3,0.1),a+0.3+j*0.1,0.26,-0.6+0.4*j); add(click(),a+0.55+j*0.1,0.3)
        add(bell(89,0.6),a+0.95,0.14)
    elif k=='photos':
        for j,m in enumerate([84,88,91]): add(bell(m,0.9),a+0.2+j*0.12,0.13,(-0.5,0.5,0)[j])
    elif k=='chips':
        for j in range(3): add(blip(76+j*4,0.1),a+0.3+j*0.14,0.24,-0.5+0.5*j)
        add(bell(88,0.5),a+0.9,0.12)
    elif k=='scan':
        add(noise_sweep(0.9,500,6000),a+0.3,0.22); add(blip(91,0.1),a+1.2,0.2)
    elif k in('type','scramble'):
        for j in range(14): add(click(),a+0.25+j*0.035,0.22,((j%3)-1)*0.3)
        if k=='scramble':
            for j in range(8):
                n=int(0.04*SR); x=np.round(rng.standard_normal(n)*3)/3; add(hp(x,1200)*env(n,0.001,0.03,3),a+0.75+j*0.045,0.12,((j%2)*2-1)*0.4)
            add(thwack(50),a+1.1,0.35); add(click(),a+1.2,0.5)
        else:
            for j,m in enumerate([84,91]): add(bell(m,0.6),a+0.95+j*0.08,0.15,0.2)
# word burst 10.5 - 12.0: a stab on every word
stabs=[65,67,69,70,72,74]
for i,m in enumerate(stabs):
    t=10.5+i*0.25; add(kick(punch=1.1),t,0.9); add(thwack(m-24),t,0.28)
    n=int(0.22*SR); tt=T(n); e=np.exp(-tt*9)
    for o in [0,4,7]: add((saw(mtof(m+o),n,0.004)+saw(mtof(m+o),n,-0.004))*e,t,0.07,-0.3+0.3*(o/7))
    add(hat(True),t+0.125,0.12,0.3)
add(noise_sweep(0.6,400,9000,rev=True),11.45,0.32)
# end: big landing, sparkles as the ring forms, mark drop, title decode
add(boom(1.8),12.0,0.75); add(crash(1.8),12.0,0.3)
add(pad([41,53,60,65,69,72,76],3.0,0.06,0.3),12.0,1.0)
for i in range(12): add(bell([77,81,84,88,89,93][i%6],0.5),12.05+i*0.06,0.06,-0.6+0.1*i)
n=int(0.35*SR); tt=T(n); f=mtof(93)*2**(-tt/0.35*1.2); add(np.sin(2*np.pi*np.cumsum(f)/SR)*np.sin(np.pi*tt/0.35)**0.5*0.35,12.62,0.14)
add(kick(punch=1.3),13.0,0.75); add(boom(1.6),13.0,0.45)
for j,m in enumerate([53,60,65,69,72,76,79]):
    add(bell(m+12,1.8),13.0+j*0.025,0.11,-0.6+0.2*j)
for i in range(18): add(click(),13.1+i*0.035,0.12,((i%3)-1)*0.4)
add(bell(89,1.2),14.1,0.14,0.2); add(bell(84,1.2),14.25,0.1,-0.2)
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
fade=np.ones(N); fn=int(0.5*SR); fade[-fn:]=np.linspace(1,0,fn)**2
L*=fade*0.89; R*=fade*0.89
out=np.stack([L,R],1); pcm=(out*32767).astype('<i2')
with wave.open(sys.argv[1] if len(sys.argv)>1 else 'music.wav','wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('peak ok', np.max(np.abs(out)))
