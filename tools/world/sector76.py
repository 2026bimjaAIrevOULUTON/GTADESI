"""What is known about Sector 76, Noida beyond the raw map. Metres, x east, z south.

status: "mapped" = drawn in OpenStreetMap; "inferred" = worked out from shop
addresses and listings, not surveyed. Correct these by hand when better facts arrive.
"""
FLOORS = 17                     # one tower is mapped at 17; listing sites say G+16 throughout
SOCIETY_POINT = (-280, -230)    # inside the Silicon City boundary

# number, x, z, status of the number (the positions are all mapped)
GATES = [
    (1, -454, -118, "inferred"), (2, -318, -20, "inferred"), (3, -183, -27, "inferred"),
    (4, -116, -155, "inferred"), (5, -125, -303, "inferred"),
]
# Low-rise shopping blocks the map has only as plain footprints: x, z, floors
MARKETS = [("Street 76 market", -165, -188, 3), ("Street 76 market", -140, -219, 3)]
# Shop kinds from Overture Places, by category only. Positions are to the nearest building or so.
SHOPS = [
    ("medical store", "Princely Estate market", -300, 12), ("sweets", "Princely Estate market", -335, 14),
    ("salon", "Princely Estate market", -296, 12), ("restaurant", "Princely Estate market", -235, 9),
    ("bank machine", "Silicon City", -324, -17), ("grocery", "Princely Estate market", -267, 10),
    ("dentist", "Street 76 market", -128, -178), ("clinic", "Street 76 market", -130, -190),
    ("gym", "Street 76 market", -145, -205), ("ice cream", "Street 76 market", -132, -199),
    ("temple", "Silicon City", -281, -82), ("plant nursery", "beside Silicon City", 1, -50),
]
E_TOWER = {"x": -149, "z": -89, "status": "confirmed by a resident: block 10 on the plan"}
