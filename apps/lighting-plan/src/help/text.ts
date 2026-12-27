// Every word of help the editor shows: tooltips, the hints over the drawing, the shortcuts list
// and the guide. It's kept here, apart from the editor, so it can be read and corrected in one
// place. Describe only what the editor does today.
//
// In this text `**words**` are shown bold, for a button's name, and `` `K` `` is shown as a key.
// Write keys as they are on Windows (`Ctrl`, `Alt`): they're shown as ⌘ and Option on a Mac.

/** What each tool does, shown under its name in its tooltip. */
export const TOOL_TIPS: Record<string, string> = {
  select:
    "Click something to select it, or drag a box round several. Drag what's selected to move it.",
  pan: "Drag to move round the plan without changing it.",
  position:
    "Drag to draw something fixtures hang on, such as a bar, a boom or a truss.",
  fixture:
    "Click to place the fixture type chosen beside the tools. Near a position, it hangs on it and the position turns blue.",
  line: "Drag to draw a line, such as a wall or the edge of the stage.",
  rectangle: "Drag to draw a rectangle, such as a rostrum or a flat.",
  ellipse: "Drag to draw an ellipse or a circle.",
  note: "Click where a note goes, then type it.",
  dimension:
    "Drag between two points to write the distance between them on the plan.",
};

/**
 * What to do with the tool in hand, shown over the drawing. Each is one or two short sentences:
 * the thing nobody would guess, not what the tooltip already says.
 */
export const TOOL_HINTS: Record<string, string> = {
  select:
    "Drag a box round things to select them, or hold `Shift` and click to add one. Scroll to move round the plan, and hold `Ctrl` while scrolling to zoom.",
  pan: "Drag to move round the plan. Press `V` to go back to selecting.",
  position:
    "Drag from one end of the bar to the other. Hold `Shift` to keep it level or upright, and `Alt` to ignore the grid.",
  fixture:
    'Move near a position and it turns blue, with a tag such as "On LX 1". Click, and the fixture hangs there. Hold `Alt` to place it anywhere. Press `Esc` when you\'ve finished.',
  line: "Drag to draw. Hold `Shift` to keep the line level or upright, and `Alt` to ignore the grid.",
  rectangle:
    "Drag from one corner to the opposite one. Hold `Alt` to ignore the grid.",
  ellipse:
    "Drag from one corner of the space it fills to the opposite one. Hold `Alt` to ignore the grid.",
  note: "Click where the note goes. To change a note later, double-click it.",
  dimension:
    "Drag between two points to show the distance between them. An end dropped on a fixture, the end of a position or the corner of a shape stays fixed to it.",
  measure:
    "Drag between two points on the picture that you know the distance between, such as the two sides of the proscenium.",
};

/** Hints for the select tool, by what's selected. */
export const SELECTION_HINTS = {
  fixture:
    "The position this fixture hangs on is tinted blue. An orange dot means it's on none. Drag the round handle to turn it in steps of 15°, or a label's dashed box to move that label.",
  position:
    "Drag a square handle to move that end, or drag the name to move it. Moving a position takes its fixtures with it.",
  line: "Drag a square handle to move that end of the line.",
  sized: "Drag a corner handle to resize it. The opposite corner stays put.",
  note: "Double-click the note to change its text.",
  dimension:
    "Drag an end onto a fixture, the end of a position or the corner of a shape to fix it there. The distance follows when that thing moves.",
  backdrop:
    "To make the picture true to scale, open **Details** and choose **Set scale from two points**.",
  several:
    "Drag to move them together, or use the arrow keys. Hold `Shift` while dragging to keep to a straight line. **Details** can align, space and group them.",
  readOnly:
    "You can look round this plan but not change it. Ask an administrator for access to change the project's files.",
} as const;

/** Shown in the middle of a plan with nothing on it. */
export const EMPTY_PLAN = {
  title: "Nothing on this plan yet",
  steps: [
    "Draw a position, such as a bar, with **Add position** (`B`).",
    "Hang fixtures on it with **Add fixture** (`F`).",
    "Or start with a picture of the ground plan: choose **Add backdrop**, then draw over it.",
  ],
  more: "**Help** has the rest.",
};

