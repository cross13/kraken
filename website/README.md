# 0ct0 website

The public site for **0ct0** — a standalone Vite + React app, fully isolated from the
desktop app (its own `package.json`, `tsconfig`, Tailwind).

**Stack:** Vite · React 18 · React Router · **React Flow** (`@xyflow/react`) ·
Framer Motion · Tailwind · lucide-react.

**Aesthetic: Brasa** — the desktop app's default palette, mirrored from `src/styles.css`
(`:root[data-theme='brasa']`) into `tailwind.config.cjs` with the **same class names** the app
uses: ink to act (`accent` is ink, the one filled button), paper to work (`bg` sheets on the
`rail` frame), and **one orange accent** (`agent`) for what waits on you — never decoration.
Inter for text, JetBrains Mono for ids and code, small radii. The one charcoal surface is the
app's activity bar (`actbar*`), used here for the product diagrams (the task board, the CTA).
`ink-600` is decoration only on paper: never use it for text.

The mark is `src/components/Octo.tsx` — **Mochi**, the cyberpunk daifuku mirrored from
the app's `src/components/wide/OctoMascot.tsx` (a port of the sibling Cross app's
mascot), so the site and the app show the same creature. Its visor light on the site is
Brasa's signal orange (`agent-signal`, #FF5A1F). `detail="mark"` is the
14–26px form (body, antenna, visor, eyes); `detail="full"` is what you want from ~64px
up — halo, circuits, cheeks and mouth.

## Guides

`/guides` and `/es/guides` render the user guides from **`../guides/<lang>/*.md`** — the same
files the desktop app bundles (its `?` button, ⌘K and Quick Start), so they live at the repo root
and not in here. `src/lib/guides.ts` globs them; the format is `../guides/guides.ts`, and
`npm run guides -- --check` **at the repo root** keeps EN and ES in step. Two consequences:
`vite.config.ts` allows `..` in the dev server, and **the Docker build context is the repo root**
(see Deploy). `base` is `/`, not `./` — a relative base breaks deep-link reloads two levels down
(`/es/guides/<id>`).

## Develop

```bash
cd website
npm install
npm run dev        # http://localhost:5990
npm run build      # tsc --noEmit + vite build → dist/
```

## Deploy

The public site is this `website/` directory only — the Electron renderer in the
repo's `src/` is desktop-only (it depends on the `window.octo` IPC bridge) and is
**not** web-hostable.

We ship a **Docker + nginx** image and a **DigitalOcean App Platform** spec:

| File | What |
| --- | --- |
| `website/Dockerfile` | Multi-stage build from the **repo-root** context: `node:22-alpine` copies `website/` + `guides/`, runs `npm ci && npm run build`, then `nginx:alpine` serves `dist/`. |
| `website/nginx.conf` | Listens on **80**, SPA fallback (`try_files ... /index.html`) for `BrowserRouter` deep links, gzip, immutable cache for hashed `/assets/`. |
| `.dockerignore` (repo root) | Allowlist: excludes everything but `website/` and `guides/` (and their build output). |
| `.do/app.yaml` (repo root) | App Platform spec — `source_dir: /` (build context = repo root, for `guides/`), `dockerfile_path: website/Dockerfile` (repo-root relative), `http_port: 80`, deploy-on-push from `main`. |

```bash
# Build + run the production image locally (parity with DigitalOcean):
cd website
npm run docker:build
npm run docker:run        # -> http://localhost:80  (may need sudo to bind :80)

# Or via DigitalOcean (from repo root, with doctl authenticated):
doctl apps create --spec .do/app.yaml
```

Sanity check after deploy: reload directly on `/docs` — it must render, not 404 (proves the
SPA fallback). The Docker build sets `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` so the `playwright`
devDependency doesn't pull browsers into the image.

## Pages

| Route | What |
| --- | --- |
| `/` | Hero + a diagram of the IDE shell, Home's four jobs (interactive), the five-step loop, Clarify, the Build board (a live scheduling simulation), Ship's stepper, six differentiators, the two backends, CTA |
| `/features` | Every capability, grouped: the shell · the loop · trust · your setup · the engine · at scale |
| `/workflow` | The methodology, the interactive React Flow diagram, what ends each of the five steps, the off-the-happy-path controls, Zen and traceability |
| `/guides`, `/es/guides` | The shared user guides (see above) |
| `/docs` | An index of the repo's `docs/*` and the commands |
| `/download` | Requirements and the four install steps, ending in Quick Start |

The product diagrams live in `src/components/product/` (`AppShell`, `JobLauncher`,
`TaskBoard`, `SpecSteps` → `StepRow` + `ShipStepper`). They are drawn from the app's tokens and
copy, not screenshots: **when the app's UX changes, update them with the matching page copy**.
React Flow lives in `src/components/flow/` (`SddFlow` linear loop on Home,
`WorkflowFlow` interactive diagram on Workflow, shared themed `nodes`).

## Product imagery

There are **no product screenshots on the site right now, on purpose.** The ones
that used to live in `public/screens/` were captured in June 2026, before the
rename and before the four-surface shell landed — they showed an app that no
longer exists, which is worse than showing none. They were deleted rather than
shipped stale.

`scripts/shoot-app.mjs` still exists and still seeds `demo/workspace/` (a sample
feature + bugfix spec), points the app's stored `lastWorkspace` at it, then drives
the renderer and captures each view:

```bash
# from repo root: build the app first
npm run build
# then, from website/:
node scripts/shoot-app.mjs    # → public/screens/*.png
node scripts/shoot-site.mjs   # screenshots the website pages → preview/ (needs `npm run dev` running)
```

> **Before trusting it:** its view selectors were written against the pre-redesign
> UI and have not been re-verified against the current IDE shell. Expect
> to fix the selectors. Once the captures are real again, wire them back into the
> pages — until then the site uses honest diagrams built from the same tokens as
> the app, never mock screenshots dressed up as real ones.

> The site renders scroll-reveals statically when the URL carries `?shot` (see
> `STILL` in `src/components/site.ts`), so full-page screenshots capture every section.
