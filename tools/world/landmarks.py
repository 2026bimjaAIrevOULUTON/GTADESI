"""Noida's well-known places. Shapes and positions come from the open map. Heights, fronts and
decoration are guesses unless noted. Names are INVENTED on purpose: the story puts crime in these
places, so no real mall, club or shop name goes on a sign. Edit NAMES to match the script.
"""
NAMES = {                       # key: sign, second line
    "mall75": ("JHOOMAR MALL", "झूमर मॉल"),
    "clubs38": ("RAAT BAGH", "रात बाग़"),
    "mall18": ("MAHASAGAR MALL", "महासागर मॉल"),
    "market18": ("ATHARAH BAZAAR", "अठारह बाज़ार"),
    "finance18": ("KISHT MITRA FINANCE", "क़िस्त मित्र"),
    "oldmall": ("PURANI RAUNAQ", "SHOPS · CINEMA"),
    "smallmall": ("TARANG PLAZA", "तरंग"),
    "tower18": ("SHIKHAR ONE", ""),
    "mall32": ("NAGAR CHOWK MALL", "नगर चौक"),
    "it62a": ("LATTU TECH", ""),
    "it62b": ("BAHUT BADA DATA", ""),
    "it62c": ("PING TOWER", ""),
    "round62": ("KAL KARENGE CONSULTING", ""),
    "hospital62": ("SANJEEVAN HOSPITAL", "EMERGENCY 24 HOURS"),
    "cafe45": ("AADHA CUP", "आधा कप"),
    "tallest": ("AKASH SHIKHA", ""),
}
CLUBS = ["DO BAJE", "TOTA ROOM", "KOHRA BAR", "CHHAT PE", "OONCHI AWAAZ", "SIDE EFFECT", "LAST LOCAL", "PAANCHVI MANZIL", "BIJLI GHAR", "NAAGIN LOUNGE"]
# Sector 76 market boards: name, and a point just in front of the wall it hangs on
SHOPS = [
    ("AADHA INCH TAILORS", -322, 12), 
    ("DO COPY PHOTOSTAT", -284, 9), ("GEYSER WALA", -270, 8), ("ZERO DUE MOBILE REPAIR", -222, 4), ("DHOBI DRY CLEANERS", -205, 3),
    ("THANDA DOODH DAIRY", -180, -192), ("GARAM SAMOSA CORNER", -160, -186), ("RAAT RANI CHEMIST", -150, -207),
]
# The mission code has its own boutique, flower stall and tailor at x -232 to -260; keep clear of them.
STALLS = [("MOMO NO. 7", -291, 7.3, 3.06), ("CHAAR CHAI", -284, 6.8, 3.06)]       # carts on the pavement: name, x, z, heading

# key, sector, x, z (any point on the mapped building), kind, height in metres, a point in front of the sign
PLACES = [
    ("mall75", 75, -512, -765, "arcade", 24, (-440, -765)),
    ("clubs38", 38, -6170, 200, "mall", 22, (-6120, 60)),
    ("mall18", 18, -6192, -79, "mall", 28, (-6060, -20)),
    ("oldmall", 38, -5721, -122, "mall", 21, (-5830, -190)),
    ("smallmall", 18, -6012, -161, "mall", 22, (-5960, -110)),
    ("tower18", 18, -5984, -624, "luxe", 150, (-5920, -600)),
    ("mall32", 32, -3019, -871, "mall", 26, (-2960, -760)),
    ("it62a", 62, -1830, -5087, "luxe", 42, (-1830, -4960)),
    ("it62b", 62, -1747, -5085, "luxe", 42, (-1747, -4960)),
    ("it62c", 62, -1921, -5039, "luxe", 65, (-1921, -4940)),
    ("round62", 62, -2283, -5097, "luxe", 48, (-2283, -5000)),
    ("finance18", 18, -6126, -508, "luxe", 13, (-6126, -480)),
    ("market18", 18, -5905, -401, "retail", 13, (-5870, -401)),
    ("hospital62", 62, -1162, -5815, "civic", 26, (-1162, -5700)),
    ("cafe45", 45, -3300, 1240, None, 0, (-3300, 1225)),
    ("tallest", 94, -6032, 1723, "luxe", 255, (-6032, 1600)),
    ("temple33", 33, -3323, -2233, "temple", 18, None),
    ("memorial95", 95, -7147, -158, "civic", 9, None),
]
# Buildings the map lacks. The mall plot in Sector 75 is mapped, the building on it is not.
# The finance office stands on an empty plot in Sector 18, so it copies no real building.
ADD = [("mall75", [(-550, -862), (-506, -867), (-474, -668), (-517, -662)]),
       ("finance18", [(-6138, -518), (-6114, -518), (-6114, -499), (-6138, -499)])]

