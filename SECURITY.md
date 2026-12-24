# Security

## Reporting a problem

Please don't open a public issue for a security problem. Report it privately instead:

- on GitHub, with [**Report a vulnerability**](https://github.com/Arkan204/quran-studio/security/advisories/new), or
- by email to arkan.xalid2004@gmail.com.

Say what you found, how to repeat it, and which version or commit you used. You should get an answer within a week.
When the problem is repaired, we name you as the person who found it, unless you don't want that.

## What counts

The studio has no server of its own and no accounts. Everything happens in the browser of the person who uses it; only the
recitations are loaded from MP3Quran.net. So the things worth protecting are:

- **the Quran text**: anything that makes the app show a text other than the checked one without noticing it;
- **what people open and make**: a sound, a picture, a video or a saved project that leaves the device;
- **the page itself**: a file that somebody opens in the studio and that runs code in it, or a way around its content
  security policy.

A damaged file that only gives an error message, or makes the tab run out of memory, is a normal bug.

## Which versions are looked after

The newest release and the `main` branch.
