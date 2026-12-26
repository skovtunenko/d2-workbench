# Steps: one picture at several moments

Use steps when the same blocks go through several moments, and the change between two moments is the point: a cache is empty, then one request goes on, then all get an answer. A path with branches is a process, and messages between actors are a conversation: draw those in one picture ([forms.md](forms.md)).

The page shows each step in its own tab, and Play beside the tabs shows them in turn. So each step must stand alone as a picture, and three to six steps are enough.

## Write the steps

Start from [walkthrough](../examples/walkthrough.d2):

```d2
direction: right
readers: "1000 readers" {style.multiple: true}
cache: Cache {style.stroke-width: 2}
db: Database {shape: cylinder}
readers -> cache: "ask for a page"
cache -> db: "looks it up"

steps: {
  empty: {
    annotation: |md
      1. The page has just expired in [the cache](cache).
    |
    cache.annotation: "empty now" {shape: circle}
  }
  one: {
    annotation: |md
      2. One request goes on to [the database](db). The other 999 wait.
    |
    (cache -> db)[0]: "one lookup" {style.stroke-width: 4}
  }
}
```

1. **Draw the whole picture first,** with every block and every arrow. A block that a step adds makes the engine place all of them again, and the eye loses its place. In a sequence, a step can add messages: the actors stay.
2. **In a step, change only the look:** the thickness or the dash of a line, the opacity, a label of about the same length, a caption, a mark. A step starts as a copy of the step before, so write only what changes.
3. **Give a value at the start to each style that a step changes,** such as `style.stroke-width: 2` on the cache, and set it back when its moment is over. A changed style or label stays in all later steps.
4. **One fact in a step.** Its caption says the fact, and the picture shows it.

## Captions and marks

- `annotation` at the top of a step is its caption, a line of Markdown below the picture. A link in it, `[the cache](cache)`, points at a block: D2 draws a loop around that block. For a block in a container, write the full path, `[orders](core.orders)`, and put an id with a space in angle brackets, `[the balancer](<load balancer>)`.
- A link to a block that does not exist gets no loop, and D2 says nothing: `build` warns about it.
- `cache.annotation` and `(cache -> db)[0].annotation` put a mark with a note on one block or arrow. The marks are in [d2-layout.md](d2-layout.md#emphasis).
- A caption and a mark written in a step last for this step only. A mark that comes from a class or a glob stays in all later steps.
- A caption is as wide as its text and can be wider than the picture. Keep the captions short and of a similar length, so that the picture has the same size in each tab.
- A stream of marks on an arrow can change its speed from step to step, see [Styles and classes](d2-language.md#styles-and-classes).

## Check the steps

`build` compares each step with the picture before it, the first picture of the diagram included. It warns about a link of a caption to a block that does not exist, about a step that is equal to the one before, and about blocks that jump to another place. It does not see a container that grows in its place, or what a step means.

For the rest, `look` writes one PNG for each step. Lay the pictures of two neighbors side by side, the first picture of the diagram included, and answer for each pair:

1. Did `build` warn that blocks move, or did a container grow? Then a step adds something or a label changes its length: move the block to the first picture, or shorten the label. An engine can also move a block by some pixels when only a style changes, and `build` does not warn about that. When it shows, try the other of `tala` and `elk`: in our trials each one kept the places where the other moved them.
2. Does everything that changed belong to the caption of this step? Take the rest out.
3. Is each block that the caption links to easy to see? A block with a low opacity is no target.
4. Is something left from an earlier step that is no longer true: a thick arrow, a label, a mark from a class?
5. Can you say from this picture alone what happens, without the step before it?
6. Does the last step prove the sentence of the diagram?

## A moving picture

`export --animate <ms>` makes one file that plays all boards of a diagram, an SVG or a GIF. **The interval comes only from this option.** `export` takes no interval from the text of the diagram: without `--animate`, each board becomes a still file. On the page, `animate-interval` only puts a progress bar at the lower edge of each tab. So leave this key out of the text.

- Take 1500 to 2500 for the interval. D2 shows a board longer than that when its caption or its marks need more time to be read.
- Every board plays, the first picture and the boards of `layers` and `scenarios` too. A diagram that shall play has only `steps`.
- The change from one board to the next is a jump. Only a text can travel, once, along an arrow: write `animate-duration` in the settings block, give the text to one end of the arrow, and move it to the other end in a step.
- The duration is a part of the interval, so it is much shorter. Leave it out of a diagram without such a text: there it only delays the jump.
- A link to a board works in the SVG: a click stops the round and shows that board. So give the linked board a link back, `link: _`. A GIF, and an SVG that a page shows as an image, take no clicks.
- On a system that asks for less motion, the SVG stands still on the first board. When every reader must see all boards, also give still files.
- `animate-progress: false` in the settings block takes the progress bar out of the file.

`animate-duration` and `animate-progress` may stay in the text: the page does not change with them.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
    animate-duration: 700ms
  }
}
direction: right
web: Web
api: API
web -> api: HTTPS {source-arrowhead: GET}

steps: {
  delivered: {
    (web -> api)[0]: {source-arrowhead: null; target-arrowhead: GET}
  }
}
```
