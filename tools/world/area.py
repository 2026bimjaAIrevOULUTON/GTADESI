"""What part of the planet to build, and how it maps to game metres."""
import math

RELEASE = "2026-12-16.0"                # Overture release
BBOX = (76.95, 28.38, 77.50, 28.76)     # west, south, east, north: Delhi, Noida, Gurgaon
PLACES_BBOX = (77.30, 28.49, 77.44, 28.645)   # Noida
ORIGIN = (77.3845, 28.5665)             # lon, lat of game 0,0: Sector 76, Noida
TILE = 500                              # metres
REGION = 4                              # tiles per side in one data file (2 km)
TERRAIN_ZOOM = 11
TERRAIN_STEP = 250                      # metres between ground heights

KX = 111320 * math.cos(math.radians(ORIGIN[1]))
KY = 110900.0


def to_xz(lon, lat):
    """x east, z south."""
    return (lon - ORIGIN[0]) * KX, (ORIGIN[1] - lat) * KY


def to_lonlat(x, z):
    return ORIGIN[0] + x / KX, ORIGIN[1] - z / KY


def _px(lon, lat):
    n = 2 ** TERRAIN_ZOOM * 256
    s = math.asinh(math.tan(math.radians(lat)))
    return (lon + 180) / 360 * n, (1 - s / math.pi) / 2 * n


def terrain_tiles():
    x0, y0 = _px(BBOX[0] - 0.05, BBOX[3] + 0.05)
    x1, y1 = _px(BBOX[2] + 0.05, BBOX[1] - 0.05)
    return range(int(x0 // 256), int(x1 // 256) + 1), range(int(y0 // 256), int(y1 // 256) + 1)


def terrain_pixel(lon, lat):
    xs, ys = terrain_tiles()
    x, y = _px(lon, lat)
    return x - xs[0] * 256, y - ys[0] * 256
