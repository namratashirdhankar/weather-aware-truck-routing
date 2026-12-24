import pytest
from routing.services.risk import Risk, classify, recommend

@pytest.mark.parametrize("wind,rain,snow,load,expected", [
    (24.99,0,0,0,Risk.LOW),(25,0,0,0,Risk.MODERATE),(34.99,0,0,0,Risk.MODERATE),
    (35,0,0,0,Risk.HIGH),(44.99,0,0,0,Risk.HIGH),(45,0,0,30000,Risk.SEVERE),
    (45,0,0,30001,Risk.NO_TRAVEL),(54.99,0,0,1,Risk.SEVERE),(55,0,0,0,Risk.NO_TRAVEL),
    (35,0,0,40000,Risk.HIGH),(35,0,0,40001,Risk.SEVERE),(44.99,0,0,50000,Risk.SEVERE),
    (0,.0999,0,0,Risk.LOW),(0,.10,0,0,Risk.MODERATE),(0,.25,0,0,Risk.HIGH),
    (0,.5,0,0,Risk.SEVERE),(0,1,0,0,Risk.SEVERE),(0,1.001,0,0,Risk.NO_TRAVEL),
    (0,0,.49,0,Risk.LOW),(0,0,.5,0,Risk.MODERATE),(0,0,1,0,Risk.HIGH),
    (0,0,2,0,Risk.SEVERE),(0,0,3,0,Risk.SEVERE),(0,0,3.01,0,Risk.NO_TRAVEL),
    (30,.5,1,0,Risk.SEVERE),(None,0,0,0,None),(0,float("nan"),0,0,None),
])
def test_risk_boundaries(wind,rain,snow,load,expected):
    assert classify(wind,rain,snow,load)==expected

def route(id, severe=0, high=0, avg=0, time=100, no=0, complete=True, notices=()):
    return {"id":id, "risk_miles":{"severe":severe,"high":high,"no_travel":no},
            "average_risk":avg,"duration_seconds":time,"forecast_complete":complete,"notices":notices}

@pytest.mark.parametrize("a,b,winner",[
    (route("a",severe=1,time=5),route("b",severe=0,high=10,time=50),"b"),
    (route("a",high=2),route("b",high=1,avg=3),"b"),
    (route("a",avg=1,time=5),route("b",avg=.5,time=99),"b"),
    (route("a",time=100),route("b",time=99),"b"),
    (route("a",no=1),route("b",severe=5),"b"),
    (route("a",complete=False),route("b",notices=("restriction",)),None),
])
def test_lexicographic_recommendation(a,b,winner):
    assert recommend([a,b])==winner
