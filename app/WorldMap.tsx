"use client";
import {useEffect, useRef, useState} from 'react';
import {Crosshair, Globe2, Minus, Plus} from 'lucide-react';
type Point = {lat:number;lon:number};
type MapControls = {select:(p:Point)=>void;zoom:(d:number)=>void;fit:()=>void;focus:()=>void;remove:()=>void};
export default function WorldMap({point, label, choose}:{point:Point;label:string;choose:(a:number,b:number)=>void}) {
 const host=useRef<HTMLDivElement>(null), hover=useRef<HTMLSpanElement>(null);
 const controls=useRef<MapControls|null>(null);
 const [state,setState]=useState('Loading map…');
 const latest=useRef({point,choose});
 useEffect(()=>{latest.current={point,choose}},[point,choose]);
 useEffect(()=>{
   let stopped=false;

   import('../lib/atlas/map.mjs').then(async mod=>{
     if(stopped)return;
     const api:MapControls=await mod.mount(host.current,latest.current.point,(a:number,b:number)=>latest.current.choose(a,b),hover.current);
     if(stopped){api.remove();return}
     controls.current=api;api.select(latest.current.point);setState('');
   }).catch((e)=>{console.error(e);if(!stopped)setState('Map unavailable. Refresh to try again.')});
   return ()=>{stopped=true;controls.current?.remove();controls.current=null;};
 },[]);
 useEffect(()=>{controls.current?.select(point)},[point]);
 return <section className="panel atlas" aria-label="World map">
   <div className="atlas-top"><span className="where"><i/>{label}</span>
    <div className="map-actions">
     <button title="Center on pin" aria-label="Center on pin" onClick={()=>controls.current?.focus()}><Crosshair size={18}/></button>
     <button title="Show whole world" aria-label="Show whole world" onClick={()=>controls.current?.fit()}><Globe2 size={18}/></button>
     <button title="Zoom out" aria-label="Zoom out" onClick={()=>controls.current?.zoom(-1)}><Minus size={18}/></button>
     <button title="Zoom in" aria-label="Zoom in" onClick={()=>controls.current?.zoom(1)}><Plus size={18}/></button>
    </div>
   </div>
   <div className="map-area"><div className="map-host" ref={host} aria-label={'Interactive world map, selected point '+label}/>{state&&<span className="map-loading">{state}</span>}</div>
   <div className="atlas-bottom"><span className="hover" ref={hover}/><span><a href="https://leafletjs.com/" target="_blank" rel="noreferrer">Leaflet</a> · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a></span></div>
 </section>;
}
