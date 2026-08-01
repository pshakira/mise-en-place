# Figma AI prompt — Mise en Place back office

Paste the section below into Figma AI (Make / First Draft). It describes a real,
working app rather than a hypothetical one, so the draft should match what the
code already does.

If the tool truncates long input, paste **Product / Style / Layout** first, then
add one screen at a time from the Screens section — each is self-contained.

---

## Product

Design a desktop web app called **Mise en Place** — a back-office tool for a
single independent Italian restaurant in Portugal. One primary user: the owner.
It replaces a spreadsheet.

It does four things: records supplier invoices line by line, keeps an ingredient
list with prices, flags when a supplier charges more than the agreed price, and
costs recipes so the owner knows the margin on each dish.

Tone: calm, precise, professional. This is a working tool used daily, not a
consumer product — favour density and legibility over decoration. It should feel
closer to a well-made accounting tool than to a marketing site. No illustrations,
no hero sections, no gradients other than the one noted below.

## Style

**Light theme only.** Do not produce a dark variant.

Colours:
- Page background `#f5f6f8`, cards/surfaces `#ffffff`, subtle fills `#f4f5f7`, chips `#e9ebef`
- Borders `#e5e7eb`, stronger borders `#d3d7de`
- Text `#111827`, secondary `#4b5563`, muted `#8b93a1`
- Accent (warm amber) `#b45309`, hover `#92400e`, pale accent fill `#fef3c7`
- Success `#15803d` on `#dcfce7` · Danger `#b91c1c` on `#fee2e2` · Info `#1d4ed8` on `#dbeafe` · Purple `#7e22ce` on `#f3e8ff`

Every pale colour is a background for its solid counterpart used as text — badges
and tags are always a solid colour on its own pale tint.

Type:
- Headings: **Playfair Display** (serif), 500–600. Page titles 26px, modal titles
  20px, card headings 15px. Also used for large numbers in stat cards (28px).
- Body/UI: **DM Sans**, 13–14px. Table cells 12.5px. Labels 11px, medium weight.
- Column headers and small labels: 10px, uppercase, letter-spacing 0.7–0.9px, muted.

Shape and depth:
- Corner radius 14px on cards and modals, 9px on inputs, buttons and chips
- Very soft shadows only: `0 1px 2px rgba(16,24,40,.05)` on cards,
  `0 16px 40px rgba(16,24,40,.14)` on modals. No heavy drop shadows.
- Focus state: amber 1px border plus a 3px `rgba(180,83,9,.14)` ring
- Tags/badges are fully rounded pills, 10px text

Buttons:
- Primary: solid amber `#b45309`, white text
- Secondary: white with a `#d3d7de` border, grey text
- Destructive: white with a soft red border, red text — never a solid red button

## Layout

Fixed left sidebar, 236px, white, with a 1px right border. Contents top to bottom:
- Wordmark "Mise en Place" in Playfair, amber, 20px; beneath it "BACK OFFICE" in
  10px uppercase muted letter-spaced text
- Nav items with 16px line icons, grouped under muted uppercase section labels:
  **OPERATIONS** → Dashboard, Invoices, Suppliers, Price Changes ·
  **KITCHEN** → Inventory, Recipes
- Active nav item: pale amber `#fef3c7` background, amber text, rounded 9px
- Pinned at the bottom: a small green dot and the word "Connected"

Main area scrolls independently, 28–32px padding, content capped at 1200px wide.
Every page opens with a serif page title and a one-line muted description beneath.

Responsive: below 760px the sidebar collapses to a 64px icon-only rail and all
card grids become single column. Design desktop first.

## Screens

### 1. Dashboard
Four stat cards across the top, each with a tiny uppercase label, a large serif
number, and a pill badge beneath:
- Monthly Spend — `€1,284.60` — red pill "€0.00 overdue"
- Food Cost — `23.1%` — green pill "8 priced recipes"
- Price Rises — `12` — red pill "since last invoice"
- Inventory Items — `88` — green pill "3 low stock"

Below that, a pale red notice card: **"2 invoices don't reconcile"**, subtext
"The header total and the sum of the line items disagree", with a secondary
"Review" button on the right.

Then a "Supplier price rises" card containing a small table: Item · Supplier ·
Was · Now · Change, where Change is red and shows `▲ 8.4%`.

