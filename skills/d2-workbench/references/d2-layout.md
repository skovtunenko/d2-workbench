# Look and layout

- [Decide before you write](#decide-before-you-write)
- [The grid map](#the-grid-map)
- [Fold a long strip](#fold-a-long-strip)
- [Constructions that fail](#constructions-that-fail)
- [Emphasis](#emphasis)
- [What the page adds to D2](#what-the-page-adds-to-d2)
- [Checklist for the first look](#checklist-for-the-first-look)

## Decide before you write

1. **The subject.** Choose the one or two blocks or the path that proves the sentence of the diagram. They get the emphasis, and nothing else does.
2. **The format.** Count the blocks in the longest line first. Up to five may stay in one line, also when the picture is much wider than high. More make a strip, and the page shrinks a strip until it fits: each further block makes every label smaller. [Fold it](#fold-a-long-strip) before `build` warns, because its warning comes late, at labels below 9 px. A new direction is no remedy: the picture stays a strip. Where the count leaves you the choice, take the construction whose picture is between 2:1 and 1:2.
3. **Who places the blocks.** Use the first line that fits:

| The picture is | Layout |
| --- | --- |
| a table, lanes, a timeline, layers, a flow that you can sketch on squared paper, or questions of which two lead to the same option | a grid map: you draw the picture as text, and D2 only sizes the cells |
| a ring or a hub | `layout: cycle` |
| messages between actors | `layout: sequence` |
| a decision tree where each option has one way in, parallel branches, an argument | `layout: hierarchical` |
| a tree of terms, causes with at most three levels | `layout-engine: elk`. It keeps the levels and the order of the branches |
| containers with connections that cross them | `layout-engine: tala` with a `direction` |

`layout-engine: tala` fits every row but the ELK one: `cycle` and `hierarchical`, also inside one container, stop with an error under another engine, and ELK and dagre ignore `near: other_block` without a word. `dagre` is left for a simple one-way flow. TALA may draw a flow that has an arrow back from top to bottom, also under `direction: right`: when the first look shows another direction than the one you wrote, take `dagre` or `elk` and look again. Where the settings stand is in [d2-language.md](d2-language.md#the-settings-block).

## The grid map

```d2
layout: grid {gap: 56}
layout.map: |
  ask    _
  check  refuse
  pay    _
|
*.width: fit
*.height: fit

check: "Enough\nmoney?" {shape: diamond}
ask -> check
check -> pay: yes
check -> refuse: no {style.stroke-dash: 4}
```

- `_` is an empty cell. A name in neighboring cells spans them, as one option beside two questions does.
- `*.width: fit` and `*.height: fit` keep the blocks at the size of their text. Without them each block fills its cell, which is right for a table and wrong for a flow.
- One block that shall fill its cells while the others fit their text takes the property back: `few: "At most three" {height: null}`, or `width: null`. A block over two rows then gets a straight arrow from each of them. D2 has no value `fill`.
- `gap` is the room for the arrows and their labels: 48 to 64 with labels, 8 to 16 in a table.
- Put connected blocks in neighboring cells. An arrow over an occupied cell goes around it or crosses it.
- The map names all children, so a new block needs a place in the map too.

## Fold a long strip

A line of blocks, with a label on each arrow, opens on the page with labels that shrink as the line grows. With `elk` and `dagre` in both directions, and with `tala` downward, the labels are small early: at best, with twelve short blocks they are about half their size, below 9 px, and `build` warns. `tala` with `direction: right` keeps them larger: twelve blocks of one word stay just above 9 px, and twelve with longer names do not. Blocks of one word have larger labels to the right, and blocks with long names downward, but each further block shrinks both. On a map with two rows the same labels have their full size. So take the first remedy that fits:

1. Merge steps that the reader does not tell apart, until five or fewer stand on the main path.
2. Put the path on a grid map with two rows. The second row runs back, so that each arrow joins two neighbors:

```d2
layout: grid {gap: 64}
layout.map: |
  ask   price  send   sign
  hand  test   build  plan
|
*.width: fit
*.height: fit

ask: "Ask for a quote"
price: "Price the job"
send: "Send the offer"
sign: "Sign it"
plan: "Plan the work"
build: "Build it"
test: "Test it"
hand: "Hand it over"
ask -> price -> send -> sign -> plan -> build -> test -> hand
```

3. Put blocks without an order between them into one container with a grid.
4. Move the inside of a part to a board of its own.

## Constructions that fail

| You see or plan | Do this |
| --- | --- |
| lanes whose steps do not line up in time | give every lane its own `layout.map` with the same number of columns and `widths: equal` |
| a decision tree with arrows that go around it | `layout: hierarchical`, and ports on the diamonds: `yes: "" {shape: port {side: bottom}}`, then `ask.yes -> next: yes` |
| a branch that comes back to the main path as a big loop | remove the ports, or use a grid map |
| the option that two answers lead to sits in a far corner, behind long arrows and an empty area | a grid map with that option in the cells beside both questions. `hierarchical` puts it below all questions, with ports and without them |
| one block with the same arrow to five neighbors | put the five into one container and draw one arrow |
| `shape: text` in a grid sits in the corner of its cell | a normal block with `style: {fill: transparent; stroke-width: 0}` |
| `shape: person` as a small sign on a system or a role | a plain block: the person shape is large. Use it for one real person at the edge |
| an arrow into a container goes around its title | `label.near: bottom-center` on the container, or the side that no arrow uses |
| labels on other lines after a turn to `direction: down` | a grid map |
| the sign of a `tooltip` covers an arrowhead: it sits on the top right corner | move that text below the diagram |
| Cyrillic labels in a serif font beside hand-drawn Latin ones, with `sketch: true` | `sketch: false`: the hand font of D2 has no Cyrillic letters |
| a wide, flat diamond | break its label into two lines with `\n` |
| crow's feet (`cf-many`) that do not appear | connect with `<->`, not with `--` |
| a long strip | [fold it](#fold-a-long-strip); do not only turn it |
| `worker-1`, `worker-2`, `worker-3` with the same arrows | one block `"Worker ×3"` with `style.multiple: true` |
| a block that belongs to two containers | one container, and one loop around the blocks that share the other property: [across](../examples/across.d2) |

When a layout still looks wrong, try in this order and look at each result: another line of the table above, another direction, another order of the declarations, then fewer elements.

## Emphasis

The reader can change the theme on the page, also to a dark one. So mark meaning with shape and line, which stay in every theme:

| Meaning | D2 |
| --- | --- |
| the subject, or the path to read first | `style.stroke-width: 4` |
| outside the subject's control, later, optional, a failure, the exception beside the main path; between causes, an effect that lowers | `style.stroke-dash: 4` |
| gone | `style: {stroke-dash: 4; opacity: 0.5}` |
| data at rest; a document; a question with labeled exits | `shape: cylinder`; `document`; `diamond` |

Most elements stay plain. The label says the meaning too: a dashed arrow says "times out" or "lowers". One diagram uses the dash for one meaning.

**A color of your own** is for a verdict, such as good and bad. Set `fill`, `stroke`, and `font-color` together, as the classes of [comparison](../examples/comparison.d2) do. With only one of them set, the text can vanish in a dark theme.

**A mark on the one finding.** An annotation draws a mark and a note over the finished picture and moves nothing. Use at most two in a diagram:

```d2
direction: down
api: API
db: DB {shape: cylinder}
api -> db
db.annotation: "empty at 9:00" {shape: circle}
(api -> db)[0].annotation: "1000 equal queries" {shape: trace}
```

The other marks are `box`, `underline`, `brace`, `cross`, `highlight`, `arrow`, and `lasso`: on a class, `classes.health.annotation: "holds health data" {shape: lasso}`, it draws one loop around all blocks of the class, also across containers. The note takes free room beside its block, so mark a block that has some; in a crowded place the note covers a neighbor or the title of a container.

**A legend** is the last remedy, when a mark has no room for words: [d2-language.md](d2-language.md#text-links-legend).

## What the page adds to D2

- The page and the commands draw with a margin of 24 (`pad: 24`), where D2 alone takes 100, and with `tala` when a text names no engine, where D2 alone takes `dagre`, and `tala` only for a diagram with `layout: cycle`, `hierarchical`, or `orthogonal`. So a block that you paste into another tool of the same D2 version gives the same picture with a wider margin. To pin the margin, write `pad` into `d2-config`.
- A picture as the icon of a block comes from a web or file address, and the page works without a network. So the build takes only the icons of D2's own sheet that this skill holds, `icon: https://icons.d2lang.com/dev%2Fpostgresql.svg`: it puts a copy of each used icon into the page and into every exported picture, and the address stays in the text. `workbench.mjs icons <word>` lists the addresses; never guess an address. The build refuses every other web or file address. It accepts a `data:` address, and the `icon` of a port or of a moving connection, which is no picture.
- D2 does not wrap a label. Break it with `\n` in a quoted string. It does not wrap a paragraph of a Markdown block either, and a new line in the text of the paragraph changes nothing: write short paragraphs or a list.
- Each board of `layers`, `scenarios`, and `steps` has a tab on the page and a picture from `look`. `link: layers.name` also puts a link icon on the block, which opens that board.

## Checklist for the first look

Look at the picture before you read its source again.

1. The picture alone proves the sentence that you wrote for it.
2. The eye lands first on the subject. One or two things stand out, not five.
3. Every arrow has a direction and a verb that the reader understands, in one to three words; the rest goes into the text below. A tree needs no verbs, and neither does a plain "then".
4. No label is cut, covered, or crossed by a line; no arrow takes a detour around the picture; the flow runs in the direction that you wrote.
5. The labels are readable at the width of the page, and no large area is empty.
6. A block holds a name of at most two short lines. Its meaning is in `tooltip` or in the text below. The exception is a block of Markdown or code whose content is the explanation: keep it, when [forms.md](forms.md#forms-that-look-alike) says that its words belong in the picture.
7. A container names a real group of the domain.
8. Terms are the material's own, and each unfamiliar one is explained.
9. An overview has at most about 15 blocks, a detail diagram at most about 25.
