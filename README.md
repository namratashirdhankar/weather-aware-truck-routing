# WeatherRoute

A weather-aware truck routing assessment built with React, TypeScript, Django REST Framework, HERE Routing API v8, Open-Meteo and MapLibre GL JS. It compares up to three distinct truck routes by weather at their estimated checkpoint arrival times.

> **Not a navigation or safety guarantee.** Demo mode uses synthetic polylines and synthetic weather. Live mode is a planning aid and does not account for unspecified truck dimensions, axle weight, hazardous cargo, road closures beyond provider data, or hours-of-service breaks. Always check official weather and transport advisories.

## Quick start (demo, no API key)

Requires Python 3.12 and Node.js 22+.

```sh
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r backend/requirements-dev.txt
cd backend
python manage.py runserver 127.0.0.1:8000
```

In another terminal from the repository root:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open http://localhost:5173, keep the Chicago → Detroit demo trip, choose departure time, load and interval, and select **Analyze routes**. Demo mode is deliberately limited to that sample trip and never silently falls back from live mode.

### Run using Docker Compose

```sh
cp .env.example .env
docker compose up --build
```

The frontend is available on http://localhost:5173 and API on http://localhost:8000/api/health/. The Compose configuration reads the backend environment file; local Python runs use process environment variables.

### Enable live providers

1. Obtain a HERE API key with access to Geocoding and Routing v8. Verify account quota, permitted use, alternatives and billing before enabling.
2. Set environment variables and start the API (do not commit a key):

```sh
export ROUTING_MODE=live
export HERE_API_KEY=your-key
cd backend
python manage.py runserver 127.0.0.1:8000
```

For Docker Compose, set these in the untracked `.env` file instead. Open-Meteo's public endpoint is used for non-commercial evaluation; check the provider's terms and quotas before broader deployment. The real HERE and Open-Meteo integrations are not live-verified without provider credentials/network availability. No paid service is provisioned automatically.

## Architecture

```mermaid
flowchart LR
  UI[React dashboard] --> API[Django REST API]
  API --> Geo[HERE Geocoding]
  API --> Route[HERE Truck Routing]
  Route --> Check[Polyline checkpoints and ETA]
  Check --> WX[Open-Meteo forecast batch/cache]
  WX --> Risk[Risk + load rules]
  Risk --> Rank[Lexicographic recommendation]
  Rank --> UI
  WX --> Heat[49 forecast snapshots]
  Heat --> UI
  UI --> Map[MapLibre WebGL layers]
```

The backend is intentionally stateless apart from short-lived in-memory caching. No database, user accounts or queue infrastructure is needed for this MVP.

- `routing/services/geometry.py`: distance along decoded HERE section geometry, ETA interpolation and risk-colored segment geometry.
- `providers.py`: HERE adapters and a deterministic, explicitly labeled demo provider.
- `weather.py`: multi-coordinate requests, weather normalization and 15-minute cache.
- `risk.py`: pure threshold classification and ranking.
- `analysis.py`: orchestration, checkpoint analysis and corridor forecast preparation.
- `frontend/src/components/RouteMap.tsx`: MapLibre line, checkpoint and heatmap layers. Slider updates existing GeoJSON without new network requests.

## API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health/` | Health and demo/live mode |
| GET | `/api/geocode/?q=Chicago` | Up to five location suggestions |
| POST | `/api/routes/analyze/` | Analyze route alternatives and 49 hourly corridor snapshots |

Example request (use a departure timestamp within the next six days):

```json
{
  "origin": {"label": "Chicago, IL, USA", "coordinate": [-87.6298, 41.8781]},
  "destination": {"label": "Detroit, MI, USA", "coordinate": [-83.0458, 42.3314]},
  "departure_time": "2026-12-24T14:00:00Z",
  "load_weight_lbs": 35000,
  "checkpoint_interval_miles": 25
}
```

Coordinates are GeoJSON order `[longitude, latitude]`. Live mode can also geocode typed labels with no coordinate. Responses contain per-route geometry, risk segments, checkpoints (ETA, selected forecast time, raw normalized weather and risk), travel time, risk mileage, recommendation ID or null, and corridor points with 49 hourly risk values. Missing forecast values are null / unknown, not low.

## Risk model and assumptions

| Risk | Wind (mph) | Rain (in/h) | Snow (in/h) |
|---|---:|---:|---:|
| Low | <25 | <0.10 | <0.5 |
| Moderate | 25–<35 | 0.10–<0.25 | 0.5–<1 |
| High | 35–<45 | 0.25–<0.50 | 1–<2 |
| Severe | 45–<55 | 0.50–1.00 | 2–3 |
| No Travel | ≥55 | >1.00 | >3 |