Then two cards side by side: **Recent Invoices** (Supplier · Amount · Status) and
**Low Stock Alerts** (Item · Stock · Min, stock figure in red). Each has a "View
all" secondary button in its header.

Finally **Top Suppliers by Spend** — supplier name, a thin rounded progress bar
with an amber-to-orange gradient fill, and the amount right-aligned.

### 2. Invoices
Three stat cards: Total Invoiced, Pending (amber figure), Overdue (red figure).

A card containing a search field and two dropdown filters (All Statuses, All
Categories), then a table:

`Invoice # · Supplier · Date · Due · Net · IVA · To pay · Items · Category · Status`

- Invoice # in bold dark text; Net, IVA plain; To pay bold
- One row shows a reconciliation problem: Net cell reads `€100.00` with small red
  text `lines: €6.00` directly beneath it
- Status is a pill: Pending on pale amber, Paid on pale green, Overdue on pale red
- Category is a neutral grey pill
- Row actions on the right: small "Edit" and red-outlined "Del" buttons

Use real content: suppliers **MAKRO**, **IL BOCCONCINO**, **MAMMAFIORE**,
**PAULINO HORTA**, **PINGO DOCE**. Invoice numbers like `14570`, `FT-001`.

### 3. Add / Edit Invoice — modal (720px wide, scrolls)
Dimmed blurred backdrop. Sections top to bottom:

1. A dashed-border pale amber panel: **"Photograph the paper invoice"**, subtext
   "Fills this form in for you. Nothing is saved until you review and press
   Save.", with a "Choose photo" secondary button. Show a second variant of this
   panel in a loading state: a small spinner and "Reading the invoice…".
2. Three fields across: Invoice Number · Supplier (dropdown) · Category
3. Three across: Invoice Date · Due Date · Header total, net of IVA
4. Two across: Status · Notes
5. **Line items** — a heading, an explanatory line, and an "+ Add line" button.
   Each line is one row of controls:
   `[item dropdown] [description] [units] [total €] [disc %] [derived] [✕]`
   The derived cell is read-only text on two lines: `€7.6200/kg` and beneath it,
   in red, `▲ 6.0% vs agreed`. Show another row with a green `▼ 2.1% vs agreed`,
   and a third with muted text "at agreed price".
6. A right-aligned totals strip above the footer:
   `Net €45.72 · + IVA €2.74 · = €48.46 to pay · ✓ net matches header`
   with the tick in green. Show an alternative in red: `≠ header by €4.10`.
7. Footer: Cancel (secondary) and Save Invoice (primary), right-aligned.

### 4. Suppliers
A three-column grid of cards. Each: supplier name in medium weight with a
category pill on the right, then contact name, phone, email (email in blue),
payment terms, and a divider above a footer row reading
`Spend: €1,240.00 · 8 invoices` with Edit and Del buttons.

### 5. Price Changes
Page description: "What your suppliers changed since the previous invoice."

A filter card: a dropdown "Only show changes of at least" (Any change / 2% / 5% /
10% / 20%) and a muted explanatory paragraph beside it.

Three stat cards: Price rises (red number), Price falls (green number), Biggest
move (shows `+18.2%` and the item name beneath).

A table: `Item · Supplier · Previous · Current · Change · % · Invoice`, with an
action button "History" on each row. Item cell shows the name in bold with
"per kg" muted beneath. Previous and Current each show the amount with its date
muted beneath. Change and % are red when up, green when down.

### 6. Inventory
Filters card (search, All Categories, All Stock), then a wide table:

`Item · Category · Pack · Price / pack · Price / unit · IVA · Cost / recipe unit · Yield · Stock · Min · Allergens`

- Item shows the name bold with an optional SKU muted beneath
- Pack shows `0.125 kg` with `→ 1000 g` muted beneath
- Price / unit shows `€6.64 /kg` with a tiny muted label beneath reading
  `derived`, `entered` or `from invoice`
- Cost / recipe unit shows four decimals, e.g. `€0.0066 /g`
- Stock in red with a ⚠ when at or below Min
- Allergens are small red pills, truncated to three plus "+2"
- Row actions: "Stock", "Edit", "Del"

