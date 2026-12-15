"""Decode every shipped take with FFmpeg and check it against the script manifest."""
import json, math, subprocess, array
from pathlib import Path
lines = json.loads(Path('src/lines.json').read_text())
assert lines == json.loads(Path('src/recorded.json').read_text())
clips = sorted(Path('dist/voice').glob('*.mp3'))
assert {path.stem for path in clips} == set(lines)
seconds, peaks = [], []
for path in clips:
    result = subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(path),'-ac','1','-ar','44100','-f','f32le','-'],capture_output=True,check=True)
    pcm = array.array('f', result.stdout)
    peak = max(abs(min(pcm)),abs(max(pcm)))
    assert math.isfinite(peak) and peak > .001, path
    seconds.append(len(pcm)/44100)
    peaks.append(peak)
print(f'{len(clips)} decoded, {sum(seconds):.1f}s, longest {max(seconds):.2f}s, max sample {20*math.log10(max(peaks)):.2f} dBFS, {sum(p>=1 for p in peaks)} at or above full scale')
