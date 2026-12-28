"""Render a clean music-only stem of the game's existing Web Audio score.

Use the same notes and timing for the quiet part of the assembly reel.
"""

import base64
import wave
import sys
from pathlib import Path
from browser import sync_playwright, chrome

folder = Path("scratch/yard-film")
folder.mkdir(exist_ok=True, parents=True)
js = base64.b64encode(Path("src/sound.js").read_bytes()).decode("ascii")
with sync_playwright() as pw:
    browser = chrome(pw)
    p = browser.new_page()
    # Supply the game with an offline audio destination and a 60 Hz clock.
    # Keep the oscillator, pulse sequence, envelopes and mix unchanged.
    seconds = 72 if "--breach" in sys.argv else 44
    samples = p.evaluate(
        """async ([source,seconds])=>{
      const sampleRate=48000
      const offline = new OfflineAudioContext(1, sampleRate*seconds,sampleRate)
      let time=0
      window.AudioContext=function(){
        return new Proxy(offline,{get:(node,key)=>{
          if(key==='currentTime')return time
          if(key==='state')return 'running'
          const value=Reflect.get(node,key,node)
          return typeof value==='function'?value.bind(node):value
        }})
      }
      const game=await import('data:text/javascript;base64,'+source)
      game.unlock()
      for(let i=0;i<(seconds-3)*60;i++){
        time=i/60
        game.music(1/60,i<9*60?0:1)
      }
      const result = (await offline.startRendering()).getChannelData(0)
      let audio=new Int16Array(result.length)
      for(let i=0;i<audio.length;i++)audio[i]=Math.round(Math.min(1,Math.max(-1,result[i]))*32767)
      const bytes=new Uint8Array(audio.buffer)
      let out=''
      for(let j=0;j<bytes.length;j+=32768)out+=String.fromCharCode(...bytes.subarray(j,j+32768))
      return btoa(out)
    }""",
        [js, seconds],
    )
    browser.close()
pcm = base64.b64decode(samples)
assert len(pcm) == 48000 * seconds * 2 and any(pcm)
with wave.open(str(folder / "score.wav"), "wb") as wav:
    wav.setnchannels(1)
    wav.setsampwidth(2)
    wav.setframerate(48000)
    wav.writeframes(pcm)
print("Rendered the music stem from src/sound.js at 48 kHz.")
