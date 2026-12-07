# The fixes

Each fix says what to look for, what to do, why, and whose advice it is. **The six** come first: on most apps they make the biggest difference. **The second list** follows, grouped by subject. Where respected sources disagree, the entry says so. Pick the view that fits the app, and say which you picked.

The sources are listed at the end with links. Most of this is guidance from experience, not measured results; the few measured results are marked.

---

## The six

### 1. Load each part on its own

**Look for:** one spinner over the whole page until every request is back; a page that appears all at once after a long wait; a blank screen while anything loads; a loader on every row.

**The fix:**
- Show the page's frame at once: the heading, navigation, section titles and anything already known.
- Give each part that loads separately its own loader, where its content will appear, and let it fill in as soon as its own data arrives. Load what people look at first first.
- Use a skeleton (grey shapes of the real content) where the shape is known, such as a list, a table or a card; a small spinner for a chart or a small area.
- One loader per part that loads independently. Never one per row or per item.
- Show nothing for an answer under about 200 ms, so fast parts never flash a loader. Once a loader shows, keep it up for about 400 ms so it doesn't flicker.

**Why:** people see that the page is there and what's coming, can start reading the parts that arrive first, and a slow part no longer holds the whole page hostage.

**Where sources differ:** on when a loader becomes worth showing: GitLab waits 100 ms before drawing one, Vercel 150–300 ms, Material 3 shows nothing under 200 ms, Shopify 500 ms, and Nielsen Norman Group, Primer and Atlassian a full second. Atlassian allows only one spinner on a page at a time; Material 3 allows one per element when the elements load independently. On skeletons themselves: Carbon, Nielsen Norman Group and Shopify's older Polaris prefer them for a page's first load; Shopify's current components dropped skeletons for labelled spinners; and in one test (Viget, 136 people, no significance tests) a skeleton made the wait feel longest. A skeleton is not a substitute for making the page faster.

**Sources:** Shopify Spinner and SkeletonPage migration notes; Polaris loading pattern; Atlassian Spinner and Skeleton; Material 3 progress indicators; Primer Loading; Apple Loading; React Suspense; Nielsen Norman Group (Tankala, Sherwin); GitLab Spinner and Skeleton loader; Vercel Web Interface Guidelines; Carbon loading pattern.

### 2. Reserve the space

**Look for:** content that pushes other content down when it arrives: a late banner at the top, a list that grows, images without a set size, a card that gets taller, buttons that change width.

**The fix:**
- Give each part the space it will need before its content arrives: a minimum height, not a fixed height that clips longer content or larger text.
- Set width and height (or an aspect ratio) on images and video.
- Make each skeleton the size and shape of what replaces it.
- Put content that arrives late, such as a notice, where it won't push anything, or reserve its space.
- Animate with transforms, which don't move the things around them.

**Why:** content moving under someone's eyes or finger makes them lose their place or tap the wrong thing; web.dev's example is someone confirming a large order they meant to cancel. Google measures it as Cumulative Layout Shift: 0.1 or less is good, above 0.25 is poor. *Measured:* Yahoo! JAPAN News reduced its layout shift by 0.2, mainly by reserving the space for each article's top image, and saw 15% more page views per session (a correlation, not proof of cause).

**Sources:** web.dev CLS and Optimize CLS; Yahoo! JAPAN News case study; Atlassian Skeleton; Vercel guidelines; Primer Loading; Shopify SkeletonBodyText migration notes (minimum height, not a fixed one).

### 3. Keep a failure inside the part that failed

**Look for:** "Something went wrong" over the whole page when one request fails; a part that goes blank or white; "No items yet" shown for something that failed to load; errors only in the console.

**The fix:**
- Show the failure in the part that failed: what didn't load, in plain words, and a Retry button. The rest of the page keeps working.
- Never leave the failed part blank. If some of its items loaded, show them and put the error where the missing ones would be. If none did, fill the part's reserved space with a quiet grey ground and a centred icon, message and Retry. A small part gets a compact row instead.
- Keep loading, empty, empty-because-of-a-filter and failed as four different states with four different messages.
- Use a whole-page error only when nothing on the page can work, a banner only for a problem that affects the whole product, and a modal dialog only for a severe error that needs an answer now.

