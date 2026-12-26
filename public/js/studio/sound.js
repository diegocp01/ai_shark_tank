// Playback and voice have independent switches. No sound graph is built
// on entering the lobby. The first user gesture unlocks the local mixer.
export function createStudioSound() {
  let context;
  let enabled=true;
  let pending=null;
  const clips=new Map();
  const playing=new Set();

  function prepare() {
    const worker=new Worker(new URL("./score.js",import.meta.url),{type:"module"});
    worker.onmessage=({data:{name,channels,rate}})=>{
      const buffer=context.createBuffer(2,channels[0].length,rate);
      channels.forEach((pcm,i)=>buffer.copyToChannel(pcm,i));
      clips.set(name,buffer);
    };
  }

  function activate() {
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!enabled||!Audio)return;
    try {
      if(!context) {
        context=new Audio();
        prepare();
      }
      void context.resume().catch(()=>{});
    } catch {
      // A denied or unavailable audio device must not block the episode.
    }
  }

  function fade(track,seconds=.016) {
    const now=context.currentTime;
    const volume=track.gain.gain;
    volume.cancelScheduledValues(now);
    volume.setValueAtTime(volume.value,now);
    volume.linearRampToValueAtTime(0,now+seconds);
    track.source.stop(now+seconds+.001);
    playing.delete(track);
  }

  function clear() {
    pending=null;
    for(const track of playing) fade(track);
  }

  function play(name,music,offset=0) {
    const buffer=clips.get(name);
    if(!buffer || !enabled || context.state!=="running" || offset>=buffer.duration)return;
    // A seek or short cut must not stack several stings on top of a line.
    if(music)for(const track of playing)if(track.music)fade(track,.104);
    const source=context.createBufferSource();
    const gain=context.createGain();
    const start=context.currentTime;
    const volume=name==='tension'?.52:name==='closing'||name==='reflection'?.68:.82;
    gain.gain.value=offset?0:volume;
    if(offset)gain.gain.linearRampToValueAtTime(volume,start+.012);
    source.buffer=buffer;
    source.connect(gain).connect(context.destination);
    const track={source,gain,music,name,startedAt:start-offset};
    playing.add(track);
    source.onended=()=>{
      playing.delete(track);
      source.disconnect();
      gain.disconnect();
    };
    source.start(start,offset);
  }

  return {
    activate,
    clear,
    setEnabled(value) {
      enabled=value;
      if(!enabled)clear();
    },
    cue(name) {
      play(name==="revise"||name==="team"?"offer":name,true);
    },
    footfall(landing,step) {
      play(landing?"landing":step%2?"left":"right",false);
    },
    pause() {
      for(const track of playing) {
        if(track.music) pending={name:track.name,offset:context.currentTime-track.startedAt};
        fade(track);
      }
    },
    resume() {
      activate();
      if(pending)play(pending.name,true,pending.offset);
      pending=null;
    },
  };
}
