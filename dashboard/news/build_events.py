"""Builds events.json from the saved pages in raw/. No network access.

Run from anywhere:  python -I build_events.py
Times are New York local time. Files in raw/ are only parsed, never run.
"""
import glob
import html
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from datetime import date, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
START, END = "2010-06-01", "2026-12-31"
KINDS = ["fomc", "presser", "minutes", "jobs", "cpi", "ppi", "gdp", "pce",
         "retail", "ism_mfg", "ism_serv", "jolts", "confidence"]
events = set()


def read(name):
    with open(os.path.join(RAW, name), encoding="utf-8", errors="replace") as f:
        return f.read()


def files(pattern):
    return sorted(glob.glob(os.path.join(glob.escape(RAW), pattern)))


def text(fragment):
    fragment = re.sub(r"(?s)<(script|style).*?</\1>", " ", fragment)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).replace("\xa0", " ").split())


def day(s, *fmts):
    for fmt in fmts or ("%B %d, %Y", "%b %d, %Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    raise ValueError(f"unreadable date: {s!r}")


def add(d, t, kind):
    if START <= d <= END:
        events.add((d, t, kind))


# ---------------------------------------------------------------- FOMC
def statement_time(ymd, has_presser):
    for name in files(os.path.join("stmt", f"monetary{ymd}a.htm")):
        m = re.search(r"For release at (\d{1,2}):(\d\d) ([ap])\.m\.", text(read(name)))
        if m:
            h = int(m[1]) % 12 + (12 if m[3] == "p" else 0)
            return f"{h:02}:{m[2]}"
    # Older statements say only "For immediate release". The times below follow the
    # Fed's announcements of 24 March 2011 and 13 March 2013 (saved in raw/).
    if "20110101" <= ymd <= "20121231" and has_presser:
        return "12:30"
    if ymd < "20130301":
        return "14:15"
    return "14:00"


def meeting(block):
    block = block.replace('href="https://www.federalreserve.gov/', 'href="/')
    link = re.search(r'href="/newsevents/press(?:releases/monetary|/monetary/)(\d{8})a\.htm"', block)
    presser = re.search(r'href="/monetarypolicy/fomcpress?conf(\d{8})\.htm"', block)
    if link:
        ymd = link[1]
        d = day(ymd, "%Y%m%d")
        add(d, statement_time(ymd, bool(presser)), "fomc")
        if presser:
            if d == "2020-03-03":
                t = "11:00"          # Chair's calendar, March 2020 (saved in raw/)
            elif d == "2020-03-15":
                t = "18:30"          # same source
            else:
                t = "14:15" if d < "2013-01-01" else "14:30"
            add(d, t, "presser")
    for released in re.findall(r"\(Released ([A-Z][a-z]+ \d{1,2}, \d{4})\)", text(block.split("Minutes", 1)[-1] if "Minutes" in block else "")):
        add(day(released), "14:00", "minutes")


for name in files("fomchistorical*.htm"):
    for block in re.split(r"(?=<h5)", read(name)):
        head = re.match(r"(?s)<h5[^>]*>(.*?)</h5>", block)
        if head and "Meeting" in head[1] and "cancelled" not in head[1]:
            meeting(block)
for block in re.split(r'(?=<div class="[^"]*row fomc-meeting")', read("fomccalendars.htm"))[1:]:
    if "notation vote" not in block:
        # The calendar page lists the statement as PDF then HTML; meeting() reads the HTML link.
        meeting(block)
# Minutes of 8-9 December 2026: scheduled on the Fed's monthly calendar, not yet out when built.
dec = text(read("fed_2026dec.htm"))
if re.search(r"2:00 p\.m\. FOMC Minutes Meeting of December 8-9 30", dec):
    add("2026-12-30", "14:00", "minutes")

# ---------------------------------------------------------------- BLS actual release dates
for kind, slug, t in [("jobs", "empsit", "08:30"), ("cpi", "cpi", "08:30"),
                      ("ppi", "ppi", "08:30"), ("jolts", "jolts", "10:00")]:
    for stamp in re.findall(rf"archives/{slug}_(\d{{8}})\.htm", read(f"bls_arch_{slug}.htm")):
        add(day(stamp, "%m%d%Y"), t, kind)


# The BLS list page saved did not yet link the newest CPI release; its own page is saved.
if "Thursday, December 10, 2026" in read("bls_cpi_12102026.htm"):
    add("2026-12-10", "08:30", "cpi")


# ---------------------------------------------------------------- BEA
def bea_listing():
    out = {}
    for name in files("bea_gdp*.htm") + files("bea_pio_*.htm"):
        for row in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", read(name)):
            a = re.search(r'(?s)<a href="([^"]+)"[^>]*>(.*?)</a>', row)
            d = a and re.search(r"([A-Z][a-z]+ \d{1,2}, \d{4})", text(row.split("</a>")[-1]))
            if d:
                out[a[1]] = (day(d[1]), text(a[2]))
    # Newest release, not yet in the archive list when the pages were saved.
    out["/news/2026/personal-income-and-outlays-november-2026"] = ("2026-12-23", "Personal Income and Outlays, November 2026")
    return out


def bea_header(url, listed_date):
    """Date and time from the release's own embargo line, else the archive list and 08:30."""
    name = os.path.join(RAW, "bea_rel", url[6:].replace("/", "_")[:120] + ".htm")
    if not os.path.exists(name):
        return listed_date, "08:30"
    with open(name, encoding="utf-8", errors="replace") as f:
        t = text(f.read())
    m = re.search(r"(?:UNTIL RELEASE AT|FOR RELEASE:|WIRE TRANSMISSION:)\s*(\d{1,2}):(\d\d)\s*A\.?M\.?"
                  r"(?:[^A-Za-z]*[A-Z]{3})?[,.]?\s*(?:[A-Za-z]+,?\s+)?([A-Z]+ \d{1,2}, \d{4})?", t, re.I)
    if not m:
        return listed_date, "08:30"
    d = listed_date
    if m[3]:
        try:
            d = day(m[3].title())
        except ValueError:
            pass
    return d, f"{int(m[1]):02}:{m[2]}"


for url, (listed, title) in bea_listing().items():
    if re.search(r"^Personal Income and Outlays", title, re.I) and "Data Update" not in title:
        add(*bea_header(url, listed), "pce")
    elif re.search(r"^(Gross Domestic Product|GDP)\b.*\b(Advance|Initial) Estimate", title, re.I) \
            and not re.search(r"by (State|County|Metropolitan|Industry, )", title):
        add(*bea_header(url, listed), "gdp")


# ---------------------------------------------------------------- Census advance retail sales
def retail():
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(os.path.join(RAW, "census_MARTSreleasedates.xlsx")) as z:
        shared = ["".join(t.text or "" for t in si.iter(ns + "t"))
                  for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    for row in sheet.iter(ns + "row"):
        cells = {}
        for c in row:
            v = c.find(ns + "v")
            if v is not None:
                cells[re.sub(r"\d", "", c.get("r"))] = shared[int(v.text)] if c.get("t") == "s" else v.text
        year = cells.get("A", "")
        if not re.fullmatch(r"20\d\d", year):
            continue
        for month, col in enumerate("BCDEFGHIJKLM", 1):
            for dom in re.findall(r"\d+", cells.get(col, "")):
                add(date(int(year), month, int(dom)).isoformat(), "08:30", "retail")


retail()


# ---------------------------------------------------------------- PR Newswire listings
def newswire(pattern):
    for name in files(pattern):
        t = re.sub(r"(?s)<(script|style).*?</\1>", "", read(name))
        t = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<(h3|p|div|li|br)[^>]*>", "\n", t)))
        lines = [x.strip() for x in t.split("\n") if x.strip()]
        for i, line in enumerate(lines):
            m = re.match(r"^([A-Z][a-z]{2} \d\d, \d{4}), (\d\d:\d\d) ET(.*)$", line)
            if m:
                yield day(m[1], "%b %d, %Y"), m[2], m[3].strip() or lines[i + 1]


# ISM from November 2012: the issuer's own releases.
for d, _, title in newswire("prn_ism_*.htm"):
    if not re.search(r"Report On Business|PMI[^ ]* Report", title) or \
            re.search(r"Semiannual|Forecast|Hospital|Economic Improvement|Economic Growth|Department of Commerce|Seasonal", title, re.I):
        continue
    if re.search(r"Non-?Manufacturing|Services", title):
        add(d, "10:00", "ism_serv")
    elif re.search(r"Manufacturing", title):
        add(d, "10:00", "ism_mfg")

# Months the issuer listing does not reach (all of June 2010 to October 2012, and a
# few later gaps): the first Calculated Risk post of the month about that report.
posts = []
for name in files("cr_ism_*.json"):
    for e in json.loads(read(os.path.basename(name)))["feed"].get("entry", []):
        posts.append((e["published"]["$t"], e["title"]["$t"]))
first = {}
for stamp, title in sorted(set(posts)):
    d = stamp[:10]
    if not re.search(r"\bISM\b", title) or \
            re.match(r"(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|Look Ahead|Preliminary|Fed |ISM Seasonality|ISM Indexes", title):
        continue
    if int(d[8:]) > 10:      # a later comment, not the release
        continue
    kind = "ism_serv" if re.search(r"non-?manufacturing|services", title, re.I) else "ism_mfg"
    first.setdefault((d[:7], kind), d)
have = {(d[:7], k) for d, _, k in events}
for key, d in first.items():
    if key not in have:
        add(d, "10:00", key[1])

# Conference Board consumer confidence: the issuer's releases (always 10:00; the
# listing occasionally shows a re-post time, so only the date is taken).
for d, _, title in newswire("prn_cb_*.htm"):
    if re.search(r"Consumer Confidence", title) and \
            not re.search(r"Global|Postpone|Launch|Premium|to be Released|Demographic|New Provider", title):
        add(d, "10:00", "confidence")
# Eight months missing from that listing, each checked against a page saved in raw/cb_single/.
CB_SINGLE = {"2010-02": "2010-02-23", "2010-08": "2010-08-31", "2011-02": "2011-02-22",
             "2011-12": "2011-12-27", "2012-01": "2012-01-31", "2012-04": "2012-04-24",
             "2012-08": "2012-08-28", "2018-04": "2018-04-24"}
for month, d in CB_SINGLE.items():
    page = read(os.path.join("cb_single", month + ".htm"))
    x = date.fromisoformat(d)
    spellings = [d] + [f"{m} {x.day}, {x.year}" for m in (x.strftime("%B"), x.strftime("%b"), x.strftime("%b."))]
    if not any(s in page for s in spellings):
        raise SystemExit(f"{d} not found in the saved page for {month}")
    add(d, "10:00", "confidence")

# ---------------------------------------------------------------- write
FED = "https://www.federalreserve.gov/"
FOMC_PAGES = [FED + "monetarypolicy/fomccalendars.htm"] + \
             [FED + f"monetarypolicy/fomchistorical{y}.htm" for y in range(2010, 2021)]
ISM = ["https://www.prnewswire.com/news/institute-for-supply-management/",
       "https://www.calculatedriskblog.com/"]
SOURCES = {
    "fomc": FOMC_PAGES + [FED + "newsevents/pressreleases/monetary20110324a.htm",
                          FED + "newsevents/pressreleases/monetary20130313a.htm"],
    "presser": FOMC_PAGES + [FED + "foia/chair-powell-calendar-032020.htm"],
    "minutes": FOMC_PAGES + [FED + "newsevents/2026-december.htm"],
    "jobs": ["https://www.bls.gov/bls/news-release/empsit.htm"],
    "cpi": ["https://www.bls.gov/bls/news-release/cpi.htm",
            "https://www.bls.gov/news.release/archives/cpi_12102026.htm"],
    "ppi": ["https://www.bls.gov/bls/news-release/ppi.htm"],
    "jolts": ["https://www.bls.gov/bls/news-release/jolts.htm"],
    "gdp": ["https://www.bea.gov/news/archive"],
    "pce": ["https://www.bea.gov/news/archive",
            "https://www.bea.gov/news/2026/personal-income-and-outlays-november-2026"],
    "retail": ["https://www.census.gov/retail/marts/www/MARTSreleasedates.xlsx"],
    "ism_mfg": ISM,
    "ism_serv": ISM,
    "confidence": [
        "https://www.prnewswire.com/news/the-conference-board/",
        "https://www.industryweek.com/the-economy/article/21954271/us-consumer-confidence-plunges-105-points",
        "https://www.industryweek.com/the-economy/article/21951108/us-consumer-confidence-up-unexpectedly-in-august",
        "https://www.prnewswire.com/news-releases/the-conference-board-consumer-confidence-index-improves-further-116653689.html",
        "https://www.prnewswire.com/news-releases/the-conference-board-consumer-confidence-index-improves-again-136256988.html",
        "https://www.salon.com/2012/01/31/consumer_confidence_falls_in_january",
        "https://www.foxnews.com/us/americans-remain-confident-in-april",
        "https://www.prnewswire.com/news-releases/the-conference-board-consumer-confidence-index-declines-in-august-167677005.html",
        "https://www.cnbc.com/2018/04/24/consumer-confidence-at-128-point-7-in-april-vs-126-reading-expected.html"],
}
NOTES = {
    "fomc": "Scheduled decisions plus the unscheduled rate cuts of 3 and 15 March 2020. Conference calls and notation votes are not included.",
    "presser": "Times are the scheduled start (14:15 in 2011-2012, 14:30 from 2013); 11:00 and 18:30 for the two March 2020 calls.",
    "minutes": "30 December 2026 is scheduled, not yet released when built. 2020 has no separate minutes for 3 March.",
    "jobs": "Actual release dates. No separate October 2025 report (2025 shutdown).",
    "cpi": "Actual release dates. No October 2025 report (2025 shutdown).",
    "ppi": "Actual release dates, shifted by the 2013 and 2025 shutdowns.",
    "jolts": "Actual release dates.",
    "gdp": "First estimate of each quarter, including the 'initial' estimates of 28 February 2019 and 23 December 2025.",
    "pce": "Personal Income and Outlays releases; time read from each release (some are 10:00). The 23 December 2025 data update is left out.",
    "retail": "Census table of advance retail sales release dates; 08:30 is the standard time, not stated in the table.",
    "ism_mfg": "Mostly the ISM's own releases (November 2012 on). Earlier months and a few later gaps use the dates of Calculated Risk posts (secondary source). ismworld.org gave no usable page to an automated request.",
    "ism_serv": "Same sources as ism_mfg. Called Non-Manufacturing before 2020.",
    "confidence": "Conference Board releases; 10:00 is the standard time. Eight dates (seven in 2010-2012, one in 2018) come from news pages or single releases. The October 2012 report came out on 1 November (Hurricane Sandy).",
}
ordered = sorted(events, key=lambda e: (e[0], e[1], KINDS.index(e[2])))
coverage = {}
for k in KINDS:
    days = [e[0] for e in ordered if e[2] == k]
    coverage[k] = {"from": days[0] if days else None, "to": days[-1] if days else None,
                   "complete": bool(days), "note": NOTES[k]}

parts = ['{"made": %s,' % json.dumps(date.today().isoformat()),
         ' "sources": ' + json.dumps(SOURCES) + ",",
         ' "coverage": ' + json.dumps(coverage) + ",",
         ' "events": [']
parts.append(",\n".join("  " + json.dumps(list(e)) for e in ordered))
parts.append("]}")
with open(os.path.join(HERE, "events.json"), "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(parts) + "\n")
print(len(ordered), "events")
