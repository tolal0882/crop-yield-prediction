import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { RecordRow } from "../../services/api";

export default function FarmMap({ rows }: { rows: RecordRow[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const points = rows.flatMap((row) =>
      typeof row.longitude === "number" && typeof row.latitude === "number"
        ? [
            {
              point: [row.longitude, row.latitude] as [number, number],
              name: String(row.province),
            },
          ]
        : [],
    );
    const map = new maplibregl.Map({
      container: ref.current,
      center: points[0]?.point || [104.9, 12.5],
      zoom: 6,
      attributionControl: false,
      style: {
        version: 8,
        sources: {},
        layers: [
          {
            id: "background",
            type: "background",
            paint: { "background-color": "#e3eadc" },
          },
        ],
      },
    });
    map.addControl(new maplibregl.NavigationControl());
    for (const { point, name } of points) {
      new maplibregl.Marker({ color: "#2b6340" })
        .setLngLat(point)
        .setPopup(new maplibregl.Popup().setText(name))
        .addTo(map);
    }
    if (points.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach(({ point }) => bounds.extend(point));
      map.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 0 });
    }
    return () => map.remove();
  }, [rows]);
  return (
    <div className="farm-map" ref={ref} aria-label="Farm coordinate map" />
  );
}
