# Product Requirements — Restaurant Back Office

**Status:** draft, from intake interview on 2026-07-30
**Product name:** Taste Tool — decided 2026-08-02, closing the open question
that stood through the first two revisions
**Current version:** 1.0.0, one commit, never yet run on the owner's machine

Requirements are tagged `[Must]`, `[Should]` or `[Won't]` for this version.
`OPEN:` marks a question that was not answered — these are gaps, not decisions,
and nothing has been invented to fill them. Assumptions accepted by default
during intake are listed separately in Appendix A, so a reader can tell what was
decided from what was merely not objected to.

---

## 1. Summary

A back-office web app for a single independent restaurant, covering distributor
invoices, suppliers, inventory, and recipe costing with nutrition and allergen
data. It replaces spreadsheets.

Four modules already exist and work: Invoices, Suppliers, Inventory, Recipes.
This version's job is to make the numbers they produce trustworthy, and to make
invoice data capture cheap enough that the numbers stay current.

The version bump to 2.0.0 and the rename to "Restaurant OS 2.0" were reverted
during intake: the owner confirmed the rename carried no product meaning. The
name is an open question, not a decision.

## 2. Problem statement and context

Costing, supplier spend and allergen data currently live in spreadsheets. The
specific pains named in intake:

1. **No visibility of supplier price movement.** Price rises pass unnoticed, so
   food cost drifts without anyone deciding it should.
2. **Manual invoice entry.** Paper invoices (*faturas*) are keyed by hand, which
   is slow enough that data goes stale, which makes every derived number
   untrustworthy.
3. **Food cost percentage cannot be trusted.** Costing ignores unit conversion
   and trim loss, so cost per portion reads better than reality.
4. **Allergen and nutrition data is assembled by hand** for statutory packaged
   labels — the highest-consequence output in the system, currently the least
   automated.

## 3. Goals and non-goals

### Goals

- **G1** Detect supplier price changes promptly. *Named as the single most
  important capability for the first usable release.*
- **G2** Produce a food cost percentage the owner actually trusts. *Named as the
  six-month success measure.*
- **G3** Reduce invoice entry to photographing a document and confirming what was
  extracted.
- **G4** Support statutory allergen and nutrition labelling for packaged food,
  subject to the compliance dependency in §12.

### Non-goals `[Won't]`

Explicitly out of scope, confirmed in intake:

- **N1** POS or table service — no order taking, no tickets, no service-time
  stock depletion.
- **N2** Payroll or staff scheduling — labour cost stays outside the app, and
  therefore outside any margin figure it reports.
- **N3** Reservations, covers or guest management.
- **N4** Full accounting ledger — no double-entry, no tax filing. Invoices are
  captured for costing and handed to the accountant.
- **N5** Multi-tenancy and selling to other restaurants — see §4.
- **N6** Authentication — see §4.

## 4. Users and roles

Single organisation, single primary user: the owner.

- `[Won't]` **Authentication.** Deferred entirely. The app runs locally or behind
  a private URL with no login. Consequence: any request reaching the API can read
  and write everything, so the deployment must not be publicly routable.
- `[Won't]` **Multi-tenancy.** Selling to other restaurants is a someday
  ambition, not this version. No tenant or owner column on any table.
  Consequence, accepted knowingly: a future move to a sellable product requires a
  data migration across all tables plus retrofitting authorisation into every
  endpoint. This is a deliberate trade, made while the cost of reversing it is
  low.
- **Accountant / bookkeeper** is the only other person expected to touch the
  data. `OPEN:` how they get it — export and send, read-only login, or a direct
  feed to their software. This should be resolved by asking them, not by
  designing for all three.

`OPEN:` device mix and concurrency. Not established. Note that G3 implies a
phone: photographing an invoice happens away from a desk, and the README lists
mobile-responsive layout as unbuilt. See §9.

## 5. Scope for this version

Sequenced by dependency, not by stated preference alone. The owner's first-release
priority was price-change detection (G1); that capability requires invoice line
items, so line items lead.

### Must

