"""The maps of the Earth for the video, from NASA's Blue Marble (with relief and sea floor, August 2004) and Black Marble (2016), and
the clouds that the site already has. The scenes near the satellite use a piece with more detail, from the Atlantic to the Middle East.

    python3 earth.py <work folder>        → assets/day.jpg, day-europe.jpg, night.jpg, night-europe.jpg and clouds.jpg"""

import sys, urllib.request
from pathlib import Path
from PIL import Image

work = Path(sys.argv[1])
site = Path(__file__).resolve().parents[2] / "public/earth"
maps, assets = work / "earth", work / "assets"
maps.mkdir(parents=True, exist_ok=True)
assets.mkdir(parents=True, exist_ok=True)
NASA = "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/"
DAY, NIGHT = "bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x21600x10800.jpg", "imagerecords/144000/144898/BlackMarble_2016_3km.jpg"
WEST, SOUTH, EAST, NORTH = -50, -5, 70, 80  # the same piece that flight.js asks for

Image.MAX_IMAGE_PIXELS = None


def whole(path):
    file = maps / Path(path).name
    if not file.exists():
        urllib.request.urlretrieve(NASA + path, file)
    return Image.open(file).convert("RGB")


def piece(world):
    k = world.width / 360
    return world.crop((int((WEST + 180) * k), int((90 - NORTH) * k), int((EAST + 180) * k), int((90 - SOUTH) * k)))


for name, path in (("day", DAY), ("night", NIGHT)):
    world = whole(path)
    world.resize((8192, 4096), Image.LANCZOS).save(assets / f"{name}.jpg", quality=92)
    piece(world).save(assets / f"{name}-europe.jpg", quality=93)
Image.open(site / "clouds.png").convert("RGBA").getchannel("A").save(assets / "clouds.jpg", quality=93)  # how thick they are
for file in sorted(assets.glob("*.jpg")):
    print(file.name, Image.open(file).size, f"{file.stat().st_size / 1e6:.1f} MB")
