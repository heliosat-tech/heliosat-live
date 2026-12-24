export type NrlmsiseModule = {
  _heliosat_density: (doy: number, sec: number, alt: number, lat: number, lon: number,
    lst: number, f107a: number, f107: number, ap0: number, ap1: number, ap2: number,
    ap3: number, ap4: number, ap5: number, ap6: number, stormMode: number) => number;
};
export default function createNrlmsise(options?: { print?: (text: string) => void; printErr?: (text: string) => void }): Promise<NrlmsiseModule>;
