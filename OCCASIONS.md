# Wardrobe calendar feed

After release, the approved calendar sender can POST a complete JSON snapshot to `/api/missions?route=occasions` on the app's HTTPS host. Use the existing bot bearer credential from the sender's protected configuration. The app reads the same route with its owner session. No credential belongs in a URL, browser script or payload.

Example with a fictional date, to be replaced with an upcoming Boise date

```json
{"events":[{"day":"2026-12-28","time":"09:00","kind":"work"}]}
```

- Convert start times to America/Boise. Include today through 30 calendar days ahead, with dates as YYYY-MM-DD and times as HH:MM on a 24-hour clock.
- Choose a kind from `work`, `campus`, `dinner`, `game`, `casual`, `travel`, `formal`, `active` or `studio`. Omit canceled and declined events, event names, guests, links, locations and notes.
- Send all current events in one request after a successful calendar read. Each accepted snapshot replaces the previous one. An empty array clears the feed. On calendar errors keep the last successful snapshot.
- The 50 KiB limit applies to the full request. A bad date, time or kind rejects the entire snapshot. Identical day, time and kind entries collapse to one. The owner gets sorted events and no other fields.
