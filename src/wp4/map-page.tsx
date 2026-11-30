import { useRef, useState, type PointerEvent } from "react";
import { Castle, ChevronDown, Crosshair, Grid3X3, House, Layers, MapPin, Minus, Mountain, Pencil, Plus, Route as RouteIcon, Tent, Trees, Waves } from "lucide-react";
import { useSearchParams } from "react-router";
import { concealedOnMap, putRecord, webAssetUrl, type MapFog, type MapLayer, type MapRoute } from "./campaign-model";
import { id, type Place } from "./model";
import { Action, EditorDialog, SetupLink, type FormField, type PageProps } from "./ui";
import { FilterInput, IndexButton, SubTabs, choicesFrom, matchesSearch, optionList, type Role } from "./workspace";

type Point = { x: number; y: number };
type MapProps = PageProps & Role;
type PlaceDraft = { record?: Place; point?: Point };
const origin = { x: 0, y: 0 };
const placeSymbols = [
  [/\b(castles?|forts?|fortress|keeps?|citadel|stronghold)\b/i, Castle],
  [/\b(camps?|campgrounds?|encampment|campsite)\b/i, Tent],
  [/\b(towns?|cities|city|villages?|hamlet|settlement|inn)\b/i, House],
  [/\b(woods?|forests?|grove)\b/i, Trees],
  [/\b(mountains?|peaks?|pass|cliff)\b/i, Mountain],
  [/\b(ports?|harbou?r|rivers?|lake|bay|shore)\b/i, Waves],
] as const;

function PlaceInkMark({ kind }: { kind: string }) {
  const Symbol = placeSymbols.find(([pattern]) => pattern.test(kind))?.[1] ?? MapPin;
  return <span className="wp-atlas-pin-mark" aria-hidden="true"><Symbol size={17} strokeWidth={1.6}/></span>;
}
const steps = [{ label: "left", x: 100, y: 0 }, { label: "up", x: 0, y: 100 }, { label: "down", x: 0, y: -100 }, { label: "right", x: -100, y: 0 }];
const mapPercent = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
const placeFields: FormField[] = [
  { key: "name", label: "Location name", maxLength: 120, required: true },
  { key: "kind", label: "Type", maxLength: 120 },
  { key: "x", label: "West to east (%)", type: "number", min: 5, max: 95, step: "0.01", default: 50, required: true },
  { key: "y", label: "North to south (%)", type: "number", min: 8, max: 92, step: "0.01", default: 50, required: true },
  { key: "notes", label: "Notes", type: "textarea" },
];

export function Atlas(props: MapProps) {
  const [params] = useSearchParams();
  const locationId = params.get("location") || "";
  return <MapWorkspace key={locationId} {...props} locationId={locationId}/>;
}

