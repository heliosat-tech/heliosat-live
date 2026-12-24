"""Rebuild the checked-in portable JS with Emscripten 6.0.9; no runtime compiler.

Usage: python3 build.py /path/to/emcc
"""
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
target = root.parent / "density-model.generated.js"
subprocess.run([
    sys.argv[1] if len(sys.argv) > 1 else "emcc",
    str(root / "nrlmsise-00.c"), str(root / "nrlmsise-00_data.c"), str(root / "heliosat-density.c"),
    "-O3", "-sWASM=0", "-sMODULARIZE=1", "-sEXPORT_ES6=1", "-sENVIRONMENT=web,worker",
    "-sFILESYSTEM=0", "-sSINGLE_FILE=1", "-sASSERTIONS=0", "-sEXPORTED_FUNCTIONS=_heliosat_density",
    "-sALLOW_MEMORY_GROWTH=0", "-sINITIAL_MEMORY=16777216", "-o", str(target),
], check=True)
header = """/* eslint-disable */
/* Generated from unmodified public-domain NRLMSISE-00 C by Emscripten 6.0.9.
 * Model: Picone, Hedin, Drob (US Naval Research Laboratory).
 * C implementation: Dominik Brodowski. Not endorsed by or affiliated with NRL.
 * Build recipe, scientific scope and notices: ./density-model-source/README.md
 */
"""
target.write_text(header + target.read_text())
