"""Kleiner WebSocket-Client für Versuche (nur Textrahmen)."""
import socket, os, base64, struct, json, time, select
class WS:
    def __init__(self, host, port, pfad="/ws", origin="http://probe.test", timeout=5):
        self.s = socket.create_connection((host, port), timeout=timeout)
        k = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET {pfad} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {k}\r\nSec-WebSocket-Version: 13\r\nOrigin: {origin}\r\n\r\n").encode())
        b = b""
        while b"\r\n\r\n" not in b:
            t = self.s.recv(4096)
            if not t: break
            b += t
        self.kopf, _, self.puffer = b.partition(b"\r\n\r\n")
        self.status = int(self.kopf.split()[1]) if self.kopf else 0
        self.zu = None
    def send(self, m):
        d = (m if isinstance(m, str) else json.dumps(m)).encode(); n = len(d); mk = os.urandom(4)
        h = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", n))
        self.s.sendall(h + mk + bytes(c ^ mk[i % 4] for i, c in enumerate(d)))
    def _lies(self, n, frist):
        while len(self.puffer) < n:
            r, _, _ = select.select([self.s], [], [], max(0, frist - time.time()))
            if not r: return None
            t = self.s.recv(65536)
            if not t: self.zu = self.zu or (1006, "eof"); return None
            self.puffer += t
        d, self.puffer = self.puffer[:n], self.puffer[n:]
        return d
    def recv(self, timeout=2):
        """Nächste Textmeldung, None bei Zeitablauf oder Schluss (dann self.zu = (code, grund))."""
        frist = time.time() + timeout
        while True:
            h = self._lies(2, frist)
            if h is None: return None
            op, n = h[0] & 15, h[1] & 127
            if n == 126: n = struct.unpack(">H", self._lies(2, frist))[0]
            elif n == 127: n = struct.unpack(">Q", self._lies(8, frist))[0]
            d = self._lies(n, frist) if n else b""
            if d is None: return None
            if op == 1: return d.decode()
            if op == 8: self.zu = (struct.unpack(">H", d[:2])[0] if len(d) >= 2 else 1005, d[2:].decode(errors="replace")); return None
            if op == 9: self.s.sendall(bytes([0x8A, 0x80]) + os.urandom(4))
    def alle(self, timeout=0.5):
        l = []
        while (m := self.recv(timeout)) is not None: l.append(m)
        return l
    def close(self):
        try: self.s.close()
        except Exception: pass
def kennung(): return base64.urlsafe_b64encode(os.urandom(16)).decode().rstrip("=")
