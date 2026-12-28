# Bloodframe roadmap

Build a repeatable order report from messy input. Preserve source row IDs through cleaning, decide which duplicate to keep, group the remaining amounts and export an audit trail. A missing amount, an invalid row ID and a real zero each need distinct handling.

## First milestone — trace a result to its source

Use [gather](README.md#look-up-source-rows) to materialize nullable values in a requested order. Inspect the first ten matches in the [browser table](https://bloodframe.vercel.app/#demo). Use the original IDs when joining a result back to the source.

## Implementation order

Work from the top down. Tasks without shared prerequisites can proceed independently. Each linked issue includes its own acceptance checks.

### Inspect and clean rows

- [#51 · Show repeated order IDs, missing amounts and real zeros in a lookup](https://github.com/Bloodstride-Labs/bloodframe/issues/51) — after [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).
- [#52 · Build a data quality profile for integer columns](https://github.com/Bloodstride-Labs/bloodframe/issues/52) — after [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).
- [#53 · Support dropping rows missing required fields](https://github.com/Bloodstride-Labs/bloodframe/issues/53) — after [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).
- [#54 · Deduplicate event records by key with first and last policies](https://github.com/Bloodstride-Labs/bloodframe/issues/54) — after [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).

### Prepare an independent report fixture

- [#57 · Add a deterministic order-quality fixture and expected report](https://github.com/Bloodstride-Labs/bloodframe/issues/57) — after [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).

### Rank orders and pivot totals

- [#55 · Add grouped top-k rows for transaction reports](https://github.com/Bloodstride-Labs/bloodframe/issues/55) — after [#15](https://github.com/Bloodstride-Labs/bloodframe/issues/15), [#43](https://github.com/Bloodstride-Labs/bloodframe/issues/43).
- [#56 · Produce a pivot table for category totals](https://github.com/Bloodstride-Labs/bloodframe/issues/56) — after [#16](https://github.com/Bloodstride-Labs/bloodframe/issues/16).

### Run the workflow and export its audit trail

- [#58 · Build a browser workflow for cleaning and summarizing orders](https://github.com/Bloodstride-Labs/bloodframe/issues/58) — after [#52](https://github.com/Bloodstride-Labs/bloodframe/issues/52), [#53](https://github.com/Bloodstride-Labs/bloodframe/issues/53), [#54](https://github.com/Bloodstride-Labs/bloodframe/issues/54), [#57](https://github.com/Bloodstride-Labs/bloodframe/issues/57), [#3](https://github.com/Bloodstride-Labs/bloodframe/issues/3), [#4](https://github.com/Bloodstride-Labs/bloodframe/issues/4).
- [#59 · Export cleaned orders and a rejected-row audit trail](https://github.com/Bloodstride-Labs/bloodframe/issues/59) — after [#58](https://github.com/Bloodstride-Labs/bloodframe/issues/58), [#7](https://github.com/Bloodstride-Labs/bloodframe/issues/7).

The report depends on the existing CSV reader, schema, sorting and indexing work. Track the broader [engine milestones](https://github.com/Bloodstride-Labs/bloodframe/milestones) separately.
