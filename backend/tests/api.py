"""启动独立 C++ 进程和临时数据库，验证 HTTP 契约，不触碰开发数据。"""
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import subprocess
import tempfile
import time
import unittest


class ApiServer(unittest.TestCase):
    examples = False
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)
        self.password = secrets.token_hex(12)
        self.cookie = ""
        self.start(self.password)
        self.addCleanup(self.stop)
        self.login()

    def start(self, password=""):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.server = subprocess.Popen(["./build/cloud-api"], stdout=subprocess.DEVNULL, env={
            **os.environ, "CRM_PORT": str(self.port), "CRM_DATA_DIR": str(self.dir),
            "CRM_ADMIN_PASSWORD": password, "CRM_SEED_EXAMPLES":"1" if self.examples else "0",
            "CRM_LOCAL_DEMO_PASSWORD":"", "CRM_INVENTORY_FILE":getattr(self,"inventory_file",""),
        })
        for _ in range(100):
            if self.server.poll() is not None:
                self.fail("C++ 服务未能启动")
            try:
                self.call("GET", "/auth/session")
                return
            except ConnectionRefusedError:
                time.sleep(.05)
        self.stop()
        self.fail("启动超时")

    def stop(self):
        self.server.terminate()
        self.server.wait(timeout=5)

    def call(self, method, path, body=None, expected=200, **extra):
        headers = {"Content-Type": "application/json", "Cookie": self.cookie, **extra}
        if body is not None and not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(method, "/api"+path, body, headers)
            response = conn.getresponse()
            raw = response.read()
            self.assertEqual(response.status, expected, (method, path, raw.decode()[:300]))
            self.set_cookie = response.getheader("Set-Cookie", "")
            data = json.loads(raw)
            if expected >= 400:
                self.assertTrue(data["message"])
            return data
        finally:
            conn.close()

    def login(self):
        result = self.call("POST", "/auth/login", {"username":"admin", "password":self.password})
        self.assertEqual(result["username"], "admin")
        self.assertIn("HttpOnly", self.set_cookie)
        self.cookie = self.set_cookie.split(";")[0]