**Why:** one slow or broken service shouldn't take the whole screen down, and "No items yet" for a failure tells people something false.

**Sources:** Primer Loading; Carbon empty states and notifications; Atlassian designing messages; Shopify Spinner, Banner and empty state; Polaris Banner; Nielsen Norman Group (Kaplan, empty states; error-message guidelines); Apple Alerts; GOV.UK problem-with-the-service pages.

### 4. Retry and refresh quietly

**Look for:** a single failed request becoming an error straight away; a refresh that drops the page back to skeletons; data that goes stale until a reload; spinners with no timeout.

**The fix:**
- Retry a failed read a few times, with growing, slightly random gaps, before showing the error. TanStack Query's default is three retries, waiting one second, then two, then four, capped at 30.
- On a refresh, keep showing what's there with a small "Updating" sign; don't go back to a skeleton.
- Refresh when the person comes back to the tab or the connection returns, and treat data as fresh for a sensible time.
- Set a timeout: a spinner never stops by itself. After about ten seconds, say the wait is longer than usual.
- A data-fetching library does all of this: TanStack Query, SWR, RTK Query, Apollo. Configure the one the project has, or propose one.

**Why:** most failures are brief, and people shouldn't see an error for a hiccup the app could have absorbed. Old data on screen is more useful than a skeleton while new data comes.

**Where sources differ:** Amazon's engineering guidance calls retries "selfish": they add load to a struggling service. Retry at one layer only, with jitter and a cap, and only retry writes that are safe to repeat.

**Sources:** TanStack Query important defaults, query retries and network mode; SWR; React Suspense; Amazon (Brooker, timeouts, retries and backoff with jitter); Shopify Spinner (it never times out by itself); Apple progress indicators; web.dev offline UX guidelines.

### 5. Show quick changes straight away

**Look for:** a tap that does nothing visible for a second or two; a whole area replaced by a spinner while one change saves; a button that can be pressed twice and sends twice; a failed save that says nothing.

**The fix:**
- For an action that almost always succeeds and costs little if it doesn't, such as ticking something off, liking, renaming or reordering: show the result the moment it's tapped and save in the background (an optimistic update). If the save fails, put the old value back and say which change didn't save, with Retry or Undo.
- For an action that must wait, show the progress in the control that started it: a small loader and "Saving…", the control locked so it can't be sent twice, then "Saved" for a moment.
- Never optimistic for payments, balances, bookings that can run out, or anything that can't be taken back.

**Why:** people expect their own changes to happen at once; waiting for every round trip makes the whole app feel slow.

**Sources:** React useOptimistic; TanStack Query optimistic updates; Vercel guidelines (idempotency keys on submit); Duolingo (Li, frontend prediction: wait for the server where a wrong guess matters); Carbon inline loading; Shopify Button (a loading state, not just disabled); Material 3 progress indicators (in a button); Primer Saving.

### 6. Use the right loader for the wait

**Look for:** the same spinner everywhere; a full-page spinner for content with a known shape; a looping spinner for an upload that could show its progress.

**The fix:**
- **Skeleton:** content of a known shape loading for the first time.
- **Loading mask:** content refreshing in place, such as a table after a sort or filter: dim what's there and put a loader over it, with a label.
- **Inline loader:** an action, inside the button or beside a label.
- **Progress bar that fills:** a long or measurable wait, such as an upload or an export. Material 3 switches to one after about five seconds, Nielsen Norman Group after about ten.
- A spinner can carry the app's own character: Apple invites games to design their own loading views.

**Measured:** people shown a moving progress bar were willing to wait about three times longer than people shown nothing (a University of Nebraska–Lincoln study, cited by Nielsen Norman Group).

**Sources:** Carbon loading; Material 3 progress and loading indicators; Apple progress indicators; Shopify Table (a loading overlay over existing rows); Nielsen Norman Group (Sherwin, progress indicators).