/** Tooltips for the toolbar's other buttons. `keys` are shown after the name. */
export const BUTTON_TIPS = {
  back: {
    label: "Back to the list of plans",
    help: "Saves the plan first.",
  },
  backdrop: {
    label: "Add backdrop",
    help: "A picture or the first page of a PDF to draw over, such as the venue's ground plan. Set its scale from two points once it's on the plan.",
  },
  fixtureType: {
    label: "Fixture type",
    help: "Choose a fixture to place it with your next click. Search by name or nickname, such as a maker or a model.",
  },
  layer: {
    label: "Layer for new things",
    help: "Whatever you draw or place next goes on this layer. Show, hide and lock layers in Details.",
  },
  layout: {
    label: "Layout",
    help: "To scale draws everything where it really is. Schematic lets you spread the same fixtures out so they're easier to read. Moving something in one doesn't move it in the other.",
  },
  undo: { label: "Undo", keys: ["Ctrl", "Z"] },
  redo: { label: "Redo", keys: ["Ctrl", "Shift", "Z"] },
  zoomOut: {
    label: "Zoom out",
    help: "Or hold Ctrl and scroll, or pinch.",
  },
  zoomIn: {
    label: "Zoom in",
    help: "Or hold Ctrl and scroll, or pinch.",
  },
  fit: { label: "Fit the sheet", help: "Shows the whole plan." },
  saveState: {
    label: "The plan saves itself",
    help: "A moment after each change. If someone else changes the plan while you have it open, you're asked whether to keep your plan or load theirs.",
  },
  sheet: {
    label: "Sheet",
    help: "Paper size, scale, the grid things snap to, metres or feet, colour fills, and the title block with its logo.",
  },
  details: {
    label: "Details",
    help: "Everything about what's selected. With nothing selected, the plan's layers.",
  },
  paperwork: {
    label: "Paperwork",
    help: "Every fixture in a table to edit, reports such as the channel hookup, and checks on the patch.",
  },
  equipment: {
    label: "Equipment",
    help: "What the plan needs against what's in stock for the project's dates, and adds it to the project.",
  },
  symbols: {
    label: "Your symbols",
    help: "Symbols your organisation has made, shared by all its plans. Import one from an SVG file, or change one's name, size and hanging point.",
  },
  saveAsSymbol: {
    label: "Save as symbol",
    help: "Makes a symbol from the lines, rectangles and ellipses selected, for every plan in the organisation. Draw it at full size, with its front upstage.",
  },
  pdf: {
    label: "Export PDF",
    help: "Downloads the plan as it's drawn, at the sheet's paper size and scale. The arrow beside it prints a large sheet across A4 or A3 pages, fits it to one page, or exports every sheet in one file.",
  },
  help: {
    label: "Help",
    help: "The guide and every keyboard shortcut.",
    keys: ["?"],
  },
} satisfies Record<string, { label: string; help?: string; keys?: string[] }>;

/** Tooltips for the buttons on the list of plans. */
export const LIST_TIPS = {
  import:
    "Opens a .lxxplot file as a new plan here. Its positions, fixtures and drawing come across.",
  startFrom:
    "Copies the venue's plan, such as its house rig, as a new plan on this project.",
  new: "Starts an empty plan, saved with this record's files.",
};

export interface Shortcut {
  /** Keys held together, or a few alternatives each as its own list. */
  keys: string[][];
  does: string;
}

/** Shortcuts other than the tools' own keys, which come from the toolbar. */
export const SHORTCUTS: { title: string; items: Shortcut[] }[] = [
  {
    title: "Selecting",
    items: [
      { keys: [["Shift", "Click"]], does: "Add to the selection, or take out" },
      {
        keys: [["Shift", "Drag"]],
        does: "Add a box of things to the selection",
      },
      { keys: [["Ctrl", "A"]], does: "Select everything" },
      { keys: [["Esc"]], does: "Clear the selection and go back to Select" },
    ],
  },
  {
    title: "Moving and turning",
    items: [
      { keys: [["Arrow keys"]], does: "Move by one grid square" },
      { keys: [["Shift", "Arrow keys"]], does: "Move by ten grid squares" },
      { keys: [["Shift", "Drag"]], does: "Keep to a straight line" },
      { keys: [["Alt", "Drag"]], does: "Ignore the grid and positions" },
      { keys: [["["], ["]"]], does: "Turn by 15°" },
      {
        keys: [
          ["Shift", "["],
          ["Shift", "]"],
        ],
        does: "Turn by 1°",
      },
    ],
  },
  {
    title: "Editing",
    items: [
      { keys: [["Ctrl", "Z"]], does: "Undo" },
      {
        keys: [
          ["Ctrl", "Shift", "Z"],
          ["Ctrl", "Y"],
        ],
        does: "Redo",
      },
      { keys: [["Ctrl", "C"]], does: "Copy" },
      { keys: [["Ctrl", "X"]], does: "Cut" },
      { keys: [["Ctrl", "V"]], does: "Paste" },
      { keys: [["Ctrl", "D"]], does: "Duplicate" },
      { keys: [["Delete"], ["Backspace"]], does: "Delete" },
    ],
  },
  {
    title: "Moving round the plan",
    items: [
      { keys: [["Scroll"]], does: "Move up and down" },
      { keys: [["Shift", "Scroll"]], does: "Move left and right" },
      { keys: [["Ctrl", "Scroll"]], does: "Zoom" },
      { keys: [["Middle button", "Drag"]], does: "Move the view" },
      { keys: [["Pinch"]], does: "Zoom, on a touchscreen or trackpad" },
      { keys: [["?"]], does: "Open this help" },
    ],
  },
];

