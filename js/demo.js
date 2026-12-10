// Offline sample data so the app can be tried without any backend.
// Coordinates are approximate; café/restaurant names are invented and ALL hours are made up.

const H = (days, o, c) => days.map((d) => ({ open: { day: d, hour: Math.floor(o), minute: Math.round((o % 1) * 60) }, close: { day: d, hour: Math.floor(c), minute: Math.round((c % 1) * 60) } }));
const ALL = [0, 1, 2, 3, 4, 5, 6];
const OPEN24 = [{ open: { day: 0, hour: 0, minute: 0 } }];

export const DEMO_TEXT = `Burleigh Heads National Park ~90
Jellurgal Cultural Centre
Burleigh Hill lookout
SkyPoint Observation Deck
Cavill Avenue
Surfers Paradise Beach
HOTA Gallery ~90
Kurrawa Park
Pacific Fair ~120
Isle of Capri
Via Roma shops

Cafes:
Saltbush Bakehouse
Lune Coffee Bar
Morning Tide Cafe
Tram Stop Espresso

Lunch:
Little Pier Kitchen
Capri Deli

Restaurants:
Rockpool Grill House
Kin Kin Dumpling Bar
Harbour Lights Trattoria`;

const P = (name, lat, lng, suburb, types, periods, extra = {}) => ({ name, lat, lng, suburb, region: "City of Gold Coast", state: "Queensland", types, primaryType: types[0], periods, address: `${name}, ${suburb} QLD`, ...extra });

export const DEMO_PLACES = [
  P("Burleigh Heads National Park", -28.0897, 153.4556, "Burleigh Heads", ["national_park", "park"], OPEN24),
  P("Jellurgal Cultural Centre", -28.0915, 153.4526, "Burleigh Heads", ["tourist_attraction"], H([1, 2, 3, 4, 5], 8, 15)),
  P("Burleigh Hill lookout", -28.0881, 153.4529, "Burleigh Heads", ["observation_deck"], OPEN24),
  P("SkyPoint Observation Deck", -28.0063, 153.4296, "Surfers Paradise", ["observation_deck", "tourist_attraction"], H(ALL, 9, 21)),
  P("Cavill Avenue", -28.0024, 153.4307, "Surfers Paradise", ["tourist_attraction"], OPEN24),
  P("Surfers Paradise Beach", -27.9985, 153.4316, "Surfers Paradise", ["beach"], OPEN24),
  P("HOTA Gallery", -28.0012, 153.4178, "Surfers Paradise", ["art_gallery", "museum"], H([0, 2, 3, 4, 5, 6], 10, 16)),
  P("Kurrawa Park", -28.0302, 153.4338, "Broadbeach", ["park"], OPEN24),
  P("Pacific Fair", -28.0362, 153.4308, "Broadbeach", ["shopping_mall"], [...H([0], 10, 16), ...H([1, 2, 3, 5, 6], 9, 17.5), ...H([4], 9, 21)]),
  P("Isle of Capri", -28.0003, 153.4189, "Isle of Capri", ["tourist_attraction"], OPEN24),
  P("Via Roma shops", -28.0006, 153.4207, "Isle of Capri", ["shopping_mall"], H([1, 2, 3, 4, 5, 6], 8, 17)),
  // food (fictional names)
  P("Saltbush Bakehouse", -28.0930, 153.4445, "Burleigh Heads", ["bakery", "cafe"], H(ALL, 6, 14)),
  P("Lune Coffee Bar", -28.0031, 153.4299, "Surfers Paradise", ["coffee_shop"], H([1, 2, 3, 4, 5], 6.5, 14)),
  P("Morning Tide Cafe", -28.0322, 153.4320, "Broadbeach", ["cafe"], H(ALL, 7, 15)),
  P("Tram Stop Espresso", -28.0036, 153.4285, "Surfers Paradise", ["cafe"], H(ALL, 6, 13)),
  P("Little Pier Kitchen", -28.0889, 153.4541, "Burleigh Heads", ["cafe", "restaurant"], H(ALL, 7, 15)),
  P("Capri Deli", -28.0008, 153.4202, "Isle of Capri", ["restaurant"], H([1, 2, 3, 4, 5, 6], 9, 15)),
  P("Rockpool Grill House", -28.0870, 153.4551, "Burleigh Heads", ["steak_house", "restaurant"], H([2, 3, 4, 5, 6, 0], 12, 22)),
  P("Kin Kin Dumpling Bar", -28.0334, 153.4313, "Broadbeach", ["chinese_restaurant", "restaurant"], H(ALL, 17, 22)),
  P("Harbour Lights Trattoria", -28.0014, 153.4196, "Isle of Capri", ["italian_restaurant", "restaurant"], H([3, 4, 5, 6, 0], 17, 22)),
  // hotel
  P("Demo Hotel Broadbeach", -28.0275, 153.4316, "Broadbeach", ["lodging"], null),
];

export const DEMO_STATIONS = {
  "Burleigh Heads": { name: "Burleigh Heads tram stop", lat: -28.0884, lng: 153.4478, kind: "tram" },
  "Surfers Paradise": { name: "Cavill Avenue tram stop", lat: -28.0019, lng: 153.4288, kind: "tram" },
  "Broadbeach": { name: "Broadbeach South tram stop", lat: -28.0339, lng: 153.4296, kind: "tram" },
  "Isle of Capri": { name: "Florida Gardens tram stop", lat: -28.0128, lng: 153.4268, kind: "tram" },
};
