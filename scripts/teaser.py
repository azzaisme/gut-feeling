"""Score and cut a 24 fps private gameplay teaser from views.py --reel frames."""
from pathlib import Path
import subprocess,sys,wave
import numpy as np

folder=Path(sys.argv[1])
rate=48000
audio=np.zeros((15*rate,2))
def tone(start,duration,hz,level,pan=0,bend=0,decay=3):
    i=int(start*rate)
    t=np.arange(min(int(duration*rate),len(audio)-i))/rate
    env=np.minimum(t/.017,1)*np.minimum((duration-t)/.07,1)*np.exp(-t*decay/duration)
    p=2*np.pi*hz*(t+bend*(1-np.exp(-12*t))/12)
    sound=level*env*(np.sin(p)+.14*np.sin(2.003*p))
    audio[i:i+len(t)] += sound[:,None]*np.sqrt([1-pan,1+pan])
for bar,root in enumerate([130.81,98,110,87.31,130.81]):
    at=bar*3
    for j in range(4):
        tone(at+j*.75,.38,51,.42,bend=.95,decay=6)
        tone(at+j*.75+.19,.27,47,.26,bend=.61,decay=6)
    for j,k in enumerate([1,1.5,2,2.5]):
        tone(at+.065*j,3.4,root*k,.117,(-1)**j*.5)
    for j,k in enumerate([2,3,4,3.75,3,4.5,5,6][:4+bar]):
        tone(at+.375*j,.86,root*k,.087,(-1)**j*.62,.15,5)
audio[-rate:] *= np.linspace(1,0,rate)[:,None]
with wave.open(str(folder/'score.wav'),'wb') as out:
    out.setparams((2,2,rate,0,'NONE',''))
    out.writeframes((audio*(27000/np.max(np.abs(audio)))).astype('<i2').tobytes())
fx=['fade=in:d=0.45']
for i,text in enumerate(['Somebody just ordered lunch.','Grow a factory.','Feed a colony.','Keep it all down.','Gut Feeling']):
    last=i==4
    x='(w-text_w)/2' if last else '52'
    y='(h-text_h)/2' if last else 'h-105'
    start=i*3+.18
    fx.append(f"drawtext=fontfile=dist/fredoka600.woff2:text='{text}':fontsize={92 if last else 41}:fontcolor={'0xd7ffa3' if last else '0xfff8de'}:borderw={5 if last else 3}:bordercolor=0x321029:shadowy=4:shadowcolor=0x160028@0.65:x={x}:y={y}:alpha='clip((t-{start})*4,0,1)*clip(({start+2.7}-t)*4,0,1)'")
fx.append('fade=out:st=14.5:d=0.5')
subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','24','-i',str(folder/'%03d.jpg'),'-i',str(folder/'score.wav'),'-vf',','.join(fx),'-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',sys.argv[2]],check=True)
