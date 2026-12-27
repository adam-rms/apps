# The .lxxplot file format

Notes on what a `.lxxplot` lighting plan file holds, worked out from two example plans that their author supplied, and checked by drawing the parsed result over the PDF printed from each. Nothing here comes from the program that writes the files, or from its documentation. The format is identified only by its file extension.

`parsePlot.ts` reads everything described here into plain data (`types.ts`), and `toPlan.ts` turns that into a plan document.

How sure each part is:

- **Checked**: the parsed result lines up with the printed PDF.
- **Read**: the meaning is plain from the names and values, but the PDFs can't confirm it.
- **Unknown**: seen, not understood. The parser keeps the raw value where it can.

## Container

One UTF-8 text file of XML with no declaration and no namespaces, one element per line. The root is `<lxplot>`. The two examples are about 8 MB each, and almost all of that is one embedded drawing (a PNG and the PDF it came from, both base64). Without it a plan is about 500 KB. Parsing takes about 100 ms.

- Booleans are `y` and `n`.
- Numbers are decimals with six places (`841.000000`).
- Colours are four numbers from 0 to 1 separated by `,` with spaces: red, green, blue, alpha.
- Text uses the five standard XML entities. Multi-line text holds real line breaks.
- Three `<osx_dict>` elements hold base64 binary property lists with window positions, zoom and printer setup. Everything useful in them is repeated as plain XML elsewhere, so the parser ignores them.

## Top level

| Element                                                                                                                                              | Meaning                                                                                             | Sure?   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------- |
| `filevers`                                                                                                                                           | Format version. `4.200000` in both examples.                                                        | Read    |
| `show`, `venue`, `ld`                                                                                                                                | The plan's title, venue and designer.                                                               | Checked |
| `key`                                                                                                                                                | Fixture types and the meaning of every data key. See below.                                         | Read    |
| `layers`                                                                                                                                             | The drawing. See below.                                                                             | Checked |
| `docwidth`, `docheight`                                                                                                                              | Page size in points. 841 by 1190 is A3 portrait.                                                    | Checked |
| `units`                                                                                                                                              | The units' name. `Scale Meters` in both examples.                                                   | Read    |
| `originx`, `originy`                                                                                                                                 | The plan's zero point, in page points. Fixtures' focus points default to it.                        | Read    |
| `default_height`                                                                                                                                     | Height new positions start at, in points at the plan's scale.                                       | Read    |
| `singlepage`                                                                                                                                         | Print on one page rather than tiling.                                                               | Read    |
| `show_grid`, `snap2grid`                                                                                                                             | Grid settings.                                                                                      | Read    |
| `round`                                                                                                                                              | 2.834646 in both: 1 mm on paper, so 5 cm in the room. Probably what positions snap to.              | Unknown |
| `bounced`                                                                                                                                            | 113.4 in both: 2 m at 1:50. Probably the height of a bounce plane for beams.                        | Unknown |
| `fieldstylesize`, `fieldstylewidth`, `flip`, `shouldrnd`, `current1page`, `allowZoomedPrinting`, `min_sect_top`, `min_sect_bottom`, `showchanlevels` | View and print options.                                                                             | Unknown |
| `model_data`, `userviews`                                                                                                                            | Empty in both.                                                                                      | Unknown |
| `current_view`                                                                                                                                       | The window's scroll, zoom and what's shown (beams, rulers, page breaks).                            | Read    |
| `reports`                                                                                                                                            | Saved paperwork layouts: a title, columns (data key, width, alignment, font) and page header items. | Read    |
| `preview`                                                                                                                                            | A base64 JPEG thumbnail of the plan.                                                                | Read    |

## Coordinates and scale

- **Units are points** (1/72 inch) on the printed page. **Checked.**
- **The origin is the bottom left of the page and y runs up.** **Checked.** The parser turns this over, so its output measures from the top left with y running down.
- **`Scale Meters` is 1:50**, so one metre is 56.6929 points. **Checked**, three ways: a fixture type's default drop is typed as `-40cm` and its fixtures hold `-22.67717`; `-1'-0"` is held as `-17.28`; and the bars in the examples come out exactly 10 m long.
- Other unit names haven't been seen. The parser doesn't rely on the name: it measures the scale by comparing each type's typed drop with the points its fixtures hold. It falls back to the name, then to 1:50 with a warning.
- **Rotation is in degrees clockwise** as seen on the page. For a fixture, 0 means its front points up the page. **Checked** for fixtures. Text and pictures use the same element, but the examples only have a handful rotated, on layers the PDFs don't show, so their direction and pivot are **unknown**.

## Fixture types (`key`)

`key > lxdb > lxdatabase` describes the data model itself, so the file documents its own keys:

