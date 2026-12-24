"use client";
import React, { useEffect, useRef, useState, useMemo, useCallback, useLayoutEffect } from 'react';
import * as THREE from 'three';
import { Minus, Plus, TriangleAlert } from 'lucide-react';
import { feature } from 'topojson-client';
import type { GlobeMethods, GlobeProps } from 'react-globe.gl';
import type { GeometryObject, Topology } from 'topojson-specification';
import { densityColor, sampleLogDensity } from '@/lib/earth-density';
import type { DensityLayer } from './DensityLayer';
import type { PropagatedSatelliteData } from '@/services/satellitePropagationService';
import { getSubsolarPoint, normalizeLongitude } from '@/services/solarPositionService';

const EARTH_RADIUS_KM = 6371;
const MIN_CANVAS_SIZE = 1;
// Earth's axial tilt (obliquity of the ecliptic): the angle between the spin axis and the
// normal to the orbital (ecliptic) plane.
const EARTH_OBLIQUITY_DEG = 23.44;
// Drag sensitivity (radians of spin about the tilted axis per pixel) in axial-tilt mode.
const AXIAL_DRAG_SENSITIVITY = 0.008;

// Day/night illumination: a custom globe material that blends a daytime texture on the
// Sun-facing hemisphere with the night-lights texture on the dark side, smoothly across the
// terminator. The shader uses the sphere's local normal so the shadow stays locked to the
// texture/geography as the presentation rotates. three-globe internally rotates the base
// Earth mesh -90deg around Y to put Greenwich on its geographic +Z axis; compensate for that
// when passing the subsolar longitude into the shader.
const DAY_TEXTURE_URL = '/earth/earth-blue-marble.jpg';
const NIGHT_TEXTURE_URL = '/earth/earth-night.jpg';
const THREE_GLOBE_MESH_LONGITUDE_OFFSET_DEG = 90;

const DAY_NIGHT_VERTEX_SHADER = `
  varying vec3 vLocalNormal;
  varying vec2 vUv;
  void main() {
    vLocalNormal = normalize(normal); // object-space normal (the geographic direction)
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DAY_NIGHT_FRAGMENT_SHADER = `
  #define PI 3.141592653589793
  uniform sampler2D dayTexture;
  uniform sampler2D nightTexture;
  uniform vec2 sunPosition;
  uniform bool showDensity;
  uniform sampler2D densityTexture;
  varying vec3 vLocalNormal;
  varying vec2 vUv;

  float toRad(in float a) { return a * PI / 180.0; }

  vec3 Polar2Cartesian(in vec2 c) { // [lng, lat]
    float theta = toRad(90.0 - c.x);
    float phi = toRad(90.0 - c.y);
    return vec3(sin(phi) * cos(theta), cos(phi), sin(phi) * sin(theta));
  }

  void main() {
    // Both vectors are in the globe's geographic frame, so the lit hemisphere is anchored to
    // the real subsolar point and is invariant to camera orbit and to the globe's tilt/spin.
    float intensity = dot(normalize(vLocalNormal), Polar2Cartesian(sunPosition));
    vec4 dayColor = texture2D(dayTexture, vUv);
    vec4 nightColor = texture2D(nightTexture, vUv);
    float blendFactor = smoothstep(-0.12, 0.12, intensity);
    gl_FragColor = mix(nightColor, dayColor, blendFactor);
    if (showDensity) {
      // The texture samples include both poles and both copies of the date line.
      vec2 uv = (vUv * vec2(180., 90.) + 0.5) / vec2(181., 91.);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, texture2D(densityTexture, uv).rgb, 0.72);
    }
  }