- **M1** Invoice line items with retained unit prices — per item, per supplier,
  per date. *This is the load-bearing change: it is what makes G1 possible at
  all, and it feeds both the stock ledger (M6) and the accountant's summary.*
- **M2** Supplier as a real foreign key on invoices, replacing free text.
  *Derived requirement, flagged in Appendix A: price history per supplier is
  meaningless when the same supplier spelled two ways is two suppliers.*
- **M3** Supplier price-change detection — surface when an item's unit price
  moves against its previous purchase, with the magnitude.
- **M4** Unit model: purchase unit, recipe unit, and one conversion factor per
  inventory item. Buy a 5 kg sack, cook in grams.
- **M5** Yield percentage per inventory item (as-purchased → edible), applied to
  cost per recipe unit.
- **M6** Stock movement ledger — deliveries, prep, waste and stocktake each
  recorded as rows, with history reconstructible. No sales or POS input.
- **M7** Sub-recipes — a recipe may be an ingredient of another recipe, to any
  depth, with cycle prevention. Cost and nutrition roll up recursively.
- **M8** Allergen propagation — a recipe's allergens are the union of its
  ingredients', including through sub-recipes, plus declared "may contain"
  traces at item and recipe level.
- **M9** Invoice photo capture with extraction to a pre-filled form the user
  reviews and confirms before anything is saved. Nothing enters cost data
  unconfirmed.
- **M10** Object storage for invoice images, with the database holding a
  reference.
- **M11** A migration tool, with a clean baseline migration covering the whole
  revised schema.
- **M12** Printable label output for statutory packaged-food labelling —
  *assumed, not stated; see Appendix A and the blocking dependency in §12.*

### Should

- **S1** Import of the existing spreadsheets — also the fastest route to real
  data for testing. *Assumed; see Appendix A.*
- **S2** Invoice summary view for the accountant — totals by supplier, category
  and period.
- **S3** Mobile-workable invoice capture flow, at minimum. Follows from M9.

### Won't

- N1–N6 above, plus:
- **W1** Weighted-average or FIFO costing. Latest purchase price only (§6).
- **W2** Cost snapshotting on recipes. Accepted consequence: historical margins
  change when prices change (§6).
- **W3** Credit notes and part-payment. Invoice status stays a single flat field.
- **W4** Offline operation. Online only.
- **W5** Cooked-weight / shrinkage factor per recipe. *Declined in intake — but
  see the labelling risk in §12, because this decision and M12 are in tension.*

`OPEN:` VAT and tax fields on invoices. Not selected during intake, but normally
non-negotiable for bookkeeping. Depends on the accountant question in §4.

## 6. Domain rules

**Units.** Each inventory item has a purchase unit, a recipe unit, and a single
conversion factor between them. Recipe quantities are expressed in the recipe
unit. No density modelling, so weight↔volume conversion is not supported.

**Costing.** Latest purchase price. The item's cost field is overwritten on each
delivery. Two accepted consequences, both stated during intake rather than
discovered later:

1. A recipe's historical margin changes retroactively when an ingredient's price
   moves. Margins describe today's prices, never the past.
2. Waste is costed at the latest price, not the price actually paid for the wasted
   goods.

The movement ledger (M6) records deliveries as rows, so upgrading to
weighted-average costing later is a computation change rather than a data
migration. This choice does not foreclose that.

**Yield.** One yield percentage per inventory item, applied when converting
purchase cost to cost per recipe unit. Cooking loss is not modelled (W5).

**Sub-recipes.** Arbitrary nesting with cycle prevention. Cost and nutrition roll
up recursively, applying yield at each inventory leaf. A cycle must be rejected at
write time, not discovered during a rollup.

**Allergens.** Union from ingredients, propagated through sub-recipes, plus
explicitly declared "may contain" traces. Propagation must be automatic — the
failure mode being designed out is changing an ingredient and forgetting a dish
that uses it.

**Stock movements.** Deliveries, prep, waste and stocktake. Stock level is
derived from or reconciled against the ledger. Service does not deplete stock,
so variance between theoretical and counted stock is expected and is not an
error condition.

