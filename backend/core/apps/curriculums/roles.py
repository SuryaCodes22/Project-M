"""
Target roles for the Analytics radar: a fixed, reviewed catalog. Learners pick one; they can't
invent their own. Each score (0-100) is how strong that role needs each skill to be.

Skill order in every row: backend, data, security, frontend, testing, debugging, architecture, devops.
To add a role, add a row here (and keep the scores in step with the others in its group).
"""

from __future__ import annotations

SKILL_ORDER = ("backend", "data", "security", "frontend", "testing", "debugging", "architecture", "devops")

DEFAULT_ROLE = "Full Stack Developer"

_ROWS = {
    "Web & software": [
        ("Junior Web Developer", "First job building websites and simple web apps", (40, 35, 30, 50, 35, 45, 25, 25)),
        ("Frontend Developer", "Builds the interface people use in the browser", (30, 25, 35, 85, 60, 60, 45, 30)),
        ("Senior Frontend Engineer", "Owns large interfaces, their speed and their structure", (40, 30, 45, 95, 75, 75, 70, 40)),
        ("Backend Developer", "Builds the server side: APIs, data and business rules", (80, 70, 55, 20, 60, 65, 55, 45)),
        ("Senior Backend Engineer", "Designs services that stay fast and correct under load", (95, 85, 75, 25, 75, 80, 85, 60)),
        ("Full Stack Developer", "Works across the interface, the server and the database", (70, 60, 50, 70, 55, 60, 55, 45)),
        ("Senior Full Stack Engineer", "Leads features end to end, from database to screen", (85, 75, 65, 85, 70, 75, 75, 55)),
        ("API Engineer", "Designs and runs APIs other teams and apps depend on", (90, 65, 70, 15, 70, 65, 75, 45)),
        ("Software Engineer", "A generalist who can work on most parts of a product", (65, 55, 45, 55, 60, 65, 55, 40)),
        ("E-commerce Developer", "Builds online stores: catalogues, carts, payments", (60, 60, 60, 70, 50, 55, 50, 40)),
    ],
    "Architecture & leadership": [
        ("Technical Lead", "Guides a team's technical choices and reviews its code", (75, 65, 65, 65, 75, 75, 85, 60)),
        ("Staff Engineer", "Solves the hardest problems across several teams", (85, 75, 75, 60, 80, 85, 95, 70)),
        ("Software Architect", "Shapes how large systems are split and fit together", (75, 75, 75, 50, 60, 65, 95, 70)),
        ("Engineering Manager", "Leads people and delivery; stays close to the technology", (60, 55, 55, 50, 60, 60, 80, 55)),
    ],
    "Mobile": [
        ("Mobile Developer", "Builds cross-platform apps (React Native, Flutter)", (40, 40, 40, 85, 60, 65, 50, 35)),
        ("iOS Developer", "Builds native apps for iPhone and iPad", (35, 40, 45, 85, 60, 65, 55, 35)),
        ("Android Developer", "Builds native apps for Android phones", (35, 40, 45, 85, 60, 65, 55, 35)),
    ],
    "Data & AI": [
        ("Data Analyst", "Turns data into answers with SQL and reports", (25, 85, 25, 30, 30, 40, 25, 15)),
        ("Data Engineer", "Builds the pipelines that move and clean data", (65, 95, 55, 10, 55, 60, 70, 60)),
        ("Database Administrator", "Keeps databases fast, safe and backed up", (40, 95, 70, 5, 40, 65, 55, 55)),
        ("Machine Learning Engineer", "Trains models and puts them into production", (70, 90, 45, 15, 60, 65, 70, 65)),
        ("AI Application Engineer", "Builds products on top of language models", (75, 70, 55, 45, 55, 65, 65, 50)),
    ],
    "Infrastructure & cloud": [
        ("DevOps Engineer", "Automates building, shipping and running software", (50, 45, 65, 15, 55, 70, 65, 95)),
        ("Site Reliability Engineer", "Keeps production up, fast and observable", (60, 55, 65, 10, 60, 90, 75, 90)),
        ("Cloud Engineer", "Designs and runs systems on AWS, GCP or Azure", (50, 50, 70, 10, 45, 60, 75, 90)),
        ("Platform Engineer", "Builds the internal tools other developers ship with", (60, 50, 65, 15, 60, 70, 85, 90)),
        ("Build & Release Engineer", "Owns CI pipelines, builds and releases", (40, 25, 45, 20, 70, 60, 45, 85)),
    ],
    "Security": [
        ("Application Security Engineer", "Finds and fixes security holes in code", (70, 55, 95, 45, 65, 75, 65, 50)),
        ("Infrastructure Security Engineer", "Hardens servers, networks and cloud accounts", (45, 45, 95, 10, 45, 70, 65, 80)),
        ("Penetration Tester", "Breaks into systems, with permission, to show the risks", (55, 45, 95, 45, 50, 80, 45, 40)),
    ],
    "Quality": [
        ("QA Engineer", "Plans and runs tests so bugs don't reach users", (40, 40, 35, 45, 90, 75, 35, 40)),
        ("Test Automation Engineer", "Writes the code that tests the code (SDET)", (55, 45, 40, 50, 95, 75, 45, 60)),
    ],
    "Specialised": [
        ("Game Developer", "Builds game logic, tools and engines", (45, 35, 25, 70, 50, 80, 60, 30)),
        ("Embedded Systems Engineer", "Writes software for devices and hardware", (50, 30, 45, 5, 60, 90, 60, 40)),
        ("Blockchain Developer", "Builds smart contracts and the apps around them", (70, 60, 85, 45, 70, 70, 65, 45)),
        ("Developer Advocate", "Teaches developers through docs, talks and demos", (60, 45, 35, 60, 45, 50, 50, 45)),
        ("Solutions Engineer", "Helps customers fit a product into their systems", (55, 50, 45, 50, 35, 45, 60, 45)),
        ("Open Source Maintainer", "Runs a public project: code, reviews and releases", (60, 45, 40, 55, 70, 75, 55, 55)),
    ],
}

ROLES: list[dict] = [
    {"name": name, "group": group, "summary": summary, "scores": dict(zip(SKILL_ORDER, scores))}
    for group, rows in _ROWS.items()
    for name, summary, scores in rows
]
ROLE_NAMES = frozenset(r["name"] for r in ROLES)
assert DEFAULT_ROLE in ROLE_NAMES and len(ROLE_NAMES) == len(ROLES)
