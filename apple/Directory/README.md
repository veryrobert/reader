# Source directory

`sources.json` is the hand-picked list of sources the native app shows during onboarding and in search: 1,042 writers and newsletters, sites, podcasts and YouTube channels, each with a name, feed address, kind, one to three of the 30 interests, and a one-line description. It's bundled in the app and later updated from CloudKit's public database.

`check` is `ok` when the feed was fetched and is RSS, Atom or JSON Feed, and `unchecked` when it couldn't be fetched. Re-check with:

```
NODE_USE_ENV_PROXY=1 node scripts/check-directory.mts          # report only
NODE_USE_ENV_PROXY=1 node scripts/check-directory.mts --write  # save, and drop feeds that are gone
```

A feed is dropped only when its server answers 404 or 410, or answers with something that isn't a feed. A refusal, a timeout or a blocked host leaves it in, marked `unchecked`.

On 28 December 2026 only 12 could be checked: the cloud session's network allowed few hosts. The rest, YouTube channel ids included, were written from memory and need a run from a Mac or any open network before the app ships.
