"""Turn a model's text answer into JSON, repairing small mistakes (missing commas, stray quotes)."""

import json

import json_repair


class JSONParseError(ValueError):
    pass


def parse_json(text: str):
    """
    Parse JSON from a model answer.

    - Only an OUTER ``` fence is removed: lesson markdown inside the JSON often contains
      its own ``` code fences, which must not be mistaken for the wrapper.
    - Strict parsing first; if that fails, json_repair fixes typical model typos.
    """
    t = (text or "").strip()
    if t.startswith("```"):
        first_newline = t.find("\n")
        t = t[first_newline + 1:] if first_newline != -1 else ""
        if t.rstrip().endswith("```"):
            t = t.rstrip()[:-3]
    starts = [i for i in (t.find("{"), t.find("[")) if i >= 0]
    if not starts:
        raise JSONParseError("No JSON object in the answer")
    t = t[min(starts):]
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        pass
    repaired = json_repair.loads(t)
    if not isinstance(repaired, (dict, list)) or repaired in ({}, []):
        raise JSONParseError("Answer could not be repaired into JSON")
    return repaired
