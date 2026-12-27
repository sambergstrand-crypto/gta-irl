# Character biometrics

Use `/api/health?route=biometrics` on the same host as the app. This shares the existing health function. The route needs a deployed backend and an authorized sender before real readings will appear. The static preview cannot receive updates.

## Sending from Grok Bot

Send a JSON POST over HTTPS with the existing bot credential in the Authorization bearer header. Retrieve that credential from the bot's protected configuration. Keep it out of URLs, browser code, logs and messages. Send only measurements the owner has authorized. Leave out unavailable readings. Never fill gaps with estimated values or zero.

The following is a synthetic example. Replace the date and time with the summary's local date and update time in America/Boise.

```json
{
  "day": "2026-12-26",
  "time": "14:30",
  "source": "grok",
  "steps": 5230,
  "readiness": 84,
  "sleep": 79,
  "lowest_hr_bpm": 52,
  "avg_hrv_ms": 47
}
```

Include day (YYYY-MM-DD), time (24-hour HH:MM) and at least one metric. The optional source label defaults to unknown and accepts up to 32 letters, digits, dots, underscores, colons or hyphens. For each hourly sync, select the relevant row from `oura.days[]` in `hud-oura.json`. Send its `day`, `readiness` and `sleep` scores (0–100), and `steps` under their original names. Use the hour and minute of `oura.updated` in Boise for the current day's update. Scores are whole numbers, and sleep is a score, not a duration. Optionally include the same night's `lowest_hr_bpm` (lowest overnight heart rate in beats per minute) and `avg_hrv_ms` (overnight average HRV in milliseconds) from the Oura log. All five metrics take integers. Nulls are ignored. Skip a day with no readings. The payload limit is 1,024 bytes. Additional fields are discarded.

Submit daily totals, not increments. Send updates in order, one at a time. Each day holds one summary. A later or same-minute update replaces supplied fields and preserves omitted metrics. The time and source describe the most recent packet for that day. Repeating an unchanged packet is safe. An older time on the same date returns 409. Invalid summaries return 400, oversized requests 413 and unauthorized requests 401. A successful POST returns `{ok:true, entry}`.

Keep using the existing `/api/weight` route for weight in pounds and optional body fat percentage. Leave missing body fat null. Send verified Hevy training counts through the existing workout log on `/api/health` without a route parameter.

## Reading

GET returns `{entries, weighIns}`. Both arrays are sorted oldest first and independently cover today and the preceding 29 Boise calendar days. Missing days are omitted. Each weigh-in has day, time, source, weight_lb and nullable body_fat_pct. Private biometrics storage is trimmed on the next accepted write. Weight storage retains its existing 180-day policy.

The owner reads using the app's existing passkey session. The bot can read using its bearer credential. When an Authorization header is present it takes precedence over a cookie. The phone shortcut credential cannot read or write this route. Responses are private and uncached.

The owner view also reads the current Oura snapshot in the existing health feed. Its available scores and step counts take precedence for each date. The scale takes precedence over Oura weight. This display merge leaves the original feeds and bot response unchanged.
