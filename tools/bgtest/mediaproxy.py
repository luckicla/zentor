# Stand-in for LocalServer.handleMedia: a second port that serves /audio/ with
# CORS for the page's origin (or without, with NOCORS=1, to test the fallback).
import http.server, socketserver, sys, os, urllib.request
MAIN = 'http://127.0.0.1:47811'; PORT = int(sys.argv[1]); NOCORS = os.environ.get('NOCORS') == '1'
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def cors(self):
        o = self.headers.get('Origin')
        if o == MAIN and not NOCORS:
            self.send_header('Access-Control-Allow-Origin', o); self.send_header('Access-Control-Allow-Credentials', 'true')
    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.send_header('Access-Control-Allow-Headers', 'range'); self.end_headers()
    def do_GET(self):
        if not self.path.startswith('/audio/'): self.send_response(404); self.cors(); self.end_headers(); return
        req = urllib.request.Request(MAIN + self.path)
        if self.headers.get('Range'): req.add_header('Range', self.headers['Range'])
        try: r = urllib.request.urlopen(req)
        except urllib.error.HTTPError as e: r = e
        self.send_response(r.status if hasattr(r,'status') else r.code); self.cors()
        for k in ('Content-Type','Content-Length','Content-Range','Accept-Ranges'):
            if r.headers.get(k): self.send_header(k, r.headers[k])
        self.send_header('Connection','close'); self.end_headers()
        try:
            while True:
                b = r.read(65536)
                if not b: break
                self.wfile.write(b)
        except Exception: pass
class S(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True
S(('127.0.0.1', PORT), H).serve_forever()
