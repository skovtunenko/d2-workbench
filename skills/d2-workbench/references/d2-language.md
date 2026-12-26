# D2 guide (D2 v0.12.0)

The syntax of the D2 version inside the page. What you remember from another version may no longer compile. How to choose a layout is in [d2-layout.md](d2-layout.md), and which construct fits a thought is in [forms.md](forms.md).

- [The settings block](#the-settings-block)
- [Names and declarations](#names-and-declarations)
- [Blocks, connections, containers](#blocks-connections-containers)
- [Ports](#ports)
- [Styles and classes](#styles-and-classes)
- [Globs and filters](#globs-and-filters)
- [The index of a connection](#the-index-of-a-connection)
- [Layout keywords](#layout-keywords)
- [Sequences](#sequences): spans and groups, outcomes, lost and crossing messages, lifelines and notes
- [Tables and classes of code](#tables-and-classes-of-code)
- [Boards](#boards): layers, scenarios, steps, views of one model
- [Text, links, legend](#text-links-legend)
- [Mistakes to avoid](#mistakes-to-avoid)
- [Word lists](#word-lists): shapes, styles, positions, themes, reserved words

## The settings block

Each diagram starts with its own settings, written out. The page has no shared layout or theme.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
direction: right

shop: Shop
bank: Bank
shop -> bank: pays
```

| Key | Value |
| --- | --- |
| `layout-engine` | `tala`, `elk`, or `dagre`. Without it, D2 takes `dagre`, and the studio and the commands of this skill take `tala`. A diagram with `layout: cycle`, `hierarchical`, or `orthogonal`, also in one container or board, is the exception: D2 takes `tala` for it, and it stops with an error under `elk` or `dagre` |
| `theme` | the number or the quoted name of a [theme](#themes). An unknown one is an error |
| `sketch` | `true` draws by hand |
| `direction` | `right`, `down`, `left`, or `up`. It stands outside `vars`, because each container can have its own. Leave it out when a grid, a cycle, or a sequence places the blocks |

These keys work too, each in the same place: `dark-theme` (a second theme for a reader with a dark system), `theme-overrides` and `dark-theme-overrides` (single colors, such as `{N7: "#ffffff"}`), `pad`, `center`, `scale`, `title`, `description`, and the `animate-` keys of [animation.md](animation.md). Leave `title` and `description` out: each one makes the whole picture one image for a screen reader, and the blocks inside disappear from it. A key that D2 does not know is an error.

`theme-id` and `dark-theme-id` are the old names of `theme` and `dark-theme`. D2 0.12.0 still reads them with a warning, and D2 1.0 will not.

The snippets below are fragments: put each one under a settings block.

## Names and declarations

1. **Declare every block first, then connect.** A block is declared when its name comes last in a key outside a connection: `db`, `db: Database`, or `core.db: Database` for the `db`. A connection, a style line, or `db.shape: cylinder` also creates a block, and `build` refuses a block that exists only this way.
2. A name is a plain word of letters, digits, `_`, and `-`. The visible text is the label, in quotes when it holds punctuation.
3. Outside its container, a block has its full path: `cluster.web`. Inside, `_` is the parent.
4. A name that is a [reserved word](#reserved-words) needs quotes everywhere.

```d2
direction: right

user: Shopper {shape: person}
edge: Edge {
  cdn: CDN
  gateway: "API gateway" {shape: hexagon}
  cdn -> gateway: "cache miss"
}
data: "Data plane" {
  orders: "Orders DB" {shape: cylinder}
}

user -> edge.cdn: HTTPS
edge.gateway -> data.orders: writes
```

## Blocks, connections, containers

```d2
client: Client
vpc: VPC {
  app: "App server"
  cache: Redis {shape: cylinder}
  app -> cache: reads
  app -> _.client: push
}
client -> vpc.app: calls
vpc.app <-> client
client -- vpc.cache
```

- `->`, `<-`, `<->`, and `--` are the four connections. The label comes after the colon, and `a -> b -> c` is a chain.
- The same connection twice is two connections. To change one, use its [index](#the-index-of-a-connection).
- `x: null` deletes a block with its connections, and `(a -> b)[0]: null` deletes a connection.
- An arrowhead can have a shape and a label of its own: `{source-arrowhead: "1"; target-arrowhead: "*" {shape: diamond; style.filled: false}}`. The label shows on every end. The shape shows only on an end that has an arrow: `<-` or `<->` for the source end.

## Ports

A port is a named point on the border of a rectangle, a square, or a diamond, also when that block is a container, with any `layout`. A block of another shape cannot have ports. Several connections can share it.

```d2
direction: right
orders: Orders {
  submit: "POST /orders" {shape: port {side: left}}
  created: Created {shape: port {icon: tab}}
  worker: Worker
  submit -> worker
  worker -> created
}
web: Web
queue: Queue {shape: queue}
web -> orders.submit
orders.created -> queue
```

`side` is `auto` (with the flow), `left`, `right`, `top`, or `bottom`. `icon` is `square`, `tab`, or `none`. An empty label gives an invisible anchor. A port has no children and no `near`, and a sequence takes none. Write `submit: {shape: port}`: the short form `submit.shape: port` does not declare the port.

## Styles and classes

```d2
classes: {
  store: {
    shape: cylinder
    style.fill: "#FFF4E5"
  }
}
api: API {
  style: {
    stroke: "#3B6FD9"
    stroke-width: 2
    border-radius: 6
  }
}
db: DB {class: store}
api -> db: async {style.stroke-dash: 4}
```

Style keys stand under `style`. A color is a CSS name, a hex code, or a gradient. A block can have several classes: `class: [store; external]`. For a class name with a typo, D2 draws a plain block and says nothing: `build` refuses a class that `classes` does not hold. It does not check a diagram whose `classes` come from a variable.

**Marks that move along a connection** show a stream. They need no picture from the network:

```d2
direction: right
shop: Shop
bank: Bank
shop -> bank: payments {icon.style.animated: 2/s; icon.shape: square}
```

`2/s` sends two marks each second, `400ms` is the time of one trip, `true` is one mark at the normal speed, and `0/s` in a later step lets the stream run empty. `icon.shape` is `circle`, `square`, `triangle`, or `diamond`. Say in the label or in the text what one mark stands for. `style.animated: true` moves the dashes of the line. Both move in the page and stand still in a PNG.

## Globs and filters

A glob sets one property on many things. It works on what stands before it and after it, and it ignores the case of letters.

| Pattern | Takes |
| --- | --- |
| `*` | each block of this level, containers too |
| `**` | each block of this level and of all levels below |
| `core.*` | each block directly in `core` |
| `*.api` | the existing `api` of each container |
| `**.order*` | each block whose name begins with `order`, on any level |
| `(* -> *)[*]` | each arrow whose two ends are blocks of this level |
| `(** -> **)[*]` | each arrow, also between and inside containers |
| `***` | as `**`, and also in the boards of `layers` |

A map with a filter narrows the glob:

```d2
direction: right
core: Core {
  gateway: Gateway
  orders: Orders {shape: cylinder}
  gateway -> orders: writes
}
user: User
user -> core.gateway: asks

**: {
  &leaf: true
  style.border-radius: 6
}
**: {
  &leaf: false
  style.stroke-dash: 4
}
(** -> **)[*]: {
  &dst: core.gateway
  style.stroke-width: 4
}
```

- Filters for blocks: `&leaf: true` (no children; ports do not count), `&shape: cylinder` (also when a class sets the shape), `&class: store`, `&label: Orders`, `&connected: false` (no connection). For arrows: `&src: a`, `&dst: b`, `&label: writes`. `!&shape: cylinder` turns a filter around. Write such a glob below the blocks: above them, `!&class` and `!&label` take every block.
- **Which style wins:** a line about the one block beats its class, and the class beats a glob, wherever the glob stands. Of two lines of the same kind, the later one wins.
- A path selects and a map creates: `*.api.style.stroke-width: 4` changes each `api` that exists, but `*: {api.style.stroke-width: 4}` makes an `api` in every block.
- `hub -> *` draws an arrow from `hub` to each other block of the level.
- A glob at the root reaches the `scenarios` and `steps` that stand below it, but not those above it and not `layers`: write it above them. `***` reaches every board, `layers` too, wherever it stands.
- `build` warns about a glob that matches nothing, and about a style line that the next line replaces. It does not see a glob that takes too much or too little: compare the picture with what you wanted.

## The index of a connection

`(a -> b)[0]` is the first connection from `a` to `b`, `[1]` the second, `[*]` all of them. The index stands for the connection in a style, a label, an annotation, `null`, or as the end of another connection. After `(a -> b)[0]: null` the other connections keep their numbers in the text.

```d2
direction: right
core: Core {
  api: API
  db: DB {shape: cylinder}
  api -> db: read
  api -> db: write
}
log: Log
core.api -> log: tells

(core.api -> core.db)[1].style.stroke-width: 4
core.(api -> db)[0].style.stroke-dash: 4
(core.api -> log)[0].label: reports
```

- **In a container,** write the full paths from the top, or the container before the bracket. Both name the same arrow. `(api -> db)[0]` at the top level is an error.
- **In a group of a sequence,** the arrow belongs to the group: `retry.(db -> api)[0]`, and with outcomes `answer.held.(bank -> desk)[0]`.
- The arrow must have the ends in its own order: `a <- b` is `(a <- b)[0]` or `(b -> a)[0]`.
- A property without an index, `(a -> b).style.stroke: red`, is an error.

**A connection can start or end on another connection,** when both ends of that one are blocks or ports of the same board. A message of a sequence and an arrow that itself hangs on an arrow cannot be an end.

```d2
direction: right
client: Client
api: API
log: Log
client -> api: request
(client -> api)[0] -> log: records
```

## Layout keywords

`layout` stands at the top level or inside a container, so that one diagram can mix them. Without it, the engine places the blocks.

| Keyword | Options |
| --- | --- |
| `layout: hierarchical` | ranks, with TALA |
| `layout: orthogonal` | the regular placement of TALA |
| `layout: grid {…}` | `columns` or `rows`; `widths: fit 2 1` and `heights: equal`; `gap`, `padding`; `flow: column` fills each column first; `map` names each cell, see [d2-layout.md](d2-layout.md#the-grid-map) |
| `layout: cycle {…}` | a ring in the order of the clock; `start: top` fixes the first block, `center: hub` puts one block in the middle |
| `layout: sequence {…}` | messages in time |

`padding` of a grid works only inside a container: at the top level D2 stops with an error, and the space around the whole diagram is `pad` in `d2-config`.

`hierarchical`, `orthogonal`, and `cycle` need `layout-engine: tala`: another engine in the settings stops with an error, also when the keyword stands inside one container.

`near: top-center` puts a block of the top level at an edge of the picture, and `near: other_block` puts it beside a block. The second form works only with TALA: ELK and dagre ignore it without a word. A title inside the picture is seldom needed, because the page has a heading: `title: "Checkout" {shape: text; near: top-center; style.font-size: 28}`.

## Sequences

The order of the lines is the order of the messages. The order of the declarations is the order of the actors.

```d2
layout: sequence
client: Client
api: API
db: DB

client -> api.handle: "POST /orders"
api.handle -> db: insert
db -> api.handle: ok {style.stroke-dash: 3}
retry: "until the insert works" {
  shape: edge-group
  api.handle -> db: "insert again"
}
api.handle -> client: "201 Created" {style.stroke-dash: 3}
```

- `api.handle` is a span: a bar on the lifeline while the actor works.
- `shape: edge-group` makes a frame around messages, with the condition as its label. **Without this line the group becomes one more actor.** `build` warns when the messages of the group go between declared actors, and not when they start with `_`, as in `_.api -> _.db`.
- `style.stroke-dash: 3` marks an answer: an open arrowhead and an outlined number.
- The arrows have numbers. `layout: sequence {numbered: false}` hides them, and `inline` writes them into the text.

### Two outcomes of one request

`branched: true` puts alternatives into one frame. With `numbered: true` each outcome counts for itself: after step 1 come 2a and 2b, and the count goes on after the longer one.

```d2
layout: sequence
guest: Guest
desk: "Booking desk"
bank: Bank

desk -> bank: "hold 200"
answer: "the bank answers" {
  shape: edge-group {branched: true; numbered: true}
  held: "money held" {
    bank -> desk: approved {style.stroke-dash: 3}
    desk -> guest: "booking number" {style.stroke-dash: 3}
  }
  refused: "card refused" {
    bank -> desk: declined {style.stroke-dash: 3}
  }
}
```

Give each outcome a condition as its label, and put the good one first. For things that happen at the same time, leave `numbered` out and say it in the label of the frame.

### A message that gets lost, waits, or crosses

```d2
layout: sequence
app: App
shop: Shop

app -> shop: order
shop -> app: accepted {style.stroke-dash: 3; target-arrowhead.shape: cross; width: 130}
app -- app: "waits 5 s"
app -> shop: "order again" {height: 90; vertical-gap: -50}
app -> shop: cancel {height: 20}
```

- **Lost:** a cross at the target and a `width` that ends the arrow on its way. Without `width`, the cross sits on the receiver, and the message looks delivered. D2 makes a `width` larger when the label needs it.
- **A wait** is `--`. `app -- app` lets one actor wait, and `app -- shop` a pair. It has no number.
- **Crossing:** `height` is how far the arrow falls on its way, and a negative `vertical-gap` starts the next message before this one arrives. Here the shop gets the cancel before the order. The numbers follow the order of sending.
- `vertical-gap: 0` puts a message on the same height as the one before, when both have room.

### Lifelines, notes, long conversations

```d2
layout: sequence
ours: "Our side" {
  shape: actor-group
  api: API
  worker: Worker
}
bank: Bank

ours.api -> ours.worker.create: start
ours.worker -> bank: charge
bank -> ours.worker: ok {style.stroke-dash: 3}
ours.worker.memo: "Keeps the receipt" {shape: page}
ours.api -> ours.worker.delete: stop
```

- `worker.create` begins a lifeline and `worker.delete` ends it. Declare the actor all the same. For a span with that name, quote it: `worker."create"`.
- `shape: page` is a note on the lifeline. The same key under the next actor on the next line, `bank.memo: {shape: page}`, makes one note over both.
- `annotation` on a message puts a remark beside it: `a -> b: read {annotation: "cache hit"}`.
- `mid: {shape: sequence-diagram-checkpoint}` between two messages repeats the names of the actors, and `layout: sequence {mirrored: true}` repeats them at the bottom.
- `shape: actor-group` puts a frame around actors.

## Tables and classes of code

```d2
direction: right
orders: Orders {
  shape: sql-table
  id: int {constraint: primary-key}
  customer_id: int {constraint: foreign-key}
  total: "numeric(12,2)"
}
customers: Customers {
  shape: sql-table
  id: int {constraint: primary-key}
  mail: varchar {constraint: unique}
}
service: OrderService {
  shape: class
  +repo: OrderRepository
  +place(cart Cart): Order
  -validate(cart Cart): bool
}
orders.customer_id -> customers.id: "placed by"
service -> orders: writes
```

A column can have several constraints: `[primary-key; foreign-key]`. In a class, `+` is public, `-` private, `#` protected; quote a line that starts with `#`.

## Boards

A board is another picture behind the first one. The page shows each board in a tab.

| Keyword | A board of it |
| --- | --- |
| `layers` | starts empty: the inside of a block, opened by `link: layers.api` |
| `scenarios` | starts as a copy of the board around it: a variant or a view |
| `steps` | starts as a copy of the step before: a story, see [animation.md](animation.md) |

```d2
direction: right
web: Web
api: API {link: layers.api}
db: DB {shape: cylinder}
web -> api -> db

layers: {
  api: {
    handler: Handler
    service: Service
    handler -> service: calls
  }
}
scenarios: {
  outage: {
    db.style.opacity: 0.3
    copy: "Copy of the DB" {shape: cylinder}
    api -> copy: "reads instead"
  }
}
```

### Views of one model

Write the whole model once, hide all of it in a scenario, and bring back the part that the view needs. A connection brings its two ends and their containers back with it.

```d2
direction: right
student: Student
school: School {
  enroll: Enrollment
  grades: "Grade book"
  fees: Fees
  enroll -> grades: opens
  enroll -> fees: asks
}
student -> school.enroll: applies

scenarios: {
  money: {
    **: suspend
    (** -> **)[*]: suspend
    (school.enroll -> school.fees)[0]: unsuspend
  }
}
```

`x: unsuspend` brings one block back without connections. `build` refuses an `x` that nobody declared, here and in `x: suspend`. A wrong index of a connection is an error of D2. Two diagrams of a page cannot share a model.

## Text, links, legend

- `tooltip: "Owned by the platform team"` shows on hover. It takes plain text only.
- `link: https://example.com/runbook` opens an address, and `link: layers.api` a board.
- A longer text is a Markdown block, and code is a block with its language. Markdown has no frame of its own: a shape after the last `|` gives it one. When to use such a block is in [forms.md](forms.md#forms-that-look-alike).

```d2
notes: |md
  ## Deploy order
  1. database
  2. services
| {shape: page}
start: |js
  await db.open();
|
```

**A legend** explains marks that the labels cannot. It stands in `vars.d2-legend` and gets a box beside the picture:

```d2
vars.d2-legend: "How to read" {
  ours: "Run by us"
  theirs: "Run by others" {style.stroke-dash: 4}
  x -> y: "can time out" {style.stroke-dash: 4}
  x.style.opacity: 0
  y.style.opacity: 0
}
direction: right
shop: Shop
bank: Bank {style.stroke-dash: 4}
shop -> bank: pays {style.stroke-dash: 4}
```

An arrow brings its two ends into the legend, and the opacity of 0 takes them out. A legend costs the reader a look away from the picture: use it for three or more marks, or for one mark that means the same in several diagrams.

## Mistakes to avoid

| You wrote | What happens | Write this |
|---|---|---|
| `main.go -> utils.go` | A dot nests: you get containers `main` and `utils`, each with a `go`. | `"main.go" -> "utils.go"` |
| `api.example.com`, `10.0.0.1`, `v1.2` as names | Each dot starts a nested block. | the same in quotes |
| `nginx:1.25 -> redis:7` | One block `nginx` with the rest as its label. | `"nginx:1.25" -> "redis:7"` |
| `a -> b: GET /orders/{id}` | `{` starts a map, and the text does not compile. | `a -> b: "GET /orders/{id}"` |
| `a: C# service` | The label is `C`: the rest is a comment. A `#` at the start stays, as in `a: #tag`. | `a: "C# service"` |
| `a: "${price}"` for the text itself | `${price}` takes a variable. A plain `$`, as in `"costs $5"`, stays. | `a: '${price}'` |
| `a: read; write` | `;` ends a statement: two blocks. | `a: "read; write"` |
| `Repo<Order>` as a name | `<` starts a connection. In a label it works. | `"Repo<Order>"` |
| `[a; b] -> c` | Two blocks with the names `[a` and `b]`: this version has no list of blocks. | `a -> c; b -> c` |
| `direction: LR`, `shape: database`, `fill: red` | An error. | `direction: right`, `shape: cylinder`, `style.fill: red` |
| `color: white` in a block | A child block with the name `color`. | `style.font-color: white` |
| `// note`, `subgraph x {}` | A block with that name. | `# note`, `x: {}` |
| `layers`, `steps`, or `scenarios` as a block at the top level | These words declare boards. | the name in quotes |
| `a -> b` again to change its style | A second connection. | `(a -> b)[0].style.stroke: red` |
| `x.class: servce` | D2 draws a plain block, and `build` refuses it. | the name as you declared it |

## Word lists

### Shapes
rectangle, square, page, parallelogram, document, cylinder, queue, package, step, callout, stored-data, person, c4-person, diamond, port, oval, circle, hexagon, cloud, text, code, class, sql-table, image, sequence-diagram-checkpoint, edge-group, actor-group, actor (only for an actor of a sequence)

### Arrowheads
arrow, box, cf-many, cf-many-required, cf-one, cf-one-required, circle, cross, diamond, none, triangle

### Styles

| Key under `style` | Value |
| --- | --- |
| `fill`, `stroke`, `font-color` | color |
| `stroke-width`; `stroke-dash` | 0 to 15; 0 to 10 |
| `border-radius`; `opacity`; `font-size` | 0 or more; 0 to 1; 8 to 100 |
| `bold`, `italic`, `underline` | `true`, `false` |
| `font` | `default`, `mono` |
| `text-transform` | `none`, `uppercase`, `lowercase`, `capitalize` |
| `shadow`, `multiple` | `true`, `false`; blocks only |
| `3d` | `true`, `false`; squares, rectangles, hexagons |
| `double-border` | `true`, `false`; squares, rectangles, circles, ovals |
| `filled` | `true`, `false`; arrowheads |
| `animated` | `true`, `false`: a block floats, the dashes of a connection move |
| `fill-pattern` | `none`, `dots`, `lines`, `grain`, `paper`; `fill-pattern.color` for dots and lines |

### Positions
- `near` of a block of the top level: top-left, top-center, top-right, center-left, center-right, bottom-left, bottom-center, bottom-right.
- `label.near` and `icon.near`: the same, and center-center. With `outside-` or `border-` in front: `outside-top-center` or `border-top-left` on the upper and lower side, `outside-left-center` or `border-right-top` on the left and right side.

### Themes
- Light: 0 Neutral Default, 1 Neutral Grey, 3 Flagship Terrastruct, 4 Cool Classics, 5 Mixed Berry Blue, 6 Grape Soda, 7 Aubergine, 8 Colorblind Clear, 100 Vanilla Nitro Cola, 101 Orange Creamsicle, 102 Shirley Temple, 103 Earth Tones, 104 Everglade Green, 105 Buttered Toast, 300 Terminal, 301 Terminal Grayscale, 302 Origami, 303 C4.
- Dark: 200 Dark Mauve, 201 Dark Flagship Terrastruct.

### Reserved words
3d, animated, annotation, bold, border-radius, class, classes, constraint, direction, double-border, elk-layer-constraint, fill, fill-pattern, filled, font, font-color, font-size, grid-columns, grid-gap, grid-map, grid-rows, height, horizontal-gap, icon, italic, label, layers, layout, left, link, multiple, near, opacity, scenarios, shadow, shape, source-arrowhead, steps, stroke, stroke-dash, stroke-width, style, target-arrowhead, text-transform, tooltip, top, underline, vars, vertical-gap, width. Inside a container, `layers`, `scenarios`, and `steps` need no quotes.
