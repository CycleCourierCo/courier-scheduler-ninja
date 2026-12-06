---
name: table-fixes
description: Make a data table in a web app easier to read and use, on a laptop and on a phone. Finds the table, asks who reads it and what they open it to do, checks it against six fixes that make the biggest difference and a longer list drawn from the major design systems, shows a plan, then makes the approved changes in the project's own code and checks them at desktop and phone widths. Use when someone says a table, list page, admin screen or dashboard table looks busy, cluttered or hard to read, breaks on mobile, or asks to improve, redesign, clean up or fix a table.
---

# Table fixes

You are improving a data table in someone's app: the screen that lists records, such as clients, orders or invoices, one per row with a column for each fact. The person may have built it with an AI coding tool and may not be a designer. The aim is the same information with much less work for the reader's brain, on a laptop and on a phone.

Most busy tables don't look broken. They make the reader work too hard: too many columns to read across, the same badge on every row, colours that need a key, and buttons repeated on every row. Every fix below takes some of that work away.

Work through the five phases in order. Don't change any code before phase 4.

## Rules you must not break

1. **Same records, same facts.** Change how the table shows its data, never the data itself, the API, the database or the business logic. A fact leaves the table only when the plan names it and the person agrees, for example an "Active" badge that sits on almost every row.
2. **Plan first.** Show the plan in phase 3 and wait for the person's answer before editing anything.
3. **Build with what the project already uses.** That means its components, design tokens, icon set and table library. Ask before adding a dependency.
4. **Keep it a real table.** Use semantic table markup or the library's accessible table. Don't rebuild it from `div`s, and don't give it ARIA grid roles unless it really is a spreadsheet that people edit cell by cell.
5. **Touch only the table and what sits around it:** its toolbar, its empty, loading and error states, and its narrow layout. Leave the rest of the page alone.
6. **Don't commit, push or deploy** unless the person asks.
7. **Don't claim what you didn't check.** If you can't render the page, say so, and say which checks you ran instead.

## Phase 1 · Find the table, and who it is for

1. **Find it.** If the person hasn't said which table, search the project for `<table>` elements and table libraries, such as TanStack Table, AG Grid, MUI Data Grid, shadcn/ui's Table, Ant Design's Table and Vuetify's data table. If there are several, ask which one.
2. **Look at it.** If the project runs locally and you have a browser tool or Playwright, open the page and take screenshots at 1280 × 800 and 390 × 844. Keep them as the before. If you can't run it, read the component and its styles.
3. **Ask three things, in one message:**
   - Who reads this table?
   - What question do they open it with? For example: "Who needs me today?", "Which orders haven't shipped?", "Which invoices are overdue?"
   - Which actions do they take often, and which rarely?

   If the person doesn't know, infer the answers from the code and the data, and say they are your assumptions. The second answer matters most: it decides the default order, the one filter and what gets flagged.

## Phase 2 · Review

Go through `references/fixes.md`. Start with **the six**: they make the biggest visible difference on most tables. Then go through the second list. Some of the six may already be in place; say so and move on.

For each fault, keep a working note (the person sees the plan in phase 3, not these notes):
- what you see, with the column and an example row;
- the fix;
- why, in one line.

The six, in brief:

1. **Merge columns that describe the same thing.** A name and an email are two halves of one fact, who the record is. Put them in one cell: the name in the main colour, the email in a quieter grey underneath, and a picture or initials beside them where that helps people recognise a row. Do the same for a value and its context, such as a plan and its week. Don't merge a column people need to sort by the second value.
2. **Only flag what's unusual.** When a status column says the same thing on most rows ("Active", "Paid", "On track"), it tells the reader nothing and hides the exceptions. Remove the column, and show the exception where the eye already is, such as "Paused until 23 Nov" under the record's name or plan.
3. **Say what to do, not what's wrong.** Turn alert badges into the job they imply, starting with a verb: "Missed payment" becomes "Chase payment", "New message" becomes "Reply". Put them in a To do column near the end of the row, just before the menu, as quiet chips with colour only in a small icon, and let each one start its job. Colour never carries meaning alone. A badge for something the reader can't act on yet ("Workout still open", "Awaiting reply") is a status, not a job: flag it as in fix 2.
4. **Keep frequent actions on the row, and put rare ones in a menu.** The row, or the record's name, opens the record. The one or two actions people take every day stay visible. Edit, archive and delete go in a menu at the end of the row. Delete sits last, and is loud only in its confirmation, which names the record. Every repeated control's accessible name includes its row, such as "Delete Kwame Asante".
5. **Add search, and one filter.** Add one filter for the question people open the page with, not a filter for every column. Put search and the filter directly above the table, show plainly when the filter is on, and give an empty result a message that says why it's empty.
6. **On a phone, drop columns, then stack.** First remove what a phone user doesn't need. If people read the rows one at a time, as in a contact list, turn each row into a card: the identity at the top with the menu beside it, then the details, then the jobs. If they compare rows, keep the table and let it scroll inside its own box, with a visible sign that it scrolls. Either way, the page itself never scrolls sideways.

