import type mapboxgl from "mapbox-gl";

declare global { interface Window { mapboxgl: typeof mapboxgl } }
const container = document.querySelector<HTMLElement>("#map")!;
const status = document.querySelector<HTMLElement>("#map-status")!;
const center = document.querySelector<HTMLButtonElement>("#center")!;
// Center of the public estate footprint (OpenStreetMap way 54517794).
const estate: [number, number] = [103.7924, 1.2874];
const view = { center: estate, zoom: 15.1, bearing: 0, pitch: 0 };

function unavailable() {
  const link = document.createElement("a");
  link.href = "https://www.openstreetmap.org/way/54517794";
  link.textContent = "Open Normanton Park on OpenStreetMap";
  status.replaceChildren("Estate map unavailable. ", link);
}

function start() {
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "./mapbox-gl.css";
  document.head.append(style);
  const script = document.createElement("script");
  script.src = "./mapbox-gl.js";
  script.onerror = unavailable;
  script.onload = () => {
    try {
      const gl = window.mapboxgl;
      const map = new gl.Map({
        ...view, container, accessToken: container.dataset.token, style: "mapbox://styles/mapbox/outdoors-v12",
        scrollZoom: false, cooperativeGestures: true, attributionControl: true,
      });
      new gl.Marker({ color: "#245441" }).setLngLat(estate).addTo(map);
      map.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
      map.on("error", () => { if (!map.isStyleLoaded()) unavailable(); });
      map.on("load", () => { status.replaceChildren(); center.disabled = false; });
      center.onclick = () => map.easeTo({ ...view, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450 });
      new ResizeObserver(() => map.resize()).observe(container);
    } catch { unavailable(); }
  };
  document.head.append(script);
}
// Report deep links unlock directly. Only the landing page needs a map load.
const isIndex = document.querySelector<HTMLFormElement>("#unlock")?.dataset.report === "index.enc";
if (isIndex) {
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
  });
  observer.observe(container);
} else {
  document.querySelector<HTMLElement>("#estate-location")!.hidden = true;
  document.querySelector<HTMLAnchorElement>('nav a[href="#estate-location"]')!.hidden = true;
}