- `kinds`: the categories a type can be, each with the keys it uses. For example `ers` (profile), `zers` (zoom profile), `fres` (Fresnel or PC), `par`, `fl` (flood), `strip`, `mover`, `cmymvr` (colour mixing mover), `rgb`, `led7`, `led7s` (LED batten), `scroll` (DMX device), `netnode`, `misc`.
- `lt_info_fields`: every key a fixture can hold, with its label, the font its label is drawn in, and how far from the fixture and at what angle (`dist`, `angle`). About 60 keys. Some carry `gdtf`, the matching GDTF attribute name.
- `pos_info_fields`: the same for positions.
- `key_fields`, `graphic_fields`, `report_fields`, `subindices`, `categories`: labels for type properties, shape properties, paperwork columns, DMX functions and inspector tabs.

Then one `kentry` per fixture type on the plan:

| Element                                                     | Meaning                                                                                                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                        | The type's id. Fixtures point to it with `kid`. A short code or a UUID.                                                                              |
| `kind`                                                      | Its category, from `kinds`.                                                                                                                          |
| `name`, `fname`                                             | Short and full names.                                                                                                                                |
| `sid`                                                       | The symbol it's drawn with. A number names a stock symbol that isn't in the file. A UUID names a symbol whose outline is in `custom`.                |
| `lamp`, `watts`, `wt`, `frame`, `have`, `note`              | Lamp, power, weight, colour frame size, how many are owned, notes. Free text, as typed (`5.3kg`, `6.25"`).                                           |
| `beam`, `abm`, `cd` and the `_w`, `_t`, `_x`, `_y` variants | Field angle, beam angle and candela, with wide and tight values for zooms, and x and y for rectangular beams.                                        |
| `d_adj_x`, `d_adj_y`, `d_adj_z`                             | Default offset from the hanging point, as typed with units (`-40cm`, `-1'-6"`). z is the drop below the bar.                                         |
| `d_mk`                                                      | Default mark.                                                                                                                                        |
| `mixtype`, `dmode`, `scroll`, `lpc`, `cpf`, `dbl`           | Colour mixing type, DMX mode, and batten layout.                                                                                                     |
| `device > dchans > devicechan`                              | The DMX personality: `os` offset, `key` what it controls (`intensity`, `mixRd`, `spd`…), `bytes`, `min`, `max`, `fine`, and `si`, a function number. |
| `custom`                                                    | A drawn symbol outline. **Not imported.**                                                                                                            |

**Symbols are not imported.** Stock symbols aren't in the file at all, and the outlines in `custom` are left where they are. The importer brings the type's `kind`, `name` and `fname`, and the editor chooses one of its own symbols from those. So an imported plan has the right fixtures in the right places, drawn with this editor's symbols.

## Layers

`layers` holds `layer` elements in drawing order, bottom first, then `sidesect` and `frontsect` (settings for section views, unused in both examples).

Each `layer` has `name`, `show`, `selectable`, `outline_layer` and optionally `dim` (drawn faded), then its `shape` elements. **Checked** against the PDFs: hidden layers don't print, and dimmed layers print grey.

The examples use layers for an architect's drawing, the title and key, the building outline, the rig's bars, facility panels, circuits, network sockets, notes, and then fixtures by group (conventionals, movers, LED, house lights, effects, spares).

## Shapes

Every `shape` has a `class`, and most share these:

| Element                                   | Meaning                                                       |
| ----------------------------------------- | ------------------------------------------------------------- |
| `brectx`, `brecty`, `brectw`, `brecth`    | Bounding box, from its bottom left corner.                    |
| `rotate`                                  | Degrees.                                                      |
| `drawSt`, `stColor`, `stWidth`, `lnStyle` | Stroke on or off, colour, width and line style (only 0 seen). |
| `drawFl`, `flColor`                       | Fill on or off, and colour.                                   |
| `lock`                                    | Locked.                                                       |

| `class`                   | What it is                                                           | Extra elements                                                                                                                                                                      | Sure?           |
| ------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `LXShape`                 | Rectangle.                                                           | None: the bounding box is the shape.                                                                                                                                                | Checked         |
| `LXLineShape`             | Line.                                                                | `startx`, `starty`, `endx`, `endy`. Box is zero.                                                                                                                                    | Checked         |
| `LXCurveShape`            | Cubic curve.                                                         | Start and end, plus `conex`, `coney`, `ctwox`, `ctwoy` control points.                                                                                                              | Read            |
| `LXPathShape`             | Freeform path.                                                       | `path > e`, each with `t` (`mv` move, `ln` line, `cr` curve) and `x`, `y`. A curve adds `cx`, `cy`, `dx`, `dy`, read as its two control points.                                     | Read            |
| `LXTextfield`             | Text.                                                                | `text`, `font_name` (PostScript name), `font_size`, `align` (0 left, 1 right, 2 centre), `drawptx`, `drawpty`. The box is the text's box.                                           | Checked         |
| `LXDocumentInfoTextField` | Text filled in from the plan's details.                              | As text, plus `field_key`: `docinfo_show`, `docinfo_venue`, `docinfo_ld`.                                                                                                           | Checked         |
| `LXImage`                 | Picture.                                                             | `img_data` (base64) and `img_data_type` (`png`), `img_alpha`, `img_size_w`, `img_size_h`, a crop `srect_*` (all zero means none), and optionally `pdf`, the original PDF in base64. | Read            |
| `LXGroup`                 | Group.                                                               | `shapes > shape…`.                                                                                                                                                                  | Read            |
| `LXTitleBlock`            | The title box: a group of rectangles, lines and texts.               | `shapes`, plus layout numbers `sfi`, `lpfi`, `ldli`, `vli`, `olni`, `v_aspect`.                                                                                                     | Checked         |
| `LXKeyBlock`              | The key of fixture types.                                            | `shapes`, with `examplebox_index` and `entriesbox_index` naming its two frames, and `vertical`. The parser keeps the frame only and the editor fills it from the plan's fixtures.   | Checked (frame) |
| `LXPosition`              | A hanging position. See below.                                       |                                                                                                                                                                                     | Checked         |
| `LXLight`                 | A fixture. See below.                                                |                                                                                                                                                                                     | Checked         |
| `LXInfoTextField`         | A label showing one value of the fixture or position it sits inside. | `key`, plus the text elements without `text`.                                                                                                                                       | Checked         |

