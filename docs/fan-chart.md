# Monthly OpenMusic fan chart

The fan chart is month-scoped in UTC. The score is intentionally simple and transparent:

`score = unique monthly views + 5 × unique monthly likes`

A view is recorded when the listener starts a track or opens its source player from an explicit Play action. One viewer can contribute one view per track per month. One viewer can like or unlike a track during the month; a like contributes five points. On the first day of a new UTC month, new events enter a fresh chart bucket while previous month rows remain available for later history views.

## Local preview and shared chart

The client always keeps a small local event journal so the chart page works during development. To make it a shared, cross-user chart on Cloudflare Pages:

1. Create a Cloudflare D1 database for OpenMusic.
2. Run the migration in `migrations/0001_fan_chart.sql`.
3. In Cloudflare Pages → Settings → Functions → D1 database bindings, add a binding named `DB` pointing to that database.
4. Deploy the branch/build. The client automatically switches from the device-only preview to the shared API when `/api/chart` responds successfully.

Without that D1 binding, the chart explicitly labels itself as device-local; it does not pretend to aggregate other users.

## Integrity and limitations

The first version uses a persistent anonymous viewer ID stored in localStorage. It prevents accidental repeat counts from the same browser profile, but it is not account authentication and can be reset by clearing browser data. A later account system should replace this identifier with a server-issued authenticated user ID and add abuse controls.

The API stores only track metadata and monthly view/like events. It does not proxy audio. The monthly chart is independent of third-party catalog popularity counts.
