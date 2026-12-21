# Aurora usability review · RC5 and Web 1.13.0

21 December 2026 · Proposal for discussion

I inspected the web routes and shared panels in src/App.jsx, src/screens and src/components. Visual evidence includes archived Home screenshots at 320, 384 and 430 px with one sample transaction and the owner's earlier Android update screenshots. The remaining observations come from layout and navigation code. No fresh phone walkthrough, touch testing or accessibility measurements. These are design findings, not confirmed failures of payment capture.

## What the first screen should answer

How much have I spent? Is anything waiting for me? Did my latest payment land?

In the 384 px capture, the first merchant panel starts about 480 px down. Search, Customise, Hide screen and four shortcuts sit above it. Below it, Quick Add and the central Add button compete for attention. The example text gets cut short. Subscriptions and Calendar share a calendar symbol. The Activity dot gives no count or reason.

Keep Aurora's violet accent, merchant initials and clear amounts. Use a quiet background, one tinted summary, plain divided rows and one prominent action per view. Reserve red for problems. Use labels as well as colour. Start with 16 px side margins, 16 px body text, 14 px secondary text, 48 px touch targets and tabular amounts. Allow text to wrap as system font size increases.

## Proposed navigation

Keep Home, Activity, Add, Insights and Explore in familiar positions. Add opens a sheet and returns to its caller. Explore replaces the duplicate hamburger. Give every child view a title and Back. Restore the caller's month, filters and scroll position. Keep the selected parent clear. Use the same names for links and headings.

| Explore group | Destinations |
|---|---|
| Track | Shopping, Subscriptions, Bills & EMIs, Warranties |
| Plan | Budgets, Payday, Loans, Savings goals, Event budgets, Envelopes when enabled |
| Import & connect | Connected apps, SMS, UPI statements, CSV |
| Manage | Customise Home, Settings |

Activity owns Review, merchants, calendar and the UPI filter. Insights owns Monthly recap and Patterns. Keep shortcuts to those same views wherever helpful. Make Explore searchable by previous names such as Purchases and Until payday.

## Page-by-page changes

