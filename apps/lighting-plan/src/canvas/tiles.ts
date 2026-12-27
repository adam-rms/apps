// Splitting one large sheet across several small pages, to print at true scale on a desk printer
// and tape together.

/** Left blank round each page, as most printers can't print to the edge. Millimetres. */
export const TILE_MARGIN = 10;
/** How much each page repeats of the one before it, to line them up by. Millimetres. */
export const TILE_OVERLAP = 10;

export interface Tile {
  /** From 1, left to right and top to bottom. */
  row: number;
  column: number;
  /** The corner of the sheet, in millimetres from its top left, at this page's printed corner. */
  x: number;
  y: number;
}

export interface Tiling {
  /** The small page, in millimetres. */
  pageWidth: number;
  pageHeight: number;
  /** The part of each page that's printed on. */
  printWidth: number;
  printHeight: number;
  rows: number;
  columns: number;
  tiles: Tile[];
}

function across(sheetMm: number, printMm: number) {
  return Math.max(
    1,
    Math.ceil((sheetMm - TILE_OVERLAP) / (printMm - TILE_OVERLAP) - 1e-9),
  );
}

/**
 * The pages a sheet of `width` by `height` takes on paper of `short` by `long`, turned whichever
 * way needs fewer. Pages sit in a grid centred on the sheet.
 */
export function tiling(
  width: number,
  height: number,
  [short, long]: readonly [number, number],
): Tiling {
  const way = (pageWidth: number, pageHeight: number): Tiling => {
    const printWidth = pageWidth - 2 * TILE_MARGIN;
    const printHeight = pageHeight - 2 * TILE_MARGIN;
    const columns = across(width, printWidth);
    const rows = across(height, printHeight);
    const stepX = printWidth - TILE_OVERLAP;
    const stepY = printHeight - TILE_OVERLAP;
    // Whatever the grid covers beyond the sheet is shared between its two sides.
    const left = (width - (columns * stepX + TILE_OVERLAP)) / 2;
    const top = (height - (rows * stepY + TILE_OVERLAP)) / 2;
    const tiles: Tile[] = [];
    for (let row = 1; row <= rows; row++)
      for (let column = 1; column <= columns; column++)
        tiles.push({
          row,
          column,
          x: left + (column - 1) * stepX,
          y: top + (row - 1) * stepY,
        });
    return {
      pageWidth,
      pageHeight,
      printWidth,
      printHeight,
      rows,
      columns,
      tiles,
    };
  };
  const upright = way(short, long);
  const turned = way(long, short);
  return turned.tiles.length < upright.tiles.length ? turned : upright;
}