---

## The second list

### Wording
- Name what's loading ("Loading invoices"), not a bare "Loading". Name what failed ("Couldn't load your invoices") and what to do. No error codes, no "Oops", no jokes, no blame.
- Sources differ on "we": Atlassian prefers "we're having trouble connecting" so the user doesn't feel blamed; Apple prefers "Unable to load content". Atlassian and GOV.UK's error messages drop "sorry" and "please"; GOV.UK's own broken-service page opens with "Sorry". Pick one voice and keep it.
- *Sources:* Apple Writing and Alerts; Atlassian error messages; GOV.UK error message; Material 3 progress indicators accessibility; Nielsen Norman Group error-message guidelines and hostile patterns.

### Accessibility
- Every loader has an accessible name. Announce loading and its result once, through a polite live region; an assertive announcement of something that isn't urgent counts as a failure under WCAG 4.1.3.
- Set `aria-busy` on a region while it updates, but don't rely on it alone: few screen readers honour it (Roselli).
- Move focus only when the person must act.
- *Sources:* W3C Understanding 4.1.3; MDN aria-busy; Primer Loading; Shopify Spinner; Adrian Roselli.

### Motion
- Keep spinners turning under reduced motion: a frozen spinner looks like a stalled app (Atlassian, Primer, GitLab). Calm or stop a skeleton's shimmer, and stop any shimmer after about five seconds (WCAG 2.2.2).
- *Sources:* Atlassian Spinner; Primer Loading; GitLab Spinner; W3C 2.2.2 and 2.3.3; MDN prefers-reduced-motion; Adrian Roselli.

### Offline
- Say what state the app is in and what still works; keep the last data visible; queue actions that can wait; disable actions that can't work offline, such as paying.
- A paused request isn't the same as one loading: TanStack Query pauses requests offline and resumes them on reconnect.
- *Sources:* web.dev offline UX guidelines; TanStack Query network mode; Apple Alerts (show cached data with an unobtrusive label, not an alert).

### Partial data
- A part that loaded some of its data shows it and marks what's missing, rather than swapping everything for an error.
- *Sources:* Primer Loading (show items as they arrive); Carbon loading pattern (batches).

### Toasts
- Never put an error in a toast that disappears by itself. Carbon lets toasts dismiss after five seconds except critical ones; Material 3 allows four to ten seconds but on the web only with the same message inline; Atlassian never lets an error flag disappear; Primer doesn't recommend toasts at all.
- *Sources:* Carbon notifications; Material 3 snackbar; Atlassian Flag; Primer Toasts.

### Cancel and long waits
- Let people stop long work where stopping is harmless, and be honest about the length. After about ten seconds, consider letting the work carry on in the background.
- *Sources:* Nielsen Norman Group response times; Apple progress indicators; Primer Loading; Material 3 progress indicators.

### Test every state
- Test fast, slow, failed, retried and cancelled requests, and check that focus, headings and loaders don't go stale after moving between pages.
- *Sources:* Shopify SkeletonPage migration notes.

### Make it faster first
- Loaders don't replace performance work: cache data used across pages, prefetch on intent, load what's visible first, and put less on the page.
- *Sources:* Nielsen Norman Group (Tankala); Polaris loading pattern.

---

## Sources

All read on 1 December 2026.

