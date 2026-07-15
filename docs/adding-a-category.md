# Adding or changing a form / checklist

The mapping **form → checklist → which items are website-verifiable → how to
check each** is configuration, not code. You do not need to be an engineer to
add a category or tweak an existing one.

Everything lives in [`config/checklists/`](../config/checklists) — one `.yaml`
file per category. To add a category, copy an existing file and edit the fields.

## The fields

```yaml
category: my-category            # a unique slug (also used in the form router)
label: My Category               # shown in the report and dashboard
formTitle: My Category Form      # the title printed on the paper form
summary: >                       # one-line description for the reviewer
  A short description of what this category is.

criteria:                        # the WEBSITE-VERIFIABLE checks — the tool's job
  - id: published-fees           # a stable slug for this check
    label: Published fees        # short label shown in the report row
    question: >                  # the exact thing to verify, phrased for the model
      Does the website publicly display a price for this item?
    evidenceLabel: "Evidence: published fees"   # label stamped on the screenshot
    howToCheck: >                # guidance on where to look on the site
      Find a pricing / fees page or a price next to the listing.
    critical: false              # optional — true makes a "not met" a loud flag
                                 #   (used for exclusion-list items)

feeCheck:                        # optional — the fee / cap sanity-check
  formField: Price               # which extracted form field carries the rate
  caps:                          # program caps, in plain language
    - Cap context — $1,500 per budget year.

internalNote: >                  # what stays INTERNAL for this category
  Budget approval, Life-Plan alignment, etc. are internal and stay with the
  reviewer.
```

## Two special things

- **Exclusion lists.** For categories with an exclusion list (HRI, OTPS), write
  the whole list into the relevant criterion's `question` and set
  `critical: true`. The model classifies the requested item against that list
  and flags a match loudly (see `hri.yaml`, the "not-excluded" criterion).
- **Reusing another category's checks.** An appeal re-runs the Community Class
  checks. Set `reuseCriteriaFrom: community-class` and leave `criteria: []`; the
  loader fills them in (see `appeal.yaml`).

## After editing

Nothing to compile. Re-run the sample (or any form of that category):

```bash
pnpm verify <the-form.pdf>
```

The loader validates your YAML on load; a malformed file fails fast with a clear
error rather than producing a wrong report.
