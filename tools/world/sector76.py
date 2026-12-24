"""What is known about Sector 76, Noida beyond the raw map. Metres, x east, z south.

status: "mapped" = drawn in OpenStreetMap; "inferred" = worked out from shop
addresses and listings, not surveyed. Correct these by hand when better facts arrive.
"""
# Floors, north-west block to south-east. The map gives 17 for one block only. Resale adverts say
# mostly 18 to 22, with a few at 10 and 14, but not which tower is which: the order here is a guess.
FLOORS = [20, 22, 18, 21, 19, 22, 14, 20, 18, 22, 21, 10, 19, 20, 22, 18]
MAPPED_FLOORS = [(-273, -255, 17), (-186, -48, 17)]     # the second is E tower: 16 or 17 in street pictures
TOWER_LENGTH = 40               # the map draws rows of joined towers as one block; cut them about this long
SOCIETY_POINT = (-280, -230)    # inside the Silicon City boundary

# number, x, z, status of the number (the positions are all mapped)
GATES = [
    (1, -454, -118, "likely: visitor-added map labels agree"), (2, -318, -20, "likely: visitor-added map labels agree"), (3, -183, -27, "supported by the address of E tower"),
    (4, -116, -155, "likely: visitor-added map labels agree"), (5, -125, -303, "likely: visitor-added map labels agree"),
]
# Low-rise shopping blocks the map has only as plain footprints: x, z, floors
MARKETS = [("Street 76 market", -165, -188, 3), ("Street 76 market", -140, -219, 3)]
# One-storey shop rows in front of the towers (seen in public videos): (x, z) of both ends of the
# front, which runs along the road, then depth and height
STRIPS = [(-361, 17.5, -306, 13, 10, 4), (-302, 12.7, -250, 8.5, 10, 4), (-246, 8.2, -194, 4, 10, 4)]
# Pavement kept empty for the mission's own fronts and stalls (src/missions/places.js): x from, x to.
# Nothing of the map stands there between the shop row and the kerb: no cart, board, tree or lamp.
KEEP_CLEAR = [(-312, -304), (-260.5, -251.5), (-250.5, -246.5), (-235, -229)]
OPEN_FRONT = (-368, -8, -188, 32)       # no boundary wall across the shops
# Things inside the society that videos and listings show. They exist, but WHERE is a guess:
# they are placed on open ground. kind, x, z, east-west size, north-south size
# Paved ground: the plaza between the two Street 76 rows, and the apron in front of the shop strips
PAVING = [
    [(-198, -204), (-131, -183), (-116, -183), (-117, -212), (-160, -214.5), (-196, -212)],
    [(-364, 11), (-190, -3), (-190, 6), (-364, 20)],
]
LOW = [(-335, -249), (-275, -203), (-367, -80)]     # mapped buildings too small or thin to be towers: two floors
GROUNDS = [
    ("clubhouse", -335, -249, 42, 20), ("pool", -371, -261, 20, 9), ("court", -213, -263, 15, 27), ("court", -195, -262, 15, 27),
    ("play", -238, -271, 20, 12), ("sand", -248, -88, 32, 24), ("pavilion", -238, -258.5, 5, 5), ("pavilion", -378, -205, 5, 5), ("pavilion", -268, -112, 5, 5),
]
# Shop kinds from Overture Places, by category only. Positions are to the nearest building or so.
SHOPS = [
    ("medical store", "Princely Estate market", -300, 13.2), ("sweets", "Princely Estate market", -335, 16.0),
    ("salon", "Princely Estate market", -296, 12.8), ("restaurant", "Princely Estate market", -235, 7.9),
    ("bank machine", "Silicon City", -324, -17), ("grocery", "Princely Estate market", -267, 10.5),
    ("dentist", "Street 76 market", -128, -178), ("clinic", "Street 76 market", -130, -190),
    ("gym", "Street 76 market", -145, -205), ("ice cream", "Street 76 market", -132, -199),
    ("temple", "Silicon City", -281, -82), ("plant nursery", "beside Silicon City", 1, -50),
]
E_TOWER = {"x": -149, "z": -89, "status": "confirmed by a resident: block 10 on the plan"}   # centre of the block; the tower is its south-west end
