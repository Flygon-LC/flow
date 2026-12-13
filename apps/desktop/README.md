# Flow for the desktop

Flow in its own window, plus glasses-free 3D for the 3D office on Leia SR displays such as the Samsung Odyssey 3D (G90XF).

- It opens your Flow server (https://flow.flygonlc.com by default) and keeps you signed in like the browser does.
- It always runs on the fast GPU of a laptop with two.
- On Windows with a Leia SR display, the 3D office's glasses button goes full screen on that monitor. The office is drawn once for each eye, from where the monitor's camera sees your eyes, and the two views are interleaved for its lens. The 3D button only appears here, never on the web.

## 3D requirements

- Windows, with the LeiaSR runtime. The Samsung Odyssey 3D Hub installs it; the services "Simulated Reality Service" and "Simulated Reality Eye Tracker" must be running.
- The monitor's USB upstream cable connected (it carries the eye-tracking camera and identifies the panel for its factory lens calibration).
- In the Odyssey 3D Hub, turn off **Convert to 3D in full screen**. Otherwise the Hub draws over Flow. The office warns you when it does.

Leave 3D with Esc, or by switching to another window. The lens goes back to 2D within 3.5 seconds even if Flow stops answering.

## Run and build

```sh
cd apps/desktop
npm install
npm start                                     # Flow at flow.flygonlc.com
npm start -- --url=http://localhost:4417      # another Flow server (remembered)
npm run dist                                  # Windows installer in dist/ (run it on Windows)
```

## How it works

| File | What it does |
| --- | --- |
| `main.cjs` | The window, the fast GPU, links, and the 3D session: full screen on the 3D monitor, lens on while Flow is in front |
| `preload.cjs` | `window.flowDesktop` for Flow's own pages only |
| `sr-host.cjs` | Runs the bridge in its own process and streams the head state 120 times a second |
| `sr-bridge.cjs` | The LeiaSR runtime through its own signed DLLs (koffi): eyes, panel geometry, lens optics, per-corner weave values, factory calibration, the lens switch |
| `sr-filters.cjs` | Head prediction (50 ms ahead) and jitter filters |

The weave itself runs in the page: `public/office-display3d.js` and `public/office-display3d-core.js`.

The bridge, filters, off-axis cameras and weave shader are ported from [odyssey3d-starter](https://github.com/mazeasdamien/odyssey3d-starter), MIT licence (see `THIRD-PARTY-odyssey3d-starter.txt`). Neither project is affiliated with Samsung or Leia.
