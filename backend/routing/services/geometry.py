"""Route geometry in GeoJSON [longitude, latitude] order."""
from bisect import bisect_right
from dataclasses import dataclass
from math import asin, cos, radians, sin, sqrt

METERS_PER_MILE = 1609.344

def distance_miles(a, b):
    lon1, lat1 = map(radians, a)
    lon2, lat2 = map(radians, b)
    h = sin((lat2-lat1)/2)**2 + cos(lat1)*cos(lat2)*sin((lon2-lon1)/2)**2
    return 3958.76 * 2 * asin(sqrt(min(1, max(0, h))))

def interpolate(a, b, fraction):
    # Longitude is wrapped so the shortest arc crosses the antimeridian correctly.
    delta = (b[0]-a[0]+180) % 360-180
    return ((a[0]+delta*fraction+180)%360-180, a[1]+(b[1]-a[1])*fraction)

@dataclass(frozen=True)
class Section:
    coordinates: list
    miles: float
    seconds: float

@dataclass(frozen=True)
class Route:
    id: str
    sections: list[Section]
    notices: tuple[str, ...] = ()

class RoutePath:
    """Distance and time along section polylines, scaled to provider totals."""
    def __init__(self, route):
        self.coords = []
        self.miles = []
        self.seconds = []
        total_miles = total_seconds = 0.0
        for section in route.sections:
            coords = section.coordinates
            if len(coords) < 2 or section.miles <= 0 or section.seconds <= 0:
                raise ValueError("Invalid section geometry or summary")
            edges = [distance_miles(a, b) for a,b in zip(coords, coords[1:])]
            raw_total = sum(edges)
            if raw_total <= 0:
                raise ValueError("Empty route geometry")
            if not self.coords:
                self.coords.append(coords[0])
                self.miles.append(total_miles)
                self.seconds.append(total_seconds)
            elif distance_miles(self.coords[-1], coords[0]) > 0.1:
                raise ValueError("Disconnected route sections")
            # Allocate duration by distance within each section, including traffic in summary.
            local = 0.0
            for coord, edge in zip(coords[1:], edges):
                if not edge:
                    continue
                local += edge
                self.coords.append(coord)
                self.miles.append(total_miles + section.miles * local/raw_total)
                self.seconds.append(total_seconds + section.seconds * local/raw_total)
            total_miles += section.miles
            total_seconds += section.seconds
            self.miles[-1] = total_miles
            self.seconds[-1] = total_seconds
        if len(self.coords) < 2:
            raise ValueError("Route is empty")

    @property
    def total(self):
        return self.miles[-1]

    def point(self, miles):
        if miles <= 0:
            return self.coords[0], self.seconds[0]
        if miles >= self.total:
            return self.coords[-1], self.seconds[-1]
        i = bisect_right(self.miles, miles)-1
        f = (miles-self.miles[i])/(self.miles[i+1]-self.miles[i])
        return interpolate(self.coords[i], self.coords[i+1], f), self.seconds[i]+f*(self.seconds[i+1]-self.seconds[i])

    def slice(self, start, end):
        return [self.point(start)[0], *[c for c,m in zip(self.coords, self.miles) if start<m<end], self.point(end)[0]]

    def samples(self, interval):
        if interval <= 0:
            raise ValueError("Sampling interval must be positive")
        values = [0.0]
        d = float(interval)
        while d < self.total - 1e-8:
            values.append(d)
            d += interval
        values.append(self.total)
        return values
