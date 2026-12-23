"""Describe and sign a release for the app's updater (updater.rs).

    python3 scripts/release/sign.py ZIP VERSION PRIVATE_KEY.pem OUT_DIR

Writes update.json and update.sig (ECDSA P-256, r and s as hex). Refuses a key
inside this repository, and one that does not fit data/update-key.txt.
"""
import hashlib, json, pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parents[2]


def openssl(*args, data=None):
    return subprocess.run(["openssl", *args], input=data, check=True, capture_output=True).stdout


def public(key):
    """x and y as hex: the last 64 bytes of the public key's DER form."""
    return openssl("pkey", "-in", str(key), "-pubout", "-outform", "DER")[-64:].hex()


def raw(der):
    """A DER signature (SEQUENCE of two INTEGERs) as 32 + 32 bytes."""
    assert der[0] == 0x30
    i, out = 2, b""
    for _ in range(2):
        assert der[i] == 2
        n = der[i + 1]
        out += int.from_bytes(der[i + 2 : i + 2 + n], "big").to_bytes(32, "big")
        i += 2 + n
    return out


def main():
    zip_, version, key, out = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3]).resolve(), pathlib.Path(sys.argv[4])
    if root in key.parents:
        sys.exit("sign: the private key must not be inside the repository")
    if public(key) != (root / "app/src-tauri/data/update-key.txt").read_text().strip():
        sys.exit("sign: this key does not fit app/src-tauri/data/update-key.txt")
    body = zip_.read_bytes()
    text = json.dumps({"version": version, "file": zip_.name, "size": len(body), "sha256": hashlib.sha256(body).hexdigest()}).encode()
    (out / "update.json").write_bytes(text)
    (out / "update.sig").write_text(raw(openssl("dgst", "-sha256", "-sign", str(key), data=text)).hex() + "\n")
    print("sign: update.json and update.sig written")


if __name__ == "__main__":
    main()
