"""Runs the game: http://localhost:8000 on this PC, https://<PC address>:8000 for the Quest."""
import datetime, functools, http.server, ipaddress, pathlib, socket, ssl, sys, threading, urllib.request

PC_IP = sys.argv[1] if len(sys.argv) > 1 else "192.168.0.161"
PORT = 8000
ROOT = pathlib.Path(__file__).resolve().parent
LIB = ROOT / "vendor" / "three.module.js"
URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js"
CERTS = pathlib.Path.home() / ".tdtc-certs"  # outside the game folder, so it is never served

def make_certificate(ip=PC_IP, folder=CERTS):
    """A local certificate authority (made once) and a server certificate for this address."""
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
    except ImportError:
        sys.exit("One free package is needed. Run:  py -m pip install cryptography")
    folder.mkdir(exist_ok=True)
    ca_file, ca_key_file = folder / "tdtc-ca.crt", folder / "tdtc-ca.key"
    cert_file, key_file = folder / f"server-{ip}.crt", folder / f"server-{ip}.key"
    now = datetime.datetime.now(datetime.timezone.utc)
    day = datetime.timedelta(days=1)

    def named(text):
        return x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, text)])

    def save_key(path, key):
        path.write_bytes(key.private_bytes(serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))

    def usage(**on):
        names = ["digital_signature", "content_commitment", "key_encipherment", "data_encipherment",
                 "key_agreement", "key_cert_sign", "crl_sign", "encipher_only", "decipher_only"]
        return x509.KeyUsage(**{n: on.get(n, False) for n in names})

    def builder(subject, issuer, key, days):
        return (x509.CertificateBuilder().subject_name(subject).issuer_name(issuer)
                .public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now - day).not_valid_after(now + days * day)
                .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), False))

    def read_cert(path, key):
        """The saved certificate, if it is readable, in date and belongs to this key."""
        try:
            cert = x509.load_pem_x509_certificate(path.read_bytes())
            same = cert.public_key().public_numbers() == key.public_key().public_numbers()
            return cert if same and cert.not_valid_after_utc > now + day else None
        except (OSError, ValueError):
            return None

    def read_key(path):
        try:
            return serialization.load_pem_private_key(path.read_bytes(), None)
        except (OSError, ValueError):
            return None

    ca_name = named("The Day They Came local CA")
    ca_key = read_key(ca_key_file)
    if ca_key is None:
        ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        save_key(ca_key_file, ca_key)
    ca = read_cert(ca_file, ca_key)
    if ca is None:  # missing or wrong: rebuild it from the CA private key
        # Safety limit: this authority can only vouch for home-network addresses and this PC
        private = ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12", "127.0.0.0/8"]
        allowed = [x509.IPAddress(ipaddress.ip_network(n)) for n in private] + [x509.DNSName("localhost")]
        ca = (builder(ca_name, ca_name, ca_key, 825)
              .add_extension(x509.BasicConstraints(ca=True, path_length=0), True)
              .add_extension(usage(key_cert_sign=True, crl_sign=True), True)
              .add_extension(x509.NameConstraints(allowed, None), True)
              .sign(ca_key, hashes.SHA256()))
        ca_file.write_bytes(ca.public_bytes(serialization.Encoding.PEM))
        print("Created CA certificate:", ca_file)

    address = ipaddress.ip_address(ip)
    key = read_key(key_file)
    cert = read_cert(cert_file, key) if key else None
    if cert is not None:
        try:
            cert.verify_directly_issued_by(ca)
            san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
            if address not in san.get_values_for_type(x509.IPAddress):
                cert = None
        except Exception:  # signed by a different CA
            cert = None
    if cert is None:
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        san = [x509.IPAddress(address), x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
               x509.DNSName("localhost")]
        cert = (builder(named(ip), ca_name, key, 397)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), True)
                .add_extension(usage(digital_signature=True, key_encipherment=True), True)
                .add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]), False)
                .add_extension(x509.SubjectAlternativeName(san), False)
                .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), False)
                .sign(ca_key, hashes.SHA256()))
        cert_file.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
        save_key(key_file, key)

    missing = [str(f) for f in (ca_file, ca_key_file, cert_file, key_file) if not f.is_file() or not f.stat().st_size]
    if missing:
        sys.exit("Certificate files are missing, so HTTPS was not started:\n" + "\n".join(missing)
                 + "\nCheck your antivirus history and folder permissions.")
    return cert_file, key_file