**Nutrition.** Per-100g figures held per inventory item, rolled up per serving.
`OPEN:` whether the declared basis is raw ingredient sum or finished product —
these differ, and for statutory labelling the distinction matters. See §12.

## 7. Data model changes

Against the existing schema (`suppliers`, `inventory`, `invoices`, `recipes`,
`recipe_ingredients`). There is no production data, so the baseline migration can
restructure freely — an advantage that expires the first time this app is used
in anger.

**`inventory`** — add `purchase_unit`, `recipe_unit`, `conversion_factor`,
`yield_percent`, `traces TEXT[]`. Existing single `unit` column is superseded.
`cost` retains its meaning as latest purchase price.

**`invoices`** — replace `supplier TEXT` with `supplier_id` referencing
`suppliers` (M2). Add a reference to the stored invoice image (M10). Existing
`amount` becomes a header total that must reconcile against line items.

**`invoice_lines`** *(new)* — `invoice_id`, `item_id`, quantity, purchase unit,
unit price. This table is the source of price history; M3 is a query over it
rather than a separate store.

**`recipe_ingredients`** — `item_id` is currently `NOT NULL` referencing
`inventory`. To support M7 it must reference either an inventory item or another
recipe: add a nullable `component_recipe_id`, make `item_id` nullable, and add a
check constraint that exactly one is set. Cycle prevention is application logic,
enforced on write.

**`stock_movements`** *(new)* — `item_id`, movement type (delivery, prep, waste,
stocktake), quantity, timestamp, and a reference to its source document where one
exists. Deliveries should originate from `invoice_lines`, so confirming a
photographed invoice populates the ledger without separate entry.

**Migrations table** — tool-managed (M11). Note that `initDB()`'s
`CREATE TABLE IF NOT EXISTS` approach must be retired, not supplemented: it
silently does nothing to an existing table, which means it would mask every
future schema change.

`OPEN:` whether `recipes` needs a cooked-weight field. Currently W5, contingent
on §12.

## 8. Non-functional requirements

- `[Must]` Online only. No offline mode, no sync, no conflict resolution.
- `[Must]` Object storage for images; local disk is unacceptable because Railway's
  filesystem is ephemeral and images would vanish on redeploy.
- `[Must]` Versioned migrations, applied in order, recorded.
- `[Should]` Deployment must not be publicly reachable, since there is no
  authentication (§4).
- `OPEN:` Backup and retention policy. Assumed to rely on the managed Postgres
  provider's backups (Appendix A). Statutory labelling may impose record-keeping
  duties that this assumption does not satisfy — part of the §12 review.
- `OPEN:` Scale. Item, recipe and monthly invoice counts were not established.
  Nothing in this document is known to be at risk from scale, but nothing has
  been sized either.
- `OPEN:` Personal data. Supplier contact details are personal data under GDPR.
  No customer data is held. Retention duty unexamined.

## 9. Integrations

The owner expressed no preference here, so most of this section is assumption or
open question rather than requirement.

- `[Must]` Label / PDF output — *assumed from the statutory labelling goal, on the
  grounds that a label must physically exist.* See Appendix A.
- `[Should]` Spreadsheet import (S1) — *assumed.*
- `OPEN:` Accounting software integration. Depends on the accountant question in
  §4. Until then, CSV export is the interface.
- `[Won't]` POS integration. Follows from N1 and the ledger scope in M6.

## 10. Success measures

- **Primary:** a food cost percentage the owner trusts (G2). Trust is the actual
  criterion, and it is subjective — the objective proxies are that unit
  conversion (M4), yield (M5) and sub-recipe rollup (M7) are all applied, so the
  number is no longer structurally understated.
- **Secondary:** supplier price increases surfaced and acted on (G1).
- `OPEN:` No baseline was captured for either measure. Current time spent on
  invoice entry, and current believed-versus-actual food cost, are both unknown,
  so improvement will not be measurable against anything. Worth capturing before
  building.

## 11. Dependencies

- PostgreSQL. Supabase named in the README as the intended provider.
- Object storage for invoice images — Supabase Storage named as the likely choice.
- A vision-capable model API for invoice extraction (M9). Pay-per-use accepted;
  cost is roughly cents per invoice at single-restaurant volume.
