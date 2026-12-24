from django.urls import path
from rest_framework.decorators import api_view
from rest_framework.response import Response

@api_view(["GET"])
def health(request):
    from django.conf import settings
    return Response({"status": "ok", "mode": settings.ROUTING_MODE})

urlpatterns = [path("api/health/", health)]
