import { useEffect, useRef, useState } from "react";
import maplibregl, { type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Layers, LocateFixed, Pentagon } from "lucide-react";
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

type BasemapMode = "street" | "satellite";
type ElevationStatus = "idle" | "loading" | "ready" | "unavailable";

function buildMapStyle(
  theme: string,
  basemap: BasemapMode,
): StyleSpecification {
  const bgColor =
    basemap === "satellite"
      ? "#14201a"
      : theme === "dark"
        ? "#13241c"
        : "#e3eadc";

  if (basemap === "satellite") {
    return {
      version: 8,
      sources: {
        "basemap-satellite": {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
          maxzoom: 18,
          attribution: "Esri World Imagery",
        },
        "basemap-labels": {
          type: "raster",
          tiles: [
            "https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
            "https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
            "https://c.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
            "https://d.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png",
          ],
          tileSize: 256,
          maxzoom: 19,
        },
      },
      layers: [
        {
          id: "background",
          type: "background",
          paint: { "background-color": bgColor },
        },
        {
          id: "basemap-satellite-layer",
          type: "raster",
          source: "basemap-satellite",
          paint: { "raster-opacity": 1 },
        },
        {
          id: "basemap-labels-layer",
          type: "raster",
          source: "basemap-labels",
          paint: { "raster-opacity": 0.92 },
        },
      ],
    };
  }

  const variant = theme === "dark" ? "dark_all" : "rastertiles/voyager";
  return {
    version: 8,
    sources: {
      "basemap-street": {
        type: "raster",
        tiles: [
          `https://a.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png`,
          `https://b.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png`,
          `https://c.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png`,
          `https://d.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png`,
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "CARTO / OpenStreetMap",
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": bgColor },
      },
      {
        id: "basemap-street-layer",
        type: "raster",
        source: "basemap-street",
        paint: { "raster-opacity": 1 },
      },
    ],
  };
}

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
  height = 340,
  pickedPoint,
  pickedElevation,
  pickedBoundary,
  onPickCoordinates,
  onBoundaryChange,
}: {
  rows: RecordRow[];
  height?: number;
  pickedPoint?: { latitude: number; longitude: number } | null;
  pickedElevation?: number | null;
  pickedBoundary?: GeoBoundary | null;
  onPickCoordinates?: (coords: {
    latitude: number;
    longitude: number;
    elevation_m?: number | null;
  }) => void;
  onBoundaryChange?: (geojson: GeoBoundary | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const elevAbortRef = useRef<AbortController | null>(null);
  const elevSeqRef = useRef(0);
  const lastViewRef = useRef<{
    center: [number, number];
    zoom: number;
  } | null>(null);

  const theme = useWorkspace((state) => state.theme);
  const [basemap, setBasemap] = useState<BasemapMode>("street");
  const [mode, setMode] = useState<"point" | "polygon">("point");
  const [vertices, setVertices] = useState<[number, number][]>([]);
  const [liveElevation, setLiveElevation] = useState<number | null>(null);
  const [elevStatus, setElevStatus] = useState<ElevationStatus>("idle");
  const [gpsStatus, setGpsStatus] = useState<"idle" | "locating">("idle");
  const [gpsError, setGpsError] = useState("");

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onPickRef = useRef(onPickCoordinates);
  onPickRef.current = onPickCoordinates;
  const onBoundaryRef = useRef(onBoundaryChange);
  onBoundaryRef.current = onBoundaryChange;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const pickedPointRef = useRef(pickedPoint);
  pickedPointRef.current = pickedPoint;
  const pickedElevRef = useRef(pickedElevation);
  pickedElevRef.current = pickedElevation;
  const liveElevRef = useRef(liveElevation);
  liveElevRef.current = liveElevation;
  const pickedBoundaryRef = useRef(pickedBoundary);
  pickedBoundaryRef.current = pickedBoundary;
  const verticesRef = useRef(vertices);
  verticesRef.current = vertices;

  const isInteractive = Boolean(onPickCoordinates || onBoundaryChange);

  function lookupElevation(lat: number, lng: number) {
    elevAbortRef.current?.abort();
    const controller = new AbortController();
    elevAbortRef.current = controller;
    const seq = ++elevSeqRef.current;
    setElevStatus("loading");
    setLiveElevation(null);

    const timer = window.setTimeout(() => controller.abort(), 4500);
    fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error("Elevation request failed");
        return res.json() as Promise<{ elevation?: number[] }>;
      })
      .then((data) => {
        if (seq !== elevSeqRef.current) return;
        const raw = data?.elevation?.[0];
        if (typeof raw === "number" && Number.isFinite(raw)) {
          const rounded = Math.round(raw * 10) / 10;
          setLiveElevation(rounded);
          setElevStatus("ready");
          onPickRef.current?.({
            latitude: lat,
            longitude: lng,
            elevation_m: rounded,
          });
        } else {
          setElevStatus("unavailable");
        }
      })
      .catch(() => {
        if (seq !== elevSeqRef.current) return;
        setElevStatus("unavailable");
      })
      .finally(() => {
        window.clearTimeout(timer);
      });
  }

  function syncOverlays() {
    const map = mapRef.current;
    if (!map) return;

    for (const marker of markersRef.current) marker.remove();
    markersRef.current = [];

    const currentRows = rowsRef.current;
    const currentPicked = pickedPointRef.current;
    const currentElev = pickedElevRef.current ?? liveElevRef.current ?? null;
    const currentVertices = verticesRef.current;
    const currentBoundary = pickedBoundaryRef.current;

    const points = currentRows.flatMap((row) =>
      typeof row.longitude === "number" && typeof row.latitude === "number"
        ? [
            {
              point: [row.longitude, row.latitude] as [number, number],
              title: String(row.display_name || row.name || row.province || ""),
              detail: `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}${
                typeof row.elevation_m === "number"
                  ? ` · ${row.elevation_m.toFixed(1)} m`
                  : ""
              }`,
            },
          ]
        : [],
    );

    for (const { point, title, detail } of points) {
      const popup = new maplibregl.Popup().setText(`${title} (${detail})`);
      const marker = new maplibregl.Marker({ color: "#2b6340" })
        .setLngLat(point)
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
    }

    if (currentPicked) {
      const elevLine =
        currentElev != null && Number.isFinite(currentElev)
          ? ` · Elev ${currentElev.toFixed(1)} m`
          : "";
      const marker = new maplibregl.Marker({ color: "#d97706" })
        .setLngLat([currentPicked.longitude, currentPicked.latitude])
        .setPopup(
          new maplibregl.Popup().setText(
            `Lat ${currentPicked.latitude.toFixed(6)}, Lng ${currentPicked.longitude.toFixed(6)}${elevLine}`,
          ),
        )
        .addTo(map);
      markersRef.current.push(marker);
    }

    for (const vertex of currentVertices) {
      const marker = new maplibregl.Marker({ color: "#53a84a", scale: 0.65 })
        .setLngLat(vertex)
        .addTo(map);
      markersRef.current.push(marker);
    }

    if (!mapLoadedRef.current) return;
    const source = map.getSource("yieldlab-boundaries") as
      maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const draftPoly: GeoBoundary | null =
      currentVertices.length >= 3
        ? {
            type: "Polygon",
            coordinates: [[...currentVertices, currentVertices[0]]],
          }
        : null;
    source.setData(
      toFeatureCollection(currentRows, draftPoly ?? currentBoundary ?? null),
    );
  }

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const currentRows = rowsRef.current;
    const currentPicked = pickedPointRef.current;
    const points = currentRows.flatMap((row) =>
      typeof row.longitude === "number" && typeof row.latitude === "number"
        ? [[row.longitude, row.latitude] as [number, number]]
        : [],
    );

    const saved = lastViewRef.current;
    const initialCenter: [number, number] = saved
      ? saved.center
      : currentPicked
        ? [currentPicked.longitude, currentPicked.latitude]
        : points[0] || [104.9, 12.5];
    const initialZoom = saved
      ? saved.zoom
      : currentPicked
        ? 12
        : points.length === 1
          ? 11
          : 7;

    const fillColor =
      basemap === "satellite" || theme === "dark" ? "#7ed957" : "#2b6340";
    const lineColor =
      basemap === "satellite" || theme === "dark" ? "#9ce878" : "#1c4a2f";

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        center: initialCenter,
        zoom: initialZoom,
        attributionControl: false,
        style: buildMapStyle(theme, basemap),
      });
    } catch {
      return;
    }

    mapRef.current = map;
    mapLoadedRef.current = false;
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    // Ignore offline/network tile errors gracefully without crashing the UI.
    map.on("error", () => {});

    map.on("load", () => {
      mapLoadedRef.current = true;
      if (!map.getSource("yieldlab-boundaries")) {
        map.addSource("yieldlab-boundaries", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map.addLayer({
          id: "yieldlab-boundaries-fill",
          type: "fill",
          source: "yieldlab-boundaries",
          paint: { "fill-color": fillColor, "fill-opacity": 0.24 },
        });
        map.addLayer({
          id: "yieldlab-boundaries-line",
          type: "line",
          source: "yieldlab-boundaries",
          paint: { "line-color": lineColor, "line-width": 2.4 },
        });
      }
      if (!saved && points.length > 1 && !currentPicked) {
        const bounds = new maplibregl.LngLatBounds();
        points.forEach((pt) => bounds.extend(pt));
        map.fitBounds(bounds, { padding: 48, maxZoom: 12, duration: 0 });
      }
      syncOverlays();
      map.resize();
    });

    map.on("click", (event) => {
      const lng = Number(event.lngLat.lng.toFixed(6));
      const lat = Number(event.lngLat.lat.toFixed(6));
      if (modeRef.current === "polygon" && onBoundaryRef.current) {
        setVertices((prev) => [...prev, [lng, lat]]);
      } else if (onPickRef.current) {
        setGpsError("");
        onPickRef.current({ latitude: lat, longitude: lng });
        lookupElevation(lat, lng);
      }
    });

    if (onPickRef.current || onBoundaryRef.current) {
      map.getCanvas().style.cursor = "crosshair";
    }

    syncOverlays();

    const rafId = window.requestAnimationFrame(() => map.resize());
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.resize())
        : null;
    resizeObserver?.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      const center = map.getCenter();
      lastViewRef.current = {
        center: [center.lng, center.lat],
        zoom: map.getZoom(),
      };
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
      mapLoadedRef.current = false;
      mapRef.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, basemap]);

  useEffect(() => {
    syncOverlays();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rows,
    pickedPoint?.latitude,
    pickedPoint?.longitude,
    pickedElevation,
    liveElevation,
    pickedBoundary,
    vertices,
    theme,
    basemap,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = isInteractive ? "crosshair" : "";
  }, [mode, isInteractive]);

  useEffect(() => {
    return () => {
      elevAbortRef.current?.abort();
    };
  }, []);

  function finishPolygon() {
    if (vertices.length < 3 || !onBoundaryChange) return;
    onBoundaryChange({
      type: "Polygon",
      coordinates: [[...vertices, vertices[0]]],
    });
    setVertices([]);
    setMode("point");
  }

  function handleUseMyGps() {
    if (!onPickCoordinates) return;
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("GPS geolocation is not supported by this browser.");
      return;
    }
    setGpsStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus("idle");
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const deviceElev =
          typeof pos.coords.altitude === "number" &&
          Number.isFinite(pos.coords.altitude)
            ? Math.round(pos.coords.altitude * 10) / 10
            : null;
        onPickCoordinates({
          latitude: lat,
          longitude: lng,
          ...(deviceElev != null ? { elevation_m: deviceElev } : {}),
        });
        mapRef.current?.flyTo({
          center: [lng, lat],
          zoom: 14,
          duration: 700,
        });
        if (deviceElev != null) {
          setLiveElevation(deviceElev);
          setElevStatus("ready");
        } else {
          lookupElevation(lat, lng);
        }
      },
      (err) => {
        setGpsStatus("idle");
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Click directly on the map instead."
            : "Could not read GPS location. Click directly on the map instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  const displayedElevation =
    pickedElevation != null && Number.isFinite(pickedElevation)
      ? pickedElevation
      : liveElevation;

  return (
    <div className="farm-map-wrap">
      <div className="map-toolbar">
        {onPickCoordinates && (
          <button
            type="button"
            className={`button secondary btn-sm ${mode === "point" ? "is-active" : ""}`}
            onClick={() => setMode("point")}
          >
            <Crosshair size={14} aria-hidden="true" />
            Pick coordinates
          </button>
        )}
        {onBoundaryChange && (
          <button
            type="button"
            className={`button secondary btn-sm ${mode === "polygon" ? "is-active" : ""}`}
            onClick={() => setMode("polygon")}
          >
            <Pentagon size={14} aria-hidden="true" />
            Draw boundary
          </button>
        )}
        {onPickCoordinates && (
          <button
            type="button"
            className="button secondary btn-sm"
            disabled={gpsStatus === "locating"}
            onClick={handleUseMyGps}
          >
            <LocateFixed size={14} aria-hidden="true" />
            {gpsStatus === "locating" ? "Locating…" : "Use my GPS"}
          </button>
        )}
        {mode === "polygon" && vertices.length > 0 && (
          <>
            <button
              type="button"
              className="button secondary btn-sm"
              onClick={() => setVertices((prev) => prev.slice(0, -1))}
            >
              Undo ({vertices.length})
            </button>
            <button
              type="button"
              className="button btn-sm"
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
            className="button secondary btn-sm"
            onClick={() => {
              setVertices([]);
              onBoundaryChange(null);
            }}
          >
            Clear boundary
          </button>
        )}
        <div
          className="fm-segmented map-basemap-toggle"
          role="group"
          aria-label="Map layer"
        >
          <button
            type="button"
            className={basemap === "street" ? "is-active" : ""}
            onClick={() => setBasemap("street")}
          >
            <Layers size={13} aria-hidden="true" />
            Street
          </button>
          <button
            type="button"
            className={basemap === "satellite" ? "is-active" : ""}
            onClick={() => setBasemap("satellite")}
          >
            Satellite
          </button>
        </div>
      </div>

      {gpsError && (
        <p className="map-gps-error" role="status">
          {gpsError}
        </p>
      )}

      <div
        className="farm-map"
        style={{ height }}
        ref={ref}
        aria-label="Farm coordinate map"
      />

      {(onPickCoordinates || pickedPoint) && (
        <div className="map-readout" aria-live="polite">
          <div className="map-readout-item">
            <span>Latitude</span>
            <strong>
              {pickedPoint ? `${pickedPoint.latitude.toFixed(6)} °N` : "—"}
            </strong>
          </div>
          <div className="map-readout-item">
            <span>Longitude</span>
            <strong>
              {pickedPoint ? `${pickedPoint.longitude.toFixed(6)} °E` : "—"}
            </strong>
          </div>
          <div className="map-readout-item">
            <span>Elevation</span>
            <strong>
              {elevStatus === "loading"
                ? "Looking up…"
                : displayedElevation != null
                  ? `${displayedElevation.toFixed(1)} m`
                  : elevStatus === "unavailable"
                    ? "Unavailable"
                    : "Not recorded"}
            </strong>
          </div>
          {!pickedPoint && onPickCoordinates && (
            <small className="map-readout-hint">
              Click anywhere on the map to pick GPS coordinates and elevation.
            </small>
          )}
        </div>
      )}
    </div>
  );
}
