---
name: loading-states
description: Fix how an app behaves while it waits and when something fails. Finds the screens that load data or save changes, asks which parts matter most, checks them against six fixes that make the biggest difference and a longer list drawn from the major design systems, shows a plan, then makes the approved changes in the project's own code and checks them on a slow and a failing network. Use when someone says their app shows one big spinner, jumps around as it loads, goes blank or says "Something went wrong" when one request fails, feels slow when saving, or asks to add or improve loading states, skeletons, spinners, error states, retries or optimistic updates.
---

# Loading and error states

You are fixing what someone's app shows while it waits for data, while it saves a change, and when a request fails. The person may have built the app with an AI coding tool and may not be a designer. The aim is an app that shows people something useful at once, never jumps under their eyes, keeps working when one part breaks, and feels fast when they change something.

Most apps built quickly get this wrong in the same few ways: one spinner over the whole page until the slowest request is back, a page that shoves itself down as late content arrives, one failed request blanking everything, and buttons that do nothing visible while they save. Every fix below removes one of those.

Work through the five phases in order. Don't change any code before phase 4.

## Rules you must not break

1. **Same data, same behaviour.** Change how the app waits, fails and confirms, never what it fetches, saves or decides. Don't change the API, the database or the business logic.
2. **Plan first.** Show the plan in phase 3 and wait for the person's answer before editing anything.
3. **Build with what the project already uses:** its components, design tokens, icons and data-fetching library. Ask before adding a dependency, including a data-fetching library such as TanStack Query.
4. **Never show an optimistic change for something with real stakes:** a payment, a balance, a booking that can run out, a message that can't be taken back. Those wait for the server and say they're working.
5. **Never fake speed.** Don't add delays to make a loader visible, and don't hide a failure to make the app look fine.
6. **Don't commit, push or deploy** unless the person asks.
7. **Don't claim what you didn't check.** If you can't run the app on a slow or failing network, say so, and say which checks you ran instead.

## Phase 1 · Find the waits, and what matters

1. **Find them.** Search the project for the places that wait:
   - data fetching: `fetch`, `axios`, `useEffect` with a request, React Query or TanStack Query, SWR, RTK Query, Apollo, tRPC, server components with `Suspense`, loaders in Remix or Next.js;
   - saves: form submits, mutations, buttons that call the server;
   - the current waiting states: spinners, `isLoading` flags, skeletons, "Loading…" text, error boundaries, catch blocks, toasts.

   List each screen with what it loads and what it saves.
2. **Look at it.** If the project runs locally and you have a browser tool or Playwright, open each screen with the network throttled (Chrome's "Slow 4G", or Playwright's route delays) and take screenshots at the start, part-way and at the end. Then make one request fail (block it, or return a 500) and screenshot that too. Keep them as the before. If you can't run it, read the components.
3. **Ask three things, in one message:**
   - Which screens matter most, and which part of each do people look at first?
   - Which actions do people take often and expect to be instant, such as ticking something off, liking, renaming or reordering?
   - Which actions must never look done before they are, such as paying, booking or sending?

   If the person doesn't know, infer the answers from the code and say they are your assumptions.

## Phase 2 · Review

Go through `references/fixes.md`. Start with **the six**: they make the biggest difference on most apps. Then the second list. Some may already be in place; say so and move on.

For each fault, keep a working note (the person sees the plan in phase 3, not these notes):
- what you see, with the screen and the part;
- the fix;
- why, in one line.

The six, in brief:

1. **Load each part on its own.** Show the page's frame at once: its heading, navigation and section titles. Give each part that loads separately its own loader, shaped like its content where its shape is known (a skeleton), and let each fill in as its data arrives. One loader per part, never one per row. Show nothing for a fast answer (about 200 ms), and once a loader shows, keep it up long enough not to flicker (about 400 ms).
2. **Reserve the space.** Every part keeps the height it will need before its content arrives, so nothing moves when it lands: a minimum height (not a fixed one that clips), width and height on images and video, a skeleton the size of the real thing, and late content that goes where it won't push others. Measure layout shift before and after.
3. **Keep a failure inside the part that failed.** Say what didn't load and offer Retry, in that part, while the rest of the screen keeps working. Never leave the failed part blank or white: show the rows that did load, or fill the part's space with a quiet grey ground and a centred icon, message and Retry. Never show "No items yet" for something that failed. Keep a whole-page error for when nothing on the page can work.
4. **Retry and refresh quietly.** Retry a failed read a few times with growing gaps before showing the error. Keep what's on screen while it refreshes, rather than going back to a skeleton. Refresh when the person comes back to the tab or the connection returns. A data-fetching library does all of this: TanStack Query, SWR or RTK Query. If the project has one, configure it; if not, propose one and ask.
5. **Show quick changes straight away.** For an action that almost always succeeds and costs little if it doesn't, show the result the moment it's tapped and save in the background (an optimistic update). If the save fails, put the old value back and say which change didn't save. For an action that must wait, show the progress inside the control that started it ("Saving…" and a small loader), lock it so it can't be sent twice, then confirm ("Saved").
6. **Use the right loader for the wait.** A skeleton for content of a known shape; a loader over a dimmed area for content refreshing in place (a loading mask); a small loader inside a button or beside a label for an action; a progress bar that fills for a long or measurable wait, such as an upload. A spinner isn't wrong: it's right for a small area, a chart or an action, and it can carry the app's own look.

