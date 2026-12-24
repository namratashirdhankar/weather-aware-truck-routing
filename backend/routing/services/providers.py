"""Provider adapters. No API keys enter responses or logs."""
from datetime import datetime, timezone
from math import isfinite
import flexpolyline
import requests
from django.conf import settings
from django.core.cache import cache
from .geometry import Route, Section, METERS_PER_MILE, distance_miles

class ProviderError(Exception):
    pass

class ValidationError(Exception):
    pass

def get_json(url, params, provider):
    try:
        response = requests.get(url, params=params, timeout=(4, 18))
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise ProviderError(f"{provider} is unavailable or rejected the request. Please try again.") from exc

def here_key():
    if not settings.HERE_API_KEY:
        raise ProviderError("Live routing requires HERE_API_KEY on the server.")
    return settings.HERE_API_KEY

def geocode(query):
    key = "geo:" + query.casefold().strip()
    saved = cache.get(key)
    if saved is not None:
        return saved
    payload = get_json("https://geocode.search.hereapi.com/v1/geocode", {
        "q": query, "limit": 5, "apiKey": here_key(),
    }, "HERE Geocoding")
    try:
        candidates = [{"label": item["title"], "coordinate": [item["position"]["lng"], item["position"]["lat"]]}
                      for item in payload["items"]]
    except (KeyError, TypeError) as exc:
        raise ProviderError("HERE returned an unexpected geocoding response.") from exc
    cache.set(key, candidates, 3600)
    return candidates

def live_routes(origin, destination, departure):
    data = get_json("https://router.hereapi.com/v8/routes", {
        "apiKey": here_key(),
        "transportMode": "truck", "routingMode": "fast",
        "origin": f"{origin[1]},{origin[0]}", "destination": f"{destination[1]},{destination[0]}",
        "departureTime": departure.isoformat(), "alternatives": 2, "return": "polyline,summary",
    }, "HERE Routing")
    routes, seen = [], set()
    try:
        for item in data["routes"]:
            sections, notices = [], []
            for sec in item["sections"]:
                coords = [(lon, lat) for lat, lon, *_ in flexpolyline.decode(sec["polyline"])]
                summary = sec["summary"]
                sections.append(Section(coords, summary["length"]/METERS_PER_MILE, summary["duration"]))
                for notice in sec.get("notices", []):
                    if notice.get("severity") == "critical":
                        notices.append(str(notice.get("title") or notice.get("code") or "Critical routing notice"))
            geometry = tuple(tuple(s.coordinates) for s in sections)
            if geometry in seen:
                continue
            seen.add(geometry)
            routes.append(Route(f"route-{len(routes)+1}", sections, tuple(notices)))
    except (KeyError, TypeError, ValueError, IndexError) as exc:
        raise ProviderError("HERE returned an unexpected routing response.") from exc
    if not routes:
        raise ValidationError("No truck routes found for these locations.")
    return routes[:3]

# These manually defined polylines are synthetic, not road-network routes.
DEMO_ORIGIN = (-87.6298, 41.8781)
DEMO_DESTINATION = (-83.0458, 42.3314)
DEMO_LOCATIONS = [
    {"label": "Chicago, IL, USA", "coordinate": list(DEMO_ORIGIN)},
    {"label": "Detroit, MI, USA", "coordinate": list(DEMO_DESTINATION)},
]
def demo_routes(origin, destination, departure):
    if distance_miles(origin, DEMO_ORIGIN)>5 or distance_miles(destination, DEMO_DESTINATION)>5:
        raise ValidationError("Demo mode supports Chicago, IL to Detroit, MI only. Configure live routing for other trips.")
    paths = [
        [DEMO_ORIGIN,(-87.35,41.64),(-86.93,41.72),(-86.25,41.77),(-85.55,41.77),(-84.64,41.85),(-83.55,41.88),DEMO_DESTINATION],
        [DEMO_ORIGIN,(-87.31,41.67),(-86.84,42.00),(-86.25,42.18),(-85.58,42.28),(-84.55,42.28),(-83.72,42.28),DEMO_DESTINATION],
        [DEMO_ORIGIN,(-87.35,41.56),(-86.74,41.25),(-85.72,41.23),(-84.81,41.33),(-84.02,41.56),(-83.51,41.69),DEMO_DESTINATION],
    ]
    return [Route(f"route-{i+1}", [Section(p, sum(distance_miles(a,b) for a,b in zip(p,p[1:]))*1.08,
        sum(distance_miles(a,b) for a,b in zip(p,p[1:]))*1.08/(55-i*3)*3600)]) for i,p in enumerate(paths)]