export interface GuideSection {
  id: string;
  title: string;
  /** Paragraphs, or a list of steps. */
  body: (string | string[])[];
}

export const GUIDE: GuideSection[] = [
  {
    id: "start",
    title: "Start a plan",
    body: [
      "A plan is a drawing of what hangs where: the positions, the fixtures on them, and enough of the venue to make sense of it. It's saved with the project's files, and saves itself as you work.",
      [
        "Choose **Sheet** and set the paper size and scale, such as A1 at 1:25. Fill in the title block while you're there, add a logo to it with **Add logo**, and choose whether lengths are shown in metres or in feet and inches.",
        "If you have a picture of the venue's ground plan, add it with **Add backdrop** and set its scale.",
        "Draw the positions with **Add position** (`B`).",
        "Hang fixtures on them with **Add fixture** (`F`).",
        "Open **Paperwork** to number and patch them.",
      ],
      "Under **Sheet**, **Drawing title** is printed in the title block, such as Lighting plan. **Fit the sheet to the drawing** moves and scales the sheet so everything is inside the border and clear of the title block. An orange line there tells you when part of the drawing is outside the border.",
      "The two dashed red lines are the centre line and the setting line. Everything is measured from where they cross: across is the distance towards stage left, and upstage is the distance away from the audience.",
      "On a narrow page, such as a laptop, the toolbar's buttons show only their icons, and the zoom buttons move to the top right of the drawing. Hover over a button to see its name and what it does.",
    ],
  },
  {
    id: "positions",
    title: "Positions",
    body: [
      "A position is anything fixtures hang on or stand on, such as a bar, a boom, a truss or the floor.",
      "Choose **Add position** (`B`) and drag from one end to the other. Hold `Shift` to keep it level or upright. It gets the next free name, which you can change in **Details**.",
      "Select a position to see a square handle at each end. Drag one to move that end. Drag the position itself, and its fixtures go with it.",
      "In **Details**, set the position's kind, such as bar, truss, ladder or boom, and its height, which is written beside its name. **Number units along it** numbers its fixtures in order.",
      "**Ruler marks every** draws a tick along the position at the spacing you enter, such as every 500 mm, to measure hanging places from.",
      "**The name.** Select a position and drag its name to move it on the drawing. **Details** sets the name's size on paper, bold and italic, and whether its height is written after it. **Put the name back** returns it to where it started.",
      "Any box that takes a length accepts millimetres, metres, or feet and inches. For example: 2400, 2.4m or 8' 6\".",
    ],
  },
  {
    id: "fixtures",
    title: "Fixtures",
    body: [
      "Choose a fixture in the box beside the tools, and the next click places it. Type to search by name or nickname, such as a maker or a model. Types already on the plan are listed first. **Add fixture** (`F`) places the type chosen last.",
      "Click on the plan to place one. Each click places another, until you press `Esc`.",
      '**Hanging on a position.** Bring a fixture close to a position, when placing or dragging it, and the position turns blue with a tag such as "On LX 1". Let go and the fixture hangs there: it\'s listed under that position in the paperwork, and it moves when the position moves.',
      "Select a fixture and the position it hangs on stays tinted blue. A fixture with an orange dot is on no position. The dot is only on screen, never on the PDF.",
      "Hold `Alt` while you place or drag a fixture to put it exactly where the pointer is, on no position and off the grid.",
      "**Turning.** Select one fixture and drag its round handle. It turns in steps of 15°, or freely with `Alt` held. `[` and `]` turn whatever is selected by 15°, or by 1° with `Shift`.",
      "Channel, address, colour, purpose and the rest are in **Details** for the selected fixtures, and in the table in **Paperwork**. Where a fixture type has modes, **Mode** chooses one and says how many addresses the fixture takes.",
    ],
  },
  {
    id: "cells",
    title: "Fixtures with several cells",
    body: [
      "Some fixtures are several lights in one, such as a batten with four circuits. Each cell has its own channel, address and colour.",
      "Select one and find **Cells** in **Details**. Set how many cells every fixture of that type has. The usual channel, address and colour are its first cell, and a row appears for each of the others.",
      "**Number cells on from the first** fills in the rest, counting up from the first cell's channel and address.",
      "The cells share the addresses of the fixture's mode equally. In a mode with fewer addresses than cells, every cell has the fixture's own address. With no mode, each cell takes one address. Changing the fixture's address or mode moves the later cells to match.",
      "In **Paperwork**, each cell has its own row in the channel hookup, the schedules, the patch and the colour cut list.",
    ],
  },
  {
    id: "symbols",
    title: "Your own symbols",
    body: [
      "If the library doesn't have something you own, add a symbol for it. Your symbols are shared by every plan in the organisation, and appear in the fixture picker under **Your symbols**.",
      "**From a file.** Choose **Symbols**, then import an SVG file. Only its shapes are kept. Text, pictures, colours and links are left out, and a message says how many things were skipped.",
      "**By drawing one.**",
      [
        "Draw it on a plan with the line, rectangle and ellipse tools, at full size, with its front pointing upstage.",
        "Select the shapes.",
        "Choose **Save as symbol** in **Details**, beside **Group**.",
      ],
      "Either way, a form asks for its name, the other names people call it so search finds it, its real width, and where its hanging point is from the left and from the back. Choose its kind too: lights get a channel number, and staging, sound, video and equipment don't. Power, weight and an asset type are optional.",
      "A plan keeps its own copy of each symbol it uses. Deleting a symbol never changes plans that already use it. After editing a symbol, choose it again in the fixture picker to update that plan.",
    ],
  },
  {
    id: "labels",
    title: "Labels and colour",
    body: [
      "A label is a detail written beside a fixture on the plan, such as its channel, dimmer, circuit or purpose.",
      "Select a fixture and find **Written beside every…** in **Details**. For each detail, choose where it goes: inside the symbol, in front, behind, to the left or to the right, and the shape drawn round it. That sets it for every fixture of that type. **Use these labels on every type** copies the choices to the rest of the plan.",
      "A label is only drawn once its detail is filled in, so an empty circuit leaves no empty box.",
      "To move a label on one fixture alone, select that fixture and drag the label's dashed box. **Put moved labels back** undoes it. Untick a detail under **Written beside this fixture** to leave it off that one fixture.",
      "**Colour.** Enter a gel number in a fixture's colour, such as L201 or R02, and its symbol is filled with roughly that colour. A fill set by hand wins. To print in black and white, turn off **Fill fixtures with their colour** under **Sheet**.",
    ],
  },
  {
    id: "select",
    title: "Select, move and arrange",
    body: [
      "With **Select** (`V`), click something to select it. Hold `Shift` and click to add another or take one out. Drag across an empty part of the plan to draw a box: everything wholly inside it is selected.",
      "Drag what's selected to move it. It snaps to the grid, which you set under **Sheet**. Hold `Alt` to ignore the grid, and `Shift` to keep to a straight line. The arrow keys move by one grid square, or ten with `Shift`.",
      "With several things selected, **Details** can align them, space them evenly, mirror them across the centre line, bring them to the front or send them to the back, and group them so they select together.",
      "**Repeat in a row** makes evenly spaced copies of whatever is selected, such as six more of the same fixture along a bar.",
      "**Select others with the same** finds every fixture that shares a detail with the one selected, such as its type or colour.",
      "Copy, cut, paste and duplicate work as they do elsewhere. A copy lands a little way from the original.",
    ],
  },
  {
    id: "venue",
    title: "Drawing the venue",
    body: [
      "**Draw line** (`L`), **Draw rectangle** (`R`) and **Draw ellipse** (`E`) draw the set and the building. Select a shape to change its line, fill and size in **Details**, or drag its handles.",
      "**Add note** (`T`) puts text on the plan. Double-click a note to change it.",
      "**Add dimension** (`D`) writes the distance between two points. Drag from one to the other. Drop an end on a fixture, the end of a position or the corner of a shape and it stays fixed there, so the distance follows when that thing moves. Drag the end away to free it. **Details** sets how far the line stands off and the size of its text.",
      "**A backdrop** is a picture to draw over, such as a ground plan from the venue. To make it true to scale:",
      [
        "Choose **Add backdrop** and pick a PNG, JPEG or WebP picture, or a PDF. A PDF's first page is placed as a picture.",
        "With the picture selected, open **Details** and choose **Set scale from two points**.",
        "Drag between two points on the picture that you know the distance between, such as the two sides of the proscenium.",
        "Enter that distance in millimetres. For example: 8000 for an opening 8 m wide.",
      ],
    ],
  },
  {
    id: "layers",
    title: "Layers",
    body: [
      "Layers keep the venue, the set and the rig apart. With nothing selected, **Details** lists them, drawn from the bottom of the list up.",
      "Each layer can be hidden, locked so nothing on it can be selected, left off the printed plan, or drawn in grey. Grey suits a venue drawing that sits behind the rig.",
      "New things go on the layer chosen in the toolbar. To move something to another layer, select it and change **Layer** in **Details**.",
    ],
  },
  {
    id: "layouts",
    title: "To scale and schematic",
    body: [
      "Every plan has two layouts of the same fixtures. **To scale** draws each thing where it really is. **Schematic** lets you straighten and spread things out so the plan is easier to read, such as booms laid flat beside the stage.",
      "Moving something in the schematic layout changes only where it's drawn there. Nothing moves in the real world, and the paperwork stays the same.",
      "Shapes, notes and backdrops have a **Shown in** setting, so a venue drawing can appear in one layout and not the other.",
    ],
  },
  {
    id: "sheets",
    title: "Several sheets",
    body: [
      "One plan can print as several sheets, such as the whole rig at 1:50 and the front of house at 1:25. They all show the same positions and fixtures. Each has its own paper, scale, layout and title block.",
      "The sheets are listed at the bottom left of the drawing. **New sheet** adds one that starts as a copy of the sheet you're on. Choose a sheet to work on it.",
      "On any sheet after the first, **Sheet** also has its name and **Delete sheet**. Deleting a sheet removes only that page, never anything drawn.",
      "**Export PDF** makes the sheet you're on. The arrow beside it can export all the sheets in one file, numbered in the title block.",
    ],
  },
  {
    id: "view",
    title: "Moving round the plan",
    body: [
      "Scroll to move up and down, and hold `Shift` to move sideways. Hold `Ctrl` and scroll to zoom in on the pointer. On a trackpad, pinch to zoom.",
      "With a mouse, hold the middle button and drag. Or choose **Move the view** (`H`) and drag.",
      "On a touchscreen, drag an empty part of the plan with one finger to move, and pinch with two to zoom.",
      "**Fit the sheet** brings the whole plan back into view.",
    ],
  },
  {
    id: "paperwork",
    title: "Paperwork",
    body: [
      "**Paperwork** opens below the drawing. Selecting a fixture in one selects it in the other.",
      "**Fixtures** is a table of every fixture. Type in a cell to change it. Select several rows to change them together: **Set a field** gives them all the same value, such as a colour, and **Fill in sequence** numbers them in order, such as channels 1, 2, 3 along a bar. **Renumber units** numbers the fixtures along each position. **Columns** chooses what's shown and adds columns of your own.",
      "**Reports** makes the lists a show needs from the same information, such as the channel hookup, instrument schedule and colour cut list. Download each as a PDF or CSV. **New custom report** builds one with your own columns, grouping and order.",
      "**Checks** lists numbering and patch problems, such as addresses that overlap or a channel on two fixtures. **Show fixtures** takes you to them.",
      "**Checks** also warns about the drawing. **Smallest spacing between fixtures** flags fixtures on one position that hang closer together than you allow, such as 450 mm. At 0, only fixtures that overlap at their real size are flagged. Those fixtures also get an amber ring on the drawing in the To scale layout, which is only on screen, never on the PDF. **Smallest text** flags text too small to read once printed.",
    ],
  },
  {
    id: "equipment",
    title: "Equipment",
    body: [
      "**Equipment** compares what the plan uses with what the organisation has in stock.",
      "Link each fixture type to an asset type. On a project, the list then shows how many are free for the project's dates, and marks where the plan needs more than there are.",
      "**Add to project** adds the plan's equipment to the project, after showing you what will be added.",
      "To say which asset a fixture is, select it and choose its **Asset** under **Stock** in the details. A fixture whose asset has an open maintenance job is then marked on the drawing: red if the job stops the asset going out, yellow if not. The jobs are listed in the fixture's details and in **Equipment**, so a faulty fixture doesn't reach the rig.",
      "The scan button beside **Asset** reads the asset's label with AdamRMS's scanner and links that asset.",
      "**Rig check**, in **Equipment**, works along one position at a time. Choose **Scan**, then scan each fixture's label in the order they hang, or type its asset ID. Each scan links the asset to the next fixture. It stops to tell you when a label isn't an asset, is the wrong asset type, or belongs to an asset the plan has somewhere else, which you can move.",
      "Turn on **Venue's own** for a fixture that's part of the venue's rig. It's left out of the equipment the project needs. A plan started from a venue's plan has it on for every fixture that came with it.",
    ],
  },
  {
    id: "ai",
    title: "Asking AdamRMS AI about a plan",
    body: [
      "AdamRMS AI can read any plan saved on a project or location. Ask it things such as which channels have no colour, what hangs on LX 2, or how many of each fixture the rig needs. It can run the same checks as **Paperwork** and give you a report, such as the channel hookup.",
      "It can also change a plan: hang fixtures along a bar, number channels, patch addresses, set colours, or draft a whole rig from a description. It asks before it changes anything, and it can only do what you're allowed to do yourself.",
      "It draws with the symbol library and the fixture types already on the plan. To use one of your own symbols, place it on the plan once first.",
      "An AI tool connected to AdamRMS, such as Claude, can do the same, and can also look at a picture of the plan to check its work.",
      "If the plan is open here while it's changed, your next change brings up a message. Choose **Load their plan** to see what was changed.",
    ],
  },
  {
    id: "saving",
    title: "Saving, undo and printing",
    body: [
      "The plan saves itself a moment after each change. The toolbar says **Saved** when it's safe.",
      "If someone else, or AdamRMS AI, saves the same plan while you have it open, a message asks which plan to carry on with. **Keep my plan** replaces what they saved with yours. **Load their plan** shows theirs, and **Undo** then brings yours back if you change your mind.",
      "**Undo** (`Ctrl` `Z`) steps back through your changes since you opened the plan.",
      "**Export PDF** downloads the plan at the sheet's paper size and scale, with its title block and key. Layers set to be left off the printed plan aren't included.",
      "**No large printer?** The arrow beside **Export PDF** has two other ways to print. **Export across A4 pages**, or A3, keeps the plan at its true scale and splits it over as many pages as it needs. Each page overlaps the next by 10 mm, has corner marks to trim by, and says its row and column, so they tape together into the full sheet. **Export fitted to A4**, or A3, shrinks the whole plan onto one page, which isn't at scale but is handy to carry.",
    ],
  },
  {
    id: "share",
    title: "Sharing a plan",
    body: [
      "**Share** makes a public link to the plan for people without an AdamRMS account, such as a venue or a touring crew. Anyone who has the link can look round the plan and download it as a PDF. They can't change it, and they see nothing else in AdamRMS.",
      "Give the link a name that says who it's for, choose when it expires if it should, and choose whether to include the paperwork. The link's address is shown once, when you create it, so copy it then.",
      "A link shows the plan as it was when you made the link. Later changes don't show until you choose **Update link**. The address stays the same.",
      "**Revoke link** stops it working at once for everyone who has it.",
      "The **Share** button only appears if you're allowed to create public links.",
    ],
  },
  {
    id: "venue-plans",
    title: "The list of plans",
    body: [
      "A plan saved on a location belongs to the venue, such as its house rig. On a project at that location, **Start from** copies it as the project's own plan, so the bars and house fixtures are already there.",
      "**Import plan** on the list of plans opens a .lxxplot file as a new plan. Its positions, fixtures, shapes and pictures come across. If anything couldn't be brought in, a message says what.",
      "The menu at the end of each row on the list of plans has **Rename plan**, **Duplicate plan** and **Delete plan**. A duplicate is a separate plan from then on, so use one to try an idea without changing the original.",
      "A deleted plan moves to the trash in Files, where it can be restored for 30 days. Its public links stop working at once, and stay off if the plan is restored. Anyone who has the plan open is told when they next change it, and can save what they have as a new plan.",
    ],
  },
];