class LiveTests(ApiServer):
    def test_registered_nodes(self):
        self.stop()
        self.inventory_file = self.dir/"inventory.json"
        boxes = [{"id":"RACK-"+str(i),"model":"测试机箱","cores":16,"memoryGB":64,"gpus":1,"slots":12,
                  "nodes":[{"id":"EDGE-"+str(i),"name":"NODE-"+str(i),"ip":"192.0.2."+str(i),"slot":3,"kind":"边缘计算型"}]}
                 for i in (1,2)]
        profile = {"processor":"ARM64 · 32核","os":"EdgeOS","identifier":"edge-gateway","accelerator":"NPU ×1",
                   "hardware":"64GB 内存","updatedBy":"operator"}
        boxes[0]["nodes"][0].update(profile)
        self.inventory_file.write_text(json.dumps(boxes))
        self.start()
        self.login()
        initial = self.call("GET","/chassis")
        self.assertEqual(initial["summary"]["online"],0)
        self.assertIsNone(initial["items"][0]["nodes"][0]["load"])
        self.assertFalse(initial["canSimulate"])
        self.call("GET","/chassis/stream",expected=403)
        first = {"cpu":18.5,"memory":55,"disk":22,"temperature":51.2}
        second = {"cpu":84,"memory":94,"disk":3,"gpu":50}
        post = "/nodes/EDGE-1/telemetry"
        self.call("POST",post,first,401,Cookie="")
        self.call("POST",post,dict(first,cpu=101),400)
        self.call("POST","/nodes/NONE/telemetry",first,404)
        self.call("POST","/nodes/local/telemetry",first,403)
        self.call("POST",post,first)
        self.call("POST","/nodes/EDGE-2/telemetry",second)
        updated = self.call("GET","/chassis")
        self.assertEqual(updated["summary"]["online"],1)
        self.assertEqual(updated["items"][1]["nodes"][0]["status"],"异常")
        self.assertEqual(updated["items"][1]["nodes"][0]["load"],second)
        self.call("POST","/nodes/power",{"ids":["EDGE-1"],"action":"下电"},403)
        detail = self.call("GET","/nodes/EDGE-1/diagnostics")
        self.assertEqual(detail["chassis"]["id"],"RACK-1")
        self.assertEqual({key:detail[key] for key in profile},profile)
        self.assertEqual([sensor["name"] for sensor in detail["sensors"]],["板卡温度","供电电压","工作电流"])
        self.assertEqual(self.call("GET","/nodes/EDGE-2/diagnostics")["identifier"],"EDGE-2")
        self.assertEqual(detail["series"][0]["values"],[18.5])
        self.assertEqual(detail["sensors"][0]["values"],[51.2])
        self.assertEqual(detail["sensors"][1]["values"],[])
        self.stop()
        with sqlite3.connect(self.dir/"cloud.sqlite3") as db:
            box = json.loads(db.execute("SELECT body FROM resources WHERE kind='chassis' AND id='RACK-1'").fetchone()[0])
            box["nodes"][0]["observedAt"] -= 61000
            db.execute("UPDATE resources SET body=? WHERE kind='chassis' AND id='RACK-1'",(json.dumps(box),))
        self.start()
        self.login()
        expired = self.call("GET","/nodes/EDGE-1/diagnostics")
        self.assertEqual(expired["board"]["status"],"离线")
        self.assertIsNone(expired["board"]["load"])
        self.assertEqual(expired["series"][0]["values"],[18.5])
        self.assertEqual(self.call("GET","/nodes/EDGE-2/diagnostics")["series"][0]["values"],[84])
        self.call("POST",post,first)
        self.assertEqual(self.call("GET","/chassis")["summary"]["online"],1)

    def test_real_samples(self):
        path = "/nodes/local/diagnostics"
        self.assertEqual(self.call("GET","/chassis")["items"],[])
        self.call("GET","/chassis?scope=invalid",expected=400)
        inventory = self.call("GET","/chassis?scope=host")
        self.assertEqual((inventory["source"],inventory["total"]),("host",1))
        self.assertEqual(inventory["items"][0]["nodes"][0]["id"],"local")
        self.assertEqual(inventory["summary"]["cores"],os.sysconf("SC_NPROCESSORS_ONLN"))
        self.assertIsNone(inventory["summary"]["gpus"])
        self.assertEqual(self.call("GET","/components")["items"],[])
        self.assertEqual(self.call("GET","/chains")["items"],[])
        self.call("GET","/nodes/CH-02-04/diagnostics",expected=404)
        self.call("POST","/nodes/power",{"action":"下电","ids":["local"]},403)
        self.call("GET",path+"?range=7d",expected=400)
        first = self.call("GET",path)
        self.assertEqual(first["times"],[first["observedAt"]])
        self.assertEqual(first["board"]["load"],inventory["summary"]["load"])
        # 期间不请求接口，确认采集独立运行，且不按时间窗伪造历史。
        time.sleep(3.25)
        data = self.call("GET",path+"?range=15m")
        self.assertGreater(len(data["times"]),1)
        self.assertEqual(data["times"],sorted(set(data["times"])))
        self.assertEqual(data["times"][-1],data["observedAt"])
        self.assertEqual(len(data["series"]),3)
        for i,key in enumerate(["cpu","memory","disk"]):
            values=data["series"][i]["values"]
            self.assertEqual(len(values),len(data["times"]))
            self.assertTrue(all(0<=v<=100 for v in values))
            self.assertEqual(values[0],first["board"]["load"][key])
            self.assertEqual(values[-1],data["board"]["load"][key])
        for sensor in data["sensors"]:
            self.assertEqual(len(sensor["times"]),len(sensor["values"]))
            self.assertTrue(set(sensor["times"])<=set(data["times"]))
        self.stop()
        with sqlite3.connect(self.dir/"cloud.sqlite3") as db:
            at,raw=db.execute("SELECT at_ms,sample FROM host_samples ORDER BY at_ms LIMIT 1").fetchone()
            self.assertEqual(at,first["observedAt"])
            sample = json.loads(raw)
            for age in (1800000,90000000):
                sample["at"] = at-age
                db.execute("INSERT INTO host_samples VALUES (?,?)",(sample["at"],json.dumps(sample)))
        self.start()
        self.login()
        short = self.call("GET",path+"?range=15m")
        hour = self.call("GET",path+"?range=1h")
        day = self.call("GET",path+"?range=24h")
        self.assertIn(at,short["times"])
        self.assertNotIn(at-1800000,short["times"])
        self.assertIn(at-1800000,hour["times"])
        self.assertIn(at-1800000,day["times"])
        with sqlite3.connect(self.dir/"cloud.sqlite3") as db:
            self.assertEqual(db.execute("SELECT min(at_ms) FROM host_samples").fetchone()[0],at-1800000)

