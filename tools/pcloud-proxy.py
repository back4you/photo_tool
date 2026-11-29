import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TARGET = (sys.argv[1] if len(sys.argv) > 1 else 'https://ewebdav.pcloud.com').rstrip('/')
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8090

HOP_BY_HOP = {
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailer', 'transfer-encoding', 'upgrade', 'content-length',
    'content-encoding', 'host', 'access-control-allow-origin',
    'access-control-allow-methods', 'access-control-allow-headers',
    'access-control-expose-headers', 'access-control-max-age',
}


class ProxyHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        sys.stderr.write('%s %s\n' % (self.command, self.path))

    def cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, MKCOL, PROPFIND, PROPPATCH, COPY, MOVE, OPTIONS, POST')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Depth, Overwrite, If, If-Match, If-None-Match, Destination, Timeout, X-Requested-With')
        self.send_header('Access-Control-Expose-Headers', 'DAV, Content-Length, Content-Type, Last-Modified, ETag, Location')
        self.send_header('Access-Control-Max-Age', '86400')

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors_headers()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def proxy(self):
        length = int(self.headers.get('Content-Length') or 0)
        body = self.rfile.read(length) if length else None
        url = TARGET + self.path
        req = urllib.request.Request(url, data=body, method=self.command)
        for key, value in self.headers.items():
            if key.lower() not in HOP_BY_HOP:
                req.add_header(key, value)
        status = 502
        data = b''
        resp_headers = []
        try:
            resp = urllib.request.urlopen(req, timeout=180)
            status = resp.status
            data = resp.read()
            resp_headers = list(resp.headers.items())
        except urllib.error.HTTPError as e:
            status = e.code
            data = e.read()
            resp_headers = list(e.headers.items())
        except Exception as e:
            status = 502
            data = ('proxy error: %s' % e).encode()
        self.send_response(status)
        self.cors_headers()
        for key, value in resp_headers:
            if key.lower() not in HOP_BY_HOP:
                self.send_header(key, value)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    do_GET = proxy
    do_HEAD = proxy
    do_PUT = proxy
    do_DELETE = proxy
    do_MKCOL = proxy
    do_PROPFIND = proxy
    do_PROPPATCH = proxy
    do_COPY = proxy
    do_MOVE = proxy
    do_POST = proxy


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', PORT), ProxyHandler)
    print('pCloud-CORS-Proxy: http://127.0.0.1:%d -> %s' % (PORT, TARGET), flush=True)
    server.serve_forever()
