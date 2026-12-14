# Tony poster prototype

Local, dependency-free web prototype explaining the three Sense HAT views.

```sh
node poster/server.mjs
```

Open http://127.0.0.1:4173. Changes in `poster/dist/` automatically reload the page.
Use `PORT=4174 node poster/server.mjs` to select another port.

The three sections are Sun clock, Moon phase, and Advent candles. Each has an
adjustable illustrative display. They do not fetch live sky data or control
hardware. The diagrams follow the source pixel maps: Sun includes its 180°
layout reversal; Moon uses the same sphere-lighting formula; Advent uses the
same 2026 Sunday schedule and 28-day candle lifespan. Device-wide automatic
rotation is not simulated. Browser colors emphasize legibility rather than
reproducing the hardware's gamma curve.

The print button uses a single-page A3 portrait stylesheet. The exported
poster is saved at `poster/output/pdf/tony-field-guide-a3.pdf`.

To regenerate it while the preview server is running:

```sh
node poster/export-pdf.mjs
```

The exporter uses the installed Google Chrome in a temporary headless
rendering profile. Set `CHROME_BIN` for another Chrome/Chromium executable,
or `POSTER_URL` to print from a different preview address. The `?print=1`
URL disables the preview's live-reload stream during document conversion.
It preserves backgrounds, hides interactive controls, and omits browser
headers and footers. Default example values are used in the exported PDF.

This remains a local prototype; it is not published as a Site.
