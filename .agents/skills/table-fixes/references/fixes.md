# The fixes

Each fix says what to look for, what to do, why, and whose advice it is. **The six** come first: on most busy tables they make the biggest visible difference. **The second list** follows, grouped by subject. Where respected sources disagree, the entry says so. Pick the view that fits the table's readers, and say which you picked.

The sources are listed at the end with links. Nearly all of this is guidance from experience, not measured results. The two exceptions are marked.

---

## The six

### 1. Merge columns that describe the same thing

**Look for:** two columns that are halves of one fact, such as Name and Email, First name and Last name, Plan and Week, Amount and Currency, or City and Country.

**The fix:** one cell with a hierarchy:
- the main value in the main text colour;
- the supporting value underneath, in a quieter grey;
- an avatar or initials beside a person's name, where that helps people recognise a row.

Head the column with what the cell is ("Client", "Customer"). If both values matter to a screen reader, name both ("Name and email").

**Why:** fewer columns to read across, and each row says who or what it is in one place. The way to make something stand out is to make what competes with it quieter, not to make it louder.

**When not to:** when people need to sort by the second value, or when the two values must be compared down the column. Primer, GitHub's design system, objects to two values in one column: the header no longer describes the cell, a sort is ambiguous, and a screen reader reads the cell as one value. Refactoring UI's condition, that the merged column is never sorted, answers the sort objection. A header that names both values answers the first.

**Sources:** Refactoring UI pp. 39–40, 212, 213; Pencil & Paper; Shopify's table component (primary and secondary lines on narrow screens); Primer DataTable guidelines and accessibility page.

### 2. Only flag what's unusual

**Look for:** a status or flag column where most rows say the same thing: "Active", "Paid", "On track", "Enabled", "None".

**The fix:** remove the column. Show the exception where the reader is already looking, such as "Paused until 23 Nov" in amber under the record's plan, or an "Overdue" tag beside the amount. If several exceptions exist, give each a word. Don't rely on colour alone.

**Why:** a value on every row has to be read on every row, and the rows that matter get lost among the badges. GOV.UK's Tag guidance says one status is sometimes enough: a task list can show only "Completed", and users understand that the rest aren't. Primer makes the same point about empty cells: a column full of "None" makes people read every row to find the few that matter.

**When not to:** when the states are evenly spread, or when people filter or sort by status. Some products badge ordinary states on purpose. Shopify gives "Active" a green badge, so the design systems don't all agree.

**Sources:** GOV.UK Tag component; Primer DataTable guidelines; Refactoring UI pp. 39–40.

### 3. Say what to do, not what's wrong

**Look for:** alert badges that name a problem and leave the reader to work out the job: "New message", "Missed payment", "Check-in submitted", "Low stock". They often come in several colours, with a key.

**The fix:** rename each one as the job, starting with a verb: "Reply", "Chase payment", "Read check-in", "Reorder". Put them in a To do column near the end of the row, just before the menu, where the reader's eye finishes the row and they act. Make them quiet chips: a neutral background, the colour only in a small icon, and each chip starting its job when clicked. A row with nothing to do leaves the cell blank, not "Nothing". Drop the key. The words carry the meaning, and the colour supports them. The icon still needs 3:1 contrast against the chip, so a light orange or yellow may need a darker shade.

**Job or status?** If the reader has something to do now, it's a job. If they can't act yet, it's a status, and it belongs with fix 2: "Workout still open" (the client can still do it), "Awaiting payment" (not overdue yet).

**Why:** the reader opens the page to act, so the cell should say what to act on. Colour must never be the only way information is given (WCAG 2.2, criterion 1.4.1), a colour should mean the same thing everywhere in the app, and a key is a sign the colours aren't carrying their meaning.

**When not to:** for a pure status that needs no action, such as "Shipped". That is a status, written as an adjective, and fix 2 applies. GOV.UK says a status tag is never a button or a link.

**Why at the end, when to-dos matter most?** The second list's "order columns by importance" is about the facts in the row. The identity comes first because it says whose row it is. Jobs and actions go last, next to the menu. The default order (fix 5 and Sorting) puts the rows that need action at the top, so the to-dos still come first in the reader's eye.

**Sources:** GOV.UK Tag component; Refactoring UI pp. 146–148; WCAG 2.2 SC 1.4.1.

### 4. Keep frequent actions on the row, and put rare ones in a menu

**Look for:** the same row of buttons on every row, such as View, Edit and Delete, whatever that record needs. Look especially for a red Delete repeated down the table.

