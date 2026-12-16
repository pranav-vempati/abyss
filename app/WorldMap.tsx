"use client";
import {useEffect, useRef, useState} from "react";
import {Crosshair, Globe2, Grid3X3, Minus, Plus, Type, Waves} from "lucide-react";
import {gradient, positionForDepth, stops} from "../lib/atlas/depth.mjs";

type Point = {lat: number; lon: number};
type Layers = {depth: boolean; names: boolean; grid: boolean};
type MapControls = {
  select: (p: Point) => void;
  zoom: (d: number) => void;
  fit: () => void;
  focus: () => void;
  layers: (layers: Layers) => void;
  remove: () => void;
};

function DepthLegend({elevation}: {elevation?: number}) {
  const depth = elevation !== undefined && elevation < 0 ? -elevation : null;
  return <div className="depth-legend" role="group" aria-label="Depth in meters">
    <div className="legend-caption">
      <strong>Depth (m)</strong>
      <a href="https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/" target="_blank" rel="noreferrer">NOAA ETOPO5 · 5′ grid</a>
    </div>
    <div className="ramp" style={{backgroundImage: gradient}}>
      {stops.map(s => <span key={s.depth} className="tick" style={{left:s.position+"%"}}>{s.depth.toLocaleString("en-US")}</span>)}
      {depth !== null && <span className="depth-indicator" style={{left: positionForDepth(depth)+"%"}}
        title={"Selected depth · "+depth.toLocaleString("en-US")+" m"}/>}
    </div>
  </div>;
}

type Props = { point: Point; label: string; elevation?: number; choose: (a: number,b: number) => void };
export default function WorldMap({point, label, elevation, choose}: Props) {
  const host=useRef<HTMLDivElement>(null), hover=useRef<HTMLSpanElement>(null);
  const controls=useRef<MapControls|null>(null);
  const [state,setState]=useState("Loading map…");
  const [failed,setFailed]=useState(false);
  const [layers,setLayers]=useState<Layers>({depth:true,names:true,grid:false});
  const latest=useRef({point,choose,layers});
  useEffect(()=>{latest.current={point,choose,layers}},[point,choose,layers]);
  useEffect(()=>{
    let stopped=false;
    import("../lib/atlas/map.mjs").then(mod=>{
      if(stopped)return;
      const api:MapControls=mod.mount(host.current,latest.current.point,
        (a:number,b:number)=>latest.current.choose(a,b),hover.current,()=>{
          if(stopped)return;
          setFailed(true);
          setLayers(prev=>({...prev,depth:false}));
        });
      controls.current=api;
      api.layers(latest.current.layers);
      api.select(latest.current.point);
      setState("");
    }).catch((e)=>{console.error(e);if(!stopped)setState("Map unavailable. Refresh to try again.")});
    return ()=>{stopped=true;controls.current?.remove();controls.current=null;};
  },[]);
  useEffect(()=>{controls.current?.select(point)},[point]);
  useEffect(()=>{controls.current?.layers(layers)},[layers]);

  function toggle(key: keyof Layers) {
    if(key==="depth")setFailed(false);
    setLayers(prev=>({...prev,[key]:!prev[key]}));
  }
  return <section className="panel atlas" aria-label="World map">
    <div className="atlas-top">
      <div className="layer-actions" role="group" aria-label="Map layers">
        <button aria-pressed={layers.depth} onClick={()=>toggle("depth")}><Waves size={17}/>Bathymetry</button>
        <button aria-pressed={layers.names} onClick={()=>toggle("names")}><Type size={15}/>Labels</button>
        <button aria-pressed={layers.grid} onClick={()=>toggle("grid")}><Grid3X3 size={15}/>Grid</button>
      </div>
      <div className="map-actions">
        <button title="Center on pin" aria-label="Center on pin" onClick={()=>controls.current?.focus()}><Crosshair size={18}/></button>
        <button title="Show whole world" aria-label="Show whole world" onClick={()=>controls.current?.fit()}><Globe2 size={18}/></button>
        <button title="Zoom out" aria-label="Zoom out" onClick={()=>controls.current?.zoom(-1)}><Minus size={18}/></button>
        <button title="Zoom in" aria-label="Zoom in" onClick={()=>controls.current?.zoom(1)}><Plus size={18}/></button>
      </div>
    </div>
    <div className="map-area">
      <div className="map-host" ref={host} aria-label={"Interactive world map, selected point "+label}/>
      {state&&<span className="map-loading">{state}</span>}
    </div>
    {failed&&<div className="tile-warning" role="status">Depth colors unavailable. <button onClick={()=>toggle("depth")}>Retry layer</button></div>}
    {layers.depth && !state && <DepthLegend elevation={elevation}/>}
    <div className="atlas-bottom"><span className="hover" ref={hover}/><span><a href="https://leafletjs.com/" target="_blank" rel="noreferrer">Leaflet</a> · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a></span></div>
  </section>;
}
