import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowRight, CalendarClock, Check, ChevronDown, CloudRain, Info, LoaderCircle,
  MapPin, Pause, Play, Route as RouteIcon, Snowflake, Truck, TriangleAlert, Weight, Wind,
} from 'lucide-react'
import { analyzeTrip, getHealth } from './api'
import { duration, localDateTime, miles, riskColor, riskLabel, risks, timeLabel } from './format'
import { LocationInput } from './components/LocationInput'
import { RouteMap } from './components/RouteMap'
import type { Analysis, Checkpoint, Location, Route, Trip } from './types'
import './styles.css'

const chicago: Location = { label: 'Chicago, IL, USA', coordinate: [-87.6298, 41.8781] }
const detroit: Location = { label: 'Detroit, MI, USA', coordinate: [-83.0458, 42.3314] }

function RouteCard({ route, index, recommended, selected, onClick }: {
  route: Route; index: number; recommended: boolean; selected: boolean; onClick: () => void
}) {
  const blocked = route.risk_miles.no_travel > 0 || !route.forecast_complete || route.notices.length > 0
  return (
    <button type="button" className={`route-card ${selected ? 'selected' : ''}`} onClick={onClick} aria-pressed={selected}>
      <div className="route-title">
        <strong>Route {index + 1}</strong>
        {recommended ? <span className="tag good"><Check size={12} /> Recommended</span>
          : blocked ? <span className="tag warning">Not eligible</span>
            : <span className="route-choice" aria-hidden="true">{selected && <Check size={12} />}</span>}
      </div>
      <div className="route-time"><span>{duration(route.duration_seconds)}</span><small>{miles(route.distance_miles)} mi</small></div>
      <div className="risk-bar" aria-label={risks.map(r => riskLabel[r] + ' ' + miles(route.risk_miles[r]) + ' miles').join(', ')}>
        {risks.map(r => route.risk_miles[r] > 0 && <div key={r} style={{ background: riskColor[r], width: `${100 * route.risk_miles[r] / route.distance_miles}%` }} />)}
      </div>
      <div className="route-numbers">
        <span>Severe <b>{miles(route.risk_miles.severe)} mi</b></span>
        <span>High <b>{miles(route.risk_miles.high)} mi</b></span>
        <span>Avg. risk <b>{route.average_risk?.toFixed(2) ?? '—'}</b></span>
      </div>
      {route.risk_miles.no_travel > 0 && <div className="block-note"><TriangleAlert size={13} /> {miles(route.risk_miles.no_travel)} No Travel miles</div>}
      {!route.forecast_complete && <div className="block-note">Missing weather forecasts</div>}
      {route.notices.map(n => <div className="block-note" key={n}>{n}</div>)}
    </button>
  )
}

function CheckpointDetail({ cp }: { cp: Checkpoint }) {
  return (
    <div className="checkpoint-detail">
      <div className="checkpoint-heading">
        <div><strong>Checkpoint at {miles(cp.distance_miles)} mi</strong><small>{timeLabel(cp.eta)}</small></div>
        <span className="risk-pill"><i style={{ background: riskColor[cp.risk] }} />{riskLabel[cp.risk]}</span>
      </div>
      {cp.weather ? <div className="weather-metrics">
        <div><Wind size={17} /><span>Wind</span><strong>{cp.weather.wind_mph.toFixed(1)} mph</strong></div>
        <div><CloudRain size={17} /><span>Rain</span><strong>{cp.weather.rain_in_hr.toFixed(2)} in/h</strong></div>
        <div><Snowflake size={17} /><span>Snow</span><strong>{cp.weather.snow_in_hr.toFixed(2)} in/h</strong></div>
      </div> : <p className="muted">Weather data unavailable at this ETA.</p>}
      <small>Forecast: {timeLabel(cp.forecast_time)}</small>
    </div>
  )
}

