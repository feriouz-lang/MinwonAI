import sys, re, shutil, webbrowser, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

ROOT = Path(sys.executable if getattr(sys, 'frozen', False) else __file__).resolve().parent
ENTRY = '/local_ai_v4.12/local_ai_test_cpu_v3_48.html'
URL = 'http://127.0.0.1:5501' + ENTRY

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs':'text/javascript', '.js':'text/javascript', '.wasm':'application/wasm', '.gguf':'application/octet-stream', '.onnx':'application/octet-stream'}
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()
    def send_head(self):
        self.remaining = None
        path = Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(ROOT) or path.is_dir():
            self.send_error(403); return None
        if not path.is_file():
            self.send_error(404); return None
        try:
            f = path.open('rb')
        except OSError:
            self.send_error(403); return None
        size = path.stat().st_size
        start, end = 0, size-1
        r = self.headers.get('Range')
        if r:
            m = re.fullmatch(r'bytes=(\d*)-(\d*)', r.strip())
            if m and (m[1] or m[2]):
                if m[1]:
                    start = int(m[1]); end = min(end, int(m[2])) if m[2] else end
                else:
                    start = max(0, size-int(m[2]))
            if not m or not (m[1] or m[2]) or start > end or start >= size:
                f.close(); self.send_response(416); self.send_header('Content-Range', f'bytes */{size}'); self.send_header('Content-Length','0'); self.end_headers(); return None
        self.send_response(206 if r else 200)
        self.send_header('Content-Type', self.guess_type(str(path)))
        self.remaining = end-start+1
        self.send_header('Content-Length', str(self.remaining))
        if r: self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers(); f.seek(start); return f
    def copyfile(self, source, outputfile):
        try:
            while self.remaining:
                data = source.read(min(self.remaining, 1024*1024))
                if not data: break
                outputfile.write(data); self.remaining -= len(data)
        except (BrokenPipeError, ConnectionResetError): pass

if __name__ == '__main__':
    if not (ROOT / ENTRY.lstrip('/')).is_file():
        print('Application HTML not found. Place launcher in submission root.'); input('Press Enter to exit.'); sys.exit(1)
    try:
        server = ThreadingHTTPServer(('127.0.0.1', 5501), partial(Handler, directory=str(ROOT)))
    except OSError as e:
        print('Cannot start server. Close Live Server or another launcher on port 5501.', e); input('Press Enter to exit.'); sys.exit(1)
    print('Minwon ON | Local server running:', URL, '\nKeep this window open. Ctrl+C to stop.')
    threading.Timer(0.5, lambda: webbrowser.open(URL)).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
