# Export diagrams

Run `export` on the concept file, on a `.d2` file, or on a page that came back, which gives its reader's texts. For a page that you just built, take its concept file. Pick the format from the use:

| Use | Format |
| --- | --- |
| a document, a wiki, or a web page | `svg`: sharp at any size, and links between boards work |
| a chat message or a slide | `png`; a block with a `link` keeps its link icon there, where it opens nothing, so say which file shows that board |
| print | `pdf`: one file for each diagram and board, each a page of its picture's size; with `--single`, one file `all.pdf`, when the user asks for one PDF |
| boards or steps that play one after another | `svg` with `--animate <ms>`, the shortest time of each board, such as `--animate 1800` (D2 shows a board with a long caption longer, and a system that asks for less motion shows only the first board); `gif`, also with `--animate <ms>`, where an SVG cannot go. Before you choose the time, read "A moving picture" in [references/animation.md](animation.md) |

`export` of a concept file or a `.d2` file refuses what `build` refuses. `export` of a page writes the pictures of what the reader drew, refuses only what D2 itself refuses, and prints the other findings of `build` as warnings. Report each warning of an export, for a file too, with the correction that you offer. For a D2 file from elsewhere, export a copy in the scratch area that has the settings block and a declaration for each block, as "D2 from elsewhere" in [references/convert.md](convert.md) says, and say so; the file of the user stays as it is. `png` and `pdf` need Chrome, `gif` also `ffmpeg`: exit code 2 names the missing program, and when a sandbox blocks Chrome, follow [Build and look](../SKILL.md#4-build-and-look). The skill makes no video file: where a video tool takes a GIF, give the `gif`, and else say so.

`export` prints each file that it writes and leaves the older pictures in the folder: those of a board that you renamed or removed, and those of an export with other options, such as the still files beside one of `--animate`. Delete each older picture that the reply does not name, or export into a new folder with `-o`.

Done when the folder holds a file for each diagram and board, or one for each diagram with `--animate`, or the one PDF, you have looked at each picture against the checklist in [references/d2-layout.md](d2-layout.md) (for a `gif`, at the `png` of each board from a second `export`), and the reply names the folder, the format with the reason for it, and which file shows which diagram.
