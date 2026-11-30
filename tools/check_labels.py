#!/usr/bin/env python3
"""Monthly drug-label check for Termwise's drug cards.

For every drug in index.html's DRUGS_RAW block, look up the current FDA label in openFDA
(https://open.fda.gov/apis/drug/label/) and compare it with the snapshot saved last time:
  - boxed warning added, removed or reworded  -> needs review (the card may be wrong)
  - label revised (newer effective date)     -> listed for information
Writes a Markdown report and an updated snapshot. Uses only the standard library.

Usage: check_labels.py index.html tools/label_snapshot.json report.md
Exit code 0 always; the workflow decides what to do with the report.
"""
import hashlib, json, re, sys, time, urllib.parse, urllib.request

API = "https://api.fda.gov/drug/label.json"

def drugs(html):
    m = re.search(r"const DRUGS_RAW=`(.*?)`;", html, re.S)
    out = []
    for line in (m.group(1).strip().split("\n") if m and m.group(1).strip() else []):
        f = line.split("|")
        if len(f) >= 10:
            out.append((f[0], f[1], f[2]))
    return out

def search_terms(generic):
    g = generic.lower().replace(" with ", " and ")
    g = re.sub(r"\(.*?\)", "", g).strip()
    names = [g]
    if "-" in g or " and " in g:
        names.append(g.replace("-", " and "))
    return names

def fetch(name, opener=None):
    q = 'openfda.generic_name:"%s"' % name
    url = API + "?" + urllib.parse.urlencode({"search": q, "limit": 1})
    req = urllib.request.Request(url, headers={"User-Agent": "termwise-label-check"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=30) as r:
            data = json.loads(r.read().decode("utf-8"))
    except Exception as e:  # 404 = not found
        return None if "404" in str(e) else {"error": str(e)}
    res = (data.get("results") or [None])[0]
    if not res:
        return None
    boxed = " ".join(res.get("boxed_warning") or []).strip()
    return {"set_id": res.get("set_id", ""), "effective_time": res.get("effective_time", ""),
            "boxed": bool(boxed), "boxed_hash": hashlib.sha256(re.sub(r"\s+", " ", boxed).encode()).hexdigest()[:16] if boxed else ""}

def check(html, snapshot, opener=None, pause=0.3):
    review, revised, missing, errors, new = [], [], [], [], {}
    for key, generic, brand in drugs(html):
        cur = None
        for n in search_terms(generic):
            cur = fetch(n, opener)
            if cur:
                break
            time.sleep(pause)
        time.sleep(pause)
        if cur is None:
            missing.append(generic); continue
        if "error" in cur:
            errors.append("%s: %s" % (generic, cur["error"]))
            if key in snapshot: new[key] = snapshot[key]
            continue
        new[key] = cur
        old = snapshot.get(key)
        if not old:
            continue
        if old.get("boxed") != cur["boxed"]:
            review.append("**%s**: boxed warning %s" % (generic, "added" if cur["boxed"] else "removed"))
        elif cur["boxed"] and old.get("boxed_hash") != cur["boxed_hash"]:
            review.append("**%s**: boxed warning reworded" % generic)
        if old.get("effective_time") and cur["effective_time"] > old["effective_time"]:
            revised.append("%s (label dated %s)" % (generic, cur["effective_time"]))
    return review, revised, missing, errors, new

def report(review, revised, missing, errors, first_run):
    lines = ["# Termwise drug-label check", ""]
    if first_run:
        lines += ["First run: saved a snapshot of %s labels. Future runs compare against it." % "the current", ""]
    lines += ["## Needs review (%d)" % len(review)] + (["- " + x for x in review] or ["None."])
    lines += ["", "Check each card above against the current label on DailyMed and update the card's boxed warning and watch-for text.",
              "", "## Labels revised since last check (%d)" % len(revised)] + (["- " + x for x in revised] or ["None."])
    if missing: lines += ["", "## Not found in openFDA (%d)" % len(missing), ", ".join(missing)]
    if errors: lines += ["", "## Lookup errors (%d)" % len(errors)] + ["- " + e for e in errors]
    return "\n".join(lines) + "\n"

def main():
    html_path, snap_path, out_path = sys.argv[1:4]
    html = open(html_path, encoding="utf-8").read()
    try:
        snapshot = json.load(open(snap_path))
    except Exception:
        snapshot = {}
    review, revised, missing, errors, new = check(html, snapshot)
    open(snap_path, "w").write(json.dumps(new, indent=1, sort_keys=True) + "\n")
    open(out_path, "w").write(report(review, revised, missing, errors, not snapshot))
    print("review=%d revised=%d missing=%d errors=%d" % (len(review), len(revised), len(missing), len(errors)))
    with open(out_path + ".flag", "w") as f:
        f.write("review" if review else "ok")

if __name__ == "__main__":
    main()
