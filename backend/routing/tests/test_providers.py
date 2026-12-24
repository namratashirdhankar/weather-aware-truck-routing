from datetime import datetime, timezone
import flexpolyline
import pytest
from django.test import override_settings
from routing.services import providers

@override_settings(HERE_API_KEY="test-only")
def test_here_routing_request_and_polyline_decoding(monkeypatch):
    polyline=flexpolyline.encode([(41.8,-87.6),(42.3,-83.0)])
    alternate=flexpolyline.encode([(41.8,-87.6),(41.6,-85.0),(42.3,-83.0)])
    data={"routes":[
        {"sections":[{"polyline":polyline,"summary":{"length":160934.4,"duration":7200}}]},
        {"sections":[{"polyline":polyline,"summary":{"length":160934.4,"duration":7200}}]},
        {"sections":[{"polyline":alternate,"summary":{"length":177000,"duration":7600},
                      "notices":[{"severity":"critical","title":"Truck restriction"}]}]},
    ]}
    def get(url,params,provider):
        assert params["transportMode"]=="truck"
        assert params["alternatives"]==2
        assert params["origin"]=="41.8,-87.6"
        assert "vehicle[currentWeight]" not in params
        return data
    monkeypatch.setattr(providers,"get_json",get)
    routes=providers.live_routes((-87.6,41.8),(-83.0,42.3),datetime.now(timezone.utc))
    assert len(routes)==2
    assert routes[0].sections[0].coordinates[0]==pytest.approx((-87.6,41.8))
    assert routes[0].sections[0].miles==pytest.approx(100)
    assert routes[0].sections[0].seconds==7200
    assert routes[1].notices==("Truck restriction",)
