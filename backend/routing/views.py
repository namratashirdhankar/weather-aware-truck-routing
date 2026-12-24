from datetime import datetime, timezone
from django.conf import settings
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from .serializers import TripSerializer
from .services.analysis import analyze
from .services.providers import geocode, DEMO_LOCATIONS, ProviderError, ValidationError

class AnalyzeThrottle(AnonRateThrottle):
    scope = "analyze"

@api_view(["GET"])
def locations(request):
    q = request.query_params.get("q","").strip()
    if not 2<=len(q)<=150:
        return Response({"results":[]})
    try:
        options = ([item for item in DEMO_LOCATIONS if q.casefold() in item["label"].casefold()]
                   if settings.ROUTING_MODE=="demo" else geocode(q))
        return Response({"results":options})
    except ProviderError as exc:
        return Response({"detail":str(exc)},status=502)

@api_view(["POST"])
@throttle_classes([AnalyzeThrottle])
def route_analysis(request):
    serializer = TripSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    if settings.ROUTING_MODE not in ("demo","live"):
        return Response({"detail":"Invalid server routing mode."},status=503)
    try:
        return Response(analyze(serializer.validated_data, datetime.now(timezone.utc), demo=settings.ROUTING_MODE=="demo"))
    except ValidationError as exc:
        return Response({"detail":str(exc)},status=400)
    except ProviderError as exc:
        return Response({"detail":str(exc)},status=502)
