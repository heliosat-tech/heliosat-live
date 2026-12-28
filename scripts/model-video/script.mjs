// What the narrator says, chapter by chapter. `text` is what the captions and the transcript show, and `say` is how the voice
// has to read it when it is not the same. `rest` is how many seconds more to wait after a word that ends a sentence. Every figure
// comes from the report, and data.py checks them one by one.
export const chapters = [
  {
    id: "problem",
    title: "A little air, every day",
    lines: [
      { id: "p1", text: "Eight hundred kilometres above the ground, this satellite looks as if it were flying through nothing." },
      { id: "p2", text: "It isn't. There is still a little air up there, and the satellite crosses it at more than seven kilometres per second." },
      { id: "p3", text: "That air slows it down, so day after day its orbit sinks." },
      { id: "p4", text: "To climb back it has to burn propellant, and when that runs out, the mission is over." },
      { id: "p5", text: "So how much will it need? And can we work it out with nothing but public data?" },
    ],
  },
  {
    id: "sun",
    title: "It starts in the Sun",
    lines: [
      {
        id: "s1",
        text: "It all starts in the Sun. Its extreme ultraviolet light heats the top of the atmosphere, and warm air expands. So air that used to be lower down rises to where the satellite flies.",
      },
      {
        id: "s2",
        text: "The Sun grows more active and calms down again about every eleven years. These are real pictures of it, one for each month since 2016.",
        say: "The Sun grows more active and calms down again about every eleven years. These are real pictures of it, one for each month since twenty sixteen.",
      },
      {
        id: "s3",
        text: "We follow it with a number called F10.7, the strength of its radio signal at a wavelength of 10.7 centimetres. It is around 70 when the Sun is quiet, and goes above 200 when it is very active.",
        say: "We follow it with a number called F ten point seven, the strength of its radio signal at a wavelength of ten point seven centimetres. It is around seventy when the Sun is quiet, and goes above two hundred when it is very active.",
      },
      {
        id: "s4",
        text: "From 70 to 190, the air at 800 kilometres becomes eleven times denser.",
        say: "From seventy to a hundred and ninety, the air at eight hundred kilometres becomes eleven times denser.",
      },
    ],
  },
  {
    id: "drag",
    title: "From air to propellant",
    lines: [
      {
        id: "d1",
        text: "How does air turn into lost altitude? It depends on how dense the air is, how fast the satellite goes, and how easily the air can slow it down.",
      },
      {
        id: "d2",
        text: "That last part is the ballistic coefficient, B. It is the area that meets the air, times a drag coefficient, divided by the mass. A large, light satellite is slowed down much more than a small, heavy one.",
      },
      {
        id: "d3",
        text: "Together they give the central equation of this work. The orbit sinks at a rate equal to the density of the air, times B, times a factor that depends only on the orbit.",
      },
      {
        id: "d4",
        text: "Climbing back has a price. At 800 kilometres, each metre takes about half a millimetre per second of extra speed. Engineers call that delta-v, and it is what empties the tank.",
        say: "Climbing back has a price. At eight hundred kilometres, each metre takes about half a millimetre per second of extra speed. Engineers call that delta vee, and it is what empties the tank.",
      },
    ],
  },
  {
    id: "data",
    title: "What satellites really do",
    lines: [
      {
        id: "t1",
        text: "Now, what do real satellites do? The US Space Force tracks them and publishes their orbits day after day.",
        say: "Now, what do real satellites do? The U.S. Space Force tracks them and publishes their orbits day after day.",
      },
      {
        id: "t2",
        text: "From each orbit we take one thing, how long a lap lasts. The lower the orbit, the shorter the lap, and that gives us the altitude to within about a metre.",
      },
      {
        id: "t3",
        text: "This is Sentinel-3A, which watches the oceans for Europe. Its altitude draws a saw. Down with the drag, and up each time its operator fires the thrusters.",
        say: "This is Sentinel three A, which watches the oceans for Europe. Its altitude draws a saw. Down with the drag, and up each time its operator fires the thrusters.",
        rest: { "Europe.": 1.2 },
      },
      {
        id: "t4",
        text: "We measure the fall between one manoeuvre and the next, when drag acts alone. We compare the altitude of the first days with that of the last ones, and leave out the days just after each manoeuvre, until the data settle.",
      },
      { id: "t8", text: "That gives us a pace, in metres a day, which we also use for the days left out." },
      {
        id: "t5",
        text: "In 2024 it lost 2.88 metres a day, 1,055 in the whole year. Getting them back takes 548 millimetres per second. And what did its operator write down in its own log? 553.",
        say: "In twenty twenty-four it lost two point eight eight metres a day, one thousand and fifty-five in the whole year. Getting them back takes five hundred and forty-eight millimetres per second. And what did its operator write down in its own log? Five hundred and fifty-three.",
      },
      {
        id: "t6",
        text: "We did the same for 16 satellites and 144 years of flight. In 119 of them the two numbers agree, typically to within ten per cent. In the rest, the operator was doing something else, such as changing orbit.",
        say: "We did the same for sixteen satellites and a hundred and forty-four years of flight. In a hundred and nineteen of them the two numbers agree, typically to within ten per cent. In the rest, the operator was doing something else, such as changing orbit.",
      },
      { id: "t7", text: "So if we can predict how fast a satellite sinks, we can predict what it has to spend." },
    ],
  },
  {
    id: "model",
    title: "One number per satellite",
    lines: [
      {
        id: "m1",
        text: "That is the job of our model, and it splits the problem in two. On one side, everything that depends on the Sun and on the orbit. We call it X, and we can calculate it. On the other, the satellite itself, with a single number, B.",
      },
      {
        id: "m2",
        text: "Let's start with X. We place the satellite at 48 points of its day, one every half hour. At each of them, we need to know how dense the air is.",
        say: "Let's start with X. We place the satellite at forty-eight points of its day, one every half hour. At each of them, we need to know how dense the air is.",
      },
      {
        id: "m9",
        text: "Nobody measures that everywhere, so we ask an atmosphere model, NRLMSIS 2.0, from the US Naval Research Laboratory. It sums up decades of measurements by rockets, radars and satellites. Give it a place, a time and how active the Sun was, and it answers with the usual density of the air there.",
        say: "Nobody measures that everywhere, so we ask an atmosphere model, N R L M-sis two point zero, from the U.S. Naval Research Laboratory. It sums up decades of measurements by rockets, radars and satellites. Give it a place, a time and how active the Sun was, and it answers with the usual density of the air there.",
        rest: { "Laboratory.": 0.3, "satellites.": 0.6 },
      },
      {
        id: "m3",
        text: "One point would not be enough. Along the same orbit, the densest air can be three or four times as dense as the thinnest. So we average all 48, and that gives us X, the metres that a satellite with a B of one would lose that day. And we repeat it for every day of its life.",
        say: "One point would not be enough. Along the same orbit, the densest air can be three or four times as dense as the thinnest. So we average all forty-eight, and that gives us X, the metres that a satellite with a B of one would lose that day. And we repeat it for every day of its life.",
      },
      {
        id: "m4",
        text: "And B? The blueprints are not enough. The solar panel turns, so the area that meets the air goes from 3 to 12 square metres and back twice per lap, and the drag coefficient is never known exactly.",
        say: "And B? The blueprints are not enough. The solar panel turns, so the area that meets the air goes from three to twelve square metres and back twice per lap, and the drag coefficient is never known exactly.",
      },
      { id: "m5", text: "So we ask the satellite itself. We take the metres that it really lost, and divide them by X." },
      {
        id: "m6",
        text: "In 2019, with a quiet Sun, Sentinel-3A lost 0.24 metres a day, and X was 13.5. That makes B 0.018.",
        say: "In twenty nineteen, with a quiet Sun, Sentinel three A lost zero point two four metres a day, and X was thirteen point five. That makes B zero point zero one eight.",
      },
      {
        id: "m7",
        text: "In 2024, with an active Sun, it lost 2.88 metres a day, twelve times as much. But X had grown too, to 132. And B? 0.022.",
        say: "In twenty twenty-four, with an active Sun, it lost two point eight eight metres a day, twelve times as much. But X had grown too, to a hundred and thirty-two. And B? Zero point zero two two.",
      },
      {
        id: "m8",
        text: "The fall was multiplied by twelve, and B rose by only a fifth. That is the heart of the model, one number per satellite that hardly changes when the Sun does.",
      },
    ],
  },
  {
    id: "hidden",
    title: "Years it had never seen",
    lines: [
      { id: "h1", text: "Explaining the past is easy, though. The real test is to predict years that the model has never seen. So we hide them." },
      {
        id: "h2",
        text: "We take B from only four years, all of them with a quiet Sun, and ask the model for the next five, with the solar maximum in them.",
      },
      {
        id: "h3",
        text: "And now we uncover what really happened. The model follows the rises and falls month by month, and over each year it comes out between 6 and 23 per cent too low.",
        say: "And now we uncover what really happened. The model follows the rises and falls month by month, and over each year it comes out between six and twenty-three per cent too low.",
      },
      {
        id: "h4",
        text: "With twelve satellites and 69 hidden years, the typical error is 12 per cent. Is that good? Compare it with the simplest guess, that each year will repeat the one before. That is typically 27 per cent off.",
        say: "With twelve satellites and sixty-nine hidden years, the typical error is twelve per cent. Is that good? Compare it with the simplest guess, that each year will repeat the one before. That is typically twenty-seven per cent off.",
      },
    ],
  },
  {
    id: "spheres",
    title: "A scale and a known weight",
    lines: [
      {
        id: "k1",
        text: "There is still a trap. If the atmosphere model were always wrong by the same factor, B would quietly make up for it, and we would never notice.",
      },
      {
        id: "k2",
        text: "So we do what you would do with a kitchen scale, and try a known weight. Ours are spheres. They show the air the same face however they turn, and their size and mass are published, so there is nothing to fit.",
      },
      {
        id: "k3",
        text: "We tried eight of them. From 300 to 1,100 kilometres, the model gets their fall right to within 30 per cent. Near 1,500, it is no longer reliable.",
        say: "We tried eight of them. From three hundred to eleven hundred kilometres, the model gets their fall right to within thirty per cent. Near fifteen hundred, it is no longer reliable.",
      },
      {
        id: "k4",
        text: "We also found a weak spot. When the Sun is very quiet, the atmosphere model puts too much air in low orbits. Below some 600 kilometres, where it says that a satellite will lose three metres, the satellite really loses two.",
        say: "We also found a weak spot. When the Sun is very quiet, the atmosphere model puts too much air in low orbits. Below some six hundred kilometres, where it says that a satellite will lose three metres, the satellite really loses two.",
      },
      {
        id: "k5",
        text: "It is the same in the eight orbits that we checked, so the mistake is in the air, not in the satellites, and we can correct it. When the Sun is that quiet, this website takes away about a third of the model's air. As the Sun wakes up, the correction shrinks, until it is no longer needed.",
        rest: { "it.": 0.6, "air.": 0.8 },
      },
    ],
  },
  {
    id: "cost",
    title: "The price of staying up",
    lines: [
      {
        id: "c1",
        text: "So what does it cost to stay up? We take a satellite like Sentinel-3A, and fly it under the real Sun of every day since 1954.",
        say: "So what does it cost to stay up? We take a satellite like Sentinel three A, and fly it under the real Sun of every day since nineteen fifty-four.",
      },
      {
        id: "c2",
        text: "Altitude matters most. Holding 800 kilometres takes a quarter of a metre per second a year, on average. Holding 400 takes 46, about 180 times as much.",
        say: "Altitude matters most. Holding eight hundred kilometres takes a quarter of a metre per second a year, on average. Holding four hundred takes forty-six, about a hundred and eighty times as much.",
      },
      {
        id: "c3",
        text: "Then comes the Sun. At 400 kilometres, seven years take between 105 and 631 metres per second, depending only on when you launch. In the worst case, a quarter of the satellite has to be propellant.",
        say: "Then comes the Sun. At four hundred kilometres, seven years take between a hundred and five and six hundred and thirty-one metres per second, depending only on when you launch. In the worst case, a quarter of the satellite has to be propellant.",
      },
      { id: "c4", text: "That range is far wider than the error of the model. What nobody can know in advance is which Sun a mission will meet." },
    ],
  },
  {
    id: "storm",
    title: "And a solar storm?",
    lines: [
      {
        id: "o1",
        text: "And a solar storm? In May 2024, the strongest in two decades made satellites sink three to five times faster than the week before. Hubble lost 309 metres in four days.",
        say: "And a solar storm? In May twenty twenty-four, the strongest in two decades made satellites sink three to five times faster than the week before. Hubble lost three hundred and nine metres in four days.",
      },
      {
        id: "o2",
        text: "But it was soon over. The storm itself took nine metres from Sentinel-3B, less than one per cent of what it spent that year.",
        say: "But it was soon over. The storm itself took nine metres from Sentinel three B, less than one per cent of what it spent that year.",
      },
      {
        id: "o3",
        text: "What a storm does change is where satellites are. A lower orbit is a faster one, so after four days Hubble was some 30 kilometres ahead of where it was expected.",
        say: "What a storm does change is where satellites are. A lower orbit is a faster one, so after four days Hubble was some thirty kilometres ahead of where it was expected.",
      },
    ],
  },
  {
    id: "answer",
    title: "So, can we predict it?",
    lines: [
      {
        id: "a1",
        text: "So, can we predict it? Yes. With public data and one number per satellite, we can tell how fast it sinks and what it costs to stay up, with a typical error of about 15 per cent.",
        say: "So, can we predict it? Yes. With public data and one number per satellite, we can tell how fast it sinks and what it costs to stay up, with a typical error of about fifteen per cent.",
      },
      { id: "a2", text: "What the Sun will do next is another matter. That is why the forecasts on this page come with a range." },
      { id: "a3", text: "This is the model behind them. Choose a satellite, and see what the Sun is taking from it today." },
    ],
  },
];
