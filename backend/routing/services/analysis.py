from datetime import timedelta
from math import cos, radians, ceil
from .geometry import RoutePath, distance_miles
from .providers import ValidationError, ProviderError, live_routes, demo_routes, geocode
from .risk import Risk, classify, risk_name, recommend
from .weather import forecasts, demo_forecasts, weather_key, floor_hour, ceil_hour, iso

def corridor_points(paths):
    """Sample routes and perpendicular-ish offsets within the corridor.
    Adapt spacing to keep the interactive forecast payload bounded.
    """
    interval = max(50.0, sum(p.total for p in paths)/36)
    while True:
        points = set()
        for path in paths:
            for mile in path.samples(interval):
                lon,lat = path.point(mile)[0]
                dlat = .23
                dlon = .23/max(.2, cos(radians(lat)))
                for x,y in ((0,0),(dlon,0),(-dlon,0),(0,dlat),(0,-dlat)):
                    if -90 <= lat+y <= 90:
                        points.add(weather_key((((lon+x+180)%360)-180,lat+y)))
        if len(points) <= 180:
            return sorted(points)
        interval *= 1.5

def resolve_location(location):
    if "coordinate" in location:
        return location
    options = geocode(location["label"])
    if not options:
        raise ValidationError(f'No results for {location["label"]}.')
    return options[0]

def weather_at(store, coordinate, time):
    return store.get(weather_key(coordinate), {}).get(ceil_hour(time))

def analyze(trip, now, demo=False):
    departure = trip["departure_time"]
    load = trip["load_weight_lbs"]
    interval = trip["checkpoint_interval_miles"]
    origin, destination = trip["origin"], trip["destination"]
    if demo:
        if "coordinate" not in origin or "coordinate" not in destination:
            raise ValidationError("Use the predefined demo locations.")
    else:
        origin, destination = resolve_location(origin), resolve_location(destination)
    if distance_miles(origin["coordinate"], destination["coordinate"]) < .1:
        raise ValidationError("Origin and destination must be different.")
    provider = demo_routes if demo else live_routes
    routes = provider(origin["coordinate"], destination["coordinate"], departure)
    try:
        paths = [RoutePath(route) for route in routes]
    except ValueError as exc:
        raise ProviderError("The route provider returned invalid geometry.") from exc
    if sum(ceil(path.total/interval)+1 for path in paths) > 600:
        raise ValidationError("This trip exceeds 600 checkpoints. Choose 25 or 50 mile spacing or shorten the trip.")
    samples = [path.samples(interval) for path in paths]
    corridor = corridor_points(paths)
    coordinates = [path.point(mile)[0] for path,miles in zip(paths,samples) for mile in miles]
    forecast = (demo_forecasts if demo else forecasts)([*coordinates,*corridor], now)
    output = []
    for route,path,miles in zip(routes,paths,samples):
        checkpoints, risks, segments = [], [], []
        counts = {r.name.lower():0.0 for r in Risk} | {"unknown":0.0}
        for mile in miles:
            coordinate, seconds = path.point(mile)
            eta = departure+timedelta(seconds=seconds)
            weather = weather_at(forecast,coordinate,eta)
            risk = classify(**{"wind":weather["wind_mph"], "rain":weather["rain_in_hr"], "snow":weather["snow_in_hr"], "load":load}) if weather else None
            risks.append(risk)
            checkpoints.append({
                "coordinate":coordinate, "distance_miles":mile, "eta":iso(eta),
                "forecast_time":iso(ceil_hour(eta)), "weather":weather,"risk":risk_name(risk),
            })
        for i,(start,end) in enumerate(zip(miles,miles[1:])):
            a,b = risks[i:i+2]
            risk = None if a is None or b is None else max(a,b)
            if a == Risk.NO_TRAVEL or b == Risk.NO_TRAVEL:
                risk = Risk.NO_TRAVEL
            name = risk_name(risk)
            counts[name] += end-start
            segments.append({"risk":name,"miles":end-start,"coordinates":path.slice(start,end)})
        complete = all(r is not None for r in risks)
        average = sum(counts[r.name.lower()]*r.value for r in Risk)/path.total if complete else None
        output.append({"id":route.id, "distance_miles":path.total,
                       "duration_seconds":path.seconds[-1], "average_risk":average,
                       "risk_miles":counts,"forecast_complete":complete,
                       "notices":list(route.notices), "checkpoints":checkpoints,
                       "segments":segments, "geometry":{"type":"LineString","coordinates":path.coords}})
    start = floor_hour(now)
    times = [start+timedelta(hours=h) for h in range(49)]
    # Precompute frames once; the client only updates the currently selected layer.
    points = []
    for coord in corridor:
        values = []
        for t in times:
            w = weather_at(forecast, coord, t)
            risk = classify(w["wind_mph"],w["rain_in_hr"],w["snow_in_hr"],load) if w else None
            values.append(risk.value if risk is not None else None)
        points.append({"coordinate":coord,"risk":values})
    warnings = ["Routing does not account for unspecified vehicle dimensions, axle weight, hazardous cargo or driver breaks."]
    if demo:
        warnings = ["Demo data only — synthetic route geometry and weather; not suitable for navigation."]
    if len(output)<3:
        warnings.append(f"The routing provider returned {len(output)} distinct route(s), rather than three.")
    if any(not r["forecast_complete"] for r in output):
        warnings.append("Some checkpoint forecasts are unavailable. Incomplete routes are not recommended.")
    if any(r["notices"] for r in output):
        warnings.append("Routes with critical routing notices are not recommended.")
    recommendation = recommend(output)
    if recommendation is None:
        warnings.append("No eligible route: review No Travel, missing weather or routing notices.")
    return {"mode":"demo" if demo else "live", "generated_at":iso(now),
            "origin":origin,"destination":destination,"departure_time":iso(departure),"routes":output,
            "recommended_route_id":recommendation, "warnings":warnings,
            "heatmap":{"times":[iso(t) for t in times],"points":points}}
