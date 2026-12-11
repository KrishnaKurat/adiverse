"use client";
// Interactive radius picker on OpenStreetMap via Leaflet (loaded from cdnjs so no build dependency).
import { useEffect, useRef } from "react";

declare global { interface Window { L?: any } }
let loading: Promise<any> | null = null;
function leaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (loading) return loading;
  loading = new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
    const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    s.onload = () => res(window.L); s.onerror = rej; document.body.appendChild(s);
  });
  return loading;
}

export function MapPicker({ lat, lng, radiusKm, onChange }: { lat: number; lng: number; radiusKm: number; onChange: (lat: number, lng: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const m = useRef<{ map: any; marker: any; circle: any } | null>(null);
  const cb = useRef(onChange); cb.current = onChange;

  useEffect(() => {
    let dead = false;
    leaflet().then((L) => {
      if (dead || !el.current || m.current) return;
      const map = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([lat, lng], 12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
      const icon = L.divIcon({ className: "", html: '<div style="width:22px;height:22px;border-radius:50%;background:#6D4AFF;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
      const marker = L.marker([lat, lng], { draggable: true, icon }).addTo(map);
      const circle = L.circle([lat, lng], { radius: radiusKm * 1000, color: "#FFB627", weight: 2.5, fillColor: "#FFB627", fillOpacity: 0.12 }).addTo(map);
      const move = (ll: any) => { marker.setLatLng(ll); circle.setLatLng(ll); cb.current(ll.lat, ll.lng); };
      marker.on("dragend", () => move(marker.getLatLng()));
      map.on("click", (e: any) => move(e.latlng));
      m.current = { map, marker, circle };
      map.fitBounds(circle.getBounds(), { padding: [20, 20] });
    }).catch(() => { if (el.current) el.current.innerHTML = '<p style="padding:20px">Map couldn\'t load. Your business location will be used.</p>'; });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const x = m.current; if (!x) return;
    x.circle.setRadius(radiusKm * 1000);
    const cur = x.marker.getLatLng();
    if (Math.abs(cur.lat - lat) > 1e-6 || Math.abs(cur.lng - lng) > 1e-6) { x.marker.setLatLng([lat, lng]); x.circle.setLatLng([lat, lng]); }
    x.map.fitBounds(x.circle.getBounds(), { padding: [20, 20] });
  }, [lat, lng, radiusKm]);

  return <div ref={el} className="map" role="application" aria-label="Map: tap to move your business pin" />;
}