- A migration tool (M11).
- **A compliance source for Portuguese / EU food labelling.** Not a software
  dependency, and the hardest one to satisfy. See §12.
- Node.js 18+ and a Postgres instance on the development machine — neither is
  currently installed, so the app has never run locally.

## 12. Risks and open questions

### R1 — Statutory labelling is the highest-consequence feature and the least ready

The nutrition and allergen figures are destined for statutory labels on packaged
food, in Portugal, under EU food information rules. Three specific gaps:

1. **Nutrition figures computed by summing raw ingredients are not automatically
   defensible for a statutory declaration.** Tolerance and verification
   expectations apply. This document does not state what they are, and no
   threshold, format or list has been written here from memory.
2. **Declining the cooked-weight factor (W5) conflicts with M12.** A per-100g
   declaration describes the finished product; per-item yield alone does not get
   you there once cooking loss is material.
3. **Allergen emphasis and the prescribed label format come from the
   regulation**, not from this app's data model.

**Required action:** confirm the applicable requirements against a real source or
a compliance review before any label output is built. Recommendation: do not ship
label output until this is closed, and treat internal-use nutrition data as
non-labelling until then. Everything else in this PRD can proceed in parallel.

### R2 — First-release priority depends on the thing behind it

Price-change detection (G1) was named the first-release priority, but it cannot
exist before invoice line items (M1) hold price history. Manual line-item entry
is sufficient to start accumulating that history — photo extraction (M9) makes it
cheaper but is not a precondition. Sequencing M1 → M3, with M9 following, delivers
the stated priority soonest.

### R3 — Unconfirmed extraction would poison the data

Rejected by design: M9 requires human confirmation. Worth restating because the
pressure to skip the confirmation step will grow as volume does, and extraction
errors would flow into costs, margins, and ultimately labels.

### R4 — No authentication on a system holding supplier pricing

Accepted for now (§4), and safe only while the deployment stays private. The risk
is not the missing login but an accidentally public URL.

### R5 — Open questions consolidated

- Final product name (§1).
- How the accountant gets data; whether VAT fields are needed (§4, §5).
- Nutrition declaration basis: raw or finished (§6).
- Cooked-weight factor (§7, R1).
- Backups, retention, GDPR duty for supplier contacts (§8).
- Scale figures (§8).
- Accounting software integration (§9).
- Baselines for both success measures (§10).
- Timeline, and the owner's own view of the biggest risk — not asked during
  intake.

---

## Appendix A — Assumptions accepted by default

These were proposed during intake and not objected to. They are weaker than the
decisions above and should be confirmed before being relied on.

- **A1** Supplier foreign key on invoices (M2) is a derived requirement. The owner
  asked for price-change detection; reliable supplier identity is a precondition.
  Not independently confirmed.
- **A2** Label / PDF output (M12) is assumed from the statutory labelling goal.
  The owner expressed no integration preference.
- **A3** Spreadsheet import (S1) is assumed useful, both as migration and as test
  data.
- **A4** Backups rely on the managed Postgres provider. No independent backup or
  retention policy defined.
- **A5** Personal data is limited to supplier contacts, with no customer data and
  no special retention duty. Unexamined.
- **A6** Invoice photography happens on a phone, implying S3. Device mix was never
  established.
- **A7** Single user, single site, single currency (EUR, from the Portugal
  answer). Currency was never discussed explicitly.

## Appendix B — Decisions the owner stated outright

Recorded separately from A so the distinction survives.

Own use now, selling someday · replaces spreadsheets · "2.0" carried no meaning,
rename reverted · accountant is the only other user · no auth, no tenancy ·
purchase + recipe units with one factor · latest purchase price · yield % per
item · no cooked-weight factor · sub-recipes to any depth with cycle guard ·
movement ledger without POS · allergen union plus "may contain" traces ·
statutory packaged labels, Portugal / EU · invoice line items with retained
prices · photo extraction pre-fills a form the user confirms · object storage for
images · migration tool · online only · non-goals N1–N4 · success measured by
trustworthy food cost % · price-change detection first · pay-per-use vision API
acceptable.
