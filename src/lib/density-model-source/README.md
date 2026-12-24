# HELIOSAT neutral atmosphere model

The live globe uses **NRLMSISE-00**, with the original coefficient tables and scientific C implementation. This is separate from the research package's NRLMSIS 2.0 baseline. It is not a hand-drawn heat map, a trained HELIOSAT correction, or an observed global density product.

## Provenance

- Model authors: J. M. Picone, A. E. Hedin and D. P. Drob, US Naval Research Laboratory. [NASA CCMC model description](https://ccmc.gsfc.nasa.gov/models/NRLMSIS~00/).
- C implementation: Dominik Brodowski, release 20041227.
- Vendored unmodified sources: [magnific0/nrlmsise-00](https://github.com/magnific0/nrlmsise-00/tree/a5f81be6c8802e9014f94457b41d3484673e0bfb), commit `a5f81be6c8802e9014f94457b41d3484673e0bfb`. The original documentation and test driver are retained.
- `COPYING.NRLMSISE-00` reproduces the original C/Fortran public-domain notice as distributed by [pynrlmsise00](https://github.com/st-bender/pynrlmsise00/blob/master/COPYING.NRLMSISE-00). The US Government model material is not subject to copyright protection. HELIOSAT is not endorsed by or affiliated with NRL.

`heliosat-density.c` is a thin ABI wrapper. It enables SI output, runs GTD7 and returns neutral total mass density in kg/m³. **Anomalous oxygen is excluded**; GTD7D effective drag density is a different quantity. All scientific functions and tables are unmodified.

## Rebuild

Use Emscripten **6.0.9**:

```sh
python3 src/lib/density-model-source/build.py /path/to/emscripten/emcc
```

Emscripten's `WASM=0` translates its compiled module to JavaScript. The generated file is self-contained, uses no native Node add-on, and does not compile WASM or fetch code at runtime. This permits the same implementation in a Cloudflare Worker. No compiler is required for the normal web build.

## Operational input treatment

The server retrieves public [GFZ indices](https://kp.gfz.de/en/data), at most every 30 minutes per shared cache, and computes a grid for the current 15-minute UTC slice. The grid has WGS84 geodetic coordinates, 10° spacing and altitude layers 250, 300, 400, 500, 600, 700 and 800 km. It stores log10(kg/m³), flattened altitude → latitude → longitude. Both meridian edges are identical. Longitude at each geometric pole is evaluated once at 0°.

- F10.7: observed flux `Fobs` for the previous complete UTC day, at actual Sun–Earth distance.
- F10.7A: average of the previous **81 complete days**, a causal proxy for the model's usual centred 81-day average. Missing days suppress the layer; no incomplete mean is used.
- Storm-time ap mode: current, previous 3/6/9 hours, means over 12–33 and 36–57 hours, with previous complete day's Ap supplied in entry zero. Only unpublished intervals after the latest available index use persistence. Missing intervals inside the history suppress the layer.
- GFZ timestamps identify interval starts, not publication times. The API exposes the source interval, provisional/definitive status, fetch time, age, inputs and held-interval count.
- Latest ap over 6 hours old, or a feed cache over one hour old, is stale. Latest ap over 12 hours old, missing solar/history data, or invalid model output makes the layer unavailable. A fetch failure may reuse still-valid cached inputs, never an invented index.

The output is an empirical **current estimate**, not an official operational forecast or simultaneous measurement. It has no calibrated uncertainty. Interpolation is visualization, not added physical resolution. Drag requires additional satellite and relative-flow properties.

## Validation

`tests/density.test.mjs` compares the portable module against the original published GTD7 example and five high-precision native-C evaluations covering multiple altitudes, poles and geomagnetic levels. It checks the 81-day causal window, ap history and missing-data policy, global-grid units, altitude dependence, pole invariance and meridian continuity.

`native-reference.json` was generated from the same unmodified source compiled independently by macOS clang with `-O2 -shared -fPIC`, using the input arguments stored in each fixture. Relative agreement is required within 1e-10. This validates the compilation and integration; it is not an assessment of model accuracy against atmosphere observations.
