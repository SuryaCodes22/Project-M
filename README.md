# Project-M

Learn languages and technologies by rebuilding real projects.

Paste a public GitHub repository. Project-M checks whether it's a good project to learn from
(the **repo analyzer**), saves it to your machine, and the **curriculum builder** turns it
into a step-by-step course: run it, tour it, learn it, rebuild its parts and fix bugs
added on purpose, with an AI **guide** beside every step.

## Features

- **Repo analyzer:** rule checks plus one AI review give a clear verdict (accepted or rejected),
  a summary, the concepts the project teaches and honest warnings.
- **Project library:** saved projects are downloaded to `~/.project-m` so you can run them locally.
- **Curriculum builder:** reads every file, plans modules in order and writes seven kinds of steps:
  Setup, Tour, Lesson, Build, Break & fix, Review and Wrap-up. It runs in the background,
  shows its progress and resumes after AI rate limits.
- **Hands-on steps:** rewrite real functions in the built-in editor, fix bugs added on purpose,
  compare with the original and restore it at any time. Every change is backed up first.
- **Learning guide:** answers questions about the open step using your own code, without giving
  away answers.
- **Analytics:** skill radar against a target role, activity calendar, streaks and growth areas.
- **Accounts:** sign-up and password reset with email codes, JWT sessions, profile and settings.

## Tech stack

| Part      | Tools |
|-----------|-------|
| Frontend  | React (Vite), Tailwind CSS, Framer Motion, Monaco Editor |
| Backend   | Django, Django REST Framework, SimpleJWT |
| Database  | PostgreSQL |
| Jobs      | Celery + Redis (repo analysis, repo download, curriculum builds) |
| AI        | Analyzer: OpenRouter `gpt-oss-120b`. Builder: OpenRouter free models, then NVIDIA NIM. Guide: NVIDIA NIM |

## Getting started

You need Node 20+, Python 3.12+, PostgreSQL and Redis running locally.

**One click (Windows):** after the first-time setup below, double-click `start-projectm.bat`.
It checks PostgreSQL and Redis, runs migrations, starts Django, Celery and Vite in one
Windows Terminal window, and opens http://localhost:5173.

### 1. Backend

```bash
python -m venv projectmVenv
projectmVenv\Scripts\activate          # Windows  (macOS/Linux: source projectmVenv/bin/activate)
pip install -r backend/requirements.txt

cd backend/core
copy .env.example .env                  # then fill in the values (see below)
python manage.py migrate
python manage.py runserver              # http://localhost:8000
```

In a second terminal, start the worker (from `backend/core`, venv active):

```bash
celery -A core worker --pool=solo -l info    # --pool=solo is needed on Windows
```

### 2. Frontend

```bash
npm install
npm run dev                             # http://localhost:5173
```

### 3. Keys in `backend/core/.env`

| Setting | What it is for |
|---------|----------------|
| `DATABASE_URL` | PostgreSQL connection |
| `OPENROUTER_API_KEY` | Repo analyzer and curriculum builder ([openrouter.ai](https://openrouter.ai/keys)) |
| `NVIDIA_API_KEY` | Builder fallback and the guide ([build.nvidia.com](https://build.nvidia.com)) |
| `GITHUB_PAT` | Optional; raises the GitHub API rate limit |

`.env` is ignored by git. Never commit it. `.env.example` lists every setting with comments.

## Sign-up and password reset codes

Sign-up and "forgot password" send a 6-digit code by email. In development no real
email is sent: **the code is printed in the terminal running `manage.py runserver`**.
Look for a line like `Subject: Your Project-M code: 123456`.

To send real emails, set `EMAIL_BACKEND` and the `EMAIL_*` values in `.env`.

## Useful commands

| Command | What it does |
|---------|--------------|
| `python manage.py test apps` | Run all backend tests |
| `python manage.py analyzer_benchmark` | Run the analyzer on known repos and compare verdicts (uses GitHub + AI) |
| `python manage.py curriculum_report --latest` | Quality report for the newest built curriculum (no AI) |
| `npm run lint` | Lint the frontend |
| `npm run build` | Production build of the frontend |

## Project layout

```
src/
  components/
    screens/       One file per page (Dashboard, Projects, Analytics, Settings, ...)
    landing/       The landing page's sections and scroll effects
    curriculum/    The step page: blocks, code editor, the guide panel
    layout/        App shell, sidebar, curriculum map, page transitions
    analytics/     Analytics page parts (target role picker)
    ui/            Shared pieces: Button, ConfirmDialog, SearchInput, SlideAction, ...
  context/         Signed-in user (AuthContext)
  lib/             API client (axios.js), motion rules (motion.js), helpers
backend/core/
  core/            Django settings, URLs, Celery app
  apps/users/        Accounts, login, sign-up and reset codes, settings
  apps/projects/     Saved projects and the repo analyzer (analyzer/)
  apps/curriculums/  Curriculums, steps, journeys, the builder (builder/),
                     the guide (assistant.py), skills and target roles
  apps/*/tests/      Tests for each app
start-projectm.bat One-click launcher (Windows)
```

Files on your machine, outside the repo:

- `~/.project-m/repositories/`: your copy of each saved project
- `~/.project-m/backups/`: originals of files a Build or Break step changed, so they can be restored

## Security notes

- API keys live only in `backend/core/.env`; the browser never receives them.
- `DEBUG` is off unless `.env` sets `DEBUG=True`. With `DEBUG=False`, `SECRET_KEY` is required.
- Only the frontend origins in `CORS_ALLOWED_ORIGINS` can call the API from a browser.
- Login, sign-up and code endpoints are rate limited (`AUTH_THROTTLE_RATE`).
- Users can only see and change their own profile, projects, analyses and journeys.
  Curriculums and steps can only be created or edited by staff users.
