"""
Curriculum builder: turns a saved repository into a step-by-step curriculum.

Layers (see ProjectPlan/curriculum_plan.md):
  1. repo_reader  - read every file without AI (symbols with exact lines, imports, run facts)
  2. notes        - the AI reads every source file and writes structured notes (cached by content)
  3. planner      - the AI plans ordered modules that point at real code
  4. writer       - the AI writes each step as typed content blocks; everything is validated
  5. assemble     - save Curriculum + nodes + the learner's journey
"""

BUILDER_VERSION = "1.0"
