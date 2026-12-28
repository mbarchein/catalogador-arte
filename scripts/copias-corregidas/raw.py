"""The photograph inside a camera RAW master (RF-421, RF-422).

A port of `app/src/lib/raw.ts`: walk the file looking for complete JPEG streams, largest
first, and take the orientation from the RAW when the JPEG does not carry its own. The
framing stored in the row was measured over THAT photograph, so the corrected copy has to
start from the same one. Pillow must never be given the RAW itself: it opens several of
them as a TIFF and answers with a thumbnail.

Standard library only, like `color_chain.py`.
"""

from __future__ import annotations

import struct

# The same list as RAW_EXTENSIONS in raw.ts; a test compares the two.
RAW_EXTENSIONS = frozenset(
    "3fr arw cr2 cr3 crw dcr dng erf fff gpr iiq kdc mef mos mrw nef nrw orf pef raf raw "
    "rw2 rwl sr2 srf srw x3f".split()
)

TIFF_MAGIC = {42, 0x4F52, 0x5352, 0x55}
CR3_HEADER_BYTES = 262_144


def is_raw_name(name: str | None) -> bool:
    if not name or "." not in name:
        return False
    return name.rsplit(".", 1)[1].lower() in RAW_EXTENSIONS


def _jpeg_at(data: bytes, start: int) -> tuple[int, int, int] | None:
    """`(end, width, height)` of the JPEG at `start`. Lossless ones are sensor data: None."""
    width = height = 0
    scanned = False
    p = start + 2
    while p + 1 < len(data):
        if data[p] != 0xFF:
            if not scanned:
                return None
            p = data.find(b"\xff", p)
            if p < 0:
                return None
            continue
        marker = data[p + 1]
        if marker == 0xFF:
            p += 1
            continue
        if marker == 0x00 or 0xD0 <= marker <= 0xD7:
            if not scanned:
                return None
            p += 2
            continue
        if marker == 0xD9:
            return (p + 2, width, height) if scanned and width and height else None
        if marker == 0xD8 or p + 3 >= len(data):
            return None
        size = int.from_bytes(data[p + 2 : p + 4], "big")
        if size < 2 or p + 2 + size > len(data):
            return None
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            if marker > 0xC2 or size < 8 or data[p + 4] != 8:
                return None
            height, width = struct.unpack(">HH", data[p + 5 : p + 9])
        if marker == 0xDA:
            if width == 0:
                return None
            scanned = True
        p += 2 + size
    return None


def _tiff_orientation(data: bytes, base: int) -> int | None:
    """Tag 0x0112 of the IFD0 of the TIFF header at `base`."""
    order = {b"II": "<", b"MM": ">"}.get(data[base : base + 2])
    if order is None or base + 8 > len(data):
        return None
    magic, offset = struct.unpack(order + "HI", data[base + 2 : base + 8])
    start = base + offset
    if magic not in TIFF_MAGIC or offset < 8 or start + 2 > len(data):
        return None
    (entries,) = struct.unpack(order + "H", data[start : start + 2])
    for i in range(entries):
        entry = data[start + 2 + i * 12 : start + 14 + i * 12]
        if len(entry) < 12:
            return None
        tag, kind = struct.unpack(order + "HH", entry[:4])
        if tag == 0x0112 and kind == 3:
            (value,) = struct.unpack(order + "H", entry[8:10])
            return value if 1 <= value <= 8 else None
    return None


def _container_orientation(data: bytes) -> int:
    direct = _tiff_orientation(data, 0)
    if direct is not None:
        return direct
    box = data.find(b"CMT1", 0, CR3_HEADER_BYTES)  # CR3 keeps its IFD0 in this box
    return (_tiff_orientation(data, box + 4) if box >= 0 else None) or 1


def _own_orientation(jpeg: bytes) -> int | None:
    """The orientation the JPEG itself declares, from its first Exif segment."""
    p = 2
    while p + 4 <= len(jpeg) and jpeg[p] == 0xFF and jpeg[p + 1] != 0xDA:
        if jpeg[p + 1] == 0xE1 and jpeg[p + 4 : p + 10] == b"Exif\0\0":
            return _tiff_orientation(jpeg, p + 10)
        p += 2 + int.from_bytes(jpeg[p + 2 : p + 4], "big")
    return None


def _with_orientation(jpeg: bytes, orientation: int) -> bytes:
    tiff = b"MM\0*\0\0\0\x08\0\x01" + struct.pack(">HHIHH", 0x0112, 3, 1, orientation, 0)
    payload = b"Exif\0\0" + tiff + b"\0\0\0\0"
    return jpeg[:2] + b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload + jpeg[2:]


def photographs(data: bytes) -> list[bytes]:
    """The JPEGs inside the RAW, largest first and with their orientation. Maybe none."""
    found: list[tuple[int, int, int, int]] = []
    p = data.find(b"\xff\xd8\xff")
    while p >= 0:
        jpeg = _jpeg_at(data, p)
        if jpeg:
            found.append((p, *jpeg))
        p = data.find(b"\xff\xd8\xff", jpeg[0] if jpeg else p + 1)
    found.sort(key=lambda item: -item[2] * item[3])

    container = _container_orientation(data)
    result = []
    for start, end, width, height in found[:3]:
        jpeg_bytes = data[start:end]
        if _own_orientation(jpeg_bytes) is None:
            # Already tall: the camera turned it, and turning it again would lay it down.
            turned = 1 if container >= 5 and height > width else container
            jpeg_bytes = _with_orientation(jpeg_bytes, turned)
        result.append(jpeg_bytes)
    return result
