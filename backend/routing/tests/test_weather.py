from datetime import datetime, timezone, timedelta
import pytest
from django.core.cache import cache
from routing.services import weather
from routing.services.providers import ProviderError

def payload():
    return {"hourly":{"time":["2026-12-24T10:00","2026-12-24T11:00"],
                      "wind_speed_10m":[45,None],"rain":[2.54,0],"showers":[2.54,0],"snowfall":[2.54,0]}}

def test_units_and_missing():
    hours=weather.parse_hourly(payload())
    t=datetime(2026,12,24,10,tzinfo=timezone.utc)
    assert hours[t]["wind_mph"]==45
    assert hours[t]["rain_in_hr"]==pytest.approx(.2)
    assert hours[t]["snow_in_hr"]==pytest.approx(1)
    assert hours[t+timedelta(hours=1)] is None

def test_hour_end_selection():
    t=datetime(2026,12,24,10,15,tzinfo=timezone.utc)
    assert weather.ceil_hour(t)==datetime(2026,12,24,11,tzinfo=timezone.utc)
    assert weather.ceil_hour(weather.floor_hour(t))==weather.floor_hour(t)

def test_weather_batch_cache_and_failure(monkeypatch):
    cache.clear()
    calls=[]
    def get(url,params,provider):
        calls.append(params)
        return [payload() for _ in params["latitude"].split(",")]
    monkeypatch.setattr(weather,"get_json",get)
    t=datetime(2026,12,24,tzinfo=timezone.utc)
    locations=[(-84.123,42.111),(-84.124,42.113),(-85,42)]
    result=weather.forecasts(locations,t)
    assert len(result)==2 and len(calls)==1
    assert len(calls[0]["latitude"].split(","))==2
    weather.forecasts(locations,t)
    assert len(calls)==1
    def failed(*args,**kwargs):
        raise ProviderError("error")
    monkeypatch.setattr(weather,"get_json",failed)
    assert weather.forecasts([(-87,40)],t)=={(-87,40):{}}