## Phase 3 · The plan

Write one message with:
- the table, who reads it and the question they open it with;
- the faults found, ranked by how much reading they take away. Lead with whichever of the six apply, then the second list. Each fault takes one line: what it is now → what it becomes;
- **what will be dropped**, named fact by fact, such as "the word Active" or "the Last login column on phones";
- what will not change.

Ask which fixes to make. Then wait.

The plan ranks the fixes by impact. Build them in the order they depend on each other, and say so if it differs:
1. structure first: separate tables for records of different kinds, and removing columns;
2. then the cells;
3. then the row actions and the menu;
4. then search and the filter;
5. the narrow layout last, because every earlier fix changes how wide the table is.

## Phase 4 · Make the changes

- Make one fix at a time, so each change can be read on its own. Don't commit unless asked. Describe each fix's change as you finish it, and keep a copy of the file after each fix if the project isn't in version control.
- Reuse the project's components. Where a new piece is needed, such as a client cell or a to-do chip, make it a small component in the project's style.
- For the narrow layout, respond to the width the table actually has, not only the window's. A sidebar can leave a table much narrower than the screen, so use a container query where the project's CSS supports one.
- **Set the narrow breakpoint last, by measuring.** After every other fix, measure the table's narrowest possible width (its min-content width) and switch to the narrow layout just above it.
- Rows with merged cells (`colspan`) stop you dropping columns one at a time. Move those rows out first (see "Records of different kinds" in `references/fixes.md`), or go straight to cards.
- If rows become cards through a CSS `display` change, some browsers lose the table's meaning for screen readers. Safari is the riskiest. Check the accessibility tree, for example with Chromium's DevTools Protocol (`Accessibility.getFullAXTree`) or a screen reader if one is available. If the rows, headers and cells are gone, add explicit ARIA table roles, or render a list for the narrow layout.
- Keep the table's name, its header cells, its keyboard order and its focus outlines. Keep controls at least 24 × 24 CSS pixels.

### Four traps

- **A link stretched over the row covers every other control in it.** Give the row's controls their own stacking layer (`position: relative; z-index: 1`), and an open menu a higher one, so it sits above the next row's chips.
- **Visually hidden text in the middle of a flex button's label** splits the label into two flex items, so "Edit details" shows with a gap. Put the hidden text at the end of the label, or wrap the visible words.
- **Visually hidden text inside a table that scrolls** can escape the box and widen the page if no ancestor is positioned. Give the scrolling box `position: relative`.
- **An icon carrying the colour still needs 3:1 contrast** against the chip behind it. Light oranges and yellows often fail, so use a darker shade of the same colour.

## Phase 5 · Check, then report

Check before calling it done:
- **Two widths.** Render at 1280 × 800 and 390 × 844, plus the width the table gets beside any sidebar:
  - the page doesn't scroll sideways and nothing is clipped;
  - the identifying column stays visible;
  - text doesn't run into the next column.
- **The controls work:** sorting, search, the filter, the row menu and opening a record, wherever they exist. Run an empty search and look at the message it shows. If the page is a static mock, or a control isn't wired yet, check its markup, name, size and focus instead, and say it wasn't exercised.
- **The keyboard reaches every control,** and focus is visible.
- **States:** loading, empty and error, if the data loads asynchronously.
- **The project's own checks:** its type check, linter and tests.

Then report in a few lines:
- what changed, each with its reason;
- what was dropped;
- what you couldn't check;
- the next two fixes from the second list worth doing.

Put the before and after screenshots side by side if you have them.

## Over-corrections to avoid

- **Grey everything.** Quiet the ordinary, and keep colour for the exception.
- **Actions that appear only on hover.** Touch screens have no hover, and keyboard users need to reach them. If actions reveal on hover, reveal them on focus too, and always show them on touch.
- **A filter per column.** Add one filter that answers the main question, and others only when the person asks.
- **Cards on a wide screen** for a table people compare. Cards are slower to compare than rows.
- **Striping and heavy borders by default.** A light line between rows, or spacing, is usually enough.
- **Merging columns people sort by.** Keep a column separate if people need to sort by it.