# Decoration: kind, x, z, w, d. Placed on open ground or on the building named above.
FEATURES = [
    ("xmas", -6098, 243, 7, 7), ("stage", -6085, 262, 14, 8), ("lights", -6096, 232, 44, 26),
    ("wheel", -5790, 95, 44, 8), ("coaster", -5735, 330, 90, 46),
    ("dome", -7147, -158, 44, 30), ("spires", -3323, -2233, 40, 30),
    ("stadium", -4442, -2609, 200, 200),
]
# Places that exist only in the story. Each stands on a plot that is empty in the map, so it copies
# no real property. key, plot centre x, z. Sizes are in metres: across, then front to back, the
# front being the side of the nearest road.
ESTATES = {
    "orbit": {"name": "Orbit farmhouse", "x": -22220, "z": 12823, "plot": (130, 100),
              # what, across, depth, centre across, centre toward the road, height
              "parts": [("house", 28, 14, 0, -18, 8), ("shed", 5, 4, 54, -42, 3)],
              "ground": [("park", 62, 34, -8, 16), ("paved", 34, 14, 0, -38), ("paved", 12, 10, 0, -6)],
              "features": [("stage", 12, 7, -30, 16), ("lights", 44, 26, -4, 16)]},
    "chaabi": {"name": "Chaabi villa", "x": -18840, "z": 10943, "plot": (44, 38),
               "parts": [("house", 16, 12, 0, -6, 7)], "ground": [("paved", 20, 9, 0, 7), ("park", 12, 9, -14, 7)], "features": []},
    # No crime scenes in these three. Boards: text, second line, style, width, height, height above ground.
    "sideb": {"name": "Side B listening bar, Saket", "x": -16450, "z": 4757, "plot": (30, 26), "wall": False,
              "parts": [("bar", 14, 10, 0, 1, 7)], "ground": [("paved", 24, 7, 0, 9.5)], "features": [],
              "signs": [("SIDE B", "LISTENING BAR", "neon", 6, 1.6, 4.9)]},
    "penthouse": {"name": "Penthouse tower, Golf Course Road", "x": -27988, "z": 13178, "plot": (64, 64),
                  "parts": [("tower", 30, 30, 0, -6, 125)], "ground": [("paved", 44, 12, 0, 20), ("park", 60, 10, 0, -26)], "features": []},
    "zamindar": {"name": "Hotel Zamindar, Aerocity", "x": -25971, "z": 2030, "plot": (92, 64), "wall": False,
                 "parts": [("hotel", 64, 22, 0, -10, 26)], "ground": [("paved", 76, 24, 0, 16)], "features": [],
                 "signs": [("HOTEL ZAMINDAR", "होटल ज़मींदार", "mall", 22, 4.5, 21)]},
}
# Parks and grounds whose buildings are halls and ticket offices, not houses: x, z, radius
NO_HOMES = [(-7147, -158, 260), (-5735, 200, 420)]
# Places the explorer can jump to
VISIT = {"Jhoomar Mall, Sector 75": [-440, -720], "Raat Bagh, Sector 38A": [-6070, 250], "Sector 18 market": [-5870, -430],
         "Sector 62 offices": [-1870, -4930], "Sector 45": [-3300, 1262]}
# Food carts along the road nearest to a point: x, z, how many
CARTS = [(-3300, 1262, 9), (-1100, -5640, 8), (-5870, -430, 7), (-460, -700, 5)]
# Club fronts round the courtyard: x, z on the wall line, picked up by the nearest wall
CLUB_FRONTS = [(-6132, 214), (-6112, 206), (-6092, 200), (-6072, 192), (-6135, 232), (-6137, 246), (-6139, 258), (-6056, 178), (-6100, 203), (-6134, 222)]
