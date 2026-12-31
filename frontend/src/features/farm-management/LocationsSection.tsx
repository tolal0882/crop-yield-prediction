import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, Plus, RotateCcw, Search, Upload } from "lucide-react";
import {
  api,
  post,
  queryString,
  type RecordRow,
  type User,
} from "../../services/api";
import { useNavCrumbs, useWorkspace } from "../../stores/workspace";
import { Empty, ErrorMessage, Loading } from "../../components/glass/Feedback";
import { LiquidModal } from "../../components/glass/LiquidModal";
import { SearchableSelect } from "../../components/glass/SearchableSelect";
import { StatusBadge } from "../../components/glass/StatusBadge";
import type { GeoBoundary } from "../../components/maps/FarmMap";
import {
  fmtNum,
  invalidateFarmData,
  OPERATIONAL_STATUS_OPTIONS,
  parseGeoJsonInput,
  type CambodiaGeoResponse,
  type LocationRecord,
} from "./types";

const FarmMap = lazy(() => import("../../components/maps/FarmMap"));
const PAGE_SIZE = 20;

export function LocationsSection({ user }: { user: User }) {
  const filters = useWorkspace((state) => state.filters);
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [viewStatus, setViewStatus] = useState<"active" | "all" | "archived">(
    "active",
  );
  useNavCrumbs(
    viewStatus === "active"
      ? []
      : [viewStatus === "archived" ? "Archived" : "All"],
  );
  const [offset, setOffset] = useState(0);
  const [modalLoc, setModalLoc] = useState<LocationRecord | "new" | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => setOffset(0), [filters, search, viewStatus]);

  const params = {
    ...(filters.country ? { country: filters.country } : {}),
    ...(filters.province ? { province: filters.province } : {}),
    ...(filters.district ? { district: filters.district } : {}),
    ...(filters.location_id ? { location_id: filters.location_id } : {}),
    ...(search.trim() ? { q: search.trim() } : {}),
    ...(viewStatus === "archived"
      ? { status: "archived", include_archived: "true" }
      : viewStatus === "all"
        ? { include_archived: "true" }
        : {}),
    limit: String(PAGE_SIZE),
    offset: String(offset),
  };

  const query = useQuery({
    queryKey: ["fm-locations", params],
    queryFn: () => api<LocationRecord[]>("/locations" + queryString(params)),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }: { id: number; restore: boolean }) =>
      post(`/locations/${id}/${restore ? "restore" : "archive"}`),
    onSuccess: (_d, vars) => {
      invalidateFarmData(client);
      setToast(vars.restore ? "Location restored." : "Location archived.");
    },
  });

  const canEdit =
    user.permissions.includes("admin") || user.permissions.includes("farm");
  const rows = query.data ?? [];

  return (
    <div className="fm-section">
      <div className="page-heading">
        <div>
          <h2>Farm locations</h2>
          <p>
            Cambodian administrative hierarchy (NIS / MoI Gazetteer), WGS84
            coordinates, and GeoJSON boundaries.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className="button"
            onClick={() => setModalLoc("new")}
          >
            <Plus size={16} /> Add Farm Location
          </button>
        )}
      </div>

      <section className="glass panel">
        <div className="fm-toolbar">
          <div className="fm-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search province, district, commune, or village…"
              aria-label="Search farm locations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div
            className="fm-segmented"
            role="group"
            aria-label="Location status view"
          >
            {(["active", "all", "archived"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={viewStatus === tab ? "is-active" : ""}
                onClick={() => setViewStatus(tab)}
              >
                {tab[0].toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
        {archiveMutation.isError && (
          <ErrorMessage error={archiveMutation.error} />
        )}

        {rows.some(
          (r) =>
            (r.latitude != null && r.longitude != null) || r.boundary_geojson,
        ) && (
          <Suspense fallback={<Loading />}>
            <FarmMap rows={rows as unknown as RecordRow[]} height={300} />
          </Suspense>
        )}

        {query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <ErrorMessage error={query.error} />
        ) : rows.length === 0 ? (
          <Empty title="No farm locations found">
            Register Cambodian administrative locations without fabricating
            missing GPS coordinates.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Location</th>
                  <th>District / Commune</th>
                  <th>Coordinates (WGS84)</th>
                  <th>Elevation (m)</th>
                  <th>Data Source</th>
                  <th>Farms</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((loc) => (
                  <tr key={loc.id}>
                    <td>
                      <strong>{loc.province}</strong> · {loc.country}
                    </td>
                    <td>
                      {[loc.district, loc.commune, loc.village]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </td>
                    <td>
                      {loc.latitude != null && loc.longitude != null
                        ? `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`
                        : "Not recorded"}
                    </td>
                    <td>{fmtNum(loc.elevation_m)}</td>
                    <td>{loc.data_source || "—"}</td>
                    <td>{loc.farm_count}</td>
                    <td>
                      <StatusBadge status={loc.status} />
                    </td>
                    <td className="row-actions">
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() => setModalLoc(loc)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button secondary btn-sm"
                            onClick={() =>
                              archiveMutation.mutate({
                                id: loc.id,
                                restore: loc.status === "archived",
                              })
                            }
                          >
                            {loc.status === "archived" ? (
                              <>
                                <RotateCcw size={14} /> Restore
                              </>
                            ) : (
                              <>
                                <Archive size={14} /> Archive
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button
            type="button"
            className="button secondary"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            Previous
          </button>
          <span>Page {Math.floor(offset / PAGE_SIZE) + 1}</span>
          <button
            type="button"
            className="button secondary"
            disabled={rows.length < PAGE_SIZE}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Next
          </button>
        </div>
      </section>

      {modalLoc && (
        <LocationFormModal
          existing={modalLoc === "new" ? undefined : modalLoc}
          onClose={() => setModalLoc(null)}
          onSaved={(msg) => {
            setToast(msg);
            setModalLoc(null);
          }}
        />
      )}
    </div>
  );
}

function LocationFormModal({
  existing,
  onClose,
  onSaved,
}: {
  existing?: LocationRecord;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const client = useQueryClient();
  const geo = useQuery({
    queryKey: ["geo-cambodia"],
    queryFn: () => api<CambodiaGeoResponse>("/geo/cambodia"),
    staleTime: Infinity,
  });

  const [country, setCountry] = useState(existing?.country ?? "Cambodia");
  const [province, setProvince] = useState(existing?.province ?? "");
  const [district, setDistrict] = useState(existing?.district ?? "");
  const [commune, setCommune] = useState(existing?.commune ?? "");
  const [village, setVillage] = useState(existing?.village ?? "");
  const [latitude, setLatitude] = useState(
    existing?.latitude != null ? String(existing.latitude) : "",
  );
  const [longitude, setLongitude] = useState(
    existing?.longitude != null ? String(existing.longitude) : "",
  );
  const [elevation, setElevation] = useState(
    existing?.elevation_m != null ? String(existing.elevation_m) : "",
  );
  const [dataSource, setDataSource] = useState(existing?.data_source ?? "");
  const [status, setStatus] = useState(
    existing?.status === "archived" ? "active" : (existing?.status ?? "active"),
  );
  const [boundary, setBoundary] = useState<GeoBoundary | null>(
    existing?.boundary_geojson ?? null,
  );
  const [boundaryText, setBoundaryText] = useState(
    existing?.boundary_geojson
      ? JSON.stringify(existing.boundary_geojson, null, 2)
      : "",
  );
  const [dirty, setDirty] = useState(false);
  const [localError, setLocalError] = useState("");

  const provinceObj = geo.data?.provinces.find((p) => p.name === province);
  const districtOptions = provinceObj?.districts ?? [];
  const districtObj = districtOptions.find((d) => d.name === district);
  const communeOptions = districtObj?.communes ?? [];

  const pickedPoint =
    latitude.trim() &&
    longitude.trim() &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude))
      ? { latitude: Number(latitude), longitude: Number(longitude) }
      : null;

  const save = useMutation({
    mutationFn: async () => {
      setLocalError("");
      if (!country.trim() || !province.trim())
        throw new Error("Country and province are required.");
      const lat = latitude.trim() ? Number(latitude) : null;
      const lon = longitude.trim() ? Number(longitude) : null;
      if ((lat === null) !== (lon === null)) {
        throw new Error(
          "Provide both latitude and longitude, or leave both blank.",
        );
      }
      const elev = elevation.trim() ? Number(elevation) : null;
      const parsedBoundary = boundaryText.trim()
        ? parseGeoJsonInput(boundaryText)
        : boundary;
      return api(existing ? `/locations/${existing.id}` : "/locations", {
        method: existing ? "PUT" : "POST",
        body: JSON.stringify({
          country: country.trim(),
          province: province.trim(),
          district: district.trim() || null,
          commune: commune.trim() || null,
          village: village.trim() || null,
          latitude: lat,
          longitude: lon,
          elevation_m: elev,
          boundary_geojson: parsedBoundary,
          data_source: dataSource.trim() || null,
          status,
        }),
      });
    },
    onSuccess: () => {
      invalidateFarmData(client);
      onSaved(existing ? "Location updated." : "Location added.");
    },
    onError: (err) =>
      setLocalError(
        err instanceof Error ? err.message : "Could not save location.",
      ),
  });

  function handleGeoJsonFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const parsed = parseGeoJsonInput(text);
        setBoundary(parsed);
        setBoundaryText(parsed ? JSON.stringify(parsed, null, 2) : "");
        setDirty(true);
        setLocalError("");
      } catch {
        setLocalError("Could not parse GeoJSON file.");
      }
    });
  }

  return (
    <LiquidModal
      open
      size="xl"
      title={
        existing ? `Edit location: ${existing.province}` : "Add Farm Location"
      }
      subtitle={geo.data?.provenance ?? "WGS84 geographic reference"}
      dirty={dirty}
      onClose={onClose}
    >
      <form
        className="fm-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="form-grid">
          <label>
            Country *
            <input
              required
              value={country}
              onChange={(e) => {
                setDirty(true);
                setCountry(e.target.value);
              }}
            />
          </label>
          <div className="field-group">
            <label htmlFor="loc-province">Province / Capital *</label>
            {country.trim().toLowerCase() === "cambodia" && geo.data ? (
              <SearchableSelect
                id="loc-province"
                label="Province"
                required
                options={geo.data.provinces.map((p) => ({
                  value: p.name,
                  label: p.name,
                  sublabel: `Code ${p.code}`,
                }))}
                value={province}
                onChange={(val) => {
                  setDirty(true);
                  setProvince(val);
                  setDistrict("");
                  setCommune("");
                }}
              />
            ) : (
              <input
                id="loc-province"
                required
                value={province}
                onChange={(e) => {
                  setDirty(true);
                  setProvince(e.target.value);
                }}
              />
            )}
          </div>
          <div className="field-group">
            <label htmlFor="loc-district">District / Khan / Krong</label>
            {districtOptions.length > 0 ? (
              <SearchableSelect
                id="loc-district"
                label="District"
                allLabel="Not specified"
                options={districtOptions.map((d) => ({
                  value: d.name,
                  label: d.name,
                }))}
                value={district}
                onChange={(val) => {
                  setDirty(true);
                  setDistrict(val);
                  setCommune("");
                }}
              />
            ) : (
              <input
                id="loc-district"
                value={district}
                onChange={(e) => {
                  setDirty(true);
                  setDistrict(e.target.value);
                }}
                placeholder="Optional"
              />
            )}
          </div>
          <label>
            Commune / Sangkat
            {communeOptions.length > 0 ? (
              <>
                <input
                  list="cambodia-communes"
                  value={commune}
                  onChange={(e) => {
                    setDirty(true);
                    setCommune(e.target.value);
                  }}
                  placeholder="Select or type commune"
                />
                <datalist id="cambodia-communes">
                  {communeOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            ) : (
              <input
                value={commune}
                onChange={(e) => {
                  setDirty(true);
                  setCommune(e.target.value);
                }}
                placeholder="Optional verified commune"
              />
            )}
          </label>
          <label>
            Village
            <input
              value={village}
              onChange={(e) => {
                setDirty(true);
                setVillage(e.target.value);
              }}
              placeholder="Optional verified village"
            />
          </label>
          <label>
            Status *
            <select
              value={status}
              onChange={(e) => {
                setDirty(true);
                setStatus(e.target.value);
              }}
            >
              {OPERATIONAL_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Latitude <small>(°N, optional)</small>
            <input
              type="number"
              step="any"
              min="-90"
              max="90"
              value={latitude}
              onChange={(e) => {
                setDirty(true);
                setLatitude(e.target.value);
              }}
              placeholder="e.g., 12.5388"
            />
          </label>
          <label>
            Longitude <small>(°E, optional)</small>
            <input
              type="number"
              step="any"
              min="-180"
              max="180"
              value={longitude}
              onChange={(e) => {
                setDirty(true);
                setLongitude(e.target.value);
              }}
              placeholder="e.g., 103.9192"
            />
          </label>
          <label>
            Elevation <small>(m, optional)</small>
            <input
              type="number"
              step="any"
              min="-500"
              max="9000"
              value={elevation}
              onChange={(e) => {
                setDirty(true);
                setElevation(e.target.value);
              }}
              placeholder="e.g., 18"
            />
          </label>
        </div>

        <label>
          Geographic data source
          <input
            value={dataSource}
            onChange={(e) => {
              setDirty(true);
              setDataSource(e.target.value);
            }}
            placeholder="e.g., Handheld GPS survey / NIS Gazetteer"
          />
        </label>

        <div className="fm-subpanel">
          <h3>Interactive Map — click to pick GPS or draw boundary</h3>
          <Suspense fallback={<Loading />}>
            <FarmMap
              height={340}
              rows={[]}
              pickedPoint={pickedPoint}
              pickedElevation={
                elevation.trim() && Number.isFinite(Number(elevation))
                  ? Number(elevation)
                  : null
              }
              pickedBoundary={boundary}
              onPickCoordinates={({
                latitude: lat,
                longitude: lon,
                elevation_m,
              }) => {
                setDirty(true);
                setLatitude(String(lat));
                setLongitude(String(lon));
                if (elevation_m != null && Number.isFinite(elevation_m)) {
                  setElevation(String(elevation_m));
                }
              }}
              onBoundaryChange={(geoJson) => {
                setDirty(true);
                setBoundary(geoJson);
                setBoundaryText(
                  geoJson ? JSON.stringify(geoJson, null, 2) : "",
                );
              }}
            />
          </Suspense>
        </div>

        <div className="fm-geojson-row">
          <label>
            Boundary GeoJSON <small>(optional)</small>
            <textarea
              className="code-textarea"
              value={boundaryText}
              onChange={(e) => {
                setDirty(true);
                setBoundaryText(e.target.value);
              }}
              placeholder='{"type":"Polygon","coordinates":[...]}'
            />
          </label>
          <label className="button secondary fm-upload-btn">
            <Upload size={14} /> Import .geojson
            <input
              type="file"
              accept=".geojson,.json"
              hidden
              onChange={handleGeoJsonFile}
            />
          </label>
        </div>

        {localError && <ErrorMessage error={new Error(localError)} />}
        <div className="actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={save.isPending}>
            {save.isPending
              ? "Saving…"
              : existing
                ? "Save changes"
                : "Add location"}
          </button>
        </div>
      </form>
    </LiquidModal>
  );
}