function MapWorkspace({ campaign, update, isDM, locationId }: MapProps & { locationId: string }) {
  const [selected, setSelected] = useState(locationId);
  const [query, setQuery] = useState("");
  const [indexTab, setIndexTab] = useState("Locations");
  const [editing, setEditing] = useState(false);
  const [placeDraft, setPlaceDraft] = useState<PlaceDraft | null>(null);
  const [editMap, setEditMap] = useState(false);
  const [layerEditor, setLayerEditor] = useState<MapLayer | "new" | null>(null);
  const [routeEditor, setRouteEditor] = useState<MapRoute | "new" | null>(null);
  const [fogEditor, setFogEditor] = useState<MapFog | "new" | null>(null);
  const [positioning, setPositioning] = useState<"add" | "move" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState(origin);
  const [labels, setLabels] = useState(true);
  const [grid, setGrid] = useState(true);
  const [fog, setFog] = useState(true);
  const [paths, setPaths] = useState(true);
  const [imageSize, setImageSize] = useState<{ url: string; ratio: number } | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; start: Point } | null>(null);

  const map = campaign.map;
  const layers = campaign.mapLayers.filter(row => !row.mapId);
  const allPlaces = campaign.places.filter(row => !row.mapId);
  const showFog = !isDM || fog;
  const visible = allPlaces.filter(row => !showFog || !concealedOnMap(campaign, row));
  const places = visible.filter(row => matchesSearch(query, row.name, row.kind, row.notes));
  const place = visible.find(row => row.id === selected);
  const layer = layers.find(row => row.id === place?.layerId);
  const routes = campaign.mapRoutes.filter(row => !row.mapId);
  const regions = campaign.mapFog.filter(row => !row.mapId);
  const activeRoutes = routes.flatMap(route => {
    const start = visible.find(row => row.id === route.fromId);
    const end = visible.find(row => row.id === route.toId);
    return start && end ? [{ route, start, end }] : [];
  });
  const image = campaign.images.find(row => row.id === map.imageId);
  const mapUrl = image?.source || (webAssetUrl(map.imageUrl) ? map.imageUrl : "");
  const imageRatio = imageSize?.url === mapUrl ? imageSize.ratio : null;
  const lore = campaign.lore.find(row => row.id === place?.loreId);
  const editedPlace = placeDraft?.record;

  const safeOffset = (point: Point, scale: number): Point => {
    const maxX = Math.max(0, ((sheet.current?.clientWidth ?? 0) * scale - (viewport.current?.clientWidth ?? 0)) / 2);
    const maxY = Math.max(0, ((sheet.current?.clientHeight ?? 0) * scale - (viewport.current?.clientHeight ?? 0)) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, point.x)), y: Math.max(-maxY, Math.min(maxY, point.y)) };
  };
  const resetView = () => { setOffset(origin); setZoom(1); };
  const changeZoom = (delta: number) => {
    const next = Math.max(1, Math.min(3, zoom + delta));
    setZoom(next);
    setOffset(safeOffset(offset, next));
  };
  const pan = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { x, y, start } = drag.current;
    setOffset(safeOffset({ x: start.x + event.clientX - x, y: start.y + event.clientY - y }, zoom));
  };
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    if (positioning && sheet.current?.contains(event.target as Node)) {
      const bounds = sheet.current.getBoundingClientRect();
      const point = {
        x: mapPercent((event.clientX - bounds.left) / bounds.width * 100, 5, 95),
        y: mapPercent((event.clientY - bounds.top) / bounds.height * 100, 8, 92),
      };
      if (positioning === "add") setPlaceDraft({ point });
      if (positioning === "move" && place && layer?.visibility !== "Locked") {
        update(state => ({ ...state, places: state.places.map(row => row.id === place.id ? { ...row, ...point } : row) }));
      }
      setPositioning(null);
      return;
    }
    if (zoom === 1 || positioning) return;
    drag.current = { x: event.clientX, y: event.clientY, start: offset };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const openLocation = (row: Place) => {
    setSelected(row.id);
    setIndexTab("Locations");
    setPositioning(null);
  };

  return <>
    <section className="wp-map-console" aria-label="Campaign map workspace">
      <header className="wp-map-console-toolbar">
        <div className="wp-map-title">
          <span className="wp-compass-rose wp-map-compass" aria-hidden="true"><span>N</span></span>
          <h2>{map.title || "Campaign map"}</h2>
        </div>
        <div className="wp-map-options" role="group" aria-label="Map overlays">
          <Action secondary aria-pressed={labels} onClick={() => setLabels(!labels)}>Labels</Action>
          <Action secondary aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid3X3 size={14}/> Grid</Action>
          <Action secondary aria-pressed={paths} onClick={() => setPaths(!paths)}><RouteIcon size={14}/> Routes</Action>
          {isDM && <Action secondary aria-pressed={fog} onClick={() => { setFog(!fog); setPositioning(null); }}>Fog</Action>}
        </div>
        {isDM && <Action secondary aria-pressed={editing} onClick={() => { setEditing(!editing); setPositioning(null); }}><Pencil size={15}/> Edit mode</Action>}
      </header>
      {editing && <div className="wp-map-edit-toolbar">
        <Action secondary onClick={() => setEditMap(true)}>Map settings</Action>
        <Action secondary aria-pressed={positioning === "add"} onClick={() => setPositioning(positioning === "add" ? null : "add")}><MapPin size={15}/> Place location</Action>
        <Action secondary onClick={() => { setPositioning(null); setPlaceDraft({}); }}>Add by coordinates</Action>
        {positioning && <p role="status" className="wp-help">{positioning === "add" ? "Choose a point on the map to place a location." : "Choose a new position for the selected location."}</p>}
      </div>}
      <div className="wp-map-console-body">
        <div className="wp-map-canvas-column">
          <div className="wp-map-viewport" data-panning={zoom > 1} data-moving={!!positioning} ref={viewport}
            onPointerDown={pointerDown} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null; }}>
            <div ref={sheet} className="wp-map-sheet"
              style={{
                width: imageRatio ? `min(100cqw, calc(100cqh * ${imageRatio}))` : "100%",
                height: imageRatio ? `min(100cqh, calc(100cqw / ${imageRatio}))` : "100%",
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              }}>
              {mapUrl && <img className="wp-map-picture" src={mapUrl} alt="" draggable={false} onLoad={event => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                if (naturalHeight > 0) setImageSize({ url: mapUrl, ratio: naturalWidth / naturalHeight });
              }}/>}
              {grid && <div className="wp-map-gridlines" aria-hidden="true"/>}
              {paths && <svg className="wp-map-route-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {activeRoutes.map(({ route, start, end }) => <line key={route.id} x1={start.x} y1={start.y} x2={end.x} y2={end.y} vectorEffect="non-scaling-stroke"/>)}
              </svg>}
              {regions.map(row => <div key={row.id} className="wp-map-fog-patch" data-covered={showFog} aria-hidden="true"
                style={{ left: `${row.left}%`, top: `${row.top}%`, width: `${row.right - row.left}%`, height: `${row.bottom - row.top}%` }}/>)}
              {visible.map(row => <button type="button" key={row.id} className="wp-atlas-pin" aria-pressed={row.id === place?.id}
                aria-label={`Open location: ${row.name}`} style={{ left: `${row.x}%`, top: `${row.y}%` }} onClick={() => openLocation(row)}>
                <PlaceInkMark kind={row.kind}/>{labels && <span className="wp-atlas-pin-label">{row.name}</span>}
              </button>)}
            </div>
            {!mapUrl && !visible.length && !positioning && <p className="wp-map-empty-label">No map image added</p>}
            <div className="wp-map-zoom" role="group" aria-label="Map zoom">
              <Action secondary aria-label="Zoom in" disabled={zoom === 3} onClick={() => changeZoom(.25)}><Plus size={16}/></Action>
              <Action secondary aria-label="Zoom out" disabled={zoom === 1} onClick={() => changeZoom(-.25)}><Minus size={16}/></Action>
              <Action secondary aria-label="Reset view" title="Reset view" onClick={resetView}><Crosshair size={16}/></Action>
              <span>{Math.round(zoom * 100)}%</span>
            </div>
          </div>
          {(image?.credit || zoom > 1) && <div className="wp-map-caption-bar">
            {image?.credit && <span>{image.credit}</span>}
            {zoom > 1 && <div className="wp-compact-actions" role="group" aria-label="Pan the map">
              {steps.map(step => <Action secondary key={step.label} aria-label={`Pan ${step.label}`}
                onClick={() => setOffset(current => safeOffset({ x: current.x + step.x, y: current.y + step.y }, zoom))}>{step.label}</Action>)}
            </div>}
          </div>}
        </div>
        <aside className="wp-map-inspector" aria-label="Map index">
          <SubTabs label="Map index tabs" options={["Locations", "Layers", "Routes"]} value={indexTab} onChange={setIndexTab}/>
          {indexTab === "Locations" && <>
            <FilterInput label="Find a location" value={query} onChange={setQuery}/>
            <div className="wp-index-list">{places.map(row => <IndexButton key={row.id} selected={place?.id === row.id} onClick={() => openLocation(row)} note={row.kind}>{row.name}</IndexButton>)}</div>
            {!places.length && <p className="wp-help">{query ? "No matching locations." : "No locations yet."}</p>}
            {place && <section className="wp-map-location" aria-label="Selected location">
              <h3>{place.name}</h3>
              <p className="wp-help">{[place.kind, layer?.name, layer?.visibility === "Locked" && "Layer locked"].filter(Boolean).join(" · ")}</p>
              <p className="wp-preserve-text">{place.notes || "No notes yet."}</p>
              {lore && <SetupLink to={`/interface/inet-page/${encodeURIComponent(lore.id)}`}>{lore.title}</SetupLink>}
              {editing && layer?.visibility !== "Locked" && <div className="wp-compact-actions">
                <Action secondary onClick={() => { setPositioning(null); setPlaceDraft({ record: place }); }}>Edit location</Action>
                <Action secondary aria-pressed={positioning === "move"} onClick={() => setPositioning(positioning === "move" ? null : "move")}>Move pin</Action>
              </div>}
            </section>}
          </>}
          {indexTab === "Layers" && <>
            {layers.filter(row => isDM || row.visibility !== "Hidden").map(row => <div className="wp-map-layer" key={row.id}>
              <p>{row.name} <small>{row.visibility}</small></p>
              {editing && <button type="button" className="wp-text-button" onClick={() => setLayerEditor(row)}>Edit <span className="wp-sr-only">{row.name}</span></button>}
            </div>)}
            {!layers.length && <p className="wp-help">Locations use the base layer.</p>}
            {editing && <>
              <Action secondary onClick={() => setLayerEditor("new")}><Layers size={15}/> Add layer</Action>
              <section className="wp-map-location"><h3>Fog regions</h3>
                <div className="wp-index-list">{regions.map(row => <IndexButton selected={false} key={row.id} onClick={() => setFogEditor(row)}>{row.name}</IndexButton>)}</div>
                <Action secondary onClick={() => setFogEditor("new")}>Add fog region</Action>
              </section>
            </>}
          </>}
          {indexTab === "Routes" && <>
            {editing && <Action secondary disabled={allPlaces.length < 2} onClick={() => setRouteEditor("new")}>Add route</Action>}
            <div className="wp-index-list">{(editing ? routes : activeRoutes.map(row => row.route)).map(row => {
              const note = allPlaces.filter(place => place.id === row.fromId || place.id === row.toId).map(place => place.name).join(" · ");
              return editing ? <IndexButton selected={false} key={row.id} onClick={() => setRouteEditor(row)} note={note}>{row.name}</IndexButton> :
                <div className="wp-map-layer" key={row.id}><p>{row.name} <small>{note}</small></p></div>;
            })}</div>
            {!(editing ? routes.length : activeRoutes.length) && <p className="wp-help">No routes to show.</p>}
          </>}
          {map.notes && <details className="wp-map-notes"><summary>Map notes <ChevronDown size={14}/></summary><p className="wp-preserve-text">{map.notes}</p></details>}
        </aside>
      </div>
    </section>
    {placeDraft && <EditorDialog title={editedPlace ? "Edit location" : "Add a location"} record={editedPlace ?? placeDraft.point ?? {}} fields={[
      ...placeFields,
      { key: "layerId", label: "Layer", type: "select", options: [{ value: "", label: "Base layer" }, ...choicesFrom(layers.filter(row => row.visibility !== "Locked"))] },
      { key: "loreId", label: "Wiki article", type: "select", options: [{ value: "", label: "No article" }, ...campaign.lore.map(row => ({ value: row.id, label: row.title }))] },
    ]} close={() => setPlaceDraft(null)} save={value => {
      const record = { ...value, id: editedPlace?.id ?? id(), mapId: "" } as Place;
      update(state => ({ ...state, places: putRecord(state.places, record) }));
      openLocation(record);
      setQuery("");
    }} remove={!editedPlace ? undefined : () => update(state => ({
      ...state, places: state.places.filter(row => row.id !== editedPlace.id), mapRoutes: state.mapRoutes.filter(row => row.fromId !== editedPlace.id && row.toId !== editedPlace.id),
    }))}/>}
    {editMap && <EditorDialog title="Map settings" record={map} fields={[
      { key: "title", label: "Map title" },
      { key: "imageId", label: "Image from storage", type: "select", options: [{ value: "", label: "No stored image" }, ...choicesFrom(campaign.images)] },
      { key: "imageUrl", label: "Map image URL", maxLength: 2000 },
      { key: "notes", label: "Map notes", type: "textarea" },
    ]} close={() => setEditMap(false)} save={value => {
      const { title, imageId, imageUrl, notes } = value;
      if (imageUrl && !webAssetUrl(imageUrl)) throw new Error("Use an HTTP or HTTPS image URL.");
      update(state => ({ ...state, map: { title, imageId, imageUrl, notes } }));
      resetView();
    }}/>}
    {layerEditor && <EditorDialog title={layerEditor === "new" ? "New map layer" : "Edit map layer"} record={layerEditor === "new" ? {} : layerEditor} fields={[
      { key: "name", label: "Layer name", required: true },
      { key: "visibility", label: "Layer visibility", type: "select", options: optionList("Visible", "Locked", "Hidden") },
    ]} close={() => setLayerEditor(null)} save={value => update(state => ({
      ...state, mapLayers: putRecord(state.mapLayers, { ...value, id: layerEditor === "new" ? id() : layerEditor.id, mapId: "" } as MapLayer),
    }))} remove={layerEditor === "new" ? undefined : () => update(state => {
      if (state.places.some(row => row.layerId === layerEditor.id)) throw new Error("Move this layer's locations to another layer first.");
      return { ...state, mapLayers: state.mapLayers.filter(row => row.id !== layerEditor.id) };
    })}/>}
    {routeEditor && <EditorDialog title={routeEditor === "new" ? "New route" : "Edit route"} record={routeEditor === "new" ? {} : routeEditor} fields={[
      { key: "name", label: "Route name", required: true },
      { key: "fromId", label: "From", type: "select", options: choicesFrom(allPlaces), required: true },
      { key: "toId", label: "To", type: "select", options: choicesFrom(allPlaces), required: true },
    ]} close={() => setRouteEditor(null)} save={value => update(state => {
      if (value.fromId === value.toId || ![value.fromId, value.toId].every(key => state.places.some(row => row.id === key && !row.mapId))) {
        throw new Error("Choose two different locations.");
      }
      return { ...state, mapRoutes: putRecord(state.mapRoutes, { ...value, id: routeEditor === "new" ? id() : routeEditor.id, mapId: "" } as MapRoute) };
    })} remove={routeEditor === "new" ? undefined : () => update(state => ({ ...state, mapRoutes: state.mapRoutes.filter(row => row.id !== routeEditor.id) }))}/>}
    {fogEditor && <EditorDialog title={fogEditor === "new" ? "Add fog region" : "Edit fog region"} record={fogEditor === "new" ? {} : fogEditor} fields={[
      { key: "name", label: "Region name", required: true },
      ...[
        { key: "left", label: "Left edge (%)", default: 25 }, { key: "top", label: "Top edge (%)", default: 25 },
        { key: "right", label: "Right edge (%)", default: 75 }, { key: "bottom", label: "Bottom edge (%)", default: 75 },
      ].map(field => ({ ...field, type: "number" as const, min: 0, max: 100, step: "0.01", required: true })),
    ]} close={() => setFogEditor(null)} save={value => update(state => {
      if (value.right <= value.left || value.bottom <= value.top) throw new Error("Choose edges that enclose a region.");
      return { ...state, mapFog: putRecord(state.mapFog, { ...value, id: fogEditor === "new" ? id() : fogEditor.id, mapId: "" } as MapFog) };
    })} remove={fogEditor === "new" ? undefined : () => update(state => ({ ...state, mapFog: state.mapFog.filter(row => row.id !== fogEditor.id) }))}/>}
  </>;
}
