# D2 Workbench

A visual editor for [D2](https://d2lang.com) diagrams, and an agent skill that explains an article, a codebase, or a topic with them.

You draw with the mouse or change the D2 text. The result is one HTML file that works offline. This page is such a file: click a diagram to edit it.

## Install

Each command installs the same skill: run the one for your tool. Then start a new session of your agent, so that it loads the skill. Say “use d2 workbench”.

The agent builds a page with [Bun](https://bun.sh) or [Node.js](https://nodejs.org), so your machine needs one of them. A built page needs only a browser.

**[skills CLI](https://skills.sh/)**

```bash
npx skills add skovtunenko/d2-workbench
```

**[kasetto](https://kasetto.dev/)**

```bash
test -f kasetto.yaml || echo "agent: claude-code" > kasetto.yaml
kst add https://github.com/skovtunenko/d2-workbench --skill d2-workbench --project
```

**[Claude Code](https://code.claude.com/docs/en/discover-plugins)**

```bash
claude plugin marketplace add skovtunenko/d2-workbench
claude plugin install d2-workbench@d2-workbench
```

**[Codex](https://developers.openai.com/codex/plugins)**

```bash
codex plugin marketplace add skovtunenko/d2-workbench
codex plugin add d2-workbench@d2-workbench
```

## Your agent makes the page, and your changes go back to the agent

```d2
# This text is the diagram. Change a word in quotes: the picture follows.
# Or double-click a block in the picture: the text follows.
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
layout: grid {gap: 112}
layout.map: |
  material  you
  agent     page
|
*.width: fit
*.height: fit

material: "An article,\na codebase,\nor a topic" {shape: document}
you: You {shape: person}
agent: "Your agent with\nD2 Workbench"
page: "One HTML page\nwith diagrams" {style.stroke-width: 4}

material -> agent: "you give"
agent -> page: builds {style.stroke-width: 4}
you -> page: "draw, edit,\nleave notes"
page -> agent: "your changes" {style.stroke-dash: 4}
page.annotation: "you are here" {shape: arrow}
```

The **Copy review** button turns your edits and notes into text for the agent.

## What you want to say picks the diagram

Before it draws, the agent writes the sentence that the diagram must prove. The sentence picks the form. Here are four forms, all about one shop order.

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
layout: grid {columns: 2; gap: 24}
*.style.font-size: 20

asks: "The shop asks, the bank answers" {
  talk: "" {
    layout: sequence
    style.fill: transparent
    buyer: Buyer
    shop: Shop
    bank: Bank
    buyer -> shop: order
    shop -> bank: "charge 40"
    bank -> shop: approved {style.stroke-dash: 3}
  }
}
choice: "In stock: ship it. Sold out: refund it" {
  layout: hierarchical
  stock: "In stock?" {shape: diamond}
  ship: Ship
  refund: Refund
  stock -> ship: yes
  stock -> refund: no
}
state: "Payment moves the order on" {
  direction: right
  new: New
  paid: Paid
  sent: Sent
  new -> paid: pay
  paid -> sent: ship
}
share: "Delivery takes 10 of the 40" {
  layout: grid {widths: 30 10; gap: 0; padding: 16}
  goods: "30\ngoods"
  delivery: "10\ndelivery" {style.stroke-width: 4}
}
```

## Drawing and typing change the same text

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
layout: grid {gap: 104}
layout.map: |
  you  text     engine
  you  picture  engine
|
text.width: fit
text.height: fit

you: You
text: |yaml
  shop: Shop
  bank: Bank
  shop -> bank: pays
| {style.stroke-width: 4}
engine: "D2 engine,\ninside this page"
picture: Picture {
  style.font-size: 20
  direction: right
  shop: Shop
  bank: Bank
  shop -> bank: pays
}

you -> text: type {style.stroke-width: 4}
you -> picture: draw
picture -> text: "adds one line" {style.stroke-width: 4}
text -> engine
engine -> picture: draws
```

The text is plain D2. Copy it into another tool with the same version of D2, and it gives the same diagram.

## A typo stops the build

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
    sketch: false
  }
}
layout: grid {gap: 72}
layout.map: |
  text  drawn
  text  refused
|
text.width: fit
text.height: fit

text: |yaml
  orders: Orders
  core: Core {
    db: Database
  }
  orders -> core.bd: writes
|
drawn: "D2 draws the typo as a new block" {
  style.font-size: 20
  direction: right
  orders: Orders
  core: Core {
    style.font-size: 20
    db: Database
    bd: bd {style.stroke-dash: 4}
  }
  orders -> core.bd: writes
}
refused: "The build of D2 Workbench stops" {
  style.font-size: 20
  style.stroke-width: 4
  message: |yaml
    orders.md:19: block "core.bd" is not declared:
    correct its id, or give it a line of its own
  |
}

text -> drawn
text -> refused: {style.stroke-width: 4}
```

The agent declares every block first, then connects them. An id that appears only in an arrow is an error, and no page is written until the agent has corrected it.

## Examples

Click a diagram to open it in the studio, and change it with the mouse or as text.

<!-- examples: lanes, conversation, engine, explained, walkthrough -->

## What you can ask for

| You say | You get |
| --- | --- |
| “use d2 workbench: explain how our login works” | a page like this one |
| “use d2 workbench on this Mermaid diagram” | the same diagram in D2; PlantUML and draw.io work too |
| “let me edit while you work” | a local address; your edits go to the files |
| a pasted review | a plan with one line for each note, then the changes |
| “is this D2 correct?” | each finding with its line and a correction; the file stays as it is |
| “export these as SVG” | a file for each diagram; also PNG, PDF, and GIF |
| “what can d2 workbench do?” | this list |

## Sources

The text of this page comes from the [instructions of the skill](https://github.com/skovtunenko/d2-workbench/blob/main/skills/d2-workbench/SKILL.md), read 2026-12-25. The shop and its orders are made-up examples.
