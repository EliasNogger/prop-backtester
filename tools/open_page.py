"""Used by start.bat and start.sh. "python open_page.py port" prints the first free address from 8140 on. Without "port" it opens the dashboard in the browser as soon as its server answers; NO_BROWSER=1 leaves that out."""
import os, socket, sys, time, urllib.request, webbrowser
def free(port):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE if os.name == 'nt' else socket.SO_REUSEADDR, 1)
        try: s.bind(('127.0.0.1', port)); return True
        except OSError: return False
if sys.argv[1:] == ['port']: print(next((p for p in range(8140, 8200) if free(p)), 8140)); sys.exit()
URL = f"http://127.0.0.1:{os.environ.get('PORT') or 8140}"
for _ in range(0 if os.environ.get("NO_BROWSER") else 600):
    try: urllib.request.urlopen(URL, timeout=2).close(); webbrowser.open(URL); break
    except OSError: time.sleep(1)
