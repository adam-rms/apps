// Generic symbols: one for each family and size of lantern, for any make. Their sizes are typical
// for the class, not any one product's, and they carry no data: a plan's fixture type fills that in.
import type { SymbolSpec } from "./draw";
import type { LibraryFixture, SymbolCategory } from "./types";

const g = (
  key: string,
  name: string,
  shortName: string,
  category: SymbolCategory,
  draw: SymbolSpec,
): LibraryFixture => ({
  key: `generic-${key}`,
  name,
  shortName,
  manufacturer: "",
  category,
  draw,
  sizeFrom: "nominal",
});

export const GENERIC: LibraryFixture[] = [
  // Profiles
  g("profile-650", "Profile, 500 to 650 W", "Prof 650", "profile", {
    family: "profile",
    length: 480,
    width: 230,
  }),
  g("profile-750", "Profile, 575 to 750 W", "Prof 750", "profile", {
    family: "profile",
    length: 640,
    width: 260,
  }),
  g("profile-zoom-650", "Zoom profile, 500 to 650 W", "Zoom 650", "profile", {
    family: "profile",
    length: 520,
    width: 240,
    zoom: true,
  }),
  g("profile-zoom-1200", "Zoom profile, 1 to 1.2 kW", "Zoom 1.2k", "profile", {
    family: "profile",
    length: 700,
    width: 300,
    zoom: true,
  }),
  g("profile-zoom-2500", "Zoom profile, 2 to 2.5 kW", "Zoom 2.5k", "profile", {
    family: "profile",
    length: 900,
    width: 380,
    zoom: true,
  }),
  g(
    "profile-long-throw",
    "Long-throw profile, 5° to 10°",
    "Prof LT",
    "profile",
    { family: "profile", length: 760, width: 260, lensWidth: 310 },
  ),
  g("profile-led", "LED profile", "LED prof", "profile", {
    family: "profile",
    length: 700,
    width: 260,
    led: true,
  }),
  g("profile-led-zoom", "LED zoom profile", "LED zoom", "profile", {
    family: "profile",
    length: 780,
    width: 280,
    led: true,
    zoom: true,
  }),
  // Fresnels and PCs
  g("fresnel-650", "Fresnel, 500 to 650 W", "Fres 650", "fresnel", {
    family: "fresnel",
    length: 290,
    width: 240,
  }),
  g("fresnel-1200", "Fresnel, 1 to 1.2 kW", "Fres 1.2k", "fresnel", {
    family: "fresnel",
    length: 330,
    width: 310,
  }),
  g("fresnel-2000", "Fresnel, 2 to 2.5 kW", "Fres 2k", "fresnel", {
    family: "fresnel",
    length: 420,
    width: 400,
  }),
  g("fresnel-5000", "Fresnel, 5 kW", "Fres 5k", "fresnel", {
    family: "fresnel",
    length: 560,
    width: 520,
  }),
  g("fresnel-led", "LED fresnel", "LED fres", "fresnel", {
    family: "fresnel",
    length: 380,
    width: 300,
    led: true,
  }),
  g("pc-650", "PC, 500 to 650 W", "PC 650", "pc", {
    family: "pc",
    length: 300,
    width: 240,
  }),
  g("pc-1200", "PC, 1 to 1.2 kW", "PC 1.2k", "pc", {
    family: "pc",
    length: 380,
    width: 310,
  }),
  g("pc-2000", "PC, 2 to 2.5 kW", "PC 2k", "pc", {
    family: "pc",
    length: 460,
    width: 400,
  }),
  // PARs
  g("par-64", "PAR 64", "PAR 64", "par", {
    family: "par",
    length: 430,
    width: 250,
  }),
  g("par-64-short", "PAR 64, short", "PAR 64 S", "par", {
    family: "par",
    length: 300,
    width: 250,
  }),
  g("par-64-floor", "PAR 64, floor can", "PAR 64 F", "par", {
    family: "par",
    length: 250,
    width: 250,
    pivot: 0.5,
  }),
  g("par-56", "PAR 56", "PAR 56", "par", {
    family: "par",
    length: 340,
    width: 210,
  }),
  g("par-36", "PAR 36 pin spot", "PAR 36", "par", {
    family: "par",
    length: 190,
    width: 125,
  }),
  g("par-16", "PAR 16 birdie", "Birdie", "par", {
    family: "par",
    length: 110,
    width: 70,
  }),
  g("par-die-cast", "Die-cast PAR, 575 to 750 W", "PAR 750", "par", {
    family: "par",
    length: 280,
    width: 250,
    fins: true,
  }),
  g("par-bar-4", "Bar of 4 PAR 64", "4-bar", "par", {
    family: "parBar",
    length: 400,
    width: 1400,
    cans: 4,
  }),
  g("par-bar-6", "Bar of 6 PAR 64", "6-bar", "par", {
    family: "parBar",
    length: 400,
    width: 2100,
    cans: 6,
  }),
  g("par-led", "LED PAR", "LED PAR", "par", {
    family: "ledPar",
    length: 260,
    width: 250,
  }),
  g("par-led-flat", "LED PAR, flat", "Flat PAR", "par", {
    family: "ledPar",
    length: 110,
    width: 220,
  }),
  // Floods, cyc lights and battens
  g("flood-500", "Flood, 500 W", "Flood", "flood", {
    family: "flood",
    length: 200,
    width: 280,
  }),
  g("flood-1000", "Flood, 1 kW", "Flood 1k", "flood", {
    family: "flood",
    length: 240,
    width: 340,
  }),
  g("cyc-1000", "Cyc flood, 1 kW", "Cyc", "flood", {
    family: "cyc",
    length: 260,
    width: 330,
  }),
  g("cyc-led", "LED cyc light", "LED cyc", "flood", {
    family: "cyc",
    length: 220,
    width: 300,
    led: true,
  }),
  g("panel-led", "LED soft light panel", "Panel", "flood", {
    family: "panel",
    length: 100,
    width: 320,
  }),
  g("batten-3", "Batten, 3 cells", "Batten 3", "batten", {
    family: "batten",
    length: 260,
    width: 990,
    cells: 3,
  }),
  g("batten-4", "Batten, 4 cells", "Batten 4", "batten", {
    family: "batten",
    length: 260,
    width: 1320,
    cells: 4,
  }),
  g("batten-6", "Batten, 6 cells", "Batten 6", "batten", {
    family: "batten",
    length: 200,
    width: 1800,
    cells: 6,
  }),
  g("batten-led-500", "LED batten, 0.5 m", "LED bat .5", "batten", {
    family: "batten",
    length: 120,
    width: 500,
    led: true,
  }),
  g("batten-led-1000", "LED batten, 1 m", "LED bat 1", "batten", {
    family: "batten",
    length: 120,
    width: 1000,
    led: true,
  }),
  g("batten-led-1800", "LED batten, 1.8 m", "LED bat 1.8", "batten", {
    family: "batten",
    length: 120,
    width: 1800,
    led: true,
  }),
  g("tube-led-1000", "LED tube, 1 m", "Tube", "batten", {
    family: "batten",
    length: 50,
    width: 1030,
    led: true,
  }),
  g("strip-10", "Lamp strip, 10 lamps", "Strip 10", "batten", {
    family: "batten",
    length: 110,
    width: 1900,
    cells: 10,
  }),
  // Moving lights
  g("moving-spot", "Moving head spot", "MH spot", "moving", {
    family: "movingHead",
    length: 420,
    width: 300,
    baseWidth: 380,
    baseDepth: 330,
    head: "spot",
  }),
  g("moving-profile", "Moving head profile", "MH prof", "moving", {
    family: "movingHead",
    length: 480,
    width: 340,
    baseWidth: 420,
    baseDepth: 360,
    head: "profile",
  }),
  g("moving-wash", "Moving head wash", "MH wash", "moving", {
    family: "movingHead",
    length: 380,
    width: 380,
    baseWidth: 430,
    baseDepth: 340,
    head: "wash",
  }),
  g("moving-wash-small", "Moving head wash, small", "MH wash S", "moving", {
    family: "movingHead",
    length: 260,
    width: 260,
    baseWidth: 300,
    baseDepth: 220,
    head: "wash",
  }),
  g("moving-beam", "Moving head beam", "MH beam", "moving", {
    family: "movingHead",
    length: 400,
    width: 280,
    baseWidth: 360,
    baseDepth: 320,
    head: "beam",
  }),
  g("moving-hybrid", "Moving head hybrid", "MH hybrid", "moving", {
    family: "movingHead",
    length: 460,
    width: 320,
    baseWidth: 400,
    baseDepth: 340,
    head: "hybrid",
  }),
  g("scanner", "Scanner", "Scanner", "moving", {
    family: "scanner",
    length: 600,
    width: 250,
  }),
  // Followspots
  g("followspot", "Followspot", "F/spot", "followspot", {
    family: "followspot",
    length: 1100,
    width: 300,
  }),
  g("followspot-short", "Followspot, short throw", "F/spot S", "followspot", {
    family: "followspot",
    length: 800,
    width: 260,
  }),
  // Effects
  g("strobe", "Strobe", "Strobe", "effect", {
    family: "strobe",
    length: 140,
    width: 430,
  }),
  g("blinder-2", "Blinder, 2 lamps", "2-lite", "effect", {
    family: "blinder",
    length: 150,
    width: 480,
    cells: 2,
  }),
  g("blinder-4", "Blinder, 4 lamps", "4-lite", "effect", {
    family: "blinder",
    length: 150,
    width: 480,
    cells: 2,
    pivot: 0.4,
  }),
  g("blinder-8", "Blinder, 8 lamps", "8-lite", "effect", {
    family: "blinder",
    length: 150,
    width: 920,
    cells: 4,
  }),
  g("mirror-ball-300", "Mirror ball, 300 mm", "M/ball 30", "effect", {
    family: "mirrorBall",
    length: 300,
    width: 300,
  }),
  g("mirror-ball-500", "Mirror ball, 500 mm", "M/ball 50", "effect", {
    family: "mirrorBall",
    length: 500,
    width: 500,
  }),
  g("practical", "Practical", "Prac", "effect", {
    family: "practical",
    length: 150,
    width: 150,
  }),
  // Atmosphere
  g("hazer", "Hazer", "Haze", "atmosphere", {
    family: "atmosphere",
    length: 450,
    width: 250,
    waves: 2,
  }),
  g("smoke-machine", "Smoke machine", "Smoke", "atmosphere", {
    family: "atmosphere",
    length: 500,
    width: 250,
    waves: 1,
    outlet: 0.2,
  }),
  g("low-fog", "Low fog machine", "Low fog", "atmosphere", {
    family: "atmosphere",
    length: 700,
    width: 450,
    waves: 3,
    outlet: 0.5,
  }),
  g("fan", "Fan", "Fan", "atmosphere", {
    family: "fan",
    length: 400,
    width: 400,
  }),
  // Markers for kit that isn't lighting
  g("projector", "Projector", "Proj", "other", {
    family: "projector",
    length: 400,
    width: 450,
  }),
  g("speaker", "Speaker", "Spkr", "other", {
    family: "speaker",
    length: 350,
    width: 400,
  }),
  // Accessories. Their origin is where they meet the front of the light.
  g("barn-door", "Barn door", "B/door", "accessory", {
    family: "barnDoor",
    length: 95,
    width: 190,
  }),
  g("top-hat", "Top hat", "T/hat", "accessory", {
    family: "topHat",
    length: 150,
    width: 160,
  }),
  g("half-hat", "Half top hat", "Half hat", "accessory", {
    family: "topHat",
    length: 150,
    width: 160,
    half: true,
  }),
  g("scroller", "Colour scroller", "Scroller", "accessory", {
    family: "scroller",
    length: 90,
    width: 300,
  }),
  g("iris", "Iris", "Iris", "accessory", {
    family: "mark",
    length: 80,
    width: 80,
    kind: "iris",
  }),
  g("gobo", "Gobo", "Gobo", "accessory", {
    family: "mark",
    length: 80,
    width: 80,
    kind: "gobo",
  }),
  g("gobo-rotator", "Gobo rotator", "Rotator", "accessory", {
    family: "mark",
    length: 80,
    width: 80,
    kind: "rotator",
  }),
  g("donut", "Donut", "Donut", "accessory", {
    family: "mark",
    length: 80,
    width: 80,
    kind: "donut",
  }),
];
