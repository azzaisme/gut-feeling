import json,subprocess,pathlib
for key,line in json.load(open('src/lines.json')).items():
 pathlib.Path('/tmp/gut-line.txt').write_text(line)
 subprocess.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i','flite=textfile=/tmp/gut-line.txt:voice=slt','-af','asetrate=17000,aresample=44100,atempo=0.95,highpass=f=105,acompressor=threshold=0.09:ratio=3:makeup=1.8,aecho=0.8:0.75:42:0.13,loudnorm=I=-17:TP=-2:LRA=7','-ar','44100','-b:a','80k','public/voice/'+key+'.mp3'],check=True)
