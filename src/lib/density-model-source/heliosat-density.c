#include "nrlmsise-00.h"

/* Thin ABI only; the scientific model and coefficient tables are unmodified.
 * GTD7 neutral mass density, SI units. Anomalous oxygen is not included.
 */
double heliosat_density(int doy, double sec, double alt, double lat, double lon,
    double lst, double f107a, double f107, double ap0, double ap1, double ap2,
    double ap3, double ap4, double ap5, double ap6, int storm_mode) {
  struct nrlmsise_flags flags = {0};
  struct ap_array history = {{ap0, ap1, ap2, ap3, ap4, ap5, ap6}};
  struct nrlmsise_input input = {0, doy, sec, alt, lat, lon, lst, f107a, f107, ap0, &history};
  struct nrlmsise_output output;
  int i;
  for (i = 0; i < 24; i++) flags.switches[i] = 1;
  flags.switches[9] = storm_mode ? -1 : 1;
  gtd7(&input, &flags, &output);
  return output.d[5];
}
