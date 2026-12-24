from datetime import datetime, timezone, timedelta
from django.core.cache import cache
from django.test import override_settings
from routing.services.providers import DEMO_LOCATIONS, demo_routes
from routing.services import analysis
import pytest

@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()

def payload():
    return {"origin":DEMO_LOCATIONS[0],"destination":DEMO_LOCATIONS[1],
            "departure_time":(datetime.now(timezone.utc)+timedelta(minutes=20)).isoformat(),
            "load_weight_lbs":35000,"checkpoint_interval_miles":25}

@override_settings(ROUTING_MODE="demo")
def test_demo_end_to_end_api(client):
    r=client.post("/api/routes/analyze/",data=payload(),content_type="application/json")
    assert r.status_code==200, r.content
    body=r.json()
    assert body["mode"]=="demo"
    assert len(body["routes"])==3
    assert len(body["heatmap"]["times"])==49
    assert len(body["heatmap"]["points"])<=180
    assert all(len(p["risk"])==49 for p in body["heatmap"]["points"])
    assert body["recommended_route_id"]
    for route in body["routes"]:
        assert route["forecast_complete"]
        assert route["checkpoints"][0]["distance_miles"]==0
        assert route["checkpoints"][-1]["distance_miles"]==route["distance_miles"]
        assert sum(route["risk_miles"].values())==pytest.approx(route["distance_miles"])
        assert len(route["segments"])==len(route["checkpoints"])-1
        for a,b in zip(route["checkpoints"],route["checkpoints"][1:]):
            assert b["distance_miles"]-a["distance_miles"]<=25+1e-7
            assert datetime.fromisoformat(b["eta"])>datetime.fromisoformat(a["eta"])
    recommended=next(r for r in body["routes"] if r["id"]==body["recommended_route_id"])
    assert recommended["risk_miles"]["no_travel"]==0

@pytest.mark.parametrize("update",[
    {"checkpoint_interval_miles":20},{"load_weight_lbs":-1},
    {"departure_time":"2026-12-24T14:00:00"},{"origin":{"label":"x","coordinate":[200,0]}},
])
def test_invalid_trip(client,update):
    r=client.post("/api/routes/analyze/",data=payload()|update,content_type="application/json")
    assert r.status_code==400

@override_settings(ROUTING_MODE="live",HERE_API_KEY="")
def test_live_missing_key_fails_without_demo_fallback(client):
    r=client.post("/api/routes/analyze/",data=payload(),content_type="application/json")
    assert r.status_code==502
    assert "HERE_API_KEY" in r.json()["detail"]

@override_settings(ROUTING_MODE="live")
def test_missing_weather_is_not_safe(client,monkeypatch):
    monkeypatch.setattr(analysis,"live_routes",demo_routes)
    monkeypatch.setattr(analysis,"forecasts",lambda coords,now:{})
    r=client.post("/api/routes/analyze/",data=payload(),content_type="application/json")
    assert r.status_code==200
    body=r.json()
    assert body["recommended_route_id"] is None
    assert all(not route["forecast_complete"] and route["risk_miles"]["unknown"]>0 for route in body["routes"])

@override_settings(ROUTING_MODE="demo")
def test_geocoder(client):
    r=client.get("/api/geocode/?q=chic")
    assert r.status_code==200
    assert r.json()["results"][0]["label"]=="Chicago, IL, USA"
