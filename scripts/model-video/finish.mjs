// The files that the site serves, from the film and its sound: `node finish.mjs <work folder>`.
// It needs film.mkv (render.mjs) and audio/mix.wav (mix.py) in the work folder, and it writes in public/video/: the film for large
// and for small screens, and the picture that is there before it starts.
import { spawn } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const work = process.argv[2],
  site = fileURLToPath(new URL("../../public/video/", import.meta.url)),
  ffmpeg = process.env.FFMPEG ?? "ffmpeg",
  film = join(work, "film.mkv"),
  POSTER = 36.2; // the title, with the Sun behind the Earth
const run = args =>
  new Promise((yes, no) => {
    const parts = [],
      child = spawn(ffmpeg, ["-v", "error", "-y", ...args], { stdio: ["ignore", "pipe", "inherit"] });
    child.stdout.on("data", part => parts.push(part));
    child.on("close", code => (code ? no(new Error(`ffmpeg ended with ${code}`)) : yes(Buffer.concat(parts))));
  });

// The dark background of the film falls halfway between two of the levels that these files can hold, so some blocks would take one and
// some the other. EVEN moves everything by half a level, which nobody can see, and the background stays in one piece.
// aq-mode 3 gives the dark skies their share of the bits.
const EVEN = "format=yuv444p10le,lutyuv=y=val+2:u=val+1:v=val-1";
const TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
const copy = (name, quality, sound, size) =>
  run([
    ...["-i", film, "-i", join(work, "audio/mix.wav"), "-map", "0:v", "-map", "1:a"],
    ...["-vf", `${EVEN},scale=${size}:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p`],
    ...["-c:v", "libx264", "-preset", "veryslow", "-crf", String(quality), "-profile:v", "high", "-g", "240"],
    ...["-x264-params", "aq-mode=3:aq-strength=0.9:deblock=-1,-1:psy-rd=0.8,0.05:bframes=5:ref=4", ...TAGS],
    ...["-c:a", "aac", "-b:a", sound, "-ar", "48000", "-shortest", "-movflags", "+faststart", join(site, name)],
  ]);
await mkdir(site, { recursive: true });
await Promise.all([copy("model.mp4", 28, "144k", "1920:1080"), copy("model-720.mp4", 29, "112k", "1280:720")]);
const picture = await run(["-ss", String(POSTER), "-i", film, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"]);
await sharp(picture).resize(1280, 720).webp({ quality: 84 }).toFile(join(site, "model.webp"));
for (const name of ["model.mp4", "model-720.mp4", "model.webp"]) console.log(name, `${((await stat(join(site, name))).size / 1e6).toFixed(1)} MB`);
