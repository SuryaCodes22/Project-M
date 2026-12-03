# Project-M

Learn languages and technologies by rebuilding real projects.

Paste a GitHub repository. Project-M checks whether it's a good project to learn from
(the **repo analyzer**), saves it to your machine, and turns it into a step-by-step
learning journey.

## Tech stack

| Part      | Tools |
|-----------|-------|
| Frontend  | React (Vite), Tailwind CSS, Framer Motion |
| Backend   | Django, Django REST Framework, SimpleJWT |
| Database  | PostgreSQL |
| Jobs      | Celery + Redis (repo analysis, repo download) |
| AI        | OpenRouter (one review call per analysis) |

## Getting started

You need Node 20+, Python 3.12+, PostgreSQL and Redis running locally.

### 1. Backend

```bash
python -m venv projectmVenv
projectmVenv\Scripts\activate          # Windows  (macOS/Linux: source projectmVenv/bin/activate)
pip install -r backend/requirements.txt

cd backend/core
copy .env.example .env                  # then fill in DATABASE_URL, OPENROUTER_API_KEY, ...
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
| `python manage.py seed_db` | Add sample curriculums |
| `npm run lint` | Lint the frontend |
| `npm run build` | Production build of the frontend |

## Project layout

```
src/                       React app (screens in src/components/screens)
src/lib/axios.js           API client (adds the token, renews it when it expires)
backend/core/core/         Django settings and URLs
backend/core/apps/users/         Accounts, login, sign-up and reset codes
backend/core/apps/projects/      Saved projects, repo analyzer, Celery tasks
backend/core/apps/curriculums/   Curriculums, steps and user journeys
specs/                     Database and API contracts
ProjectPlan/               Plans and requirement docs
```

Downloaded repositories are stored in `~/.project-m/repositories/`.

## Security notes

- `DEBUG` is off unless `.env` sets `DEBUG=True`. With `DEBUG=False`, `SECRET_KEY` is required.
- Only the frontend origins in `CORS_ALLOWED_ORIGINS` can call the API from a browser.
- Login, sign-up and code endpoints are rate limited (`AUTH_THROTTLE_RATE`).
- Users can only see and change their own profile, projects, analyses and journeys.
  Curriculums and steps can only be created or edited by staff users.
