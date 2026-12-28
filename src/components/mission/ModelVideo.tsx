"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Play } from "lucide-react";
import film from "./model-video.json";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** The film that explains the model behind the figures. The browser only asks for it when somebody plays it. */
export function ModelVideo() {
  const video = useRef<HTMLVideoElement>(null), [started, setStarted] = useState(false), [now, setNow] = useState(-1), [subtitles, setSubtitles] = useState(false);
  const written = () => [...(video.current?.textTracks ?? [])].filter(track => track.kind === "captions");
  // The player has its own menu for the subtitles, so the button follows it.
  useEffect(() => {
    const tracks = video.current?.textTracks, follow = () => setSubtitles(written().some(track => track.mode === "showing"));
    tracks?.addEventListener("change", follow);
    return () => tracks?.removeEventListener("change", follow);
  }, []);
  function write(on: boolean) { for (const track of written()) track.mode = on ? "showing" : "disabled"; setSubtitles(on); }
  function play(chapter?: number) {
    const player = video.current;
    if (!player) return;
    if (chapter !== undefined) {
      const go = () => { player.currentTime = film.chapters[chapter].start; };
      if (player.readyState) go(); else player.addEventListener("loadedmetadata", go, { once: true });
      setNow(chapter);
    }
    setStarted(true); player.focus({ preventScroll: true });
    // If the browser does not let it start, its own controls are there.
    player.play().catch(() => {});
  }
  return <section className="mc-panel mc-film">
    <h2>How do we work all this out?</h2>
    <p className="mc-say">A film of {Math.round(film.seconds / 60)} minutes on the model behind this page. It goes from the Sun to the propellant, and shows how we checked it against what satellites really did.</p>
    <div className="mc-film-box">
      <div><div className="mc-film-screen">
        <video ref={video} controls={started} poster={started ? "/video/model.webp" : undefined} playsInline preload="none" tabIndex={started ? 0 : -1} aria-label="The cost of staying in orbit, a film on the model behind this page"
          onTimeUpdate={event => { const at = event.currentTarget.currentTime + .1; setNow(film.chapters.filter(c => c.start <= at).length - 1); }}>
          <source src="/video/model-720.mp4" type="video/mp4" media="(max-width: 760px)"/>
          <source src="/video/model.mp4" type="video/mp4"/>
          <track kind="captions" src="/video/captions.en.vtt" srcLang="en" label="English"/>
          <track kind="chapters" src="/video/chapters.en.vtt" srcLang="en"/>
        </video>
        {!started && <button type="button" onClick={() => play()} aria-label="Play the film">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/video/model.webp" alt="" width={1280} height={720} loading="lazy"/><i><Play size={30} fill="currentColor"/></i><span>{clock(film.seconds)}</span></button>}
      </div>
        <button type="button" className="mc-button" aria-pressed={subtitles} onClick={() => write(!subtitles)}><Captions size={15}/>Subtitles</button></div>
      <ol>{film.chapters.map((chapter, n) => <li key={chapter.title}><button type="button" aria-current={n === now} onClick={() => play(n)}><span>{clock(chapter.start)}</span>{chapter.title}</button></li>)}</ol>
    </div>
    <details className="mc-more"><summary>Read it instead</summary>
      <div className="mc-film-text">{film.chapters.map(chapter => <div key={chapter.title}><h3>{chapter.title}</h3><p>{chapter.text.join(" ")}</p></div>)}</div>
      <p className="mc-hint">The voice is synthetic and the music was made for the film. Orbits from the US Space Force through SatChecker, manoeuvre logs from the International DORIS Service, solar activity from GFZ Potsdam and air density from NRLMSIS 2.0. Pictures of the Sun courtesy of NASA/SDO and the AIA, EVE, and HMI science teams, and maps of the Earth from NASA.</p>
    </details>
  </section>;
}