## Phase 3 · The plan

Write one message with:
- the screens, and the part of each that matters most;
- the faults found, ranked by how much they change what people see. Lead with whichever of the six apply, then the second list. One line each: what it does now → what it will do;
- **which actions become optimistic and which keep waiting**, named one by one, with the reason for each that waits;
- **any dependency** you'd add, and why;
- what will not change.

Ask which fixes to make. Then wait.

Build in this order, whatever the ranking, because later fixes depend on earlier ones:
1. the data layer: the fetching library or its settings (retries, refresh, staleness);
2. each part's loading, empty and failed states, with their reserved space;
3. the page frame shown at once;
4. actions: progress in the control, then optimistic updates with rollback;
5. wording, announcements and motion last.

## Phase 4 · Make the changes

- Make one fix at a time, so each can be read on its own. Describe each change as you finish it.
- Reuse the project's components. Where a new piece is needed, such as a skeleton row or a failed-part state, make it a small component in the project's style and use it everywhere it fits.
- **Skeletons:** match the real content's lines and shapes, as many rows as the part shows at once or as it showed last time. When the count is unknown, show too many rather than too few. Keep real headings and labels real; only the content that loads is a skeleton.
- **No flash:** start a loader after about 200 ms, not at once; once shown, keep it for about 400 ms. Many libraries expose this, or a small wrapper does it.
- **Failed parts:** give large parts the grey ground with a centred message and Retry, and small parts a compact row; both keep the part's reserved height. The message names what didn't load in plain words ("Couldn't load your invoices"), with no error codes, no "Oops" and no blame.
- **Optimistic updates:** keep the previous value before changing it, change the screen, send the request, and on failure restore the previous value and show a message beside the change or in a toast that stays until read. With TanStack Query, use `onMutate` to snapshot and update the cache, `onError` to restore it, and `onSettled` to refetch. Cancel in-flight refreshes that would overwrite the optimistic value.
- **Retries:** reads only, by default. Retry a write only when the server can safely receive it twice (an idempotency key). Use backoff with jitter, and cap the attempts.
- **Accessibility:** give every loader an accessible name ("Loading invoices"), announce loading and its result once through a polite live region, set `aria-busy` on a part while it loads, and move focus only when the person must act. Keep spinners moving under reduced motion (a frozen spinner looks broken), but calm or stop a skeleton's shimmer.
- **Offline:** if the app can work offline, keep the last data visible with a line saying it's offline, queue what can wait, and disable what can't work without a connection.

### Four traps

- **A refresh that drops back to a skeleton** throws away what people were reading. Show the old data with a small "Updating" sign instead. In TanStack Query, check `isPending` (first load) rather than `isFetching` (any load) before showing a skeleton.
- **A loader that changes a button's width** shifts the row. Keep the button's width while it works, or reserve room for the loader.
- **An error toast that disappears by itself** gets missed. Errors stay until dismissed, or sit in the part that failed.
- **An optimistic list item that moves when the server answers** (a new id, a re-sort) is its own layout shift. Give the new item a temporary key and keep its place.

## Phase 5 · Check, then report

Check before calling it done, with the network throttled and then with one request failing:
- **First load:** the frame shows at once; each part shows its loader and fills on its own; nothing flashes for a fast answer.
- **Layout shift:** nothing moves as parts arrive. Measure Cumulative Layout Shift with Chrome DevTools' Performance panel or a `PerformanceObserver` for `layout-shift`, before and after. Aim for under 0.1.
- **A failure:** one failed part shows its own message and Retry, the rest works, and Retry recovers when the request succeeds.
- **Refresh:** coming back to the tab or reconnecting refreshes without a skeleton.
- **Actions:** an optimistic change shows at once and rolls back with a message when the request is refused; a waiting action shows progress in its control and can't be sent twice.
- **Accessibility:** loaders have names, announcements happen once, focus isn't stolen, and reduced motion is respected.
- **The project's own checks:** its type check, linter and tests.

Then report in a few lines:
- what changed, each with its reason;
- which actions became optimistic and which still wait;
- the layout shift before and after;
- what you couldn't check;
- the next two fixes from the second list worth doing.

Put before-and-after screenshots or a short screen recording side by side if you have them.

## Over-corrections to avoid

- **A skeleton for everything.** Small parts that load fast can simply appear; a spinner suits a chart or an action better.
- **A loader per row.** One loader per part that loads on its own.
- **Optimistic everything.** Only for actions that almost always succeed and cost little if they don't.
- **Hiding every failure.** Retry quietly first, but when it keeps failing, say so plainly in the part that failed.
- **Toasts for errors.** Put the error where the failure is.
- **Fake progress.** A bar that fills must reflect real progress; for an unknown wait, use a loader that loops.
