import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { RecordRow } from "../../services/api";
import { useWorkspace } from "../../stores/workspace";

export type GeoBoundary = {
  type: string;
  coordinates?: unknown;
  geometry?: unknown;
  features?: unknown[];
};

type GeoGeometry = {
  type: "Polygon" | "MultiPolygon";
  coordinates: unknown;
};

type GeoFeature = {
  type: "Feature";
  properties: { name: string };
  geometry: GeoGeometry;
};

type GeoFeatureCollection = {
  type: "FeatureCollection";
  features: GeoFeature[];
};

function toFeatureCollection(
  rows: RecordRow[],
  extra?: GeoBoundary | null,
): GeoFeatureCollection {
  const features: GeoFeature[] = [];
  const pushGeo = (geo: unknown, name?: string) => {
    if (!geo || typeof geo !== "object") return;
    const obj = geo as Record<string, unknown>;
    if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
      for (const f of obj.features) pushGeo(f, name);
      return;
    }
    if (obj.type === "Feature" && obj.geometry) {
      features.push({
        type: "Feature",
        properties: { name: name || "" },
        geometry: obj.geometry as GeoGeometry,
      });
      return;
    }
    if (obj.type === "Polygon" || obj.type === "MultiPolygon") {
      features.push({
        type: "Feature",
        properties: { name: name || "" },
        geometry: obj as unknown as GeoGeometry,
      });
    }
  };
  for (const row of rows) {
    pushGeo(row.boundary_geojson, String(row.name || row.province || ""));
  }
  if (extra) pushGeo(extra, "Selected boundary");
  return { type: "FeatureCollection", features };
}

export default function FarmMap({
  rows,
  height = 320,
  pickedPoint,
  pickedBoundary,
  onPickCoordinates,
  onBoundaryChange,
}: {
  rows: RecordRow[];
  height?: number;
  pickedPoint?: { latitude: number; longitude: number } | null;
  pickedBoundary?: GeoBoundary | null;
  onPickCoordinates?: (coords: { latitude: number; longitude: number }) => void;
  onBoundaryChange?: (geojson: GeoBoundary | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const theme = useWorkspace((state) => state.theme);
  const [mode, setMode] = useState<"point" | "polygon">("point");
  const [vertices, setVertices] = useState<[number, number][]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!ref.current) return;
    const bgColor = theme === "dark" ? "#13241c" : "#e3eadc";
    const fillColor = theme === "dark" ? "#7ed957" : "#2b6340";
    const lineColor = theme === "dark" ? "#9ce878" : "#1c4a2f";

    const points = rows.flatMap((row) =>
      typeof row.longitude === "number" && typeof row.latitude === "number"
        ? [
            {
              point: [row.longitude, row.latitude] as [number, number],
              title: String(row.display_name || row.name || row.province || ""),
              detail: `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}`,
            },
          ]
        : [],
    );

    const initialCenter: [number, number] = pickedPoint
      ? [pickedPoint.longitude, pickedPoint.latitude]
      : points[0]?.point || [104.9, 12.5];

    const map = new maplibregl.Map({
      container: ref.current,
      center: initialCenter,
      zoom: pickedPoint ? 12 : 6,
      attributionControl: false,
      style: {
        version: 8,
        sources: {},
        layers: [
          {
            id: "background",
            type: "background",
            paint: { "background-color": bgColor },
          },
        ],
      },
    });
    map.addControl(new maplibregl.NavigationControl());

    const draftPoly: GeoBoundary | null =
      vertices.length >= 3
        ? {
            type: "Polygon",
            coordinates: [[...vertices, vertices[0]]],
          }
        : null;

    map.on("load", () => {
      const collection = toFeatureCollection(
        rows,
        draftPoly ?? pickedBoundary ?? null,
      );
      if (collection.features.length > 0) {
        map.addSource("yieldlab-boundaries", {
          type: "geojson",
          data: collection,
        });
        map.addLayer({
          id: "yieldlab-boundaries-fill",
          type: "fill",
          source: "yieldlab-boundaries",
          paint: { "fill-color": fillColor, "fill-opacity": 0.22 },
        });
        map.addLayer({
          id: "yieldlab-boundaries-line",
          type: "line",
          source: "yieldlab-boundaries",
          paint: { "line-color": lineColor, "line-width": 2 },
        });
      }
    });

    for (const { point, title, detail } of points) {
      const popup = new maplibregl.Popup().setText(`${title} (${detail})`);
      new maplibregl.Marker({ color: "#2b6340" })
        .setLngLat(point)
        .setPopup(popup)
        .addTo(map);
    }

    if (pickedPoint) {
      new maplibregl.Marker({ color: "#d97706" })
        .setLngLat([pickedPoint.longitude, pickedPoint.latitude])
        .setPopup(
          new maplibregl.Popup().setText(
            `Selected: ${pickedPoint.latitude.toFixed(5)}, ${pickedPoint.longitude.toFixed(5)}`,
          ),
        )
        .addTo(map);
    }

    for (const vertex of vertices) {
      new maplibregl.Marker({ color: "#53a84a", scale: 0.65 })
        .setLngLat(vertex)
        .addTo(map);
    }

    if (onPickCoordinates || onBoundaryChange) {
      map.on("click", (event) => {
        const lng = Number(event.lngLat.lng.toFixed(6));
        const lat = Number(event.lngLat.lat.toFixed(6));
        if (modeRef.current === "polygon" && onBoundaryChange) {
          setVertices((prev) => [...prev, [lng, lat]]);
        } else if (onPickCoordinates) {
          onPickCoordinates({ latitude: lat, longitude: lng });
        }
      });
    }

    if (points.length > 1 && !pickedPoint) {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach(({ point }) => bounds.extend(point));
      map.fitBounds(bounds, { padding: 48, maxZoom: 12, duration: 0 });
    }

    return () => map.remove();
  }, [rows, theme, pickedPoint, pickedBoundary, vertices]);

  function finishPolygon() {
    if (vertices.length < 3 || !onBoundaryChange) return;
    onBoundaryChange({
      type: "Polygon",
      coordinates: [[...vertices, vertices[0]]],
    });
    setVertices([]);
    setMode("point");
  }

  return (
    <div className="farm-map-wrap">
      {(onPickCoordinates || onBoundaryChange) && (
        <div className="map-toolbar">
          {onPickCoordinates && (
            <button
              type="button"
              className={`button secondary ${mode === "point" ? "is-active" : ""}`}
              onClick={() => setMode("point")}
            >
              Pick coordinates
            </button>
          )}
          {onBoundaryChange && (
            <button
              type="button"
              className={`button secondary ${mode === "polygon" ? "is-active" : ""}`}
              onClick={() => setMode("polygon")}
            >
              Draw boundary
            </button>
          )}
          {mode === "polygon" && vertices.length > 0 && (
            <>
              <button
                type="button"
                className="button secondary"
                onClick={() => setVertices((prev) => prev.slice(0, -1))}
              >
                Undo ({vertices.length})
              </button>
              <button
                type="button"
                className="button"
                disabled={vertices.length < 3}
                onClick={finishPolygon}
              >
                Finish polygon
              </button>
            </>
          )}
          {pickedBoundary && onBoundaryChange && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                setVertices([]);
                onBoundaryChange(null);
              }}
            >
              Clear boundary
            </button>
          )}
        </div>
      )}
      <div
        className="farm-map"
        style={{ height }}
        ref={ref}
        aria-label="Farm coordinate map"
      />
    </div>
  );
}
