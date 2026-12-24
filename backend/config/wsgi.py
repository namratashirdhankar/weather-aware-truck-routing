import os
from pathlib import Path
from django.core.wsgi import get_wsgi_application
from whitenoise import WhiteNoise

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
application = get_wsgi_application()
# In the production image, Vite output is served on the same origin as the API.
public = Path(__file__).resolve().parent.parent / "public"
if public.is_dir():
    application = WhiteNoise(application, root=str(public), index_file=True)
