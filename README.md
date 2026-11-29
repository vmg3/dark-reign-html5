# dark-reign-html5

## About

The goal of this project is to recreate an old RTS game [Dark Reign: The Future of War](http://en.wikipedia.org/wiki/Dark_Reign:_The_Future_of_War) by using HTML5 technologies.

## How to run the game

1. Download files from GitHub
2. Download [media files](http://qmegas.info/dark-reign-html5/media.rar) and extract them in `src` folder.
3. Upload all files to your site or create virtual domain (it required due to CORS limitations)
4. Open `menu.html` in Chrome or Firefox browsers. IE9/10 still not supported.

OR [See it live](https://dark-reign.net/) 
OR [See original by @qmegas live](http://qmegas.info/dark-reign-html5/)

## Folders & files

  * src
	* js - game code files
	* css - game interface CSS files
	* images - game images
	* sounds - game sounds
	* music - music files. Should be downloaded separately. Not required if music disabled in config object.
	* video - Video files for game menu. Should be downloaded separately. Not all video files required if disabled in config object.
  * scripts - just some useful scripts that i use during development. Not required for game run.

## Help required

Need help to improve pathfinding algorithms. If you are good at this, then please contact me.

## License

MIT

Dark Reign is a registered trademark of Activision.
## Household notes (cookie-lab fork, 2026-11-29)

- Serve locally: `python3 scripts/dr-relay.py` (127.0.0.1:8423, stdlib only).
- CACHE-BUST LAW: every changed script gets its `?v=` bumped in game.html in
  the SAME commit, or Firefox replays stale code across F5 (dynamic loads
  via $.get+eval cache even harder than the page).
- Decisions log: DECISIONS.md (D-numbers referenced from changelog.txt).
- AI test harness: `node scripts/test-strategy.js` (decide() pure core).
- EXPLORE learner mode: open `game.html#<level>-x` (full reveal + half speed).
- The AI player (StrategyAI) computes its own availability/upgrade flags each
  tick — if you add a gate for the human, add it for red too.
