import {useState, useEffect, useMemo, type FormEvent} from 'react'
import {useMutation,useQuery} from '@tanstack/react-query'
import {ArrowRight,ArrowUpRight,CalendarClock,Check,ChevronDown,CloudRain,CloudSun,Info,Layers,LoaderCircle,MapPin,Route as RouteIcon,ShieldCheck,Snowflake,Truck,Weight,Wind,TriangleAlert,Play,Pause} from 'lucide-react'
import {analyzeTrip,getHealth} from './api'
import {duration,localDateTime,miles,riskColor,riskLabel,risks,timeLabel} from './format'
import {LocationInput} from './components/LocationInput'
import {RouteMap} from './components/RouteMap'
import type {Analysis,Checkpoint,Location,Route,Trip} from './types'
import './styles.css'

const chicago:Location={label:'Chicago, IL, USA',coordinate:[-87.6298,41.8781]}
const detroit:Location={label:'Detroit, MI, USA',coordinate:[-83.0458,42.3314]}

function RouteCard({route,index,recommended,selected,onClick}:{
  route:Route;index:number;recommended:boolean;selected:boolean;onClick:()=>void
}) {
  const blocked=route.risk_miles.no_travel>0||!route.forecast_complete||route.notices.length>0
  return <button type="button" className={`route-card ${selected?'selected':''}`} onClick={onClick} aria-pressed={selected}>
    <div className="route-title"><span className="route-number">{String(index+1).padStart(2,'0')}</span><div><strong>Route {index+1}</strong><small>{miles(route.distance_miles)} mi · {duration(route.duration_seconds)}</small></div>
      {recommended?<span className="tag good"><Check size={12}/> Recommended</span>:blocked?<span className="tag warning">Not eligible</span>:<ArrowUpRight size={16} className="muted"/>}
    </div>
    <div className="risk-bar" aria-label={risks.map(r=>riskLabel[r]+' '+miles(route.risk_miles[r])+' miles').join(', ')}>
      {risks.map(r=>route.risk_miles[r]>0&&<div key={r} style={{background:riskColor[r],width:`${100*route.risk_miles[r]/route.distance_miles}%`}}/>)}
    </div>
    <div className="route-numbers"><span>Severe <b>{miles(route.risk_miles.severe)} mi</b></span><span>High <b>{miles(route.risk_miles.high)} mi</b></span><span>Avg risk <b>{route.average_risk?.toFixed(2)??'—'}</b></span></div>
    {route.risk_miles.no_travel>0&&<div className="block-note"><TriangleAlert size={13}/>{miles(route.risk_miles.no_travel)} No Travel miles</div>}
    {!route.forecast_complete&&<div className="block-note">Missing weather forecasts</div>}
    {route.notices.map(n=><div className="block-note" key={n}>{n}</div>)}
  </button>
}

function CheckpointDetail({cp}: {cp:Checkpoint}) {
  return <div className="checkpoint-detail">
    <div className="checkpoint-heading"><div><strong>Checkpoint at {miles(cp.distance_miles)} mi</strong><small>{timeLabel(cp.eta)}</small></div><span className="risk-pill" style={{color:riskColor[cp.risk]}}>{riskLabel[cp.risk]}</span></div>
    {cp.weather?<div className="weather-metrics">
      <div><Wind size={17}/><span>Wind</span><strong>{cp.weather.wind_mph.toFixed(1)} mph</strong></div>
      <div><CloudRain size={17}/><span>Rain</span><strong>{cp.weather.rain_in_hr.toFixed(2)} in/h</strong></div>
      <div><Snowflake size={17}/><span>Snow</span><strong>{cp.weather.snow_in_hr.toFixed(2)} in/h</strong></div>
    </div>:<p className="muted">Weather data unavailable at this ETA.</p>}
    <small>Forecast: {timeLabel(cp.forecast_time)}</small>
  </div>
}

