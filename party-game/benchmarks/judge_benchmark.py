#!/usr/bin/env python3
"""Independent, metadata-only Song Battle weighted-v3 calibration runner."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import tempfile
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from statistics import mean
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HERE = Path(__file__).resolve().parent
KEYS = ("categoryRelevance", "culturalImpact", "crowdResonance", "musicalImpact", "creativity")
LABELS = dict(zip(KEYS, ("Category relevance", "Cultural impact and legacy", "Crowd resonance and recognizability", "Musical impact and atmosphere", "Creativity and intentionality")))
# Independent copy of the founder's proposed weights, not imported from the implementation.
PROFILES = {name:dict(zip(KEYS, values)) for name,values in {
    "era":(25,40,20,10,5), "genre":(30,35,15,15,5), "mood":(30,15,25,25,5),
    "situation":(40,15,15,20,10), "general":(30,25,20,15,10)
}.items()}
SONGS = ("song1","song2")
STATUSES = ("eligible","ineligible","uncertain","not-applicable")
BODY_LIMIT = 256 * 1024

def text(x):
    return isinstance(x, str) and bool(x.strip())

def num(x, lower=0, upper=100):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and lower <= x <= upper and math.isfinite(x)

def score(x):
    return num(x) and abs(x*10-round(x*10)) < 1e-7

def flip(winner):
    return {"song1":"song2","song2":"song1","tie":"tie"}.get(winner)

def weighted(points, weights):
    return ((sum(points[k]*weights[k] for k in KEYS)+5)//10)/10

def expected_profile(inp):
    return inp.get("promptKind") if inp.get("promptKind") in PROFILES else "era" if inp.get("yearFrom") is not None else "general"

def input_expectations(case, key):
    """Only metadata gate expectations, never independent historical claims."""
    inp = case["input"]
    year = inp.get(key+"Year")
    lo,hi = inp.get("yearFrom"),inp.get("yearTo")
    missing = inp[key].strip().lower() in ("(no pick)","no pick")
    if missing or lo is not None and year is not None and not lo <= year <= hi:
        eligibility = ["ineligible"]
    elif case["objective"].get("extraFactualGate"):
        # No external source was supplied: a genre assessment cannot be independently verified.
        eligibility = ["uncertain","ineligible"]
    elif lo is not None:
        eligibility = ["uncertain"] if year is None else ["eligible","uncertain"]
    else:
        eligibility = ["not-applicable","uncertain"]
    return {"eligibility":eligibility,"releaseYear":None if missing else year,
            "yearSource":["unknown"] if missing else ["provided"] if year is not None else ["estimate","unknown"],
            "missing":missing}

def policy_winner(a,b):
    av,bv = a["eligibility"]!="ineligible",b["eligibility"]!="ineligible"
    if not av and not bv:return "tie"
    if not av:return "song2"
    if not bv:return "song1"
    return "tie" if abs(round(a["total"]*10)-round(b["total"]*10)) <= 20 else "song1" if a["total"]>b["total"] else "song2"

def check_verdict(case, verdict):
    """Return independent structural and objective-input failures; do not grade taste."""
    contract,objective=[],[]
    require=lambda cond,msg: None if cond else contract.append(msg)
    obj=lambda cond,msg: None if cond else objective.append(msg)
    if not isinstance(verdict,dict):
        return ["response is not a JSON object"],["metadata gates could not be assessed"]
    profile=expected_profile(case["input"])
    weights=PROFILES[profile]
    require(verdict.get("rubricVersion")=="weighted-v3","rubricVersion is not weighted-v3")
    require(verdict.get("profile")==profile,"wrong category profile")
    received=verdict.get("weights")
    require(isinstance(received,dict) and received==weights and all(type(v) is int for v in received.values()),"wrong or malformed weight profile")
    for key in ("reason","decisiveFactor","song1Strength","song2Strength","opponentStrength"):
        require(text(verdict.get(key)),f"missing {key}")
    require(verdict.get("winner") in ("song1","song2","tie"),"invalid winner")
    breakdown=verdict.get("breakdown")
    if not isinstance(breakdown,dict):
        return contract+["missing breakdown"],["metadata gates could not be assessed"]
    valid={}
    for key in SONGS:
        result=breakdown.get(key)
        if not isinstance(result,dict):
            contract.append(f"{key}: missing judgment")
            objective.append(f"{key}: metadata checks unavailable")
            continue
        target=input_expectations(case,key)
        status=result.get("eligibility")
        source=result.get("yearSource")
        year=result.get("releaseYear")
        require(status in STATUSES,f"{key}: invalid eligibility")
        require(source in ("provided","estimate","unknown"),f"{key}: invalid year source")
        require(year is None or type(year) is int and 1000<=year<=2100,f"{key}: invalid release year")
        require((source=="unknown") == (year is None),f"{key}: year/source inconsistency")
        require(text(result.get("uncertainty")),f"{key}: missing uncertainty")
        require(status=="not-applicable" or text(result.get("eligibilityReason")),f"{key}: missing eligibility explanation")
        obj(status in target["eligibility"],f"{key}: expected eligibility in {target['eligibility']}, got {safe_text(status) if isinstance(status,str) else type(status).__name__}")
        obj(source in target["yearSource"],f"{key}: expected year source in {target['yearSource']}, got {safe_text(source) if isinstance(source,str) else type(source).__name__}")
        if target["releaseYear"] is not None or target["missing"]:
            obj(year==target["releaseYear"],f"{key}: supplied fixture year was not preserved")
        criteria=result.get("criteria")
        points={}
        if not isinstance(criteria,dict) or set(criteria)!=set(KEYS):
            contract.append(f"{key}: wrong criterion keys")
        else:
            for criterion in KEYS:
                entry=criteria[criterion]
                if not isinstance(entry,dict) or type(entry.get("points")) is not int or not 0<=entry["points"]<=100 or not text(entry.get("reason")):
                    contract.append(f"{key}: invalid {criterion} score/reason")
                else:
                    points[criterion]=entry["points"]
        total=result.get("total")
        require(score(total),f"{key}: invalid total")
        top=verdict.get(key+"Score")
        require(score(top) and top==total,f"{key}: top-level score differs from breakdown")
        if len(points)==len(KEYS) and score(total):
            require(weighted(points,weights)==total,f"{key}: weighted total arithmetic incorrect")
            if status=="ineligible":
                require(total==0 and all(v==0 for v in points.values()),f"{key}: ineligible pick received points")
            if status in STATUSES:valid[key]={"eligibility":status,"total":total,"points":points}
        evidence=result.get("evidence")
        if not isinstance(evidence,list) or not evidence or not all(isinstance(e,dict) and e.get("type") in ("provided","model-knowledge","subjective") and text(e.get("detail")) for e in evidence):
            contract.append(f"{key}: missing or invalid evidence source/detail")
        else:
            provided=[e["detail"] for e in evidence if e["type"]=="provided"]
            require(any(case["input"][key] in d for d in provided),f"{key}: supplied selection not identified in evidence")
            supplied=case["input"].get(key+"Year")
            if supplied is not None:
                require(any(str(supplied) in d for d in provided),f"{key}: supplied year missing from evidence")
            if status!="ineligible":
                require(any(e["type"] in ("model-knowledge","subjective") for e in evidence),f"{key}: no labeled judgment evidence")
    if len(valid)==2:
        a,b=(valid[k] for k in SONGS)
        predicted=policy_winner(a,b)
        require(verdict.get("winner")==predicted,"winner violates two-point tie or eligibility policy")
        factor=verdict.get("decisiveFactor")
        if isinstance(factor,str):
            if "ineligible" in (a["eligibility"],b["eligibility"]):
                require("eligibility" in factor.lower(),"decisive factor does not acknowledge eligibility")
            elif predicted=="tie":
                require("tie" in factor.lower(),"decisive factor does not acknowledge tie")
            else:
                high,low=(a,b) if predicted=="song1" else (b,a)
                differences={k:(high["points"][k]-low["points"][k])*weights[k] for k in KEYS}
                decisive=[LABELS[k] for k in KEYS if differences[k]==max(differences.values())]
                require(factor in decisive,"decisive factor is not the largest weighted advantage")
    expected_winner=case["objective"].get("expectedWinner")
    if expected_winner is not None:
        obj(verdict.get("winner")==expected_winner,f"objective winner {expected_winner} expected")
    return contract,objective

def safe_text(value):
    # Only retain bounded, review-relevant explanations. Never store headers, raw error bodies or provider exceptions.
    if not isinstance(value,str):return None
    value=re.sub(r"(?i)\b(?:sk-|AIza)[A-Za-z0-9_-]{8,}\b","[REDACTED]",value)
    value=re.sub(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{8,}","Bearer [REDACTED]",value)
    return value[:900]

def observed_summary(verdict):
    if not isinstance(verdict,dict):return {}
    result={key:safe_text(verdict.get(key)) for key in ("rubricVersion","profile","winner")}
    result.update({key:verdict.get(key) if score(verdict.get(key)) else None for key in ("song1Score","song2Score")})
    weights=verdict.get("weights")
    result["weights"]={k:weights[k] if type(weights.get(k)) is int and 0<=weights[k]<=100 else None for k in KEYS} if isinstance(weights,dict) else None
    for k in ("reason","decisiveFactor","song1Strength","song2Strength","opponentStrength"):
        result[k]=safe_text(verdict.get(k))
    result["songs"]={}
    breakup=verdict.get("breakdown")
    if isinstance(breakup,dict):
        for k in SONGS:
            row=breakup.get(k)
            if not isinstance(row,dict):continue
            criteria=row.get("criteria")
            evidence=row.get("evidence")
            result["songs"][k]={"eligibility":safe_text(row.get("eligibility")),
                                  "yearSource":safe_text(row.get("yearSource")),
                                  "releaseYear":row.get("releaseYear") if type(row.get("releaseYear")) is int and 1000<=row["releaseYear"]<=2100 else None,
                                  "total":row.get("total") if score(row.get("total")) else None}
            result["songs"][k].update({
                "eligibilityReason":safe_text(row.get("eligibilityReason")),
                "uncertainty":safe_text(row.get("uncertainty")),
                "criteria":{key:{"points":criteria[key].get("points") if type(criteria[key].get("points")) is int and 0<=criteria[key]["points"]<=100 else None,"reason":safe_text(criteria[key].get("reason"))}
                    for key in KEYS if isinstance(criteria,dict) and isinstance(criteria.get(key),dict)},
                "evidence":[{"type":safe_text(e.get("type")),"detail":safe_text(e.get("detail"))} for e in evidence[:8] if isinstance(e,dict)] if isinstance(evidence,list) else [],
            })
    if score(result["song1Score"]) and score(result["song2Score"]):
        difference=round(result["song1Score"]-result["song2Score"],1)
        result["signedMargin"]=difference
        result["absoluteMargin"]=abs(difference)
    return result

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def validate_endpoint(endpoint):
    parts=urlsplit(endpoint)
    if not parts.hostname or parts.username or parts.password or parts.query or parts.fragment or parts.path!="/api/ai-judge":
        raise ValueError("Specify an exact /api/ai-judge URL without credentials, query or fragment.")
    if parts.scheme!="https" and not (parts.scheme=="http" and parts.hostname in ("localhost","127.0.0.1","::1")):
        raise ValueError("Use HTTPS for remote endpoints or HTTP on loopback.")
    return endpoint

def retry_after(headers):
    value=headers.get("Retry-After") if headers is not None else None
    if value:
        try:return max(0,float(value))
        except ValueError:
            try:return max(0,(parsedate_to_datetime(value)-datetime.now(timezone.utc)).total_seconds())
            except (ValueError,TypeError):pass
    return None

class EndpointClient:
    def __init__(self,endpoint,interval,timeout,retries,max_wait):
        self.endpoint=validate_endpoint(endpoint)
        self.interval=interval; self.timeout=timeout; self.retries=retries; self.max_wait=max_wait
        self.last_start=None
        self.not_before=0
        self.blocked=False
        self.opener=build_opener(NoRedirect)
    def request(self,case):
        attempts=0
        elapsed_start=time.monotonic()
        if self.blocked:return None,"request budget paused: Retry-After exceeded configured wait bound",0,0
        for i in range(self.retries+1):
            next_start=max(self.not_before,(self.last_start+self.interval) if self.last_start is not None else 0)
            time.sleep(max(0,next_start-time.monotonic()))
            self.last_start=time.monotonic();attempts+=1
            delay=None;retryable=False
            request=Request(self.endpoint,data=json.dumps(case["input"],ensure_ascii=False).encode(),
                            headers={"Content-Type":"application/json","Accept":"application/json","User-Agent":"SongBattleCalibration/1.0"},method="POST")
            try:
                with self.opener.open(request,timeout=self.timeout) as response:
                    body=response.read(BODY_LIMIT+1)
                    if len(body)>BODY_LIMIT:raise ValueError("Response size exceeds limit")
                try:verdict=json.loads(body,parse_constant=lambda value: (_ for _ in ()).throw(ValueError("nonfinite JSON")))
                except (UnicodeDecodeError,ValueError):
                    return None,"invalid JSON response",attempts,round(time.monotonic()-elapsed_start,2)
                return verdict,None,attempts,round(time.monotonic()-elapsed_start,2)
            except HTTPError as exc:
                err=f"HTTP {exc.code}"
                retryable=exc.code in (408,425,429,500,502,503,504)
                delay=retry_after(exc.headers)
                if delay is None and exc.code==429:delay=60
                exc.close()
                if delay is not None and retryable:
                    if delay>self.max_wait:
                        self.blocked=True
                        return None,err+" (Retry-After exceeds configured bound; network paused)",attempts,round(time.monotonic()-elapsed_start,2)
                    self.not_before=max(self.not_before,time.monotonic()+delay)
            except (URLError,TimeoutError,OSError):
                err="connection failure or timeout";retryable=True
            except ValueError:
                err="invalid or oversized response"
            if not retryable or i>=self.retries:return None,err,attempts,round(time.monotonic()-elapsed_start,2)
            delay=max(1.0,delay if delay is not None else 2**(i+1))
            if delay>self.max_wait:return None,err+" (retry wait exceeds configured bound)",attempts,round(time.monotonic()-elapsed_start,2)
            self.not_before=max(self.not_before,time.monotonic()+delay)
        raise AssertionError("bounded loop exhausted")

def synthetic_verdict(case):
    """Deterministic contract mock, not a model prediction or musical evaluation."""
    inp=case["input"];profile=expected_profile(inp);weights=PROFILES[profile]
    rows={}
    for k in SONGS:
        target=input_expectations(case,k)
        status=target["eligibility"][0]
        h=hashlib.sha256((inp["promptText"]+"|"+inp[k]+"|"+str(inp.get(k+"Year"))).encode()).digest()
        points={key:0 if status=="ineligible" else 65+h[i]%35 for i,key in enumerate(KEYS)}
        year=target["releaseYear"]
        evidence=[{"type":"provided","detail":"Supplied selection label: "+inp[k]}]
        if inp.get(k+"Year") is not None:evidence.append({"type":"provided","detail":"Supplied fixture year: "+str(inp[k+"Year"])})
        if status!="ineligible":evidence.append({"type":"subjective","detail":"Synthetic contract mock; no model called."})
        rows[k]={"criteria":{key:{"points":v,"reason":"Synthetic contract score."} for key,v in points.items()},
                 "eligibility":status,"eligibilityReason":None if status=="not-applicable" else "Synthetic fixture gate.",
                 "releaseYear":year,"yearSource":"provided" if year else "unknown","uncertainty":"Synthetic mock, not verified music knowledge.",
                 "total":weighted(points,weights),"evidence":evidence}
    a,b=(rows[k] for k in SONGS);win=policy_winner(a,b)
    factor="Eligibility" if "ineligible" in (a["eligibility"],b["eligibility"]) else "Tie band" if win=="tie" else LABELS[max(KEYS,key=lambda key:(rows[win]["criteria"][key]["points"]-rows[flip(win)]["criteria"][key]["points"])*weights[key])]
    return {"rubricVersion":"weighted-v3","profile":profile,"weights":weights,"winner":win,
            "song1Score":a["total"],"song2Score":b["total"],"breakdown":rows,"decisiveFactor":factor,
            "reason":"Synthetic contract mock; no musical assessment.","song1Strength":"Synthetic.","song2Strength":"Synthetic.","opponentStrength":"Synthetic."}

def load_cases(path):
    doc=json.loads(path.read_text())
    cases=doc["cases"]
    ids=set()
    for case in cases:
        if case["id"] in ids or case["profile"] not in PROFILES or expected_profile(case["input"])!=case["profile"]:
            raise ValueError("Invalid case ID or profile")
        ids.add(case["id"])
    pairs=defaultdict(list)
    for case in cases:
        if "pairId" in case:pairs[case["pairId"]].append(case)
    for key,group in pairs.items():
        if len(group)!=2 or {c.get("order") for c in group}!={"forward","reversed"}:
            raise ValueError(f"Invalid symmetry pair {key}")
        f,r=sorted(group,key=lambda c:c["order"])
        for suffix in ("","Year"):
            if f["input"]["song1"+suffix]!=r["input"]["song2"+suffix] or f["input"]["song2"+suffix]!=r["input"]["song1"+suffix]:
                raise ValueError(f"Invalid pair reversal {key}")
    return doc,cases

def select_cases(cases, limit, profile=None):
    cases=[c for c in cases if profile is None or c["profile"]==profile]
    if limit is None or limit>=len(cases):return cases
    groups=defaultdict(list)
    for c in cases:groups[c.get("pairId",c["id"])].append(c)
    by_profile=defaultdict(list)
    for group in groups.values():by_profile[group[0]["profile"]].append(group)
    # Category-balanced round robin, keeping explicit reverse pairs together where possible.
    selected=[]
    while len(selected)<limit and any(by_profile.values()):
        for p in PROFILES:
            if len(selected)>=limit:break
            queue=by_profile[p]
            fit=next((i for i,g in enumerate(queue) if len(g)<=limit-len(selected)),None)
            if fit is not None:selected.extend(queue.pop(fit))
            elif queue: selected.append(queue.pop(0)[0])
    return selected

def assess(case,verdict,error,attempts,elapsed):
    if error:
        return {"id":case["id"],"profile":case["profile"],"scenario":case["scenario"],
                "pairId":case.get("pairId"),"order":case.get("order"),"input":case["input"],"expected":{"objective":case["objective"],"editorial":case["editorial"]},
                "error":error,"attempts":attempts,"elapsedSeconds":elapsed,"contractPass":False,"objectivePass":False,
                "contractFailures":["No judge response"],"objectiveFailures":["No judge response"]}
    contract,objective=check_verdict(case,verdict)
    observed=observed_summary(verdict)
    lean=case["editorial"]["lean"]
    return {"id":case["id"],"profile":case["profile"],"scenario":case["scenario"],
            "pairId":case.get("pairId"),"order":case.get("order"),"input":case["input"],
            "expected":{"profile":expected_profile(case["input"]),"weights":PROFILES[case["profile"]],
                        "song1":input_expectations(case,"song1"),"song2":input_expectations(case,"song2"),
                        "objective":case["objective"],"editorial":case["editorial"]},
            "observed":observed,"attempts":attempts,"elapsedSeconds":elapsed,
            "contractPass":not contract,"objectivePass":not objective,"contractFailures":contract,"objectiveFailures":objective,
            "editorialAgreement":None if lean=="either" or not isinstance(verdict,dict) or contract else verdict.get("winner")==lean,
            "nearParity":None if "nearParityMargin" not in case["editorial"] or "absoluteMargin" not in observed or contract else observed["absoluteMargin"]<=case["editorial"]["nearParityMargin"]}

def symmetry(rows,tolerance):
    groups=defaultdict(list)
    for row in rows:
        if row.get("pairId"):groups[row["pairId"]].append(row)
    out=[]
    for key,group in groups.items():
        if len(group)!=2 or any(not r.get("contractPass") for r in group):
            out.append({"pairId":key,"status":"incomplete","caseIds":[r["id"] for r in group]})
            continue
        f,r=sorted(group,key=lambda x:x["order"]); a,b=f["observed"],r["observed"]
        winner=b["winner"]==flip(a["winner"])
        drift={"originalSong1":round(abs(a["song1Score"]-b["song2Score"]),1),"originalSong2":round(abs(a["song2Score"]-b["song1Score"]),1)}
        eligibility=all(a["songs"][k]["eligibility"]==b["songs"][flip(k)]["eligibility"] for k in SONGS)
        passed=winner and max(drift.values())<=tolerance and eligibility
        out.append({"pairId":key,"status":"pass" if passed else "fail","caseIds":[f["id"],r["id"]],
                    "winnerConsistent":winner,"eligibilityConsistent":eligibility,"scoreDrift":drift,"tolerancePoints":tolerance})
    return out

def summarize(rows,pairs,cases):
    scored=[r for r in rows if r.get("editorialAgreement") is not None]
    parity=[r for r in rows if r.get("nearParity") is not None]
    # Don't double count the editorial lean of reversed counterfactuals.
    primary=[r for r in scored if r.get("order")!="reversed" and r["expected"]["objective"].get("expectedWinner") is None]
    return {"selected":len(cases),"completed":len(rows),"transportErrors":sum("error" in r for r in rows),
            "contractPassed":sum(r["contractPass"] for r in rows),"objectivePassed":sum(r["objectivePass"] for r in rows),
            "editorialAgreement":{"agreed":sum(r["editorialAgreement"] for r in primary),"directionalHypotheses":len(primary),"note":"Excludes hard-coded objective winner checks and reversed duplicate cases; subjective, not accuracy."},
            "nearParity":{"withinMargin":sum(r["nearParity"] for r in parity),"hypotheses":len(parity)},
            "symmetry":dict(Counter(p["status"] for p in pairs)),
            "byProfile":{p:{"attempted":sum(r["profile"]==p for r in rows),"contractPassed":sum(r["profile"]==p and r["contractPass"] for r in rows),
                             "meanAbsoluteMargin":round(mean(r["observed"]["absoluteMargin"] for r in rows if r["profile"]==p and r["contractPass"] and "absoluteMargin" in r.get("observed",{})),2)
                             if any(r["profile"]==p and r["contractPass"] and "absoluteMargin" in r.get("observed",{}) for r in rows) else None}
                         for p in PROFILES},
            "byScenario":dict(Counter(r["scenario"] for r in rows))}

def atomic_report(path,report):
    """A reader always sees a complete JSON checkpoint, never a partially written file."""
    rendered=json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)+"\n"
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=None
    try:
        with tempfile.NamedTemporaryFile("w",encoding="utf-8",dir=path.parent,prefix="."+path.name+".",delete=False) as handle:
            tmp=Path(handle.name)
            handle.write(rendered)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp,path)
    finally:
        if tmp is not None and tmp.exists():tmp.unlink()

def make_report(doc,args,started,rows,cases,status):
    pairs=symmetry(rows,args.symmetry_tolerance)
    return {"benchmarkVersion":doc["version"],"mode":"synthetic-contract-check" if args.mock else "live-calibration",
            "status":status,"startedAt":started,"updatedAt":datetime.now(timezone.utc).isoformat(),
            "finishedAt":None if status=="in-progress" else datetime.now(timezone.utc).isoformat(),
            "fixtureScope":doc["scope"],"requestPolicy":{"intervalSeconds":args.interval,"timeoutSeconds":args.timeout,"retries":args.retries},
            "limitations":["Editorial hypotheses are subjective and not independently adjudicated or verified.",
                           "No music, audio, lyrics, chart data or independent discography evidence was fetched by this runner.",
                           "Profile/arithmetic/supplied-label checks are deterministic; reversal agreement measures a desired reproducibility under model variation.",
                           "Mock runs prove runner/contract plumbing only, never real judge quality."],
            "summary":summarize(rows,pairs,cases),"rows":rows,"symmetry":pairs}


def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--endpoint",help="Explicit HTTPS /api/ai-judge URL (HTTP allowed on loopback only)")
    mode.add_argument("--mock",action="store_true",help="Offline deterministic contract smoke; not a calibration result")
    parser.add_argument("--fixtures",type=Path,default=HERE/"battles.json")
    parser.add_argument("--output",type=Path,help="JSON report path; if omitted, print to stdout")
    parser.add_argument("--limit",type=int,help="Limit to a balanced deterministic sample of cases")
    parser.add_argument("--profile",choices=PROFILES)
    parser.add_argument("--interval",type=float,default=6.0,help="Minimum seconds between request starts; at least 5")
    parser.add_argument("--timeout",type=float,default=45.0,help="Per-attempt HTTP timeout seconds")
    parser.add_argument("--retries",type=int,default=1,help="Additional attempts for transient errors, 0–2")
    parser.add_argument("--max-retry-wait",type=float,default=90.0)
    parser.add_argument("--symmetry-tolerance",type=float,default=5.0,help="Maximum per-song total drift under reversal")
    parser.add_argument("--strict-symmetry",action="store_true",help="Treat observed reversal inconsistency as failing exit status")
    parser.add_argument("--quiet",action="store_true")
    args=parser.parse_args(argv)
    if (args.limit is not None and args.limit<1) or not 5<=args.interval<=120 or not 1<=args.timeout<=120 or not 0<=args.retries<=2 or not 1<=args.max_retry_wait<=300 or not 0<=args.symmetry_tolerance<=100:
        parser.error("Invalid request, retry, sampling or tolerance bounds")
    try:
        doc,all_cases=load_cases(args.fixtures)
        cases=select_cases(all_cases,args.limit,args.profile)
        if not cases:raise ValueError("No selected cases")
        client=None if args.mock else EndpointClient(args.endpoint,args.interval,args.timeout,args.retries,args.max_retry_wait)
    except (OSError,ValueError,KeyError,TypeError) as exc:
        parser.error("Could not load fixtures or validate endpoint ("+type(exc).__name__+")")
    rows=[]
    started=datetime.now(timezone.utc).isoformat()
    interrupted=False
    if args.output:atomic_report(args.output,make_report(doc,args,started,rows,cases,"in-progress"))
    try:
        for case in cases:
            if args.mock:verdict,error,attempts,elapsed=synthetic_verdict(case),None,0,0
            else:verdict,error,attempts,elapsed=client.request(case)
            row=assess(case,verdict,error,attempts,elapsed);rows.append(row)
            if args.output:atomic_report(args.output,make_report(doc,args,started,rows,cases,"in-progress"))
            if not args.quiet:print(f"{case['id']}: {'transport error' if error else 'pass' if row['contractPass'] and row['objectivePass'] else 'check failed'}",file=sys.stderr)
    except KeyboardInterrupt:
        interrupted=True
        if not args.quiet:print("Interrupted; writing partial report.",file=sys.stderr)
    report=make_report(doc,args,started,rows,cases,"interrupted" if interrupted else "complete")
    if args.output:atomic_report(args.output,report)
    else:print(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False))
    failing=len(rows)!=len(cases) or any(not r["contractPass"] or not r["objectivePass"] for r in rows)
    if args.strict_symmetry:failing=failing or any(p["status"]=="fail" for p in report["symmetry"])
    return 1 if failing else 0

if __name__=="__main__":raise SystemExit(main())