| Page or panel | Current friction | Proposed first view or action |
|---|---|---|
| Onboarding | Setup comes before seeing a real record | Offer manual entry and connection setup as separate paths. Explain each permission when selected. |
| Home | Controls separate the total from recent activity | Month and privacy control, compact total, actionable review count when needed, latest three payments, then pinned tools. Move quick typing into Add. |
| Customise Home | Shortcuts, dashboard ordering and device display share a page | Show a live preview and reorderable sections. Move display preferences to Appearance. Preserve existing choices. |
| Explore | Menu and bottom tab open the same long drawer | Use the grouped destination list above with a visible Settings link. |
| Activity | View modes, scope, saved searches, tags and chips compete with records | Keep search and a Filters button with active count. Show applied chips and date-grouped transactions. Put saved searches inside search. |
| Merchants and merchant history | Name and latest amount can take different paths | Make the whole merchant row open history. Give each payment one consistent tap action. Label latest amount separately from total spend. |
| Transaction and category details | Expanded records mix payment data, evidence and editing. Charts can precede the records | Open a full receipt with amount, status, merchant, category and time. Show matched sources, masked bank and reference when known. Expand sensitive evidence on demand. Separate editing from deletion. Put a Transactions link by category totals. |
| Add and category sheets | Imports and management tasks compete with entry | Start on expense with amount focused, income and transfer selectors, category and Save. Offer quick text entry. Keep advanced fields expandable and preserve drafts. |
| Review inbox and duplicate warnings | A dot leaves the reason unclear | Group by possible duplicate, missing category and unmatched bill. Explain why two records may match and show the effect on totals before merging or keeping both. |
| Shopping and receipt import | Purchases, Shopping review and Shopping name related work differently | Use Shopping everywhere. Lead with orders and a visible Import receipt action. Show matched, awaiting payment or missing receipt on each row. |
| Subscriptions | Evidence tools compete with upcoming renewals | Lead with next charge, amount and actual frequency. Separate confirmed renewals from estimates. Put payment history, trial and cancellation information in detail. |
| Bills & EMIs and reminder detail | Similar recurring costs can appear in several places | Use a due-date list with paid, overdue and upcoming states. Link to the original loan or subscription. Keep calendar export in detail. |
| Calendar | Scheduled and posted events share a timeline | Use a date strip and selected-day list. Separate planned items from actual spending and label the total accordingly. |
| Monthly recap | Shares much of Calendar's layout | Start with change from last month and the largest drivers. Link to filtered Activity for the underlying records. |
| Insights | Comparisons, forecasts, assets, tax and exports stack up | Show spending trend and top categories first. Give forecasts, net worth and reports their own clearly labelled links. |
| Smart patterns | Detected patterns and manual creation share space | Show the reason and sample records for each suggestion. Offer Confirm or Dismiss and a separate Add action. |
| Budgets | Overall, pacing and category actions compete | Lead with remaining spend and days left. Sort categories at risk first. Open a category to edit or see payments. |
| Envelopes | Allocation and rollover rules require interpretation | Show unassigned money first and preview remaining balances before assignment. Explain rollover at the affected amount. |
| Festival & event budgets | Prior spend competes with the current event | Highlight dates and remaining amount. Move comparisons into event detail. |
| Savings goals | Aggregate and individual contributions share emphasis | Show target progress and next contribution per goal. Open contribution entry on demand. |
| Payday planner | Also called Until payday | Use Payday throughout. Show days left, committed bills and available daily amount with expandable calculation. |
| Loans and EMI history | History is also reached through Settings | Lead with outstanding amount and next EMI. Keep the payment schedule and history together per loan. |
| Warranties and documents | Product fields, attachments and expiry compete | Sort by expiry. Open product detail for proof, linked purchase and documents. Honour privacy mode in previews. |
| Connected apps | Repeated controls across many sources make enabled apps hard to find | Show enabled sources first, then searchable groups. Distinguish notification access from each source's opt-in. Put diagnostics and destructive controls in detail. |
| SMS auto-tracking | Scan, classification and history compete | Lead with access state and last scan. Route uncertain items to Review. Keep raw text collapsed and masked. |
| UPI activity | Payment browsing and statement import overlap | Default to Activity filtered to UPI. Show app and bank when supplied. Keep import and reconciliation in a separate flow. |
| CSV import | Mapping errors and category review add complexity | Use Choose file → Match columns → Preview. Show new, duplicate and unreadable counts before confirmation. Provide text labels for errors. |
| Settings | First entries include review, shopping, payday and loan tasks | Move tasks to their owning sections. Keep Appearance, Money, Backup & restore, Privacy & security, App updates and About. |
| Appearance and Money | Display and financial preferences overlap with other tools | Preview text size, theme and density in Appearance. Group currency, month and budgeting preferences in Money. |
| Backup, restore and recovery | Users need to know what will be replaced | Show backup date, included files and exclusions. Preview restore consequences and keep a safe cancel option. |
| Privacy, lock and hidden balances | Hiding amounts and hiding the screen can seem equivalent | Label both behaviours explicitly. Keep quick masking available. Check recent-app previews, attachments and lock recovery on device. |
| App updates and About | Version, listener health, queued alerts and capture reset share a screen | Show installed and available versions plus one action for the current state. When ready, lead with restart instructions. Move capture reset to Connected apps and keep diagnostic details expandable. Put build information in About. |
| Loading, empty states and errors | A blank list can mean several things | Distinguish no records, no filter matches, missing permission and failed load. Offer the relevant next action and preserve entered data. |

## First prototype and acceptance checks

1. Prototype Home → Activity → Zepto payment → Shopping → Back. Use one synthetic ₹480 BHIM payment, its bank SMS and a matching Zepto bill. Show one ₹480 expense in totals. Let both lists open the same record. Show item lines only when the receipt supplies them. With no bill, explain what is missing. With two plausible payments, send the match to Review.
2. Apply the shared header, row and detail patterns to Add, Review, Shopping and Subscriptions. Then migrate planning, reports, imports and Settings. Confirm old shortcuts still find the correct records.
3. Test at 320, 384 and 430 px, light and dark, enlarged text, keyboard open, offline, empty and busy accounts. Check Android Back, bottom safe areas, focus order, privacy masking and long merchant names. Target the first payment visible without scrolling, receipt within two taps from Home for a recent payment, and no hidden Save button.
4. Verify on the owner's Samsung before rollout. Inspect the underlying links separately if an expense is absent from Shopping. A layout change alone cannot create missing receipt evidence.

Most layout work belongs in the Air bundle. Verify native Back, lock, permission and restart behaviour before deciding whether an APK change is needed.
