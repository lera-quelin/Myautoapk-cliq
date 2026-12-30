#!/usr/bin/env python3
"""
Active android:extractNativeLibs="true" dans le AndroidManifest.xml binaire (AXML)
d'un APK ARM afin que Facebook SoLoader trouve libreactnative.so dans lib/arm64/
au lieu de chercher uniquement dans base.apk!/lib/x86_64/ sous libndk_translation.
"""

import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

AXML_RES_STRING_POOL = 0x0001
AXML_RES_XML_RESOURCE_MAP = 0x0180
AXML_RES_XML_START_ELEMENT = 0x0102
RES_ID_EXTRACT_NATIVE_LIBS = 0x010104EA
TYPE_INT_BOOLEAN = 0x12


def _read_string_pool(data: bytes, offset: int, size: int) -> list[str]:
    hdr_size, _csize, string_count, _style_count, flags, strings_start, _styles_start = struct.unpack_from(
        "<HIIIIII", data, offset + 2
    )
    is_utf8 = bool(flags & (1 << 8))
    base = offset + strings_start
    result: list[str] = []
    for i in range(string_count):
        str_off = struct.unpack_from("<I", data, offset + hdr_size + i * 4)[0]
        pos = base + str_off
        if is_utf8:
            # skip utf16 char len
            b = data[pos]
            pos += 2 if (b & 0x80) else 1
            # read utf8 byte len
            b = data[pos]
            if b & 0x80:
                byte_len = ((b & 0x7F) << 8) | data[pos + 1]
                pos += 2
            else:
                byte_len = b
                pos += 1
            result.append(data[pos : pos + byte_len].decode("utf-8", errors="replace"))
        else:
            u16_len = struct.unpack_from("<H", data, pos)[0]
            if u16_len & 0x8000:
                u16_len = ((u16_len & 0x7FFF) << 16) | struct.unpack_from("<H", data, pos + 2)[0]
                pos += 4
            else:
                pos += 2
            result.append(data[pos : pos + u16_len * 2].decode("utf-16le", errors="replace"))
    return result


def patch_axml_extract_native_libs(manifest_bytes: bytes) -> tuple[bytes, str]:
    buf = bytearray(manifest_bytes)
    magic, _hdr_size, file_size = struct.unpack_from("<HHI", buf, 0)
    if magic != 0x0003:
        return bytes(buf), "not_axml"

    strings: list[str] = []
    res_map: list[int] = []
    target_indices: set[int] = set()
    offset = 8
    changed = False
    status = "attr_not_found"

    while offset < min(file_size, len(buf)):
        ctype, chdr_size, csize = struct.unpack_from("<HHI", buf, offset)
        if csize == 0:
            break

        if ctype == AXML_RES_STRING_POOL:
            strings = _read_string_pool(buf, offset, csize)
            for idx, s in enumerate(strings):
                if s == "extractNativeLibs":
                    target_indices.add(idx)

        elif ctype == AXML_RES_XML_RESOURCE_MAP:
            count = (csize - chdr_size) // 4
            res_map = list(struct.unpack_from(f"<{count}I", buf, offset + chdr_size))
            for idx, rid in enumerate(res_map):
                if rid == RES_ID_EXTRACT_NATIVE_LIBS:
                    target_indices.add(idx)

        elif ctype == AXML_RES_XML_START_ELEMENT:
            _ns, name_idx, attr_start, attr_size, attr_count = struct.unpack_from(
                "<IIHHH", buf, offset + chdr_size
            )
            elem_name = strings[name_idx] if name_idx < len(strings) else ""
            if elem_name == "application":
                attrs_base = offset + chdr_size + attr_start
                for i in range(attr_count):
                    aoff = attrs_base + i * attr_size
                    _a_ns, a_name_idx, _a_raw, _a_sz, _a_res0, a_type, a_data = struct.unpack_from(
                        "<IIIHBBI", buf, aoff
                    )
                    if a_name_idx in target_indices:
                        if a_type == TYPE_INT_BOOLEAN and a_data == 0xFFFFFFFF:
                            status = "already_true"
                        else:
                            struct.pack_into("<BBI", buf, aoff + 14, 0, TYPE_INT_BOOLEAN, 0xFFFFFFFF)
                            changed = True
                            status = f"patched_true (was type=0x{a_type:02x} data=0x{a_data:08x})"
                break

        offset += csize

    return (bytes(buf) if changed else manifest_bytes), status


def _find_sdk_tool(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    sdk_root = Path("/usr/local/lib/android/sdk/build-tools")
    if sdk_root.exists():
        matches = sorted(sdk_root.glob(f"*/{name}"))
        if matches:
            return str(matches[-1])
    return None


def repack_and_sign_apk(src_apk: Path, dst_apk: Path) -> int:
    with zipfile.ZipFile(src_apk, "r") as zin:
        manifest_raw = zin.read("AndroidManifest.xml")
        patched_manifest, status = patch_axml_extract_native_libs(manifest_raw)
        print(f"[patch_extract_native_libs] Statut AXML : {status}", flush=True)

        if not status.startswith("patched_true"):
            if status == "already_true":
                shutil.copy2(src_apk, dst_apk)
                return 0
            print("[patch_extract_native_libs] Attribut extractNativeLibs absent — copie sans modification.", flush=True)
            shutil.copy2(src_apk, dst_apk)
            return 0

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            unsigned_apk = tmp / "unsigned.apk"
            aligned_apk = tmp / "aligned.apk"
            ks_path = tmp / "debug.keystore"

            with zipfile.ZipFile(unsigned_apk, "w") as zout:
                for info in zin.infolist():
                    if info.filename.startswith("META-INF/") and info.filename.upper().endswith(
                        (".SF", ".RSA", ".DSA", ".EC", "MANIFEST.MF")
                    ):
                        continue
                    data = patched_manifest if info.filename == "AndroidManifest.xml" else zin.read(info.filename)
                    out_info = zipfile.ZipInfo(info.filename, date_time=info.date_time)
                    out_info.compress_type = info.compress_type
                    out_info.external_attr = info.external_attr
                    zout.writestr(out_info, data)

            zipalign = _find_sdk_tool("zipalign")
            apksigner = _find_sdk_tool("apksigner")
            keytool = shutil.which("keytool")
            if not (zipalign and apksigner and keytool):
                raise RuntimeError(f"Outils SDK manquants : zipalign={zipalign}, apksigner={apksigner}, keytool={keytool}")

            subprocess.run([zipalign, "-f", "-p", "4", str(unsigned_apk), str(aligned_apk)], check=True)
            subprocess.run(
                [
                    keytool, "-genkeypair", "-v",
                    "-keystore", str(ks_path),
                    "-storepass", "android",
                    "-keypass", "android",
                    "-alias", "androiddebugkey",
                    "-keyalg", "RSA",
                    "-keysize", "2048",
                    "-validity", "365",
                    "-dname", "CN=Android Debug,O=Android,C=US",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            subprocess.run(
                [
                    apksigner, "sign",
                    "--ks", str(ks_path),
                    "--ks-pass", "pass:android",
                    "--key-pass", "pass:android",
                    "--out", str(dst_apk),
                    str(aligned_apk),
                ],
                check=True,
            )
            print(f"[patch_extract_native_libs] APK réaligné et signé -> {dst_apk}", flush=True)
            return 0


def main() -> int:
    if len(sys.argv) != 3:
        print(f"Usage: {sys.argv[0]} <input.apk> <output.apk>", file=sys.stderr)
        return 2
    return repack_and_sign_apk(Path(sys.argv[1]), Path(sys.argv[2]))


if __name__ == "__main__":
    sys.exit(main())