**The fix:**
- **Opening the record:** the record's name is a real link to it. If the whole row should be clickable, stretch that link across the row with CSS (a `::after` pseudo-element over a `position: relative` row), not with a click handler on the `<tr>`.
- **Frequent actions:** the one or two actions people take every day stay visible on the row, often as the To do chips from fix 3.
- **Rare actions:** these go in a "more actions" menu (⋯) in the last column, which needs no visible header. Delete sits last, styled red only inside the menu, and its confirmation names the record ("Delete Kwame Asante?") and puts the strong styling on that button.
- **Accessible names:** each repeated control includes its row, such as "Delete Kwame Asante", not just "Delete".
- **Stacking:** a link stretched over the row covers the row's other controls. Give the controls `position: relative; z-index: 1`, and an open menu a higher layer than the next row's chips.

**Why:** a button on every row is read on every row, and the loudest thing in the table becomes the action people take least. Refactoring UI says a destructive action is loud only on its confirmation. Everfit, TrueCoach and CoachRx, three apps personal trainers use, put a menu at the end of each client row.

**The sources disagree on how many actions stay out of the menu:** IBM's Carbon keeps up to two inline, Primer at most one, and NN/g says one or two. They also disagree on hover: Shopify reveals row actions on hover, while NN/g says hover-only actions are hard to discover. If you reveal on hover, also reveal on keyboard focus, and always show them on touch screens.

**Sources:** Primer DataTable guidelines and accessibility page; Carbon data table usage; NN/g "Data Tables: Four Major User Tasks"; Atlassian dynamic table; Refactoring UI pp. 52–54; Adrian Roselli, "Don't Turn a Table into an ARIA Grid Just for a Clickable Row"; NN/g "Confirmation Dialogs".

### 5. Add search, and one filter

**Look for:** no way to find a record except reading the rows. Or the opposite: a filter or dropdown for every column, or a filter button for every state ("All · Active · Invited · Paused · Left").

**The fix:**
- **Search:** a search box directly above the table, saying what it searches ("Search by name or email").
- **One filter:** for the question people open the page with, from phase 1, such as "All 8 · Needs you 5" or "All · Overdue". Show the count on each option, and make it plain which option is on.
- **Empty results:** when a search or filter finds nothing, say so and say why ("No clients match 'kw' in Needs you"), with a way to clear it.

**Existing filters:** a button for every state counts as a filter per column. Cut it to the question, such as "All · Needs you". If one of the states is really a different kind of record, such as invites or former customers, give it its own table instead (see "Records of different kinds" below). Name every option you remove in the plan.

**Why:** NN/g asks for filters that are easy to find and plainly on. UX Movement says a row of dropdowns above a table overwhelms people. A table with no search makes the reader do the computer's job.

**When to add more:** when people really slice the data several ways, use IBM Carbon's filtering pattern. It applies filters at once for a single category, uses an Apply button across several categories or when data is slow, and shows how many filters are on even when they are tucked away.

**Sources:** NN/g "Data Tables"; Carbon data table usage and Filtering pattern; UX Movement "How to Design the Best Table Filters" (free opening only); NN/g "Designing Empty States in Complex Applications".

### 6. On a phone, drop columns, then stack

**Look for:** a table squeezed onto a phone, so the reader sees the first two columns and none of what they came for, or a page that scrolls sideways.

**The fix:**
1. **Drop columns.** Remove what a phone user doesn't need, and keep the identifier.
2. **Rows read one at a time** (a client list, a contact list, an order list): turn each row into a card:
   - the identity at the top, with the menu top right;
   - the main detail;
   - the to-dos.
3. **Rows people compare:** keep the table, and let it scroll inside its own box. Give the box `overflow: auto` and `tabindex="0"`, so the keyboard can scroll it, a visible focus outline, and a visible sign that it scrolls, such as a cut-off last column or a scroll shadow.
4. **Never the page.** The page itself never scrolls sideways.

**Why:** NN/g's "Mobile Tables" says it must be obvious that more columns exist, and that asking users to turn the phone is a last resort. Adrian Bece stacks rows that people look at one at a time.

**The sources disagree.** Adrian Roselli tested a table that scrolls inside its box against one that reflows, and the scrolling one did better for all his participants. That is one of the two measured results here, and he gives no participant numbers. Shopify's table switches to a list. Pick stacking for a list read row by row, and scrolling for a table people compare.

