"""Batch, cache and normalize hourly weather in mph and inches/hour."""
from datetime import datetime, timezone, timedelta
from math import exp, sin, isfinite
from django.core.cache import cache
from .providers import get_json, ProviderError

def weather_key(coordinate):
    # ~1km rounding preserves weather-grid resolution while sharing nearby lookups.
    return tuple(round(v, 2) for v in coordinate)

def floor_hour(dt):
    return dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)

def ceil_hour(dt):
    floor = floor_hour(dt)
    return floor if dt == floor else floor + timedelta(hours=1)

def iso(dt):
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

def parse_hourly(payload):
    try:
        h = payload["hourly"]
        hours = {}
        for t,w,r,sh,s in zip(h["time"],h["wind_speed_10m"],h["rain"],h["showers"],h["snowfall"], strict=True):
            dt = datetime.fromisoformat(t).replace(tzinfo=timezone.utc)
            if any(v is None or not isinstance(v,(int,float)) or not isfinite(v) or v<0 for v in (w,r,sh,s)):
                hours[dt] = None
            else:
                hours[dt] = {"wind_mph": w, "rain_in_hr": (r+sh)/25.4, "snow_in_hr": s/2.54}
        return hours
    except (KeyError, TypeError, ValueError) as exc:
        raise ProviderError("Open-Meteo returned an unexpected forecast.") from exc

def forecasts(coordinates, now):
    keys = list(dict.fromkeys(weather_key(c) for c in coordinates))
    day = floor_hour(now).date().isoformat()
    result, pending = {}, []
    for coord in keys:
        saved = cache.get(f"weather:{day}:{coord[0]},{coord[1]}")
        if saved is None:
            pending.append(coord)
        else:
            result[coord] = saved
    for i in range(0, len(pending), 40):
        batch = pending[i:i+40]
        try:
            payload = get_json("https://api.open-meteo.com/v1/forecast", {
                "latitude": ",".join(str(c[1]) for c in batch),
                "longitude": ",".join(str(c[0]) for c in batch),
                "hourly": "wind_speed_10m,rain,showers,snowfall",
                "wind_speed_unit": "mph", "timezone": "GMT", "forecast_days": 7,
            }, "Open-Meteo")
            if isinstance(payload, dict):
                payload = [payload]
            if len(payload) != len(batch):
                raise ProviderError("Open-Meteo forecast count did not match the request.")
            for coord, item in zip(batch, payload):
                hours = parse_hourly(item)
                result[coord] = hours
                cache.set(f"weather:{day}:{coord[0]},{coord[1]}", hours, 900)
        except ProviderError:
            # Partial failures are explicitly represented as missing rather than low-risk.
            for coord in batch:
                result.setdefault(coord, {})
    return result

def demo_forecasts(coordinates, now):
    # Synthetic moving weather fields; no live conditions or travel assurances.
    hours = [floor_hour(now)+timedelta(hours=i) for i in range(168)]
    out = {}
    for lon,lat in dict.fromkeys(weather_key(c) for c in coordinates):
        records = {}
        for i, hour in enumerate(hours):
            center_x = -85.65 + .045*i
            storm = exp(-((lon-center_x)/1.15)**2-((lat-41.4)/.40)**2)
            snow_cloud = exp(-((lon+86.4-.02*i)/1.3)**2-((lat-42.15)/.42)**2)
            records[hour] = {"wind_mph": 17+39*storm+3*sin(i/6),
                             "rain_in_hr": .02+.75*storm, "snow_in_hr": 1.4*snow_cloud}
        out[(lon,lat)] = records
    return out
