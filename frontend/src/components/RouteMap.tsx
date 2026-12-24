import {useEffect,useRef,useState} from 'react'
import maplibregl, {type GeoJSONSource, type StyleSpecification} from 'maplibre-gl'
import type {FeatureCollection,LineString,Point} from 'geojson'
import type {Analysis,Checkpoint} from '../types'
import {riskColor} from '../format'
import 'maplibre-gl/dist/maplibre-gl.css'

const riskMatch = ['match',['get','risk'],...Object.entries(riskColor).flat(),riskColor.unknown] as unknown as maplibregl.ExpressionSpecification
const empty:FeatureCollection={type:'FeatureCollection',features:[]}
const style:StyleSpecification={
  version:8,
  sources:{basemap:{type:'raster',tiles:['https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · © <a href="https://carto.com/attributions">CARTO</a>'}},
  layers:[{id:'background',type:'background',paint:{'background-color':'#e6ede9'}},{id:'basemap',type:'raster',source:'basemap',paint:{'raster-opacity':.85}}],
}
function source(map:maplibregl.Map,id:string) { return map.getSource(id) as GeoJSONSource }
function fitAnalysis(map:maplibregl.Map,analysis:Analysis,duration:number) {
  const bounds=new maplibregl.LngLatBounds()
  analysis.routes.forEach(r=>r.geometry.coordinates.forEach(c=>bounds.extend(c)))
  if(!bounds.isEmpty())map.fitBounds(bounds,{padding:map.getContainer().clientWidth<480?45:65,maxZoom:13,duration})
}
export function RouteMap({analysis,selected,hour,heatmap,checkpoint,onCheckpoint,onRoute}:{
  analysis:Analysis|null;selected:string|null;hour:number;heatmap:boolean;checkpoint:Checkpoint|null
  onCheckpoint:(routeId:string,cp:Checkpoint)=>void;onRoute:(routeId:string)=>void
}) {
  const container=useRef<HTMLDivElement>(null)
  const map=useRef<maplibregl.Map|null>(null)
  const callbacks=useRef({analysis,checkpoint,onCheckpoint,onRoute})
  callbacks.current={analysis,checkpoint,onCheckpoint,onRoute}
  const [ready,setReady]=useState(false)
  const [mapError,setMapError]=useState('')
  const [tileError,setTileError]=useState(false)
  const markers=useRef<maplibregl.Marker[]>([])
  useEffect(()=>{
    if(!container.current) return
    let m:maplibregl.Map
    try {
      m=new maplibregl.Map({container:container.current,style,center:[-85.45,41.85],zoom:6.4,attributionControl:{compact:true}})
    } catch {
      setMapError('Map rendering is unavailable in this browser. Route details remain available.')
      return
    }
    map.current=m
    m.on('error',e=>{if('sourceId' in e&&e.sourceId==='basemap')setTileError(true)})
    m.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right')
    m.on('load',()=>{
      for(const id of ['weather','routes','checkpoints','endpoints']) m.addSource(id,{type:'geojson',data:empty})
      m.addLayer({id:'weather-glow',type:'heatmap',source:'weather',paint:{
        'heatmap-weight':['interpolate',['linear'],['get','severity'],0,0,1,.25,2,.5,3,.78,4,1],
        'heatmap-intensity':.7,'heatmap-radius':['interpolate',['linear'],['zoom'],3,12,6,34,10,90,15,120],
        'heatmap-opacity':.68,
        'heatmap-color':['interpolate',['linear'],['heatmap-density'],0,'rgba(0,0,0,0)',.12,'rgba(238,205,85,.2)',.35,'rgba(235,171,51,.65)',.55,'rgba(235,113,47,.8)',.75,'rgba(208,69,72,.9)',1,'rgba(119,81,165,.95)'],
      }})
      m.addLayer({id:'route-outline',type:'line',source:'routes',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':8,'line-opacity':.82}})
      m.addLayer({id:'route-lines',type:'line',source:'routes',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':riskMatch,'line-width':5,'line-opacity':.82}})
      m.addLayer({id:'checkpoint-circles',type:'circle',source:'checkpoints',paint:{'circle-radius':5,'circle-color':riskMatch,'circle-stroke-width':1.7,'circle-stroke-color':'white'}})
      m.addLayer({id:'ends',type:'circle',source:'endpoints',paint:{'circle-radius':9,'circle-color':'#143e39','circle-stroke-width':3,'circle-stroke-color':'white'}})
      for(const layer of ['route-lines','checkpoint-circles']) {
        m.on('mouseenter',layer,()=>m.getCanvas().style.cursor='pointer')
        m.on('mouseleave',layer,()=>m.getCanvas().style.cursor='')
      }
      m.on('click','route-lines',e=>{
        // Checkpoint dots overlap route lines. Give their click handler priority.
        if(m.queryRenderedFeatures(e.point,{layers:['checkpoint-circles']}).length)return
        const id=e.features?.[0]?.properties?.routeId
        if(typeof id==='string')callbacks.current.onRoute(id)
      })
      m.on('click','checkpoint-circles',e=>{
        const prop=e.features?.[0]?.properties
        if(!prop)return
        const route=callbacks.current.analysis?.routes.find(r=>r.id===prop.routeId)
        const cp=route?.checkpoints[Number(prop.index)]
        if(route&&cp) callbacks.current.onCheckpoint(route.id,cp)
      })
      setReady(true)
    })
    let lastWidth=container.current.clientWidth
    const observer=new ResizeObserver(()=>{
      m.resize()
      const width=container.current?.clientWidth??0
      if(width!==lastWidth&&m.getSource('routes')&&callbacks.current.analysis&&!callbacks.current.checkpoint){
        fitAnalysis(m,callbacks.current.analysis,0)
      }
      lastWidth=width
    })
    observer.observe(container.current)
    return()=>{observer.disconnect();markers.current.forEach(marker=>marker.remove());markers.current=[];m.remove();map.current=null}
  },[])
  useEffect(()=>{
    const m=map.current;if(!m||!ready)return
    const a=analysis
    const lines:FeatureCollection<LineString>={type:'FeatureCollection',features:(a?.routes??[]).flatMap(r=>r.segments.map(s=>({type:'Feature',geometry:{type:'LineString',coordinates:s.coordinates},properties:{routeId:r.id,risk:s.risk}})))}
    const cps:FeatureCollection<Point>={type:'FeatureCollection',features:(a?.routes??[]).flatMap(r=>r.checkpoints.map((c,index)=>({type:'Feature',geometry:{type:'Point',coordinates:c.coordinate},properties:{routeId:r.id,index,risk:c.risk}})))}
    source(m,'routes').setData(lines);source(m,'checkpoints').setData(cps)
    source(m,'endpoints').setData({type:'FeatureCollection',features:[a?.origin,a?.destination].flatMap(l=>l?.coordinate?[{type:'Feature',geometry:{type:'Point',coordinates:l.coordinate},properties:{label:l.label}}]:[])})
    markers.current.forEach(marker=>marker.remove())
    markers.current=[]
    ;[a?.origin,a?.destination].forEach(location=>{
      if(!location?.coordinate)return
      const label=document.createElement('div')
      label.className='map-location-label'
      label.textContent=location.label.split(',')[0]
      markers.current.push(new maplibregl.Marker({element:label,anchor:'bottom',offset:[0,-13]}).setLngLat(location.coordinate).addTo(m))
    })
    if(a&&lines.features.length) {
      fitAnalysis(m,a,0)
    }
  },[ready,analysis])
  useEffect(()=>{
    const m=map.current;if(!m||!ready)return
    const isSelected=['==',['get','routeId'],selected??''] as maplibregl.ExpressionSpecification
    m.setLayoutProperty('route-lines','line-sort-key',['case',isSelected,1,0])
    m.setLayoutProperty('route-outline','line-sort-key',['case',isSelected,1,0])
    m.setLayoutProperty('checkpoint-circles','circle-sort-key',['case',isSelected,1,0])
    m.setPaintProperty('route-lines','line-width',['case',isSelected,6,3])
    m.setPaintProperty('route-lines','line-opacity',['case',isSelected,1,.6])
    m.setPaintProperty('route-outline','line-width',['case',isSelected,9,5])
    m.setPaintProperty('checkpoint-circles','circle-radius',['case',isSelected,5,3])
    m.setPaintProperty('checkpoint-circles','circle-opacity',['case',isSelected,1,.5])
    m.setFilter('checkpoint-circles',null)
  },[ready,selected])
  useEffect(()=>{
    const m=map.current;if(!m||!ready)return
    source(m,'weather').setData({type:'FeatureCollection',features:(analysis?.heatmap.points??[]).flatMap(p=>{
      const severity=p.risk[hour]
      return severity==null?[]:[{type:'Feature',geometry:{type:'Point',coordinates:p.coordinate},properties:{severity}}]
    })})
    m.setLayoutProperty('weather-glow','visibility',heatmap?'visible':'none')
  },[ready,analysis,hour,heatmap])
  useEffect(()=>{
    if(checkpoint&&map.current&&ready) map.current.easeTo({center:checkpoint.coordinate,duration:350})
  },[checkpoint,ready])
  function fitRoutes(){
    const m=map.current
    if(!m||!analysis)return
    fitAnalysis(m,analysis,350)
  }
  return <div className="map-wrap"><div ref={container} className="map-canvas" aria-label="Interactive truck routing and weather map"/>
    {analysis&&ready&&<button type="button" className="map-fit" onClick={fitRoutes}>Fit routes</button>}
    {mapError&&<div className="map-error">{mapError}</div>}
    {tileError&&!mapError&&<div className="tile-warning">Basemap unavailable; route geometry and forecast remain visible.</div>}
  </div>
}