export default function App() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, retry: false })
  const mode = health.data?.mode
  const [origin, setOrigin] = useState<Location>(chicago)
  const [destination, setDestination] = useState<Location>(detroit)
  const [departure, setDeparture] = useState(localDateTime)
  const [load, setLoad] = useState('35000')
  const [interval, setInterval] = useState(25)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [analysedTrip, setAnalysedTrip] = useState<Trip | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [hour, setHour] = useState(0)
  const [heatmap, setHeatmap] = useState(true)
  const [playing, setPlaying] = useState(false)
  const mutation = useMutation({
    mutationFn: analyzeTrip,
    onSuccess: (data, trip) => {
      setAnalysedTrip(trip)
      setAnalysis(data)
      setSelected(data.recommended_route_id ?? data.routes[0]?.id ?? null)
      setCheckpoint(null)
      setDetailsOpen(false)
      setHour(0)
      setPlaying(false)
    },
  })

  const route = analysis?.routes.find(r => r.id === selected)
  const selectedIndex = analysis?.routes.findIndex(r => r.id === selected) ?? -1
  const recommended = analysis?.routes.find(r => r.id === analysis.recommended_route_id)
  const departureMs = new Date(departure).getTime()
  const dirty = !!analysedTrip && (
    JSON.stringify(analysedTrip.origin) !== JSON.stringify(origin) ||
    JSON.stringify(analysedTrip.destination) !== JSON.stringify(destination) ||
    new Date(analysedTrip.departure_time).getTime() !== departureMs ||
    analysedTrip.load_weight_lbs !== Number(load) ||
    analysedTrip.checkpoint_interval_miles !== interval
  )
  const currentFrame = analysis?.heatmap.times[hour]
  const missing = useMemo(() => analysis?.heatmap.points.filter(p => p.risk[hour] === null).length ?? 0, [analysis, hour])

  useEffect(() => {
    if (!playing || !analysis || !heatmap) return
    const timer = window.setInterval(() => setHour(h => (h + 1) % 49), 450)
    return () => window.clearInterval(timer)
  }, [playing, analysis, heatmap])

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const when = new Date(departure)
    if (!Number.isFinite(when.getTime())) return
    setPlaying(false)
    mutation.mutate({ origin, destination, departure_time: when.toISOString(), load_weight_lbs: Number(load), checkpoint_interval_miles: interval })
  }

  function choose(id: string) {
    setSelected(id)
    setCheckpoint(null)
  }

  function chooseCheckpoint(id: string, cp: Checkpoint) {
    setSelected(id)
    setCheckpoint(cp)
    setDetailsOpen(true)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="brand-symbol"><Truck size={21} strokeWidth={2} /></span><strong>WeatherRoute</strong></div>
        <span className="status"><i className={mode ? 'online' : ''} />{health.isError ? 'Backend unavailable' : mode === 'demo' ? 'Demo mode' : mode === 'live' ? 'Live mode' : 'Connecting'}</span>
      </header>

      <main className="workspace">
        <aside className="planner">
          <h1>Plan a trip</h1>
          <form className="trip-form" onSubmit={submit}>
            <div className="location-group">
              <LocationInput label="Origin" value={origin} onChange={setOrigin} disabled={mode === 'demo'} />
              <LocationInput label="Destination" value={destination} onChange={setDestination} disabled={mode === 'demo'} />
            </div>

            <div className="form-field">
              <label htmlFor="departure">Departure (local time)</label>
              <div className="field-with-icon"><CalendarClock size={16} /><input id="departure" type="datetime-local" required value={departure} onChange={e => setDeparture(e.target.value)} /></div>
            </div>
            <div className="form-field">
              <label htmlFor="load">Cargo weight</label>
              <div className="field-with-icon"><Weight size={16} /><input id="load" type="number" required min="0" max="200000" step="1" value={load} onChange={e => setLoad(e.target.value)} /><span>lb</span></div>
            </div>
            <fieldset>
              <legend>Checkpoint spacing</legend>
              <div className="segment-control">{[10, 25, 50].map(n => <button type="button" key={n} aria-pressed={interval === n} className={interval === n ? 'active' : ''} onClick={() => setInterval(n)}>{n} mi</button>)}</div>
            </fieldset>
            <button className="primary" type="submit" disabled={!mode || mutation.isPending}>
              {mutation.isPending ? <><LoaderCircle className="spin" size={17} /> Analyzing routes…</> : <>Analyze routes <ArrowRight size={17} /></>}
            </button>
            {health.isError && <div role="alert" className="error">The API is unavailable. <button type="button" className="text-button" onClick={() => health.refetch()}>Retry connection</button></div>}
            {mutation.isError && <p role="alert" className="error">{mutation.error.message}</p>}
          </form>
          {mode === 'demo' && <div className="demo-note"><Info size={16} /><span>Sample trip with simulated routes and weather.</span></div>}
          <p className="sidebar-foot">Planning aid only. Check official road and weather alerts before traveling.</p>
        </aside>

        <section className="results" aria-label="Route results">
          <div className="result-header">
            <div>
              <h2>{analysis ? <>{analysis.origin.label.split(',')[0]} <ArrowRight aria-hidden="true" size={20} /> {analysis.destination.label.split(',')[0]}</> : 'Route overview'}</h2>
              {analysis && <p>{analysis.routes.length} route{analysis.routes.length === 1 ? '' : 's'} · Departure {timeLabel(analysis.departure_time)}</p>}
            </div>
            {analysis && dirty && <span role="status" className="stale-notice">Trip changed — analyze again</span>}
          </div>

          {analysis && (
            <>
              <div className="route-grid" aria-label="Compare available routes">
                {analysis.routes.map((r, i) => <RouteCard key={r.id} route={r} index={i} recommended={r.id === analysis.recommended_route_id} selected={r.id === selected} onClick={() => choose(r.id)} />)}
              </div>
              <div className={`ranking-note ${recommended ? '' : 'danger'}`} role="status">
                {recommended ? <><Check size={15} /><span>Recommendation prioritizes severe miles, high miles, average risk, then travel time.</span></>
                  : <><TriangleAlert size={16} /><span>No eligible route. Review No Travel miles, missing forecasts or routing restrictions.</span></>}
              </div>
            </>
          )}

          <section className="map-panel" aria-label="Route and forecast map">
            <div className="map-top">
              <h3>Route map</h3>
              <label className="toggle"><input type="checkbox" checked={heatmap} onChange={e => { setHeatmap(e.target.checked); if (!e.target.checked) setPlaying(false) }} /><span>Weather overlay</span></label>
            </div>
            <div className="map-area">
              <RouteMap analysis={analysis} selected={selected} hour={hour} heatmap={heatmap} checkpoint={checkpoint} onCheckpoint={chooseCheckpoint} onRoute={choose} />
              {!analysis && <div className="map-instruction"><MapPin size={23} /><strong>Plan your route</strong><small>Enter trip details and analyze routes.</small></div>}
            </div>
            <div className="map-legend"><span className="legend-title">Risk</span>{risks.map(r => <span key={r}><i style={{ background: riskColor[r] }} />{riskLabel[r]}</span>)}</div>
            <div className="forecast">
              <div className="forecast-heading">
                <div><strong>Weather forecast</strong><small>{currentFrame ? timeLabel(currentFrame) : 'Next 48 hours'}</small></div>
                <span className="hour-tag">+{hour}h</span>
                <button className="icon-btn" type="button" disabled={!analysis || !heatmap} aria-label={playing ? 'Pause forecast' : 'Play forecast'} onClick={() => setPlaying(x => !x)}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              </div>
              <input className="range" aria-label="Forecast hour" type="range" min="0" max="48" step="1" value={hour} disabled={!analysis || !heatmap} onChange={e => { setHour(Number(e.target.value)); setPlaying(false) }} />
              <div className="ticks"><span>Now</span><span>12h</span><span>24h</span><span>36h</span><span>48h</span></div>
              <small className="forecast-note">Approximate corridor risk. Route ratings use checkpoint arrival times.{missing > 0 ? ` ${missing} points lack forecast data.` : ''}</small>
            </div>
          </section>

          {route && (
            <section className="checkpoint-panel">
              <button className="checkpoint-toggle" type="button" aria-expanded={detailsOpen} aria-controls="checkpoint-content" onClick={() => setDetailsOpen(v => !v)}>
                <div><h3>Route {selectedIndex + 1} checkpoints</h3><small>{route.checkpoints.length} points · Weather at arrival time</small></div>
                <span>{detailsOpen ? 'Hide details' : 'Show details'} <ChevronDown size={16} className={detailsOpen ? 'expanded' : ''} /></span>
              </button>
              {detailsOpen && <div id="checkpoint-content" className="checkpoint-content">
                {checkpoint && <CheckpointDetail cp={checkpoint} />}
                <div className="checkpoint-table"><table>
                  <thead><tr><th>Distance</th><th>Arrival (local)</th><th>Wind (mph)</th><th>Rain (in/h)</th><th>Snow (in/h)</th><th>Risk</th></tr></thead>
                  <tbody>{route.checkpoints.map((cp, i) => <tr key={i} className={checkpoint === cp ? 'active-row' : ''}>
                    <td><button type="button" className="checkpoint-button" onClick={() => setCheckpoint(cp)}>{miles(cp.distance_miles)} mi</button></td>
                    <td>{timeLabel(cp.eta)}</td>
                    <td>{cp.weather?.wind_mph.toFixed(1) ?? '—'}</td>
                    <td>{cp.weather?.rain_in_hr.toFixed(2) ?? '—'}</td>
                    <td>{cp.weather?.snow_in_hr.toFixed(2) ?? '—'}</td>
                    <td><span className="risk-pill"><i style={{ background: riskColor[cp.risk] }} />{riskLabel[cp.risk]}</span></td>
                  </tr>)}</tbody>
                </table></div>
              </div>}
            </section>
          )}

          {analysis && analysis.warnings.length > 0 && (
            <details className="warnings">
              <summary>Notes and limitations</summary>
              {analysis.warnings.map(w => <p key={w}>{w}</p>)}
            </details>
          )}
          {!analysis && <p className="empty-hint"><RouteIcon size={15} /> Compare travel time, road distance and weather risk for up to three routes.</p>}
        </section>
      </main>
    </div>
  )
}
