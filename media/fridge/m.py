import numpy as np,wave,random
R=44100;a=np.zeros(int(R*19));random.seed(1)
def add(t,s):
    i=int(t*R);a[i:i+len(s)]+=s[:len(a)-i]
def thud(v=.9):
    x=np.arange(int(R*.4))/R;return v*np.sin(2*np.pi*(70-40*x)*x)*np.exp(-x*12)+.15*np.random.randn(len(x))*np.exp(-x*60)
def click():
    x=np.arange(int(R*.03))/R;return .25*np.random.randn(len(x))*np.exp(-x*220)
def ding(f,v=.35):
    x=np.arange(int(R*1.5))/R;return v*(np.sin(2*np.pi*f*x)+.4*np.sin(4*np.pi*f*x))*np.exp(-x*3)
np.random.seed(2)
add(.2,thud())
for s in [2.0,3.1,4.3,5,5.7,6.4,7.1,7.8,9,10,11.2,12.2]:
    for k in range(9): add(s+k*.06+random.random()*.02,click())
add(9,thud(.7));add(11.2,thud(.7))
for i in range(14): add(13.3+i*.06+random.random()*.05,thud(.35+random.random()*.3))
x=np.arange(int(R*14))/R;a[:len(x)]+=.025*np.sin(2*np.pi*55*x)+.012*np.sin(2*np.pi*110*x)
add(14.7,ding(523));add(15.6,ding(784,.45));add(15.6,ding(1047,.25))
a=np.clip(a/np.abs(a).max()*.85,-1,1)
w=wave.open('m.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(R);w.writeframes((a*32767).astype(np.int16).tobytes())
