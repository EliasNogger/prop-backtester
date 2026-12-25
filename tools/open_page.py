"""Opens the dashboard in the browser as soon as its server answers. start.bat and start.sh run this next to the server. NO_BROWSER=1 leaves it out."""
import os, time, urllib.request, webbrowser
URL = f"http://127.0.0.1:{os.environ.get('PORT') or 8140}"
for _ in range(0 if os.environ.get("NO_BROWSER") else 600):
    try: urllib.request.urlopen(URL, timeout=2).close(); webbrowser.open(URL); break
    except OSError: time.sleep(1)