Other classes certainly exist (ellipses, polygons, dimensions and focus points are likely) but aren't in the examples. The parser returns them as `unknown` with their class name and box, and adds a warning, so nothing vanishes silently.

### Positions (`LXPosition`)

A straight line from `startx`, `starty` to `endx`, `endy`. Booms and ladders are short lines. Its values are `info` elements, `<info k="pname" v="LX 1" />`:

| Key     | Meaning                                                                 |
| ------- | ----------------------------------------------------------------------- |
| `pname` | Name. Missing on unnamed rails.                                         |
| `ht`    | Height above the floor, in points at the plan's scale.                  |
| `space` | Gap between unit marks, in points at the plan's scale (11.34 is 20 cm). |
| `n_o`   | Numbering order. `rt` seen.                                             |
| `l_o`   | Layout. `c` seen.                                                       |

`fields` holds its labels, usually one `LXInfoTextField` for `pname`, placed where the name prints. `map_points` is `n` throughout.

### Fixtures (`LXLight`)

| Element              | Meaning                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `centerx`, `centery` | Where it is. `brectx` and `brecty` repeat it, with a zero size.                             |
| `rotate`             | Appears twice with the same value. 0 is front up the page, clockwise.                       |
| `kid`                | Its type's `id`.                                                                            |
| `uuid`               | The fixture's own id.                                                                       |
| `flColor`, `drawFl`  | Fill colour, used to colour-code fixtures.                                                  |
| `info`               | Its values, by key.                                                                         |
| `fields`             | One `LXInfoTextField` per value shown beside it, each with its own box, font and alignment. |

Values seen (the full list with labels is in `lt_info_fields`):

| Key                                            | Meaning                                                                                                                                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hang`                                         | Name of the position it hangs on. **Often missing**: most fixtures in the examples sit on a bar without naming it, so the importer should attach each fixture to the nearest position. |
| `num`                                          | Unit number, as text (`12`, `(45)`, `PA`).                                                                                                                                             |
| `chan`, `chpt`                                 | Channel and channel part. Free text in practice.                                                                                                                                       |
| `dim`                                          | Address.                                                                                                                                                                               |
| `cir`                                          | Circuit.                                                                                                                                                                               |
| `color`, `color2`                              | Colour and frost.                                                                                                                                                                      |
| `gobo`                                         | Gobo.                                                                                                                                                                                  |
| `use`, `grp`, `mk`, `note`, `user1` to `user3` | Purpose, group, mark, note and spare fields.                                                                                                                                           |
| `adj_x`, `adj_y`, `adj_z`                      | Offset from the hanging point in points at the plan's scale. z is the drop.                                                                                                            |
| `foc_x`, `foc_y`, `foc_z`                      | Focus point in page points. Equal to the origin when it has never been focused.                                                                                                        |
| `beam`, `vbeam`, `vcd`                         | Beam angle, and the angle and candela at the current zoom.                                                                                                                             |
| `mpan`, `mtilt`, `dtable`                      | Pan, tilt and DMX settings for movers.                                                                                                                                                 |

## What an importer can bring across

- The page, scale, title, venue and designer.
- Every layer with its name, visibility, lock and fade.
- Every position with its name, height and place.
- Every fixture with its type, place, rotation, colour-coding and all its paperwork values, and where each label sits.
- Fixture types with their names, kind, lamp, wattage, weight and DMX personality.
- Drawn shapes, text, the title block and embedded pictures.

And what it can't, or shouldn't:

- **Fixture symbols.** Chosen again from this editor's own library, by kind and name.
- **The key's contents.** Rebuilt from the fixtures.
- **Which bar a fixture hangs on**, where the file doesn't say. Worked out by distance.
- **Section views, beams and saved paperwork layouts.** Not read yet.