**Watch for:**
- **Screen readers.** Changing a table's CSS `display` can strip its meaning for screen readers in some browsers, Safari especially. Check the accessibility tree, restore the roles with ARIA, or render a list for the narrow layout.
- **The breakpoint.** Set it last, just above the table's narrowest possible (min-content) width once every other fix is in. Each earlier fix changes that width.
- **Merged cells.** Rows with merged cells (`colspan`) stop columns being dropped one at a time. Move those rows out first, or go straight to cards.

**Sources:** NN/g "Mobile Tables"; Roselli "Under-Engineered Responsive Tables"; Bece, Smashing Magazine, parts 1 and 2; Primer DataTable guidelines; Shopify's table component; W3C "Understanding Reflow".

---

## The second list

### Columns and headers

- **The first column names the record** in words a person can read, never a generated ID (NN/g; Primer calls it the row header).
- **Order columns by importance,** after the identifying column, with related columns side by side (NN/g). Jobs and row actions go last (fixes 3 and 4).
- **Show fewer columns.** Many rows are easier to scan than many columns (Primer). Let people hide and reorder columns in a wide table, and keep the header row and the first column in view while it scrolls (NN/g; Pencil & Paper).
- **Keep headers short,** one or two words in sentence case (Carbon). Put units and shared words in the header ("Temperature °C"), not in every cell.
- **Wrap long text before truncating it.** Truncate only as a last resort, with the full text available (Primer).

### Records of different kinds

**Look for:** rows of another kind mixed into the list, such as pending invites, former customers or drafts, often with cells merged across columns to hold a sentence, and their own buttons in the middle of the row.

**The fix:** give each kind its own short table under the main one, with a heading and a count ("Invites 3", "Former clients 1"). Line its columns up with the table above where they share facts. If people work with one kind at a time, a filter or saved view can do the job instead. Use group rows when the kinds share every column and the grouping matters.

**Why:** a table is a set of records of the same kind (Polaris). Mixed rows leave blanks and mid-row buttons, and break any attempt to drop columns on a narrow screen. The sources describe the three arrangements but don't compare them, so pick by how people use the records.

### Alignment and cells

- **Right-align numbers** that are amounts, quantities, measures or percentages, and their headers too. Use tabular figures (`font-variant-numeric: tabular-nums`) so the digits line up. Left-align text, and never centre (GOV.UK; Primer; Material 2; Refactoring UI p. 113).
- **Dates, postcodes and phone numbers can sit left.** They are labels, not quantities (Pencil & Paper).
- **Use the same number of decimals down a column,** set by the decision the reader makes: two for money.
- **Leave an empty cell blank,** or write a short explanation. A "–" or "x" reads oddly in a screen reader (Primer).
- **Let values identify themselves.** An email or a price needs no label. Where a label is needed, make it quiet (Refactoring UI pp. 41–45).

### Sorting

- **Open in a useful order:** the most recent first, or the ones needing action first (Primer; Pencil & Paper).
- **Make each sortable header a button that fills the header cell.** Show an arrow on the sorted column, and a mark on the other sortable columns, because touch screens have no hover (W3C sortable table example).
- **Set `aria-sort` only on the column that is sorted** (W3C).
- **Sort on the server when pages or filters come from the server.** Otherwise only the loaded rows get reordered (TanStack Table).

### Empty, loading and error states

- **Three different empty states:** nothing created yet (explain what the table is for and how to add the first record), nothing matching the filters (say so, and offer a way to clear them), and the data failed to load (say so, and offer to try again) (NN/g; Primer).
- **Never say "No records" before the data has arrived** (NN/g).
- **On the first load, show skeleton rows** shaped like the real rows. On a refresh, keep the rows on screen with a small indicator (Primer; Carbon; TanStack Query).
- **When a change fails,** put the row back the way it was, with a message that names the record.

### Long tables

- **Paginate a table people work through,** with the controls at the bottom and "21–40 of 312". Start at about 20 rows a page (Primer); Polaris paginates above 50.
- **Don't use infinite scroll** for work tables (Coyle). None of the design systems read offer it for a data table.

### Opening a record and acting on several

- **Show a record beside the list when people need the table while they read it,** in a side panel, not a modal. NN/g found people refer to other records while editing one.
- **Add checkboxes only if people act on several records at once.** When anything is ticked, show a bar with the count and the bulk actions. "Select this page" and "Select all matching" are separate actions. Name and count the records in a destructive bulk confirmation, and offer undo (Carbon; NN/g).

### Density, lines and striping