class ApiTests(ApiServer):
    examples = True
    def test_authentication(self):
        self.call("POST", "/auth/logout", {})
        self.assertIsNone(self.call("GET", "/auth/session")["user"])
        for path in ("/chassis", "/devices", "/chains", "/components", "/nodes/CH-04-02/diagnostics"):
            self.call("GET", path, expected=401)
        self.call("POST", "/component-images", b"file", 401)
        self.call("POST", "/auth/login", {"username":"admin","password":"bad"}, 401)
        self.call("POST", "/auth/login", {"username":"admin","password":"admin123"}, 401)
        self.call("POST", "/auth/login", b"{", 400)
        self.call("POST", "/auth/login", {}, 403, Origin="https://untrusted.example")
        self.call("POST", "/auth/login", {}, 415, **{"Content-Type":"text/plain"})
        self.login()
        self.assertNotIn(self.password.encode(), (self.dir/"cloud.sqlite3").read_bytes())

    def test_inventory_and_restart(self):
        first = self.call("GET", "/chassis?pageSize=5")
        self.assertEqual((first["total"], len(first["items"]), first["summary"]["total"]), (30,5,126))
        self.assertEqual(self.call("GET", "/chassis?page=10")["items"], [])
        self.assertEqual(self.call("GET","/chassis?scope=host")["items"][0]["nodes"][0]["id"],"local")
        self.assertTrue(self.call("GET","/nodes/local/diagnostics")["series"])
        self.call("POST","/nodes/local/telemetry",{},403)
        self.call("POST","/nodes/CH-02-02/telemetry",{"cpu":1,"memory":2,"disk":3},403)
        located = self.call("GET","/chassis?focusNode=CH-24-02")
        self.assertEqual(located["page"],3)
        self.assertEqual(located["items"][3]["id"],"CH-24")
        self.assertEqual(located["items"][3]["nodes"][0]["id"],"CH-24-02")
        self.call("GET", "/chassis?page=-1", expected=400)
        self.call("GET", "/chassis?field=unknown", expected=400)
        hit = self.call("GET", "/chassis?field=ip&keyword=10.24.8.32")
        self.assertEqual(hit["total"], 1)
        for key in ("total","cores","memoryTB","gpus"):
            self.assertEqual(hit["summary"][key],first["summary"][key])
        self.assertEqual(hit["summary"]["abnormal"]+hit["summary"]["online"],126)
        route = "/nodes/CH-04-02/diagnostics"
        self.call("GET", route+"?range=7d", expected=400)
        history = {}
        for value,minutes in (("1h",60),("15m",15),("24h",1440)):
            data = self.call("GET", route+"?range="+value)
            self.assertEqual(data["source"],"example")
            self.assertEqual(data["identifier"],"vibration-feature-extractor")
            self.assertEqual(data["board"]["observedAt"],data["observedAt"])
            times = data["times"]
            self.assertEqual(times,sorted(set(times)))
            self.assertEqual(times[-1],data["observedAt"])
            self.assertLess(abs((times[-1]-times[0])-minutes*60000),data["bucketMs"])
            self.assertEqual(len(data["series"]),3)
            self.assertEqual(len(data["sensors"]),3)
            for metric,key in zip(data["series"],("cpu","memory","disk")):
                self.assertEqual(metric["values"][-1],data["board"]["load"][key])
                self.assertEqual(len(times),len(metric["values"]))
                self.assertGreater(len(set(metric["values"])),1)
                self.assertTrue(all(0<=v<=100 for v in metric["values"]))
            for sensor in data["sensors"]:
                self.assertEqual(times,sensor["times"])
                self.assertTrue(sensor["current"])
                self.assertEqual(len(times),len(sensor["values"]))
            for t,*values in zip(times,*(s["values"] for s in data["series"]+data["sensors"])):
                self.assertEqual(history.setdefault(t,values),values)
        for other, status in [("CH-05-02",409),("missing",400),("CH-04-02",400)]:
            self.call("POST", "/nodes/power", {"ids":["CH-04-02",other],"action":"下电"},status)
            self.assertTrue(self.call("GET", route)["activated"])
        self.call("POST","/nodes/power",{"ids":["CH-04-02"],"action":"下电"})
        self.stop()
        self.start()
        self.call("GET", route, expected=401)
        self.login()
        data = self.call("GET",route)
        self.assertEqual(data["board"]["status"], "离线")
        self.assertEqual(data["series"], [])
        self.call("POST","/nodes/power",{"ids":["CH-04-02"],"action":"上电"})
        restarted = self.call("GET",route)
        self.assertTrue(restarted["activated"])
        self.assertTrue(restarted["times"])
        self.assertGreaterEqual(restarted["times"][0],restarted["board"]["startedAt"])

    def test_demo_stream(self):
        self.call("GET","/chassis/stream",expected=401,Cookie="")
        self.call("GET","/chassis/stream?scope=host",expected=403)
        self.call("GET","/chassis/stream?page=0",expected=400)
        conn = http.client.HTTPConnection("127.0.0.1",self.port,timeout=7)
        self.addCleanup(conn.close)
        conn.request("GET","/api/chassis/stream?field=chassis&keyword=CH-04",headers={"Cookie":self.cookie})
        response = conn.getresponse()
        self.assertEqual(response.status,200)
        self.assertEqual(response.getheader("Content-Type"),"text/event-stream")
        def frame():
            event = response.readline()
            self.assertTrue(event.startswith(b"data: "))
            self.assertEqual(response.readline(),b"\n")
            data = json.loads(event[6:])
            self.assertEqual(data["total"],1)
            box = data["items"][0]
            self.assertEqual(box["id"],"CH-04")
            for node in box["nodes"]:
                if node["status"]=="离线":
                    self.assertIsNone(node.get("observedAt"))
                    self.assertIsNone(node["load"])
                else:
                    self.assertEqual(data["observedAt"],node["observedAt"])
            return data["observedAt"],box
        first,a = frame()
        second,b = frame()
        self.assertGreater(second,first)
        self.assertNotEqual([n["load"] for n in a["nodes"]],[n["load"] for n in b["nodes"]])
        self.assertGreater(len({n["load"]["cpu"] for n in b["nodes"]}),1)
        self.call("POST","/nodes/power",{"ids":["CH-04-02"],"action":"下电"})
        _,off = frame()
        self.assertIsNone(off["nodes"][0]["load"])
        self.assertEqual(off["nodes"][0]["status"],"离线")
        self.call("POST","/auth/logout",{})
        self.assertEqual(response.readline(),b"")

    def test_shared_admin(self):
        headers = {"X-Gouxu-Shared-Admin":"1"}
        self.call("GET", "/components", expected=401, Cookie="", **headers)
        for path in ("/chassis?scope=host", "/nodes/local/diagnostics", "/chassis/stream?scope=host"):
            self.call("GET", path, expected=403, **headers)
        self.assertTrue(self.call("GET", "/chassis", **headers)["canSimulate"])
        data = self.call("GET", "/components/cmp-1", **headers)
        data.update(identifier="shared-test", name="共享测试")
        draft = {"mode":"draft", "component":data, "version":dict(data["versions"][0], image="")}
        path = "/components/" + self.call("POST", "/components", draft, **headers)["id"]
        self.assertEqual(self.call("GET", path)["owner"], "共享管理员")
        self.call("PATCH", path, dict(data, name="管理员更新"))
        self.assertEqual(self.call("GET", path, **headers)["updatedBy"], "ZimaStraw")
        self.call("POST", path+"/action", {"action":"trash"}, **headers)
        item = self.call("GET", path)
        self.assertTrue(item["trashed"])
        self.assertEqual(item["events"][0]["operator"], "共享管理员")
        upload = {**headers,"Content-Type":"application/octet-stream","X-File-Name":"shared.tar"}
        self.call("POST", "/component-images", b"example", **upload)
        with (self.dir/"images"/"reserved").open("wb") as f:
            f.truncate(1024**3)
        self.call("POST", "/component-images", b"over-quota", 507, **upload)

    def test_components(self):
        self.assertEqual(len(self.call("GET", "/devices")), 201)
        catalog = self.call("GET", "/components")
        self.assertTrue(catalog["categories"])
        self.call("PATCH", "/components/cmp-4", {},403)
        data = self.call("GET", "/components/cmp-1")
        data.update(identifier="example-test", name="测试组件", category="时域分析")
        version = data["versions"][0]
        self.call("POST", "/components", {"component":data, "mode":"register", "version":dict(version, cpuLimit=1)},400)
        path = "/components/"+self.call("POST","/components",{
            "component":data, "version":dict(version,image="",inputs=[]), "mode":"draft"})["id"]
        self.call("POST","/components",{k:data[k] for k in ("identifier","name","category","arch","os","description")},409)
        self.call("PATCH", path, dict(data, name="修改组件",category="数据清洗"))
        draft = self.call("GET",path)
        self.assertEqual(draft["categoryPath"],"数据处理 / 数据清洗")
        current = path+"/versions/"+draft["versions"][0]["id"]
        self.call("POST",current+"/activate",{},400)
        self.call("PATCH",current,version)
        self.assertEqual(self.call("GET",path)["status"], "待激活")
        self.call("POST",current+"/activate",{})
        self.call("POST",path+"/versions",dict(version,name=" "+version["name"]+" "),409)
        created = self.call("POST",path+"/versions",dict(version,name="v2",cpuRequest=7))
        self.assertNotEqual(self.call("GET",path)["version"],"v2")
        self.call("POST",path+"/versions/"+created["id"]+"/activate",{})
        active = self.call("GET",path)
        self.assertFalse(active["draft"])
        self.assertEqual(active["version"],"v2")
        self.assertEqual(active["config"],"7C/12GiB")
        for action in ("disable","enable","trash"):
            self.call("POST",path+"/action",{"action":action})
        self.call("PATCH",path,data,409)
        self.call("POST",path+"/action",{"action":"restore"})
        self.assertEqual(self.call("GET",path)["events"][0]["action"],"恢复组件")

    def test_image_and_registration(self):
        def upload(name, data, status=200):
            return self.call("POST","/component-images",data,status,**{
                "Content-Type":"application/octet-stream","X-File-Name":name})
        upload("bad.exe",b"test",400)
        upload("empty.tar",b"",400)
        upload("..%2Fbad.tar",b"test",400)
        image = upload("test.tar.gz", b"abc\x00def")["image"]
        self.assertEqual((self.dir/"images"/image.split("/")[2]).read_bytes(), b"abc\x00def")
        item = self.call("GET","/components/cmp-1")
        item["identifier"]="registration"
        version = dict(item["versions"][0],imageSource="local",image=image)
        body = {"mode":"register","component":item,"version":version}
        self.call("POST","/components",dict(body,version=dict(version,outputs=[])),400)
        self.call("POST","/components",dict(body,component=dict(item,deviceIds=["bad"])),400)
        path = "/components/"+self.call("POST","/components",body)["id"]
        self.assertEqual(self.call("GET",path)["status"], "待激活")

    def test_chains(self):
        initial = self.call("GET","/chains")["newThisMonth"]
        body = dict(name="测试链路",identifier="test",scene="故障诊断",object="电机",capability="振动分析",description="")
        path = "/chains/"+self.call("POST","/chains",body)["id"]
        self.call("POST","/chains",body,409)
        self.assertEqual(self.call("GET","/chains")["newThisMonth"], initial+1)
        self.call("PATCH",path,{"nodes":[]},400)
        nodes = [dict(label="采集",kind="capture",input="in",output="out")]
        self.call("PATCH",path,{"nodes":nodes})
        self.call("PATCH",path,dict(name="测试更新",public=True,tags=["更新"],description="",autoRebuild=1))
        self.call("POST",path+"/action",{"action":"trash"})
        self.assertEqual(self.call("GET","/chains")["newThisMonth"],initial)
        self.call("PATCH",path,{"nodes":nodes},409)
        self.call("POST",path+"/action",{"action":"restore"})
        item = self.call("GET",path)
        self.assertEqual(item["nodes"],nodes)
        self.assertEqual(len(item["events"]),5)
        self.call("POST",path+"/action",{"action":"deploy"},501)


if __name__ == "__main__":
    unittest.main(verbosity=2)
