# From a thought to a D2 construct

Before you draw, write one sentence that the diagram must prove: "The cache key expires, so 1000 equal queries hit the database at once." The verb and the shape of that sentence pick the form. A sentence with two verbs of different rows needs two diagrams. When you cannot write the sentence, read the material again: no layout repairs a missing thought.

Open the example of the row and take its construction, not only its look: the examples hold the settings that make D2 draw the form well.

| The sentence says | D2 construct | Example |
| --- | --- | --- |
| **Parts** | | |
| X consists of A, B, C, and they depend on each other | containers and connections | [structure](../examples/structure.d2) |
| X divides into kinds, and these into kinds | a tree with ELK | [hierarchy](../examples/hierarchy.d2) |
| each level stands on the one below | a grid of one column, each row a grid of one row | [stack](../examples/stack.d2) |
| everything goes through X | `layout: cycle {center: x}` | [hub](../examples/hub.d2) |
| X takes 25 of 60 | a grid with `widths` in proportion and `gap: 0`; to compare two wholes, one bar below the other at the same scale, with `_` for the missing rest | [scale](../examples/scale.d2) |
| one A has many B | connections with `cf-…` arrowheads | [relations](../examples/relations.d2) |
| blocks of different containers have one thing in common | a class with an `annotation` of the shape `lasso`: one loop around all of them | [across](../examples/across.d2) |
| each reader needs another part of the same model | `scenarios` that hide all and bring back one part | [views](../examples/views.d2) |
| records have these fields and refer to each other | `shape: sql-table` | [data-model](../examples/data-model.d2) |
| **Order** | | |
| first A, then B; if not, C | a grid map: the main path in one column, the exceptions beside it | [process](../examples/process.d2) |
| A does this, hands over to B, B does that | swimlanes: one grid per role with the same time columns | [lanes](../examples/lanes.d2) |
| A asks B, B asks C, C answers | `layout: sequence` | [conversation](../examples/conversation.d2) |
| a request ends in one of several ways | `layout: sequence` with a group of `branched: true` | [outcomes](../examples/outcomes.d2) |
| an answer gets lost, somebody waits, or two messages pass each other | `layout: sequence` with a cross, a `--`, and a `height` | [in-flight](../examples/in-flight.d2) |
| B, C, and D run at once, then all meet in E | `layout: hierarchical` with a fan out and a fan in | [parallel](../examples/parallel.d2) |
| a step of one process sets off a step of another | a connection between two connections | [trigger](../examples/trigger.d2) |
| the end of a round starts the next one | `layout: cycle {start: top}` | [cycle](../examples/cycle.d2) |
| a cycle takes A in and gives B out | the cycle in a container, in the middle of a grid map | [engine](../examples/engine.d2) |
| one thing is in state A until an event moves it to B | blocks for states, arrows for events | [states](../examples/states.d2) |
| the same blocks look different from one moment to the next | `steps` with a caption for each moment, see [animation.md](animation.md) | [walkthrough](../examples/walkthrough.d2) |
| in 2022 this, in 2023 that | a grid map with dates over events | [timeline](../examples/timeline.d2) |
| **Choice and reason** | | |
| if yes, take A; if no, ask the next question | `layout: hierarchical`, diamonds with ports for "yes" and "no" | [decision](../examples/decision.d2) |
| A is better at this, B at that | a table: a grid map with rows, columns, and colored verdicts | [comparison](../examples/comparison.d2) |
| it was so, now it is so | two containers above each other, `gone` and `new` classes | [change](../examples/change.d2) |
| more A gives less B | a graph with ELK, the result on the right; with more than three levels, a grid map | [causes](../examples/causes.d2) |
| X is true because of A, although B | evidence, reasons, and objections that point at the claim | [argument](../examples/argument.d2) |
| **Words in the picture** | | |
| a step runs this code, or follows this rule, and the reader must see its words | a block of code and a block of Markdown beside the step, joined to it with `--` | [explained](../examples/explained.d2) |

## Forms that look alike

- **Process, lanes, or conversation?** One actor, or the actor does not matter: process. The point is who does each step and where the work waits for the next person: lanes. The point is the messages, their order, and the answers: conversation. The same conversation with two ends: outcomes.
- **Process or states?** In a process the blocks are actions ("Check the card"). In states the blocks are conditions of one thing ("In review"), and the actions are on the arrows.
- **Process or decision?** A process does something between the questions. A decision only asks and ends in options.
- **Process or steps?** In a process each block is a moment, and all of them stand in one picture. In steps the blocks are things that stay, and each moment is a picture of its own. Take steps only when one picture cannot show the change.
- **Hierarchy, stack, or structure?** "Is a kind of": hierarchy. "Rests on": stack. "Talks to": structure.
- **Table in D2 or in Markdown?** Cells with only words belong in a Markdown table in the text. Draw the table when color, size, or a connection between the cells carries the verdict. When the names need a picture, such as a tree of kinds, and their meanings need words, do both: the diagram holds only the names, and a Markdown table below it says what each name means.
- **Cycle or process with an arrow back?** A cycle has no first step after the first round. A retry is one arrow back in a process.
- **Words in a block, in a `tooltip`, or below the diagram?** The reader cannot follow the picture without the words at that place, such as the code of one step, the rule behind it, or the message on an arrow: a block of code or Markdown. Only some readers need them, such as a definition: `tooltip`, which holds plain text, and which a PNG or a PDF does not show. They are about the whole picture, or they are longer than about ten lines: the text below the diagram, which takes Markdown and code too.

## More than one form in a diagram

Each container can have a `layout` of its own: a grid of stages with a small flow inside one of them, or a sequence beside a structure. Do this only when one sentence needs both. For more detail about one block, make a board in `layers` and link the block to it, as in [boards](../examples/boards.d2). When the inside answers another question than the overview, make a second diagram under its own heading.

An explanation usually needs two to four forms: the overview (structure, hierarchy, or argument), the mechanism (process, conversation, or cycle), and the consequence (comparison, decision, or change).

## Not D2

Say it when the material needs another tool: numbers over time need a chart, a schedule with durations needs a Gantt chart, two overlapping sets need a Venn diagram, a free cloud of ideas needs a mind map. A single fact or a plain list stays text.