The maximum condition severity wins. Wind of 45–<55 mph with load strictly greater than 30,000 lb is No Travel; wind of 35–<45 mph with load strictly greater than 40,000 lb is Severe. Overlapping rain/snow boundaries resolve to the higher risk; exact 1.00 in/h rain and 3 in/h snow remain Severe.

- Sample by route miles from origin, including the final partial segment and exact destination. Section length and travel duration come from the routing provider; elapsed time is proportional to distance within each section. It is an estimate, not turn-by-turn timing.
- Use the next hourly forecast timestamp at or after the ETA. Rain plus showers are the preceding-hour totals in millimeters converted to inches; snowfall is centimeters converted to inches; wind speed is mph. Wind at the selected forecast timestamp is an approximation.
- Each segment receives the higher of its two endpoint risks. Unknown weather leaves the segment unknown unless a known endpoint says No Travel. Average risk is distance-weighted (0–4) and omitted for incomplete routes.
- Exclude routes with No Travel miles, missing forecasts or critical provider notices. Sort eligible routes by severe miles, then high miles, average risk and travel duration. Return no recommendation if none qualify.
- The map's 0–48 hour slider is relative to the forecast generation hour, independent of departure-time recommendations. It uses coarse corridor samples and a weighted heatmap density; the overlay is approximate, not a radar feed.
- Truck mode considers general truck restrictions. Cargo load is not gross vehicle weight; it is used only in weather rules. Dimensions/axle limits are not guessed.
- If HERE provides fewer than three distinct alternatives, display available alternatives and warn. Checkpoint count is capped at 600 and corridor points at 180 to bound request cost. Very long trips may require larger spacing.
- UTC internally; local device time in UI. Departure is constrained to the forecast horizon (six days); trips extending beyond it may be marked incomplete.

## Verification

```sh
cd backend
pytest
python manage.py check
cd ../frontend
npm test
npm run build
```

Playwright browser regression tests are available in `scripts/smoke.py`. With both servers running in demo mode, install Playwright and Chromium, then run `python scripts/smoke.py`. Use `SMOKE_SCREENSHOTS=ui-screenshots` to capture desktop and mobile views. The test exercises API failure recovery, route selection, checkpoint details, forecast controls, weight and spacing changes, responsive layout and basemap outage handling.

CI runs both unit suites, the frontend production build, and browser regression tests against the production-style demo app on each PR. Browser screenshots are uploaded as CI artifacts. The tests cover threshold boundaries, strict load thresholds, recommendation priority, no eligible route, geometry and ETA, missing weather, weather units and batching, and API validation. Live provider availability and actual route alternatives require a HERE key and network access.

## Deployment

A single production Dockerfile builds React and serves the static assets plus Django API through Gunicorn and WhiteNoise. It avoids cross-origin requests.

```sh
docker build -t weatherroute .
docker run --rm -p 8000:8000 \
  -e DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1 \
  -e DJANGO_SECRET_KEY=replace-with-a-strong-secret weatherroute
```

For Render, import this repository as a Blueprint using `render.yaml`, select the branch containing the full implementation, review plan/quota details, and provide required environment variables. Set `ROUTING_MODE=live` and the secret `HERE_API_KEY` for live data. The free plan may have cold starts or restrictions; verify current limits. Do not enable debug in production. If hosting frontend/backend separately, set `VITE_API_URL` at build time and `CORS_ALLOWED_ORIGINS` on Django.

The deployment configuration is included; provisioning a real hosted application, live provider verification and Loom recording remain separate submission steps.

## Walkthrough outline (5–10 minutes)

1. Show trip inputs and note demo/live mode.
2. Analyze a trip at 25-mile spacing; select each route and compare risk mileage.
3. Inspect a checkpoint, explain arrival-time forecast selection and weather units.
4. Change load or spacing, rerun and explain threshold handling.
5. Move the forecast slider; contrast overlay time with checkpoint ETA.
6. Explain the API/services, batching/cache, recommendation sorting, tests and limitations.

## Provider documentation

- [HERE Routing API v8](https://docs.here.com/routing/docs/routing-v8-intro) and [truck routing](https://docs.here.com/routing/docs/routing-v8-truck-routing)
- [Open-Meteo weather forecast API](https://open-meteo.com/en/docs)
- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)
- Basemap attribution: © OpenStreetMap contributors, © CARTO.