export default function App() {
  const health=useQuery({queryKey:['health'],queryFn:getHealth,retry:false})
  const mode=health.data?.mode
  const [origin,setOrigin]=useState<Location>(chicago)
  const [destination,setDestination]=useState<Location>(detroit)
  const [departure,setDeparture]=useState(localDateTime)
  const [load,setLoad]=useState('35000')
  const [interval,setInterval]=useState(25)
  const [analysis,setAnalysis]=useState<Analysis|null>(null)
  const [analysedTrip,setAnalysedTrip]=useState<Trip|null>(null)
  const [selected,setSelected]=useState<string|null>(null)
  const [checkpoint,setCheckpoint]=useState<Checkpoint|null>(null)
  const [hour,setHour]=useState(0)
  const [heatmap,setHeatmap]=useState(true)
  const [playing,setPlaying]=useState(false)
  const mutation=useMutation({mutationFn:analyzeTrip,onSuccess:(data,trip)=>{
    setAnalysedTrip(trip);setAnalysis(data);setSelected(data.recommended_route_id??data.routes[0]?.id??null);setCheckpoint(null);setHour(0);setPlaying(false)
  }})
  const route=analysis?.routes.find(r=>r.id===selected)
  const selectedIndex=analysis?.routes.findIndex(r=>r.id===selected)??-1
  const recommended=analysis?.routes.find(r=>r.id===analysis.recommended_route_id)
  const canAnalyze=!!mode&&!mutation.isPending
  const departureMs=new Date(departure).getTime()
  const dirty=!!analysedTrip&&(JSON.stringify(analysedTrip.origin)!==JSON.stringify(origin)||JSON.stringify(analysedTrip.destination)!==JSON.stringify(destination)||
    new Date(analysedTrip.departure_time).getTime()!==departureMs||analysedTrip.load_weight_lbs!==Number(load)||analysedTrip.checkpoint_interval_miles!==interval)
  const currentFrame=analysis?.heatmap.times[hour]
  const missing=useMemo(()=>analysis?.heatmap.points.filter(p=>p.risk[hour]===null).length??0,[analysis,hour])
  useEffect(()=>{
    if(!playing||!analysis)return
    const timer=window.setInterval(()=>setHour(h=>(h+1)%49),450)
    return()=>window.clearInterval(timer)
  },[playing,analysis])
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const when=new Date(departure)
    if(!Number.isFinite(when.getTime()))return
    const trip:Trip={origin,destination,departure_time:when.toISOString(),load_weight_lbs:Number(load),checkpoint_interval_miles:interval}
    mutation.mutate(trip)
  }
  function choose(id:string) {setSelected(id);setCheckpoint(null)}
  return <div className="app">
    <header className="topbar">
      <div className="brand"><div className="brand-symbol"><Truck size={22}/></div><div><strong>WeatherRoute<span>.</span></strong><small>Truck route planning</small></div></div>
      <div className="top-right"><span className="status"><i className={mode?'online':''}/>{health.isError?'Backend unavailable':mode==='demo'?'Demo mode':mode==='live'?'Live provider mode':'Connecting'}</span><span className="top-divider"/><span className="top-label"><ShieldCheck size={16}/> Weather-aware routing</span></div>
    </header>
    <main className="workspace">
      <section className="planner">
        <div className="intro"><span className="eyebrow"><RouteIcon size={15}/> TRIP PLANNER</span><h1>Plan around<br/>the weather.</h1><p>Compare road routes using forecast conditions at your estimated arrival time.</p></div>
        <form className="trip-form" onSubmit={submit}>
          <div className="form-title"><h2>Trip details</h2><span>{mode==='demo'?'Sample trip':'US units'}</span></div>
          <div className="location-group"><LocationInput label="Origin" value={origin} onChange={setOrigin} disabled={mode==='demo'}/><LocationInput label="Destination" value={destination} onChange={setDestination} disabled={mode==='demo'}/></div>
          <label htmlFor="departure">Departure date &amp; time</label>
          <div className="field-with-icon"><CalendarClock size={16}/><input id="departure" type="datetime-local" required value={departure} onChange={e=>setDeparture(e.target.value)}/></div>
          <small className="field-help">Times shown in your device’s local time zone.</small>
          <label htmlFor="load">Cargo load weight</label>
          <div className="field-with-icon"><Weight size={16}/><input id="load" type="number" required min="0" max="200000" step="1" value={load} onChange={e=>setLoad(e.target.value)}/><span>lb</span></div>
          <fieldset><legend>Weather checkpoint spacing</legend><div className="segment-control">{[10,25,50].map(n=><button type="button" key={n} aria-pressed={interval===n} className={interval===n?'active':''} onClick={()=>setInterval(n)}>{n} mi</button>)}</div></fieldset>
          <button className="primary" type="submit" disabled={!canAnalyze}>{mutation.isPending?<><LoaderCircle className="spin" size={17}/> Analyzing routes…</>:<>Analyze routes <ArrowRight size={18}/></>}</button>
          {health.isError&&<p role="alert" className="error">Backend is unavailable. Start the Django API and reload.</p>}
          {mutation.isError&&<p role="alert" className="error">{mutation.error.message}</p>}
        </form>
        {mode==='demo'&&<div className="info-panel"><Info size={17}/><div><strong>Demo environment</strong><p>Routes and weather are simulated for Chicago → Detroit. Configure live HERE routing for real locations.</p></div></div>}
        <div className="sidebar-foot"><ShieldCheck size={16}/><span>Planning aid only. Check official road alerts and weather warnings before driving.</span></div>
      </section>
      <section className="results">
        <div className="result-header"><div><h2>Route overview</h2><p>{analysis?`${analysis.origin.label.split(',')[0]}  →  ${analysis.destination.label.split(',')[0]}`:'Select a trip to compare available routes'}</p></div>{analysis&&<span className="result-count"><RouteIcon size={15}/> {analysis.routes.length} routes</span>}</div>
        {analysis&&dirty&&<div className="stale-notice">Trip details changed. Analyze routes again to refresh these results.</div>}
        <div className="map-panel">
          <div className="map-top"><div className="map-title"><Layers size={17}/><span>Route &amp; forecast map</span></div><label className="toggle"><input type="checkbox" checked={heatmap} onChange={e=>{setHeatmap(e.target.checked);if(!e.target.checked)setPlaying(false)}}/><span>Weather overlay</span></label></div>
          <div className="map-area">
            <RouteMap analysis={analysis} selected={selected} hour={hour} heatmap={heatmap} checkpoint={checkpoint} onCheckpoint={(id,cp)=>{setSelected(id);setCheckpoint(cp)}} onRoute={choose}/>
            {!analysis&&<div className="map-instruction"><MapPin size={20}/><strong>Ready to plan</strong><small>Analyze your trip to reveal route options and weather checkpoints.</small></div>}
            {analysis?.mode==='demo'&&<span className="map-demo">SIMULATED DATA</span>}
          </div>
          <div className="map-legend">{risks.map(r=><span key={r}><i style={{background:riskColor[r]}}/>{riskLabel[r]}</span>)}</div>
          <div className="forecast">
            <div className="forecast-heading"><div><CloudSun size={21}/><div><strong>Weather forecast</strong><small>{currentFrame?timeLabel(currentFrame):'0–48 hour preview'}</small></div></div><span className="hour-tag">+{hour}h</span><button className="icon-btn" type="button" disabled={!analysis||!heatmap} aria-label={playing?'Pause forecast':'Play forecast'} onClick={()=>setPlaying(x=>!x)}>{playing?<Pause size={16}/>:<Play size={16}/>}</button></div>
            <input className="range" aria-label="Forecast hour" type="range" min="0" max="48" step="1" value={hour} disabled={!analysis||!heatmap} onChange={e=>{setHour(Number(e.target.value));setPlaying(false)}}/>
            <div className="ticks"><span>Now</span><span>12h</span><span>24h</span><span>36h</span><span>48h</span></div>
            <small className="field-help">Overlay approximates corridor risk from sampled weather. The slider does not change ETA-based route rankings.{missing>0?` ${missing} points lack forecast data.`:''}</small>
          </div>
        </div>
        <div className="comparison-header"><div><h2>Route comparison</h2><p>Ranked by severe miles, high miles, average risk, then travel time.</p></div>{recommended&&<span className="good"><ShieldCheck size={16}/> Recommendation ready</span>}</div>
        {analysis?<><div className="route-grid">{analysis.routes.map((r,i)=><RouteCard key={r.id} route={r} index={i} recommended={r.id===analysis.recommended_route_id} selected={r.id===selected} onClick={()=>choose(r.id)}/>)}</div>
        {recommended?<div className="recommendation"><ShieldCheck size={19}/><div><strong>Route {analysis.routes.indexOf(recommended)+1} is the preferred option</strong><p>{miles(recommended.risk_miles.severe)} severe miles · {miles(recommended.risk_miles.high)} high miles · {duration(recommended.duration_seconds)} estimated travel time. This is the best ranked eligible route, not a guarantee of safety.</p></div></div>:<div className="recommendation danger"><TriangleAlert size={20}/><div><strong>No route can be recommended</strong><p>Review missing forecasts, critical restrictions or No Travel conditions.</p></div></div>}
        {route&&<section className="checkpoint-panel"><div className="comparison-header"><div><h2>Route {selectedIndex+1} checkpoints</h2><p>Choose a checkpoint to inspect weather at its ETA.</p></div><span className="result-count">{route.checkpoints.length} points</span></div>
          <div className="checkpoint-table"><table><thead><tr><th>Distance</th><th>Arrival (local)</th><th>Wind</th><th>Rain</th><th>Snow</th><th>Risk</th></tr></thead><tbody>{route.checkpoints.map((cp,i)=><tr key={i} className={checkpoint===cp?'active-row':''}><td><button type="button" className="checkpoint-button" onClick={()=>setCheckpoint(cp)}>{miles(cp.distance_miles)} mi <ChevronDown size={12}/></button></td><td>{timeLabel(cp.eta)}</td><td>{cp.weather?.wind_mph.toFixed(1)??'—'} mph</td><td>{cp.weather?.rain_in_hr.toFixed(2)??'—'}</td><td>{cp.weather?.snow_in_hr.toFixed(2)??'—'}</td><td><span className="risk-pill" style={{color:riskColor[cp.risk]}}>{riskLabel[cp.risk]}</span></td></tr>)}</tbody></table></div>
          {checkpoint&&<CheckpointDetail cp={checkpoint}/>}
          <small className="field-help">Rain and snow are in inches/hour. Click checkpoint dots on the map or use the table.</small></section>}
        <aside className="warnings">{analysis.warnings.map(w=><p key={w}><Info size={14}/>{w}</p>)}</aside></>:<div className="empty-routes"><RouteIcon size={26}/><strong>Routes will appear here</strong><p>Run a trip analysis to compare distance, travel time and weather risk.</p></div>}
      </section>
    </main>
  </div>
}
