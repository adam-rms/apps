// A plain lantern, so a plan with no fixture types yet has something to place. A plan gets its
// real types from the symbol library; this one is only added when it has none.
import { fixtureTypeSchema, uid, type FixtureType } from "../model";

export function starterType(): FixtureType {
  return fixtureTypeSchema.parse({
    id: uid(),
    name: "Lantern",
    shortName: "Lantern",
    symbol: {
      // A body 300 mm wide with a lens at its front, which is towards +y.
      path: "M-150 -220 H150 V160 L95 300 H-95 L-150 160 Z",
      detailPath: "M-150 160 H150",
    },
    labels: [
      { field: "unit", offset: { x: 0, y: 420 }, sizePaperMm: 2.2 },
      {
        field: "channel",
        offset: { x: 0, y: -480 },
        frame: "circle",
        sizePaperMm: 2.5,
        bold: true,
      },
      { field: "colour", offset: { x: 0, y: -30 }, sizePaperMm: 2 },
    ],
  });
}