- **Separate rows with spacing or a light line** before reaching for heavier borders (Refactoring UI pp. 206–209; Carbon).
- **Zebra striping is optional.** This is the other measured result: Jessica Enders' 2008 studies found striping helped accuracy on some questions and never hurt. Pencil & Paper finds it clashes with hover, selected and focus greys. Use it for tables people mostly read, and use lines for tables full of interactive states.

### Accessibility

- **Use real table elements,** with a name: a `<caption>`, or `aria-labelledby` pointing at the heading above the table (GOV.UK; Primer).
- **Mark header cells with `scope`,** and make each row's identifying cell its row header (GOV.UK; Primer).
- **The keyboard reaches every control,** Escape closes a row's menu, and focus never lands on hidden controls (Primer; Carbon).
- **Contrast:** text at least 4.5:1, icons at least 3:1. Controls at least 24 × 24 CSS pixels. The table still works at 200% zoom (Primer; WCAG 2.2).
- **Announce slow changes,** such as loading, sorting and a new page's range, when they take longer than about 750 ms (Primer).

### When a table is the wrong choice

- **A list:** when many cells would be empty, or the data is grouped or nested (Primer).
- **A data grid:** when the main job is editing cells, as in a spreadsheet (Primer; Carbon).
- **A chart or summary above the table:** when people need the pattern before the rows (Polaris; Coyle).
- **Cards:** for browsing. A table is still better for comparing (NN/g).

---

## Sources

All were read on their own pages on 29 November 2026, unless noted.

- IBM Carbon, Data table usage, specifications and accessibility: https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines
- IBM Carbon, Filtering pattern: https://www.carbondesignsystem.com/building-blocks/core/patterns/filtering
- GitHub Primer, DataTable guidelines and accessibility: https://primer.style/product/components/data-table/guidelines/ and https://primer.style/product/components/data-table/accessibility/
- Atlassian Design System, Dynamic table: https://atlassian.design/components/dynamic-table/usage
- GOV.UK Design System, Table and Tag: https://design-system.service.gov.uk/components/table/ and https://design-system.service.gov.uk/components/tag/
- Shopify, Index table composition and Table component: https://shopify.dev/docs/api/app-home/latest/patterns/compositions/index-table
- Google, Material Design 2, Data tables (no longer maintained): https://m2.material.io/components/data-tables
- W3C, ARIA Authoring Practices, Sortable Table Example: https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/
- W3C, Understanding SC 1.4.10 Reflow: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
- Adrian Roselli, "Don't Turn a Table into an ARIA Grid Just for a Clickable Row": https://adrianroselli.com/2023/11/dont-turn-a-table-into-an-aria-grid-just-for-a-clickable-row.html
- Adrian Roselli, "Under-Engineered Responsive Tables": https://adrianroselli.com/2020/11/under-engineered-responsive-tables.html
- NN/g, Page Laubheimer, "Data Tables: Four Major User Tasks": https://www.nngroup.com/articles/data-tables/
- NN/g, Amy Schade, "Mobile Tables": https://www.nngroup.com/articles/mobile-tables/
- NN/g, Jakob Nielsen, "Confirmation Dialogs Can Prevent User Errors — If Not Overused": https://www.nngroup.com/articles/confirmation-dialog/
- NN/g, Kate Kaplan, "Designing Empty States in Complex Applications": https://www.nngroup.com/articles/empty-state-interface-design/
- Jessica Enders, "Zebra Striping: Does it Really Help?" and "More Data for the Case", A List Apart, 2008: https://alistapart.com/article/zebrastripingdoesithelp/
- Pencil & Paper, "Data Table Design UX Patterns": https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables
- Andrew Coyle, "Design better data tables": https://coyleandrew.medium.com/design-better-data-tables-4ecc99d23356
- Adrian Bece, "Accessible Front-End Patterns For Responsive Tables", parts 1 and 2, Smashing Magazine: https://www.smashingmagazine.com/2022/12/accessible-front-end-patterns-responsive-tables-part1/
- UX Movement, "How to Design the Best Table Filters" (only the free opening read): https://uxmovement.substack.com/
- TanStack Table, Sorting guide, and TanStack Query, Queries guide: https://tanstack.com/table/latest/docs/framework/react/guide/sorting
- Adam Wathan and Steve Schoger, *Refactoring UI*, v1.0.2: points taken from a reader's notes, with page numbers, not from the book itself.
- Everfit, TrueCoach and CoachRx help pages, read on 29 November 2026 for how trainer apps lay out client rows.
