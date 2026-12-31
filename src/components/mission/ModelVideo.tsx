import { FilmPlayer } from "./FilmPlayer";
import film from "./model-video.json";

const CAPTIONS = [{ code: "en", name: "English", src: "/video/captions.en.vtt" }];
/** The film that explains the model behind the figures. */
export function ModelVideo() {
  return <section className="mc-panel mc-film">
    <h2>How do we work all this out?</h2>
    <p className="mc-say">A film of {Math.round(film.seconds / 60)} minutes on the model behind this page. It goes from the Sun to the propellant, and shows how we checked it against what satellites really did.</p>
    <FilmPlayer name="The cost of staying in orbit, a film on the model behind this page" seconds={film.seconds} chapters={film.chapters} poster="/video/model.webp"
      large="/video/model.mp4" small="/video/model-720.mp4" captions={CAPTIONS} chapterTrack="/video/chapters.en.vtt"/>
    <details className="mc-more"><summary>Read it instead</summary>
      <div className="mc-film-text">{film.chapters.map(chapter => <div key={chapter.title}><h3>{chapter.title}</h3><p>{chapter.text.join(" ")}</p></div>)}</div>
      <p className="mc-hint">The voice is synthetic and the music was made for the film. Orbits from the US Space Force through SatChecker, manoeuvre logs from the International DORIS Service, solar activity from GFZ Potsdam and air density from NRLMSIS 2.0. Pictures of the Sun courtesy of NASA/SDO and the AIA, EVE, and HMI science teams, and maps of the Earth from NASA.</p>
    </details>
  </section>;
}
