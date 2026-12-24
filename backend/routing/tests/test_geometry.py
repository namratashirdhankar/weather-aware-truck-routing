import pytest
from routing.services.geometry import Route,Section,RoutePath,interpolate

def test_checkpoints_follow_route_geometry_and_eta():
    path=RoutePath(Route("r",[
        Section([(0,0),(1,0),(1,1)],100,7200),
        Section([(1,1),(2,1)],25,900),
    ]))
    assert path.samples(25)==[0,25,50,75,100,125]
    assert path.point(50)[0]==pytest.approx((1,0),abs=1e-6)
    assert path.point(50)[1]==pytest.approx(3600)
    assert path.point(112.5)[0]==pytest.approx((1.5,1))
    assert path.point(112.5)[1]==pytest.approx(7650)
    assert path.slice(25,75)[1]==(1,0)
    assert path.point(125)[1]==8100

def test_tail_and_short_route():
    p=RoutePath(Route("r",[Section([(0,0),(.5,0)],37,100)]))
    assert p.samples(25)==[0,25,37]
    assert p.samples(50)==[0,37]
    assert p.point(37)==((.5,0),100)

def test_antimeridian():
    assert interpolate((179,0),(-179,0),.5)==(-180,0)

def test_invalid_geometry():
    with pytest.raises(ValueError):
        RoutePath(Route("r",[Section([(1,1),(1,1)],10,100)]))
