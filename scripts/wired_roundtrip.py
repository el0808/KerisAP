"""Local, single-step acceptance. Never bundled. Never automatically retry a configuration."""
from copy import deepcopy
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from trace_report import QUERIES

ROOT = Path(__file__).resolve().parents[1]
RECORD = ROOT / "tracking/main"
HELPER = ROOT / ".build/private/keris-verify"
ORIGINAL = json.loads((RECORD/"wired.json").read_text())["reading"]
# One non-current DPI edit covers the common protocol for all four slots.
TRIALS = dict(rate=500,dpi={"1":450},activeStage=3,snap=True,angle=1,idle=5,low=20)
FIELDS = ("model","connection","profile","activeStage","rate","dpi","dpiXY","dpiColors",
          "debounce","snap","angle","idle","low","light")
class Stop(Exception): pass

def check(condition, message):
    if not condition: raise Stop(message)

def settings(snapshot):
    return {k:snapshot.get(k) for k in FIELDS}

def after(state, key, value):
    result = deepcopy(state)
    if key=="dpi":
        result["dpi"][0] = value["1"]
        result["dpiXY"][0] = [value["1"]]*2
    else:
        result[key] = value
    return result

def audit(field, *, archived_02=False):
    kind = "power" if field in ("idle","low") else field
    # The original seven 0.2 trials predate the extra profile read.
    # New trials must always see it immediately before both commands.
    sequence = list(QUERIES) + ([] if archived_02 else ["profile"])
    reads = ["keris-probe read=%s size=65 allowed=true"%k for k in sequence]
    return reads + [f"keris-probe write={kind} size=65 echo=true"] + reads + ["keris-probe write=save size=65 echo=true"]

class Round:
    def __init__(self, key, read, identity, submit, log):
        check(key in TRIALS, "unsupported field")
        self.key, self.read, self.identity, self.submit, self.log = key, read, identity, submit, log
        self.phase="new"
    def require(self,state,wanted):
        check(state.get("status")=="online" and state.get("replay") is False and state.get("id"),"not live")
        check(self.key in state.get("capabilities",{}).get("writable",[]),"missing capability")
        check(settings(state)==settings(wanted),"unexpected fields: "+",".join(k for k in FIELDS if state.get(k)!=wanted.get(k)))
    def apply(self,base,value,target,unit):
        key=self.key
        check(unit==self.identity(),"target changed before submit")
        result,trace = self.submit(base,{key:value})
        self.log("receipt",dict(status=result.get("status"),reason=result.get("reason"),keys=result.get("applied"),
             trace=[s for s in trace if re.fullmatch(r"keris-probe (read|write)=\w+ size=65 (echo|allowed)=(true|false)",s)]))
        check(trace==audit(key),"unexpected transport outcome, review record")
        check(result.get("status")=="saved" and result.get("applied")==["dpi.1" if key=="dpi" else key]
              and not result.get("uncertain") and not result.get("pending"),"not confirmed")
        for observed in [result["snapshot"],self.read()]:
            self.require(observed,target)
            check(observed.get("id")==base.get("id"),"new session during operation")
        check(unit==self.identity(),"target changed after submit")
    def begin(self):
        check(self.phase=="new","already attempted")
        self.phase="starting"
        self.unit=self.identity()
        self.base=self.read()
        self.require(self.base,ORIGINAL)
        self.old={"1":self.base["dpi"][0]} if self.key=="dpi" else self.base[self.key]
        value=TRIALS[self.key]
        check(value!=self.old,"unchanged")
        self.target=after(self.base,self.key,value)
        self.log("before",dict(field=self.key,original=settings(self.base),trial=value,restore=self.old,
                               permission="single wired AP, user-approved trial and restore"))
        self.apply(self.base,value,self.target,self.unit)
        self.log("readback",settings(self.target))
        self.phase="waiting"
    def finish(self):
        check(self.phase=="waiting","no verified test")
        self.phase="restoring"
        fresh=self.identity()
        check(fresh[:2]==self.unit[:2],"different mouse or port")
        check(fresh[2]!=self.unit[2],"no USB disconnect observed")
        base=self.read()
        self.require(base,self.target)
        self.log("reconnected",settings(base))
        self.apply(base,self.old,self.base,fresh)
        self.log("restored",settings(self.base))
        self.phase="done"

def identity():
    # Only equality is relevant. These fields stay in process memory.
    data=subprocess.check_output(["/usr/sbin/ioreg","-p","IOUSB","-l","-w","0"],timeout=6,text=True)
    candidates=[]
    for block in re.split(r"(?m)^.*?\+-o ",data):
        if not all(re.search(r'"'+k+r'" = '+v+r'\b',block) for k,v in [("idVendor","2821"),("idProduct","6758")]): continue
        unit=[]
        for k in ["USB Serial Number","locationID","sessionID"]:
            m=re.search(r'"'+k+r'" = (.*)',block)
            check(m and m[1].strip(' "0'),"missing identity")
            unit.append(m[1])
        candidates.append(unit)
    check(len(candidates)==1,"expected a single wired AP")
    return tuple(candidates[0])

def call(args,request=None):
    p=subprocess.run([HELPER,*args],input=json.dumps(request) if request else "",capture_output=True,
                     text=True,timeout=18,env=dict(os.environ,KERIS_TRACE="1"),check=True)
    return json.loads(p.stdout),[s for s in p.stderr.splitlines() if s.startswith("keris-probe ")]

def read():
    snapshot,trace=call(["--snapshot"])
    check(trace==audit("rate")[:len(QUERIES)],"unexpected query")
    return snapshot

def submit(base,change):
    return call(["--apply"],dict(v=1,baseline=base,changes=change))

def main(field):
    check(field in TRIALS,"unsupported field")
    where=RECORD/"wired-02"
    where.mkdir(exist_ok=True)
    target=where/(field+".jsonl")
    with target.open("x") as report:
        def log(event,detail):
            record=dict(event=event,data=detail,time=datetime.datetime.now(datetime.timezone.utc).isoformat())
            report.write(json.dumps(record,ensure_ascii=False)+"\n")
            report.flush()
            os.fsync(report.fileno())
            print(event,field,detail if event=="receipt" else "",flush=True)
        run=Round(field,read,identity,submit,log)
        run.begin()
        print("READY unplug/reconnect same unit on same port, then type RECONNECTED",flush=True)
        check(input()=="RECONNECTED","no human confirmation")
        time.sleep(0.55)
        run.finish()

if __name__=="__main__":
    try:
        check(len(sys.argv)==3 and sys.argv[1]=="--step","expected --step FIELD")
        main(sys.argv[2])
    except (Stop,OSError,ValueError,EOFError,subprocess.SubprocessError) as err:
        print("STOP",str(err) if isinstance(err,Stop) else type(err).__name__)
        raise SystemExit(1)