- **IBM Carbon:** [Loading pattern](https://carbondesignsystem.com/patterns/loading-pattern/), [Loading usage](https://carbondesignsystem.com/components/loading/usage/), [Loading accessibility](https://carbondesignsystem.com/components/loading/accessibility/), [Inline loading](https://carbondesignsystem.com/components/inline-loading/usage/), [Notification usage](https://carbondesignsystem.com/components/notification/usage/), [Notification pattern](https://carbondesignsystem.com/patterns/notification-pattern/), [Empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/)
- **Apple Human Interface Guidelines:** [Loading](https://developer.apple.com/design/human-interface-guidelines/loading), [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), [Writing](https://developer.apple.com/design/human-interface-guidelines/writing)
- **Material Design 3:** [Progress indicators](https://m3.material.io/components/progress-indicators/guidelines) and [accessibility](https://m3.material.io/components/progress-indicators/accessibility), [Loading indicator](https://m3.material.io/components/loading-indicator/guidelines), [Snackbar](https://m3.material.io/components/snackbar/guidelines)
- **Atlassian Design System:** [Spinner](https://atlassian.design/components/spinner/usage), [Skeleton](https://atlassian.design/components/skeleton/usage), [Flag](https://atlassian.design/components/flag/usage), [Designing messages](https://atlassian.design/foundations/content/designing-messages), [Error messages](https://atlassian.design/foundations/content/designing-messages/error-messages), [Empty state](https://atlassian.design/components/empty-state/usage)
- **Shopify:** [Spinner](https://shopify.dev/docs/api/app-home/latest/web-components/feedback-and-status-indicators/spinner), [Banner](https://shopify.dev/docs/api/app-home/latest/web-components/feedback-and-status-indicators/banner), [Button](https://shopify.dev/docs/api/app-home/latest/web-components/actions/button), [Table](https://shopify.dev/docs/api/app-home/latest/web-components/layout-and-structure/table), [Empty state](https://shopify.dev/docs/api/app-home/patterns/compositions/empty-state), migration notes for [SkeletonPage](https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/skeleton-page) and [SkeletonBodyText](https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/skeleton-body-text); the older Polaris guidance from Shopify's archived [Polaris React repository](https://github.com/Shopify/polaris-react-archive)
- **GitHub Primer:** [Loading](https://primer.style/product/ui-patterns/loading/), [Saving](https://primer.style/product/ui-patterns/saving/), [Toasts](https://primer.style/accessibility/toasts/)
- **GitLab Pajamas:** [Spinner](https://design.gitlab.com/components/spinner), [Skeleton loader](https://design.gitlab.com/components/skeleton-loader)
- **GOV.UK Design System:** [Error message](https://design-system.service.gov.uk/components/error-message/), [Problem with the service pages](https://design-system.service.gov.uk/patterns/problem-with-the-service-pages/)
- **Nielsen Norman Group:** [Nielsen, Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/); [Sherwin, Progress Indicators](https://www.nngroup.com/articles/progress-indicators/); [Tankala, Skeleton Screens 101](https://www.nngroup.com/articles/skeleton-screens/); [Error-Message Guidelines](https://www.nngroup.com/articles/error-message-guidelines/); [Kaplan, Designing Empty States](https://www.nngroup.com/articles/empty-state-interface-design/); [Kaplan, Hostile Patterns in Error Messages](https://www.nngroup.com/articles/hostile-error-messages/)
- **web.dev:** [CLS](https://web.dev/articles/cls), [Optimize CLS](https://web.dev/articles/optimize-cls), [Offline UX design guidelines](https://web.dev/articles/offline-ux-design-guidelines), [Yahoo! JAPAN News case study](https://web.dev/case-studies/yahoo-japan-news)
- **React:** [Suspense](https://react.dev/reference/react/Suspense), [useOptimistic](https://react.dev/reference/react/useOptimistic)
- **TanStack Query:** [Important defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults), [Query retries](https://tanstack.com/query/latest/docs/framework/react/guides/query-retries), [Optimistic updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates), [Network mode](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode)
- **Vercel:** [Web Interface Guidelines](https://vercel.com/design/guidelines), [SWR](https://vercel.com/oss/swr)
- **W3C:** Understanding WCAG 2.2 [4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), [2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html), [2.3.3 Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
- **MDN:** [aria-busy](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-busy), [prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- **Adrian Roselli:** [More Accessible Skeletons](https://adrianroselli.com/2020/11/more-accessible-skeletons.html)
- **Amazon:** [Brooker, Timeouts, retries, and backoff with jitter](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter)
- **Duolingo:** [Li, Frontend prediction](https://blog.duolingo.com/frontend-prediction/)
- **Viget's skeleton test** is cited from earlier research; its page refused automated requests on 1 December 2026, so its figures weren't re-read.
