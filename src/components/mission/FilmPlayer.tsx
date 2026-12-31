"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Captions, Play } from "lucide-react";

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** To start the film from outside, at one of its chapters. */
export type FilmHandle = { play: (chapter: number) => void };
type Props = {
  /** What the film is called, for those who cannot see it. */
  name: string; seconds: number; chapters: { title: string; start: number }[]; poster: string;
  /** The film for large screens and for small ones. */
  large: string; small: string;
  captions: { code: string; name: string; src: string }[]; chapterTrack?: string;
  onError?: () => void; ref?: Ref<FilmHandle>;
};
/** A film with its chapters next to it. The browser only asks for it when somebody plays it. */
export function FilmPlayer({ name, seconds, chapters, poster, large, small, captions, chapterTrack, onError, ref }: Props) {
  const video = useRef<HTMLVideoElement>(null), [started, setStarted] = useState(false), [now, setNow] = useState(-1), [subtitles, setSubtitles] = useState("");
  const written = () => [...(video.current?.textTracks ?? [])].filter(track => track.kind === "captions");
  // The player has its own menu for the subtitles, so the buttons follow it.
  useEffect(() => {
    const tracks = video.current?.textTracks, follow = () => setSubtitles(written().find(track => track.mode === "showing")?.language ?? "");
    tracks?.addEventListener("change", follow);
    return () => tracks?.removeEventListener("change", follow);
  }, []);
  function write(code: string) { for (const track of written()) track.mode = track.language === code ? "showing" : "disabled"; setSubtitles(code); }
  function play(chapter?: number) {
    const player = video.current;
    if (!player) return;
    if (chapter !== undefined) {
      const go = () => { player.currentTime = chapters[chapter].start; };
      if (player.readyState) go(); else player.addEventListener("loadedmetadata", go, { once: true });
      setNow(chapter);
    }
    setStarted(true); player.focus({ preventScroll: true });
    // If the browser does not let it start, its own controls are there.
    player.play().catch(() => {});
  }
  useImperativeHandle(ref, () => ({ play }));
  return <div className="mc-film-box">
    <div><div className="mc-film-screen">
      <video ref={video} controls={started} poster={started ? poster : undefined} playsInline preload="none" tabIndex={started ? 0 : -1} aria-label={name}
        onTimeUpdate={event => { const at = event.currentTarget.currentTime + .1; setNow(chapters.filter(c => c.start <= at).length - 1); }}
        // React also sends here the errors of its sources, and a source that is not for this screen counts as one.
        onError={event => { if (event.target === event.currentTarget) onError?.(); }}>
        <source src={small} type="video/mp4" media="(max-width: 760px)"/>
        <source src={large} type="video/mp4" onError={onError}/>
        {captions.map(track => <track key={track.code} kind="captions" src={track.src} srcLang={track.code} label={track.name}/>)}
        {chapterTrack && <track kind="chapters" src={chapterTrack} srcLang="en"/>}
      </video>
      {!started && <button type="button" onClick={() => play()} aria-label="Play the film">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={poster} alt="" width={1280} height={720} loading="lazy"/><i><Play size={30} fill="currentColor"/></i><span>{clock(seconds)}</span></button>}
    </div>
      {captions.length === 1 ? <button type="button" className="mc-button" aria-pressed={subtitles !== ""} onClick={() => write(subtitles ? "" : captions[0].code)}><Captions size={15}/>Subtitles</button>
        : <div className="mc-film-captions" role="group" aria-label="Subtitles"><span><Captions size={15}/>Subtitles</span>{captions.map(({ code, name: language }) =>
          <button key={code} type="button" className="mc-button" lang={code} aria-pressed={subtitles === code} onClick={() => write(subtitles === code ? "" : code)}>{language}</button>)}</div>}
    </div>
    <ol>{chapters.map((chapter, n) => <li key={chapter.title}><button type="button" aria-current={n === now} onClick={() => play(n)}><span>{clock(chapter.start)}</span>{chapter.title}</button></li>)}</ol>
  </div>;
}
