"""Rebuild the offline placeholder track. Never requires an API key."""
import json, pathlib, subprocess, tempfile
lines = json.loads(pathlib.Path('src/lines.json').read_text())
with tempfile.TemporaryDirectory() as tmp:
    source = pathlib.Path(tmp) / 'line.txt'
    for key, line in lines.items():
        source.write_text(line)
        rate = 0.94 if key.startswith('find') or key in ['win','loss','intro','idle'] else 1.02
        subprocess.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i',
                        f'flite=textfile={source}:voice=rms','-af',
                        f'atempo={rate},highpass=f=75,acompressor=threshold=0.09:ratio=2:makeup=1.6,loudnorm=I=-17:TP=-2:LRA=7',
                        '-ar','44100','-b:a','80k',f'public/voice/{key}.mp3'],check=True)
pathlib.Path('src/recorded.json').write_text(json.dumps(lines,indent=2,ensure_ascii=False)+'\n')
