---
"agendash": patch
---

Fix live updates in the Hapi plugin. With a notification channel that supports state subscriptions, `/api/events` answered with status 500 (`require is not defined`). Events are now also flushed one by one when Hapi compresses the stream.
