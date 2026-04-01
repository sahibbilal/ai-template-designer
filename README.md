# AI Designer

Standalone desktop app: capture a screen region (Figma, image, or any UI) → Ollama vision analyzes the design → generates minimal HTML/CSS → live preview in the browser.

## Prerequisites

- **Node.js** 18+
- **Ollama** running locally with a vision model (e.g. `llava:7b`, `llama3.2-vision:11b`)

```bash
ollama pull llava:7b
```

## Install and run

```bash
npm install
npm start
```

## Usage

1. **Capture** — Click "Select screen region". Choose the screen/window to capture, then drag a rectangle and click "Capture region".
2. **Analyze** — Click "Analyze design". The image is sent to Ollama; you get a structured description (sections, layout, colors, typography).
3. **Generate** — Click "Generate HTML/CSS". Ollama produces a single HTML file with embedded CSS, saved to the output folder.
4. **Preview** — Click "Open in browser". A local server serves the output folder with live reload when files change.

## Settings

- **Ollama URL** — Default `http://localhost:11434`
- **Model (fast)** — e.g. `llava:7b` for quick analysis
- **Model (best)** — e.g. `llama3.2-vision:11b` for higher quality
- **Output folder** — Where generated `index.html` is written (default: app user data)
- **Use best model for generation only** — Use the fast model for analysis and the best model only for HTML/CSS generation

## Dev

```bash
npm run build        # Build main (TypeScript) + copy capture.html + build renderer (Vite)
npm run dev:main     # Watch main process
npm run dev:renderer # Watch renderer
# In another terminal: electron .
```

## Project structure

- `main/` — Electron main process (capture window, Ollama client, preview server, config)
- `renderer/` — Main window UI (HTML/CSS/JS)
- `dist-main/` — Compiled main + preload scripts + capture.html (after build)
- `dist-renderer/` — Built renderer (after build)
- Output folder — Generated `index.html` (path in Settings)