Real items: **MOZZARELLA**, **POLPA DI POMODORO**, **RICOTTA**, **GRANA PADANO**,
**MANTEIGA**, **CAFÉ**, **AZEITE TRADICIONAL**, **BACALHAU DESFIADO**.

### 7. Add / Edit Inventory Item — modal (720px, scrolls)
Grouped sections separated by thin rules, each introduced by a muted note:

1. Item Name · Category · Supplier
2. **Units** — note explaining purchase vs recipe units. Fields: Purchase unit ·
   Recipe unit · Recipe units per purchase unit
3. **Pricing** — note: "type the pack size and what the pack costs, and the price
   per unit is calculated". Fields: Pack quantity · Price per pack ·
   **Price per purchase unit — shown disabled/greyed**, with helper text beneath
   reading `Calculated: €0.83 ÷ 0.125 = €6.64 per unit.`
   Also show the alternative state where the field is editable and its helper
   text reads "Typed directly. Fill both pack fields to calculate it instead."
4. IVA % · Yield % · SKU, each with small helper text
5. Min stock level · Current stock (disabled) · Last updated (disabled)
6. **A collapsed disclosure row**: a triangle marker, the label
   "Nutritional values — optional", and a grey pill on the right reading
   "none yet". Show the expanded state too: six numeric fields (Calories,
   Protein, Carbohydrates, Fat, Fiber, Sodium) laid out three per row, with the
   pill now reading "5 of 6 set".
7. **Allergens present (EU 14)** — a three-column grid of checkboxes
8. **May contain** — the same grid again
9. Footer: Cancel · Save Item

### 8. Stock — modal
Current level shown in a small card as a large serif number with its unit. Then a
movement form: Movement (Prep / Waste / Delivery / Stocktake) · Quantity · Date ·
Note. Then a divider and a **History** table: Date · Kind · Change · Note, where
Change is green when positive and red when negative, prefixed with + or −.

### 9. Recipes
A three-column grid of recipe cards. Each card has a pale amber header band
containing the recipe name in amber serif, a muted uppercase meta line
(`MAIN · 2 SRV · 45MIN · 1 SUB`), and the calorie figure right-aligned in serif
with "kcal/srv" beneath. The white body shows three macro figures in a row, then
`Cost/srv` and `Price`, then a margin line coloured green above 60%, amber above
40%, red below. Allergen pills at the bottom, then Edit and Del.

Cards lift slightly on hover.

Recipes: **Tomato Sauce**, **Onion Gratin**, **Bolognese**, **Tiramisu**.

### 10. Recipe detail — modal
Title with meta line, menu price top-right in amber serif. Then:
- **Ingredients & Cost Breakdown** table: Ingredient · Qty · Cost · Calories ·
  Protein · Carbs · Fat · Allergens. One row is a sub-recipe: prefixed `↳`, with
  a small "sub-recipe" pill and a quantity in "servings". A bold totals row.
- **Nutrition per Serving** — a pale panel with a large serif kcal figure and five
  coloured figures beneath (Protein blue, Carbs green, Fat amber, Fiber purple,
  Sodium red), each with its label
- Three small cards: Cost/serving · Menu price · Gross margin (coloured)
- **Allergen Declaration** — red pills, then a "May contain:" line with dashed
  outlined pills, then a muted caveat paragraph

## States to include

- Empty state: centred muted text, e.g. "No invoices found", with generous padding
- Loading: a small amber spinner beside "Loading…", centred
- Toast notifications, bottom right: white card, soft shadow, 3px coloured left
  border — green for success, red for errors
- Disabled inputs: grey fill, muted text

## Flows worth prototyping

1. **Invoice from a photo** — Invoices → Add Invoice → Choose photo → reading
   state → form filled with line items and variation badges → Save → back to list
2. **Add an ingredient** — Inventory → Add Item → type pack quantity and pack
   price → watch the price-per-unit field calculate itself → expand nutrition →
   Save
3. **Chase a price rise** — Dashboard price-rises card → Price Changes → set
   threshold to 5% → open History on a row
4. **Record waste** — Inventory → Stock on a row → choose Waste → enter quantity →
   see it appear in History

## Do not include

No login, sign-up or account screens — the app has no authentication. No
settings page, no notifications centre, no chat or AI assistant panel, no
onboarding wizard, no marketing pages. No point-of-sale, table reservations,
staff scheduling or payroll — all explicitly out of scope.
