from enum import IntEnum
from math import isfinite

class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

def classify(wind, rain, snow, load):
    """Use unrounded values; overlapping boundaries take the more severe category."""
    if any(v is None or not isfinite(v) or v < 0 for v in (wind, rain, snow)):
        return None
    w = Risk.NO_TRAVEL if wind >= 55 else Risk.SEVERE if wind >= 45 else Risk.HIGH if wind >= 35 else Risk.MODERATE if wind >= 25 else Risk.LOW
    r = Risk.NO_TRAVEL if rain > 1 else Risk.SEVERE if rain >= .5 else Risk.HIGH if rain >= .25 else Risk.MODERATE if rain >= .10 else Risk.LOW
    s = Risk.NO_TRAVEL if snow > 3 else Risk.SEVERE if snow >= 2 else Risk.HIGH if snow >= 1 else Risk.MODERATE if snow >= .5 else Risk.LOW
    if 45 <= wind < 55 and load > 30000:
        w = Risk.NO_TRAVEL
    elif 35 <= wind < 45 and load > 40000:
        w = Risk.SEVERE
    return max(w, r, s)

def risk_name(risk):
    return risk.name.lower() if risk is not None else "unknown"

def recommend(routes):
    eligible = [r for r in routes if r["forecast_complete"] and not r["notices"]
                and r["risk_miles"]["no_travel"] == 0]
    if not eligible:
        return None
    return min(eligible, key=lambda r: (
        round(r["risk_miles"]["severe"], 6),
        round(r["risk_miles"]["high"], 6),
        round(r["average_risk"], 6),
        r["duration_seconds"], r["id"],
    ))["id"]
