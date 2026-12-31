"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Lock, Play } from "lucide-react";
import { clock, FilmPlayer, type FilmHandle } from "./FilmPlayer";

type Language = "en" | "es";
type Section = { id: string; title: string; start: number; say: string; figure: [string, string]; text: Record<Language, string[]> };
type Content = { title: string; by: string; intro: string; sources: string; seconds: number; sections: Section[] };
const LANGUAGES = { en: "English", es: "Español" } as const;
const file = (name: string) => `/api/private/file/${name}`;

/** What is behind the door, if this browser has already come in. */
async function ask(): Promise<Content | "closed" | "failed"> {
  try {
    const answer = await fetch("/api/private/content", { cache: "no-store" });
    return answer.ok ? await answer.json() : answer.status === 401 ? "closed" : "failed";
  } catch { return "failed"; }
}

/** The private tab. Nothing of what it shows is in the code of the site: the server only gives it to whoever knows the password. */
export function PrivatePage() {
  const [found, setFound] = useState<Content | "asking" | "closed" | "failed">("asking");
  const look = async () => { const now = await ask(); setFound(now); return now; };
  useEffect(() => { void ask().then(setFound); }, []);
  if (typeof found === "object") return <Study content={found} onLook={look} onClose={async () => {
    // Even if the server does not hear about it, what was on the screen goes away.
    await fetch("/api/private/session", { method: "DELETE" }).catch(() => {});
    setFound("closed");
  }}/>;
  return <>
    <div className="mc-title"><h1>Private</h1></div>
    {found === "asking" ? <p className="mc-panel mc-loading" role="status"><LoaderCircle size={18} className="spinning"/>Loading…</p>
      : found === "failed" ? <section className="mc-panel mc-trouble"><p>This tab cannot be opened right now.</p><button type="button" className="mc-button" onClick={look}>Try again</button></section>
        : <Door onOpen={look}/>}
  </>;
}

const waiting = (seconds: number) => seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
function Door({ onOpen }: { onOpen: () => Promise<Content | "closed" | "failed"> }) {
  const [password, setPassword] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  async function open(event: FormEvent) {
    event.preventDefault(); setBusy(true); setProblem("");
    let told = "The password could not be checked. Try again in a moment.";
    try {
      const answer = await fetch("/api/private/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (answer.ok) {
        const found = await onOpen();
        if (typeof found === "object") { window.scrollTo(0, 0); document.getElementById("mission")?.focus({ preventScroll: true }); return; }
        if (found === "closed") told = "The password is right, but this browser did not keep the cookie that opens the tab.";
      } else if (answer.status === 401) told = "That is not the password.";
      else if (answer.status === 429) told = `Too many tries. Wait ${waiting((await answer.json()).wait)} and try again.`;
    } catch { /* It is told below. */ }
    setProblem(told); setBusy(false);
  }
  return <section className="mc-panel mc-door">
    <i><Lock size={22} aria-hidden="true"/></i>
    <h2>This tab is private</h2>
    <form onSubmit={open}>
      <label htmlFor="private-password">Enter the password to see it</label>
      <div><input id="private-password" name="password" type="password" autoComplete="current-password" autoFocus required maxLength={200} value={password} onChange={event => setPassword(event.target.value)} aria-describedby="private-problem" aria-invalid={problem !== ""}/>
        <button type="submit" className="mc-button is-main" disabled={busy || !password}>{busy ? "Opening…" : "Open"}</button></div>
      <p id="private-problem" role="alert">{problem}</p>
    </form>
  </section>;
}

function Study({ content: { title, by, intro, sources, seconds, sections }, onLook, onClose }: { content: Content; onLook: () => void; onClose: () => void }) {
  const film = useRef<FilmHandle>(null), panel = useRef<HTMLElement>(null), [language, setLanguage] = useState<Language>("en");
  function watch(section: number) { film.current?.play(section); panel.current?.scrollIntoView({ block: "start" }); }
  return <>
    <div className="mc-title is-study"><h1>{title}</h1><button type="button" className="mc-button" onClick={onClose}><Lock size={15}/>Lock</button></div>
    <section className="mc-panel mc-film is-study" ref={panel}>
      <p className="mc-caption">{by}</p>
      <p className="mc-lead">{intro} The film explains the whole work in {Math.round(seconds / 60)} minutes.</p>
      <FilmPlayer ref={film} name={title} seconds={seconds} chapters={sections} poster={file("film.webp")} large={file("film.mp4")} small={file("film-720.mp4")}
        captions={(Object.keys(LANGUAGES) as Language[]).map(code => ({ code, name: LANGUAGES[code], src: file(`film.${code}.vtt`) }))} onError={onLook}/>
      <details className="mc-more"><summary>Read it instead</summary>
        <div className="mc-actions" role="group" aria-label="Language of the text">{(Object.keys(LANGUAGES) as Language[]).map(code =>
          <button key={code} type="button" className="mc-button" lang={code} aria-pressed={language === code} onClick={() => setLanguage(code)}>{LANGUAGES[code]}</button>)}</div>
        <div className="mc-film-text">{sections.map(section => <div key={section.id}><h3>{section.title}</h3>{section.text[language].map(line => <p key={line} lang={language}>{line}</p>)}</div>)}</div>
        <p className="mc-hint">{sources}</p>
      </details>
    </section>
    <section className="mc-panel"><h2>The work, section by section</h2>
      <p className="mc-say">What each part does and what comes out of it. Each picture opens the film at that point.</p>
      <ol className="mc-parts">{sections.map((section, n) => <li key={section.id}>
        <button type="button" onClick={() => watch(n)} aria-label={`Watch this part: ${section.title}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file(`${section.id}.webp`)} alt="" width={960} height={540} loading="lazy"/><span><Play size={11} fill="currentColor"/>{clock(section.start)}</span></button>
        <h3>{n + 1}. {section.title}</h3>
        <p><b>{section.figure[0]}</b> {section.figure[1]}</p>
        <p>{section.say}</p>
      </li>)}</ol>
    </section>
  </>;
}