`;

function globeMeshSunPosition(date: Date): [number, number] {
  const subsolar = getSubsolarPoint(date);
  return [
    normalizeLongitude(subsolar.longitudeDeg + THREE_GLOBE_MESH_LONGITUDE_OFFSET_DEG),
    subsolar.latitudeDeg,
  ];
}

// Geographic (lng, lat) → unit direction in the globe's local frame, using the same convention
// as the day/night shader's Polar2Cartesian (and three-globe's vertex normals). This lets us
// orient the globe so the real subsolar direction lands exactly where the texture is lit.
function geoToLocalDirection(lng: number, lat: number): THREE.Vector3 {
  const theta = THREE.MathUtils.degToRad(90 - lng);
  const phi = THREE.MathUtils.degToRad(90 - lat);
  return new THREE.Vector3(
    Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta),
  );
}

const canCreateWebGLContext = () => {
  if (typeof document === 'undefined') return false;

  const canvas = document.createElement('canvas');

  try {
    const context = (
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    ) as WebGLRenderingContext | WebGL2RenderingContext | null;

    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
};

type GlobeComponentType = React.ComponentType<
  GlobeProps & { ref?: React.MutableRefObject<GlobeMethods | undefined> }
>;

/** A satellite on the globe: a dot with its name. It is a page element over the drawing, so it stays sharp at any size. */
type Pin = { id: number; lat: number; lng: number; alt: number; element: HTMLButtonElement };

function createPin(id: number): Pin {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'mc-pin';
  element.dataset.pin = String(id);
  // With the keyboard, the list next to the globe does the same.
  element.tabIndex = -1;
  element.append(document.createElement('i'), document.createElement('span'));
  return { id, lat: 0, lng: 0, alt: 0, element };
}
const elementOf = (pin: object) => (pin as Pin).element;

type OrbitPathPoint = [number, number, number];
export interface OrbitPath { coords: OrbitPathPoint[]; isSelected: boolean }
type WorldAtlasTopology = Topology<{ countries: GeometryObject }>;

/** 'free' turns any way; 'tilted' only about the real axis (23.44°); 'vertical' about an upright one, so that the line
 * between day and night stays vertical. */
export type GlobeRotation = 'free' | 'tilted' | 'vertical';

interface GlobeViewProps {
  density?: DensityLayer | null;
  positions: { id: number; name: string; state: PropagatedSatelliteData }[];
  orbitPaths: OrbitPath[];
  selected: number | null;
  onSelect: (id: number) => void;
  rotation: GlobeRotation;
}

/** How close the camera is, from the whole Earth to a region of it. */
const ZOOMS = [1, 0.72, 0.5, 0.32];
/** With more satellites than these, only the names of the chosen one and of the one under the pointer fit. */
const CROWD = 12;

export const GlobeUnavailable: React.FC<{ message: string }> = ({ message }) => (
  <div className="mc-map-wait" role="alert"><TriangleAlert size={18} aria-hidden="true" /><p>{message}</p></div>
);

// Same geographic UVs as the day texture. The 2° display raster interpolates
// a 10° model grid in log space. DataTexture starts at the southern pole.
function bindDensity(globeMaterial: THREE.ShaderMaterial, density: DensityLayer) {
  const pixels = new Uint8Array(181 * 91 * 4);
  for (let j = 0; j <= 90; j++) {
    for (let i = 0; i <= 180; i++) {
      const sample = sampleLogDensity(density.grid, j*2 - 90, i*2 - 180, density.altitude);
      if (sample == null) return;
      const color = densityColor(sample, ...density.domain);
      pixels.set([...color, 255], (j * 181 + i) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels, 181, 91);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const { densityTexture, showDensity } = globeMaterial.uniforms;
  densityTexture.value = texture;
  showDensity.value = true;
  return () => {
    showDensity.value = false;
    densityTexture.value = null;
    texture.dispose();
  };
}

export const GlobeView: React.FC<GlobeViewProps> = ({ positions, orbitPaths, density, selected, onSelect, rotation }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const [GlobeComponent, setGlobeComponent] = useState<GlobeComponentType | null>(null);
  const [globeError, setGlobeError] = useState<string | null>(null);
  const [worldPolygons, setWorldPolygons] = useState<object[]>([]);
  const [dims, setDims] = useState({ w: 900, h: 620 });
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(0);
  // Day/night material is created once, on the client only (TextureLoader needs the browser).
  const [globeMaterial] = useState<THREE.ShaderMaterial | null>(() => {
    if (typeof window === 'undefined') return null;
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';
    return new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: loader.load(DAY_TEXTURE_URL) },
        nightTexture: { value: loader.load(NIGHT_TEXTURE_URL) },
        densityTexture: { value: null },
        showDensity: { value: false },
        sunPosition: { value: new THREE.Vector2() },
      },
      vertexShader: DAY_NIGHT_VERTEX_SHADER,
      fragmentShader: DAY_NIGHT_FRAGMENT_SHADER,
    });
  });
  const axisLineRef = useRef<THREE.Line | null>(null);
  const spinAngleRef = useRef(0);

  // Dynamic import — globe.gl requires browser APIs
  useEffect(() => {
    let isMounted = true;

    if (!canCreateWebGLContext()) {
      const timeout = window.setTimeout(() => {
        if (isMounted) {
          setGlobeError('This browser cannot draw the globe in 3D. Everything else on the page works.');
        }
      }, 0);

      return () => {
        isMounted = false;
        window.clearTimeout(timeout);
      };
    }

    import('react-globe.gl')
      .then(mod => {
        if (isMounted) setGlobeComponent(() => mod.default as GlobeComponentType);
      })
      .catch(() => {
        if (isMounted) setGlobeError('The globe could not be loaded. Reload the page to try again.');
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load world-atlas TopoJSON from CDN (static dataset, one-time load)
  useEffect(() => {
    fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(topo => {
        const topoData = topo as WorldAtlasTopology;
        const geo = feature(topoData, topoData.objects.countries);
        setWorldPolygons('features' in geo ? geo.features : [geo]);
      })
      .catch(() => { /* The globe does without the borders. */ });
  }, []);

  useEffect(() => {
    if (globeMaterial && density) return bindDensity(globeMaterial, density);
  }, [density, globeMaterial]);

  // Keep the lit hemisphere on the real subsolar point, refreshed each minute.
  useEffect(() => {
    if (!globeMaterial) return;
    const applySun = () => {
      const [lng, lat] = globeMeshSunPosition(new Date());
      globeMaterial.uniforms.sunPosition.value.set(lng, lat);
    };
    applySun();
    const intervalId = window.setInterval(applySun, 60_000);
    return () => {
      window.clearInterval(intervalId);
      globeMaterial.dispose();
    };
  }, [globeMaterial]);

  const updateDimensions = useCallback(() => {
    const el = containerRef.current;
    if (!el) return null;

    const rect = el.getBoundingClientRect();
    const next = {
      w: Math.max(MIN_CANVAS_SIZE, Math.floor(rect.width)),
      h: Math.max(MIN_CANVAS_SIZE, Math.floor(rect.height)),
    };

    setDims(prev => (prev.w === next.w && prev.h === next.h ? prev : next));
    return next;
  }, []);

  // Resize observer
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    updateDimensions();
    const animationFrame = requestAnimationFrame(() => updateDimensions());

    const ro = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      const next = {
        w: Math.max(MIN_CANVAS_SIZE, Math.floor(width)),
        h: Math.max(MIN_CANVAS_SIZE, Math.floor(height)),
      };
      setDims(prev => (prev.w === next.w && prev.h === next.h ? prev : next));
    });

    ro.observe(el);
    return () => {
      cancelAnimationFrame(animationFrame);
      ro.disconnect();
    };
    // GlobeComponent is in the deps so this re-runs once the globe finishes its dynamic
    // import and the container mounts — otherwise the observer never attaches and the
    // canvas keeps the initial 900px width (rendering the globe pinned to the left).
  }, [updateDimensions, GlobeComponent]);

  // Each satellite keeps its object while it is on the list, because that is how the globe recognises it from one second to the next.
  const [pins] = useState(() => new Map<number, Pin>());
  const shown = useMemo(() => {
    const list: Pin[] = [];
    for (const { id, name, state } of positions) {
      if (!state.positionAvailable || state.latitude === null || state.longitude === null || state.altitudeKm === null) continue;
      const pin = pins.get(id) ?? createPin(id);
      Object.assign(pin, { lat: state.latitude, lng: state.longitude, alt: Math.max(0.02, state.altitudeKm / EARTH_RADIUS_KM) });
      pin.element.classList.toggle('is-on', id === selected);
      pin.element.lastElementChild!.textContent = name;
      pins.set(id, pin);
      list.push(pin);
    }
    for (const id of pins.keys()) if (!list.some(pin => pin.id === id)) pins.delete(id);
    return list;
  }, [pins, positions, selected]);

  // From far enough to see the whole Earth with its orbits, or closer when asked.
  const altitude = 1.9 * Math.max(1, dims.h / dims.w) * ZOOMS[zoom];
  const seen = useRef<{ id: number | null; altitude: number }>({ id: null, altitude: 0 });
  // Turns towards a satellite when it is chosen. After that the globe stays where the user leaves it.
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe || !ready) return;
    const { current: last } = seen, first = last.altitude === 0;
    if (rotation !== 'free') last.id = null;
    const pin = rotation === 'free' && selected !== null && selected !== last.id ? pins.get(selected) : undefined;
    if (!pin && altitude === last.altitude) return;
    seen.current = { id: pin ? pin.id : last.id, altitude };
    globe.pointOfView({ ...(pin && { lat: pin.lat, lng: pin.lng }), altitude }, first ? 0 : pin ? 900 : 350);
  }, [altitude, pins, ready, rotation, selected, shown.length]);

  const start = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (controls) {
      controls.enablePan = false;
      controls.enableDamping = true;
      // The wheel scrolls the page. The globe has its own buttons to come closer.
      controls.enableZoom = false;
    }
    setReady(true);
  }, []);

  // Axial-tilt mode: tilt the globe to the real obliquity (visible + fixed) and let the user
  // spin it ONLY about that tilted axis by dragging horizontally — the axis stays put and a
  // thin line marks it. Free orbiting is disabled while active and restored on toggle off.
  useEffect(() => {
    type GlobeObject = THREE.Object3D & { setPointOfView: (camera: THREE.Camera) => void };
    let cached: GlobeObject | null = null;
    const getGlobeObject = (): GlobeObject | null => {
      if (cached) return cached;
      const scene = globeRef.current?.scene();
      if (!scene) return null;
      // The three-globe object is the scene descendant exposing a globeMaterial() method.
      scene.traverse(child => {
        if (!cached && typeof (child as { globeMaterial?: unknown }).globeMaterial === 'function') {
          cached = child as GlobeObject;
        }
      });
      return cached;
    };
    const removeAxisLine = () => {
      const line = axisLineRef.current;
      if (line?.parent) line.parent.remove(line);
    };
    const controls = globeRef.current?.controls();

    if (rotation === 'free') {
      getGlobeObject()?.quaternion.identity();
      removeAxisLine();
      if (controls) controls.enableRotate = true;
      return;
    }

    if (controls) controls.enableRotate = false; // the drag below provides the constrained spin
    spinAngleRef.current = 0;

    const isVertical = rotation === 'vertical';
    const { longitudeDeg: sunLng, latitudeDeg: sunLat } = getSubsolarPoint(new Date());

    // Camera alignment so the day/night terminator splits the disc cleanly:
    //  - 'tilted': look edge-on to the terminator longitude (the line ends up rolled by the season).
    //  - 'vertical': look straight on (+Z); paired with the orientation below the terminator lands
    //    exactly vertical and centred.
    const globeForAlign = globeRef.current;
    if (globeForAlign) {
      const current = globeForAlign.pointOfView();
      globeForAlign.pointOfView(
        isVertical
          ? { lat: 0, lng: 0, altitude: current.altitude }
          : { lat: 0, lng: sunLng + 90, altitude: current.altitude },
        800,
      );
    }

    // Orientation strategy:
    //  - 'tilted': fixed obliquity tilt about Z; the user spins about the (tilted) local Y axis.
    //  - 'vertical': rotate so the subsolar direction faces world +X (camera right) → the
    //    terminator falls in the YZ plane = an exactly vertical day/night line; the user then
    //    spins about the world Y axis, so the lit geography rides along with the spin.
    const tilt = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(EARTH_OBLIQUITY_DEG),
    );
    const alignToTerminator = (() => {
      const sun = geoToLocalDirection(sunLng, sunLat); // local subsolar direction
      const pole = new THREE.Vector3(0, 1, 0);
      const polePerp = pole.clone().addScaledVector(sun, -pole.dot(sun)).normalize();
      // makeBasis maps world {X,Y,Z} → {sun, polePerp, sun×polePerp}; its inverse rotates the
      // local subsolar direction to +X while keeping the north pole pointing upward.
      const basis = new THREE.Matrix4().makeBasis(
        sun, polePerp, new THREE.Vector3().crossVectors(sun, polePerp),
      );
      return new THREE.Quaternion().setFromRotationMatrix(basis.invert());
    })();
    const spinAxis = new THREE.Vector3(0, 1, 0);
    const spinQuat = new THREE.Quaternion();

    const ensureAxisLine = (parent: THREE.Object3D) => {
      if (!axisLineRef.current) {
        const radius = globeRef.current?.getGlobeRadius() ?? 100;
        const geometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -1.35 * radius, 0),
          new THREE.Vector3(0, 1.35 * radius, 0),
        ]);
        const material = new THREE.LineBasicMaterial({ color: 0xa9bdd1, transparent: true, opacity: 0.75 });
        axisLineRef.current = new THREE.Line(geometry, material);
      }
      if (axisLineRef.current.parent !== parent) parent.add(axisLineRef.current);
    };

    let frame = 0, drawn: number | null = null;
    const tick = () => {
      // Re-assert each frame so a globe re-render can't re-enable free orbit while active.
      const liveControls = globeRef.current?.controls();
      if (liveControls) liveControls.enableRotate = false;
      const globeObject = getGlobeObject();
      if (globeObject) {
        spinQuat.setFromAxisAngle(spinAxis, spinAngleRef.current);
        if (isVertical) {
          // q = spin(worldY) * align → vertical terminator at angle 0; spinning turns the globe
          // (and its geography-locked day/night) about the world vertical axis.
          globeObject.quaternion.copy(spinQuat).multiply(alignToTerminator);
          // Spin axis is world Y, so the axis line lives in world space (the scene) and stays
          // vertical while the globe turns under it — marking the vertical day/night line.
          const scene = globeRef.current?.scene();
          if (scene) ensureAxisLine(scene);
        } else {
          // q = tilt * spin(userAngle) → the user spins about the local (tilted) Y axis only.
          globeObject.quaternion.copy(tilt).multiply(spinQuat);
          ensureAxisLine(globeObject);
        }
        // The globe turns here instead of the camera, so it has to be told which satellites are now behind it.
        if (drawn !== spinAngleRef.current && globeRef.current) {
          drawn = spinAngleRef.current;
          globeObject.updateMatrixWorld();
          globeObject.setPointOfView(globeRef.current.camera());
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    // Horizontal drag over the globe spins it about the tilted axis (vertical drag ignored).
    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) return;
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      spinAngleRef.current += (e.clientX - lastX) * AXIAL_DRAG_SENSITIVITY;
      lastX = e.clientX;
    };
    const onUp = () => { dragging = false; };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      getGlobeObject()?.quaternion.identity();
      removeAxisLine();
      if (controls) controls.enableRotate = true;
    };
  }, [rotation, ready]);

  const readPathCoordinate = (point: unknown, index: number) => {
    return Array.isArray(point) && typeof point[index] === 'number' ? point[index] : 0;
  };

  if (globeError) {
    return <GlobeUnavailable message={globeError} />;
  }

  if (!GlobeComponent) {
    return (
      <p className="mc-map-wait" role="status">Loading the globe…</p>
    );
  }

  return (
    <div
      ref={containerRef}
      className="mc-globe"
      data-crowded={shown.length > CROWD || undefined}
      onClick={event => {
        const pin = (event.target as HTMLElement).closest<HTMLElement>('[data-pin]');
        if (pin) onSelect(Number(pin.dataset.pin));
      }}
    >
      <GlobeComponent
        ref={globeRef}
        width={dims.w}
        height={dims.h}
        globeOffset={[0, 0]}
        // Its entrance turns the whole globe, and what is hidden behind it would be worked out half way.
        animateIn={false}
        backgroundColor="rgba(11,15,21,1)"
        globeMaterial={globeMaterial ?? undefined}
        atmosphereColor="#4d7fb8"
        atmosphereAltitude={0.18}
        polygonsData={worldPolygons}
        // Transparent cap/side + a small lift keep country borders as thin outlines floating
        // just above the surface — no fill over the day/night texture, and no z-fighting flicker.
        polygonCapColor={() => 'rgba(0,0,0,0)'}
        polygonSideColor={() => 'rgba(0,0,0,0)'}
        polygonStrokeColor={() => 'rgba(200,215,230,0.35)'}
        polygonAltitude={0.006}
        onGlobeReady={start}
        htmlElementsData={shown}
        htmlLat="lat"
        htmlLng="lng"
        htmlAltitude="alt"
        htmlElement={elementOf}
        // In a second a satellite moves less than a pixel, so there is nothing to smooth.
        htmlTransitionDuration={0}
        pathsData={orbitPaths}
        pathPoints="coords"
        pathPointLat={(point) => readPathCoordinate(point, 0)}
        pathPointLng={(point) => readPathCoordinate(point, 1)}
        pathPointAlt={(point) => readPathCoordinate(point, 2)}
        pathColor={(path: object) => ((path as OrbitPath).isSelected ? 'rgba(255,178,100,0.9)' : 'rgba(169,189,209,0.3)')}
        pathStroke={0.8}
        // Orbits are stable; draw instantly (no per-update redraw animation).
        pathTransitionDuration={0}
        enablePointerInteraction={false}
      />
      <div className="mc-zoom">
        <button type="button" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}><Plus size={16} aria-hidden="true" /></button>
        <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}><Minus size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );
};
