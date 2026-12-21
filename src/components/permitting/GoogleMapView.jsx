import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/auth/EmailGate';
import {loadGoogleMaps} from './googleMapsLoader';
import {subscribeGoogleMapsAuthFailure} from './googleMapsAuthFailure';

const EMPTY_ARRAY = [];
const DEFAULT_CENTER={lat:39.1031,lng:-84.5120};
// Recursively walk GeoJSON/ArcGIS coordinate arrays into a LatLngBounds.
function boundaryBounds(features){
 try{
  const b=new window.google.maps.LatLngBounds();let any=false;
  const walk=(coords)=>{if(!Array.isArray(coords))return;if(typeof coords[0]==='number'&&typeof coords[1]==='number'){b.extend({lat:coords[1],lng:coords[0]});any=true;return;}for(const c of coords)walk(c);};
  for(const f of features||[])walk(f?.geometry?.coordinates||f?.coordinates);
  return any?b:null;
 }catch{return null;}
}
export default function GoogleMapView({position,defaultCenter=DEFAULT_CENTER,markerTitle='',boundaries = EMPTY_ARRAY,onDragEnd}){
 const {sessionToken}=useAuth(),container=useRef(null),map=useRef(null),marker=useRef(null),line=useRef(null),layers=useRef({}),measure=useRef(false),latest=useRef({position,markerTitle}),boundaryFit=useRef(null),[layerState,setLayerState]=useState({}),[ready,setReady]=useState(false),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[measuring,setMeasuring]=useState(false),[distance,setDistance]=useState(''),[boundaryVisible,setBoundaryVisible]=useState(true),[preview,setPreview]=useState(false);
 useEffect(()=>setPreview(false),[position?.lat,position?.lng,markerTitle]);
 latest.current={position,markerTitle};
 function locate(){const point=latest.current.position;if(point&&map.current){map.current.panTo(point);map.current.setZoom(17);}}
 function zoomToOutline(){const t=(boundaries||[]).filter(f=>f?.properties?.role==='target');const b=boundaryBounds(t.length?t:boundaries);if(b&&!b.isEmpty()&&map.current)map.current.fitBounds(b,60);}
 useEffect(()=>{let cancelled=false,failed=false,listener,observer;setError('');setReady(false);setLayerState({});
  // Measurements belong to this map instance; retries and session changes replace it.
  measure.current=false;setMeasuring(false);setDistance('');
  const fail=message=>{if(cancelled)return;failed=true;setReady(false);measure.current=false;setMeasuring(false);setDistance('');setError(message);};
  const unsubscribeAuthFailure=subscribeGoogleMapsAuthFailure(()=>fail('Google rejected the map configuration. An administrator needs to check the map key and enabled APIs.'));
  loadGoogleMaps(sessionToken).then(maps=>{if(cancelled||failed||!container.current)return;const current=latest.current;map.current=new maps.Map(container.current,{center:current.position || defaultCenter,zoom:current.position?17:10,disableDefaultUI:false,cameraControl:true,zoomControl:true,mapTypeControl:true,mapTypeControlOptions:{mapTypeIds:['roadmap','satellite','hybrid','terrain'],position:maps.ControlPosition.BOTTOM_LEFT},streetViewControl:true,fullscreenControl:true,rotateControl:true,scaleControl:true,keyboardShortcuts:true,gestureHandling:'greedy',clickableIcons:true});
   if(cancelled||failed)return;
   layers.current={traffic:new maps.TrafficLayer(),transit:new maps.TransitLayer(),bicycle:new maps.BicyclingLayer()};line.current=new maps.Polyline({map:map.current,strokeColor:'#7c3aed',strokeWeight:3});listener=map.current.addListener('click',e=>{if(!measure.current)return;const path=line.current.getPath();path.push(e.latLng);const meters=maps.geometry.spherical.computeLength(path);setDistance(`${(meters*3.28084).toFixed(1)} ft`);});
   if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(()=>maps.event.trigger(map.current,'resize'));observer.observe(container.current);}setReady(true);
  }).catch(()=>{if(!failed){if(attempt<1){setTimeout(()=>{if(!cancelled)setAttempt(a=>a+1);},2500);return;}fail('The map could not load. Try again, or open the address in Google Maps.');}});
  return()=>{cancelled=true;unsubscribeAuthFailure();observer?.disconnect();listener?.remove();marker.current?.setMap(null);line.current?.setMap(null);Object.values(layers.current).forEach(layer=>layer.setMap(null));if(map.current)window.google?.maps?.event?.clearInstanceListeners(map.current);map.current=null;marker.current=null;};
 },[sessionToken,attempt,defaultCenter]);
 useEffect(()=>{if(!ready||!map.current)return;const maps=window.google.maps;if(position){map.current.panTo(position);map.current.setZoom(17);if(marker.current){marker.current.setMap(map.current);marker.current.setPosition(position);marker.current.setTitle(markerTitle);}else{marker.current=new maps.Marker({position,map:map.current,title:markerTitle,draggable:!!onDragEnd});if(onDragEnd)marker.current.addListener('dragend',(e)=>onDragEnd({lat:e.latLng.lat(),lng:e.latLng.lng()}));}}else{marker.current?.setMap(null);marker.current=null;}},[ready,position?.lat,position?.lng,markerTitle]);
 useEffect(()=>{if(!ready||!map.current)return;const data=map.current.data;data.forEach(feature=>data.remove(feature));for(const feature of boundaries || []){try{data.addGeoJson(feature);}catch(e){console.warn('Could not draw a boundary outline:',e);}}data.setStyle(f=>f.getProperty('role')==='context'?{visible:boundaryVisible,strokeColor:'#94a3b8',strokeWeight:1.75,fillOpacity:0,clickable:false}:{visible:boundaryVisible,strokeColor:'#7c3aed',strokeWeight:2.5,fillOpacity:0.08,clickable:false});
  // New boundaries → zoom out to the picked outline once (user can re-zoom);
  // context rings (e.g. the county line) draw without driving the fit.
  if(boundaries!==boundaryFit.current){boundaryFit.current=boundaries;const t=(boundaries||[]).filter(f=>f?.properties?.role==='target');const b=boundaryBounds(t.length?t:boundaries);if(b&&!b.isEmpty())map.current.fitBounds(b,60);}
 },[ready,boundaries,boundaryVisible]);
 const destination=position?`${position.lat},${position.lng}`:markerTitle,external=destination?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(destination):'https://www.google.com/maps';
 const hasBoundaries=Array.isArray(boundaries)&&boundaries.length>0;
 const canPreview=Boolean(destination&&(error||!position));
 // When the interactive map fails (key rejection, quota, blocked domain), show
 // the keyless embed automatically instead of leaving users on an error box.
 const autoPreview=Boolean(error&&destination);
 const embedFallback=Boolean(error&&!destination);
 const mapActive=!(preview&&canPreview)&&!autoPreview;
 const previewUrl='https://maps.google.com/maps?q='+encodeURIComponent(destination||`${defaultCenter.lat},${defaultCenter.lng}`)+'&z=11&output=embed';
 return <section aria-label="Job address map" className="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-white">
  
  
  
  {(preview&&canPreview||autoPreview||embedFallback)&&<iframe title={autoPreview?"Address map":"Unconfirmed address map preview"} src={previewUrl} className="h-full w-full border-0" loading="lazy" referrerPolicy="no-referrer" allowFullScreen/>}
     {canPreview&&!autoPreview&&!embedFallback&&<div className="absolute bottom-3 left-3 z-10 max-w-xs rounded-lg border border-amber-200 bg-white/95 p-2.5 text-xs text-amber-800 shadow-sm backdrop-blur"><p><strong>Unconfirmed preview.</strong> Not proof of property, boundary, or office.</p><button type="button" className="mt-1.5 rounded-md border border-amber-300 px-2.5 py-1 font-medium hover:bg-amber-50" onClick={()=>setPreview(value=>!value)}>{preview?'Hide preview':'Show preview'}</button></div>}{error&&autoPreview&&<div className="absolute bottom-2 right-2 flex max-w-[85%] items-center gap-2 rounded bg-white/95 p-2 text-xs shadow"><p role="alert">{error}</p><button type="button" className="min-h-11 shrink-0 rounded border px-3 text-sm" onClick={()=>setAttempt(n=>n+1)}>Retry interactive map</button></div>}
 <div hidden={(preview&&canPreview)||autoPreview||embedFallback} className="relative h-full w-full min-h-[360px]"><div ref={container} className="absolute inset-0" aria-label="Interactive map"/>{(!position)&&<p role="status" className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-amber-200 bg-white/95 px-4 py-1.5 text-xs font-medium text-amber-800 shadow-sm backdrop-blur">General area — search an address to pin the property</p>}{position&&<p role="status" className="absolute left-1/2 bottom-3 z-10 -translate-x-1/2 rounded-full border border-green-200 bg-white/95 px-4 py-1.5 text-xs font-medium text-green-800 shadow-sm backdrop-blur">Your job is here</p>}{<div className="absolute left-3 top-3 z-10 flex gap-1.5">{position&&<button type="button" disabled={!ready} className="rounded-lg bg-white/95 px-3 py-1.5 min-h-11 items-center inline-flex text-xs font-medium text-gray-700 shadow-sm backdrop-blur hover:bg-white" onClick={locate}>Back to address</button>}{hasBoundaries&&<button type="button" disabled={!ready} className="rounded-lg bg-violet-600/95 px-3 py-1.5 min-h-11 items-center inline-flex text-xs font-medium text-white shadow-sm backdrop-blur hover:bg-violet-700" onClick={zoomToOutline}>Show outline</button>}<a className="rounded-lg bg-white/95 px-3 py-1.5 min-h-11 items-center inline-flex text-xs font-medium text-gray-700 shadow-sm backdrop-blur hover:bg-white" href={external} target="_blank" rel="noopener noreferrer">Google Maps ↗</a>{position&&<a className="rounded-lg bg-white/95 px-3 py-1.5 min-h-11 items-center inline-flex text-xs font-medium text-gray-700 shadow-sm backdrop-blur hover:bg-white" href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination)} target="_blank" rel="noopener noreferrer">Directions ↗</a>}</div>}{!ready&&!error&&<div role="status" className="absolute inset-0 grid place-items-center bg-gray-100">Loading map…</div>}{error&&!autoPreview&&!embedFallback&&<div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 bg-white text-sm text-center"><p>{error}</p><button type="button" className="min-h-11 border rounded px-3" onClick={()=>setAttempt(n=>n+1)}>Try map again</button></div>}{<details className="absolute bottom-3 right-3 z-10 rounded-lg bg-white/95 shadow-sm backdrop-blur"><summary className="cursor-pointer rounded-lg px-3 py-2 text-xs font-medium text-gray-700 list-none hover:bg-gray-50">Tools</summary><div className="flex flex-col gap-2 p-3 pt-1 text-xs">{['traffic','transit','bicycle'].map(kind=><label key={kind} className="flex items-center gap-2"><input type="checkbox" disabled={!ready} checked={Boolean(layerState[kind])} onChange={e=>{setLayerState(previous=>({...previous,[kind]:e.target.checked}));layers.current[kind]?.setMap(e.target.checked?map.current:null);}}/>{kind==='bicycle'?'Bike routes':kind==='transit'?'Public transit':'Traffic'}</label>)}<label className="flex items-center gap-2"><input type="checkbox" disabled={!ready||!hasBoundaries} checked={hasBoundaries&&boundaryVisible} onChange={e=>setBoundaryVisible(e.target.checked)}/>{hasBoundaries?'Jurisdiction outline':'Jurisdiction outline (not available)'}</label><button type="button" disabled={!ready} aria-pressed={measuring} className="rounded border px-2.5 py-1 text-left" onClick={()=>{measure.current=!measuring;setMeasuring(!measuring);line.current.getPath().clear();setDistance('');}}>Measure distance</button></div>{measuring&&<p className="text-xs">Click map points to measure. {distance} Map measurements are approximate.</p>}</details>}</div>
  
</section>;
}