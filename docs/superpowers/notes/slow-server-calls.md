# Slow server calls on the live site

Measured 28 December 2026, 23:34 to 00:30 UTC, with anonymous page requests to
the live site. Nothing was changed. The live site runs the app from before the
solo revamp.

## Result

The slow calls are **start-up after idle**. After 6 minutes without a visitor,
the first page that needs the server takes about 7 seconds. The next ones take
about 0.6 seconds.

| Request | Samples | Time to first byte |
|---|---|---|
| `/r/<random id>`, first one | 1 | 6.1 s |
| `/r/<random id>`, back to back | 9 | 0.43 to 0.78 s, median 0.64 s |
| `/r/<random id>`, after 6 idle minutes | 9 | 2.8 to 7.4 s, median 6.8 s |
| `/login`, prerendered | 19 | 0.12 to 0.98 s, median 0.22 s |

`/r/<id>` reads the database on every request. `/login` does not need a function.

## What the Netlify logs show

- Netlify's own durations match ours: 6.8 to 6.9 s for the slow requests, and
  0.4 to 0.7 s for the quick ones. So the time is spent on the server, not on
  the way to it.
- In 7 of the 8 requests of 6 seconds or more, the app logs that it loads
  `next.config` 2 to 3 seconds in, which only happens when it starts. The quick
  requests never log it.
- The logs do not say which part of start-up takes the time. Not found out.

## Explanations

| Explanation | Fits? |
|---|---|
| Start-up after idle | Yes, this is almost all of it |
| Distance to the database | A small, constant part. Functions run in us-east-2 (Ohio), the database in us-west-2 (Oregon), so every query crosses the country |
| A slow query | No, the same page takes 0.4 to 0.8 s when the app is awake |

## Options, all for Amir to decide

1. **Keep the app awake.** A scheduled job asks for a small page every few
   minutes. Smallest change. It uses function time on the Netlify plan, and does
   not help when a second copy of the app has to start. Whether 5 minutes is
   often enough needs a test: we only measured 6.
2. **Run the functions next to the database.** Shortens every call that reads
   the database, but not start-up. It is a hosting setting, and the Netlify plan
   has to allow it.
3. **Make start-up itself shorter.** Needs measuring first, on a preview deploy,
   to see what is slow to load.

The revamp already hides part of it: tabs show at once, and swipes are saved in
the background. The first page after idle stays slow until one of these is done.
