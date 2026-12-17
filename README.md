# Boundary Rush

A 3D night-cricket batting game for phones and desktop, built with three.js in a single HTML page.

Play a league as a franchise owner, single matches against any opponent, quick chases, defend-a-total bowling, daily challenges, last-over scenarios and endless nets. Bat with slingshot or swipe controls, read the bowler's variations, and play through changing pitches and conditions, with super overs for ties. When you bat, the other captain scouts where each batter scores and moves fielders to plug your favourite areas, so mixing your shots pays.

## Run it locally

The whole game is `index.html`. Either:

- Open `index.html` in a browser, or
- Serve the folder with any static server, for example:

  ```
  python3 -m http.server 8000
  ```

  then go to http://localhost:8000.

It needs an internet connection the first time, because three.js (r128) loads from cdnjs and the fonts from Google Fonts. Progress, trophies and settings are saved in the browser's localStorage.

## Controls

- **Slingshot (default):** drag away from where you want to hit, release as the ball reaches the dashed circle. Pull further for power; past the gold mark the shot is lofted.
- **Swipe:** swipe in the direction you want to hit as the ball arrives; a long swipe lofts it.
- Tap to defend. The slider moves you across the crease and Charge sends you down the pitch.
- **Keys:** arrows or W A S D hit, Space defends, Z X C V move, R runs, P pauses.