def public_certificate(folder=CERTS):
    """Use public.crt whenever it exists: (name, cert, key). Never silently swap in another one."""
    cert, key = folder / "public.crt", folder / "public.key"
    if not cert.exists() and not key.exists():
        return None
    if not (cert.is_file() and key.is_file()):
        sys.exit(f"Both {cert} and {key} are needed. Run setup-public-cert.ps1 again.")
    try:
        from cryptography import x509
    except ImportError:
        sys.exit("Run:  py -m pip install cryptography")
    try:
        chain = x509.load_pem_x509_certificates(cert.read_bytes())
    except ValueError:
        sys.exit(f"{cert} is not a readable PEM certificate.")
    leaf = chain[0]
    try:
        names = leaf.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.DNSName)
    except x509.ExtensionNotFound:
        names = []
    usable = [n for n in names if not n.startswith("*")]
    note = folder / "public-name.txt"
    wanted = note.read_bytes().replace(b"\0", b"").decode("ascii", "ignore").strip().lower() if note.is_file() else ""
    if not usable or (wanted and wanted not in names):
        sys.exit(f"public.crt is for {names or 'no host name'}, not {wanted or 'a host name'}.")
    name = wanted or usable[0]
    now = datetime.datetime.now(datetime.timezone.utc)
    issuer = leaf.issuer.rfc4514_string()
    print(f"Certificate name:  {', '.join(names)}\nIssued by:         {issuer}\n"
          f"Valid:             {leaf.not_valid_before_utc:%d %b %Y} to {leaf.not_valid_after_utc:%d %b %Y}\n"
          f"Chain:             {len(chain)} certificate(s)")
    if not leaf.not_valid_before_utc <= now <= leaf.not_valid_after_utc:
        sys.exit("The certificate is out of date (check the PC clock too). Run setup-public-cert.ps1 again.")
    if "STAGING" in issuer.upper() or "The Day They Came" in issuer:
        sys.exit("This is a test or local certificate, which the Quest will not trust. Run setup-public-cert.ps1.")
    if len(chain) < 2:
        print("WARNING: the intermediate certificate is missing. public.crt should be the FULL chain.")
    return name, cert, key

def check_name(name):
    try:
        found = socket.gethostbyname(name)
    except OSError:
        found = None
    if found != PC_IP:
        print(f"WARNING: {name} gives {found or 'no address'} on this network, not {PC_IP}.\n"
              "Check the address on duckdns.org. If it is right, your router may be blocking it.")

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def send_head(self):
        # never hand out private keys, wherever a copy might end up
        if self.translate_path(self.path).lower().rstrip(". ").endswith((".key", ".pem")):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # re-check for updated files
        super().end_headers()

class SecureServer(http.server.ThreadingHTTPServer):
    """HTTPS for the Quest. A plain http:// visit on the same port is sent to https://."""
    def __init__(self, address, handler, context, name):
        self.context, self.name, self.seen = context, name, set()
        super().__init__(address, handler)

    def finish_request(self, sock, address):
        sock.settimeout(30)
        first = sock.recv(1, socket.MSG_PEEK)
        if not first:
            return
        if first != b"\x16":  # not a TLS handshake
            sock.recv(4096)
            sock.sendall(f"HTTP/1.1 301 Moved Permanently\r\nLocation: https://{self.name}:{self.server_port}/\r\n"
                         "Content-Length: 0\r\nConnection: close\r\n\r\n".encode())
            print(f"{address[0]} used http:// and was sent to https://{self.name}:{self.server_port}/")
            return
        secure = self.context.wrap_socket(sock, server_side=True)
        try:
            if address[0] not in self.seen:
                self.seen.add(address[0])
                print(f"Secure connection from {address[0]} ({secure.version()})")
            self.RequestHandlerClass(secure, address, self)
        finally:
            secure.close()

    def handle_error(self, request, address):
        error = sys.exc_info()[1]
        if isinstance(error, ssl.SSLError):
            print(f"{address[0]} did not accept the secure connection: {error.reason}. "
                  f"It must open exactly https://{self.name}:{self.server_port}")
        elif not isinstance(error, (ConnectionError, TimeoutError)):
            super().handle_error(request, address)

def self_test(name):
    """Checks the running server the way a browser would, using this PC's trusted roots."""
    try:
        with socket.create_connection((PC_IP, PORT), 5) as raw:
            with ssl.create_default_context().wrap_socket(raw, server_hostname=name) as tls:
                tls.sendall(b"HEAD / HTTP/1.0\r\n\r\n")
                tls.recv(100)
        print("Self-test:         passed (name and chain verify on this PC)")
    except (OSError, ssl.SSLError) as error:
        print(f"Self-test:         FAILED - {error}")

def main():
    if not LIB.exists():
        print("Downloading Three.js (needs internet this one time)...")
        data = urllib.request.urlopen(URL, timeout=60).read()
        LIB.parent.mkdir(exist_ok=True)
        LIB.write_bytes(data)

    handler = functools.partial(Handler, directory=str(ROOT))
    local = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    print(f"On this PC:    http://localhost:{PORT}")

    public = public_certificate()
    if public:
        name, cert, key = public
        check_name(name)
    else:
        name = PC_IP
        cert, key = make_certificate()
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    try:
        context.load_cert_chain(cert, key)
    except (ssl.SSLError, OSError) as error:
        sys.exit(f"The certificate could not be loaded ({error}). Run setup-public-cert.ps1 again.")
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    try:
        wifi = SecureServer((PC_IP, PORT), handler, context, name)
    except OSError as error:
        sys.exit(f"Could not listen on {PC_IP}:{PORT} ({error}). Is an old server still running? Check ipconfig.")
    print(f"Listening on:      {PC_IP}:{PORT}")
    print(f"Certificate:   {cert}")
    print(f"On the Quest:  https://{name}:{PORT}   (Ctrl+C to stop)")
    if not public:
        print("The Quest will show a warning for this one. See QUEST-SETUP.md.")
    threading.Thread(target=wifi.serve_forever, daemon=True).start()
    if public:
        self_test(name)
    try:
        local.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    main()
