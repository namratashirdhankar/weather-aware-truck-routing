from datetime import datetime, timezone, timedelta
import re
from rest_framework import serializers

class LocationSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=150)
    coordinate = serializers.ListField(
        child=serializers.FloatField(), min_length=2, max_length=2, required=False)
    def validate_coordinate(self, c):
        if not -180<=c[0]<=180 or not -90<=c[1]<=90:
            raise serializers.ValidationError("Expected longitude and latitude.")
        return c

class TripSerializer(serializers.Serializer):
    origin = LocationSerializer()
    destination = LocationSerializer()
    departure_time = serializers.CharField()
    load_weight_lbs = serializers.IntegerField(min_value=0,max_value=200000)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10,25,50],default=25)
    def validate_departure_time(self, text):
        try:
            value = datetime.fromisoformat(text.replace("Z","+00:00"))
            if value.tzinfo is None or value.utcoffset() is None:
                raise ValueError
            value = value.astimezone(timezone.utc)
        except (ValueError,OverflowError):
            raise serializers.ValidationError("Use ISO 8601 with an explicit timezone.")
        now = datetime.now(timezone.utc)
        if value < now-timedelta(minutes=10) or value > now+timedelta(days=6):
            raise serializers.ValidationError("Departure must be within the next six days.")
        return value
