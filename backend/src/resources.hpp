#pragma once
#include "monitoring.hpp"
#include "inventory.hpp"

namespace cloud {
inline string lower(string value) {
    for (auto& c : value) c = char(std::tolower(static_cast<unsigned char>(c)));
    return value;
}

inline Json chassis(Store& db, const Request& req) {
    auto param = [&](const string& key, string fallback = "") {
        return req.has_param(key) ? req.get_param_value(key) : fallback;
    };
    int page = positive(param("page","1"), 1000000), size = positive(param("pageSize","10"), 100);
    auto key = param("field","ip"), keyword = lower(trim(param("keyword")));
    auto status = param("status"), kind = param("kind"), alerts = param("alertsOnly","false");
    const auto scope = param("scope","inventory"), focus = param("focusNode");
    check(among(scope,{"inventory","host"}) && among(key,{"ip","node","chassis"}) &&
          among(status,{"","离线","在线","异常"}) && among(alerts,{"true","false"}), "筛选参数无效");
    const bool hostOnly = scope=="host";
    const auto nowMs = millisecondsNow();
    auto inventory = hostOnly ? Json::array({hostInventory(db.latestSample(nowMs),nowMs)}) : db.list("chassis");
    const bool example = !hostOnly && !inventory.empty() && inventory.front().value("source","example")=="example";
    std::vector<const Json*> matches;
    std::set<string> kinds;
    int online = 0, count = 0;
    int64_t cores = 0, gpus = 0;
    double memory = 0;
    for (auto& box : inventory) {
        if (example && db.examples && box.value("source","example")=="example") demo::refresh(box,demo::tick(nowMs));
        cores += box["cores"].get<int>();
        memory += box["memoryGB"].get<double>();
        if (box["gpus"].is_number()) gpus += box["gpus"].get<int>();
        const bool matchesBox = key=="chassis" && lower(box["id"]).find(keyword)!=string::npos;
        bool match = status.empty() && kind.empty() && alerts=="false" && (keyword.empty() || matchesBox);
        bool focused = false;
        for (auto& board : box["nodes"]) {
            applyFreshness(board,nowMs);
            kinds.insert(board["kind"].get<string>());
            ++count;
            if (board["status"] == "在线") ++online;
            if (!focus.empty() && board["id"]==focus) focused = true;
            // 同一节点必须同时满足所有条件。命中后仍返回整台机箱的所有槽位。
            if ((!status.empty() && board["status"] != status) || (!kind.empty() && board["kind"] != kind)
                || (alerts == "true" && board["status"] == "在线")) continue;
            if (key=="chassis" ? matchesBox : lower(board[key=="node"?"name":"ip"]).find(keyword)!=string::npos)
                match = true;
        }
        if (!match) continue;
        if (focused) page = int(matches.size())/size+1;
        matches.push_back(&box);
    }
    check(kind.empty() || kinds.count(kind),"节点类型无效");
    Json items = Json::array();
    for (size_t i=(page-1)*size; i<matches.size() && i<size_t(page*size); ++i) items.push_back(*matches[i]);
    Json summary = {{"total",count},{"online",online},{"abnormal",count-online},{"cores",cores},
                    {"memoryTB",std::round(memory*1000.0/1024)/1000},{"gpus",hostOnly?Json(nullptr):Json(gpus)}};
    Json result = {{"items",std::move(items)},{"total",matches.size()},{"page",page},{"kinds",kinds},
        {"source",hostOnly?"host":example?"example":"inventory"},{"canSimulate",example && db.examples}};
    if (example && db.examples) result["observedAt"] = demo::tick(nowMs);
    if (hostOnly) {
        const auto& host = inventory.front();
        result["observedAt"] = host.at("observedAt");
        summary["load"] = host.at("nodes").front().at("load");
        summary["freeGB"] = host.at("freeGB");
    }
    result["summary"] = summary;
    return result;
}

inline Json power(Store& db, const Json& body, const string& user) {
    check(db.examples,"当前清单只读，未接入电源控制",403);
    auto action = field(body,"action");
    const auto& ids = body.at("ids");
    check(among(action,{"上电","下电","复位"}) && ids.is_array() && !ids.empty(),"操作参数无效");
    std::set<string> remaining;
    for (const auto& id : ids) {
        check(id!="local","主机监测为只读",403);
        check(id.is_string() && remaining.insert(id.get<string>()).second,"节点 ID 无效或重复");
    }
    auto inventory = db.list("chassis");
    for (auto& box : inventory) {
        bool changed = false;
        for (auto& board : box["nodes"]) {
            if (!remaining.erase(board["id"].get<string>())) continue;
            check(board.value("source","example")=="example","仅示例节点可模拟电源操作",403);
            check((action == "上电") == (board["status"] == "离线"),
                  "节点状态已变化，只有离线节点可上电，运行中的节点可下电或复位",409);
            // 本地环境只写入模拟电源状态，不向任何物理节点发送指令。
            board["status"] = action == "下电" ? "离线" : "在线";
            board["load"] = action == "下电" ? Json(nullptr) : Json{{"cpu",4},{"memory",12},{"gpu",0}};
            if (action=="下电") board.erase("startedAt");
            else board["startedAt"] = demo::tick(millisecondsNow());
            board["updatedBy"] = user;
            changed = true;
        }
        if (changed) db.save("chassis",box);
    }
    check(remaining.empty(),"包含无效的节点 ID");
    return {{"ok",true}};
}

inline Json diagnostics(Store& db, const string& id, const string& range) {
    check(among(range,{"15m","1h","24h"}),"时间范围无效");
    if (id=="local") return hostDiagnostics(db,range);
    const auto nowMs = millisecondsNow();
    auto inventory = db.list("chassis");
    for (const auto& box : inventory) for (size_t i=0; i<box["nodes"].size(); ++i) {
        const auto& original = box["nodes"][i];
        if (original["id"]!=id) continue;
        const bool example = original.value("source","example")=="example";
        const bool simulate = example && db.examples;
        auto chassis = box;
        if (simulate) demo::refresh(chassis,demo::tick(nowMs));
        auto node = chassis["nodes"][i];
        chassis.erase("nodes");
        applyFreshness(node,nowMs);
        Json result = {{"source",example?"example":"inventory"},{"board",node},{"identifier",id},
            {"chassis",chassis},{"activated",node["status"]!="离线"},{"canSimulate",example && db.examples},
            {"observedAt",node.contains("observedAt")?node["observedAt"]:Json(nullptr)},
            {"times",Json::array()},{"series",Json::array()},{"sensors",Json::array()}};
        if (simulate) {
            // 已初始化的示例库也可读取硬件档案，不覆盖机箱状态和操作记录。
            static const auto profiles = fixture("node-details");
            const auto kind = node.at("kind").get<string>();
            if (profiles.contains(kind)) {
                result.update(profiles.at(kind));
                // 按实际装配的节点数分配机箱容量，避免节点合计超过机箱总量。
                const auto count = box["nodes"].size();
                const auto cores = box.at("cores").get<int>() / count;
                const auto memory = box.at("memoryGB").get<int>() / count;
                result["processor"] = result.at("processor").get<string>() + " · " + std::to_string(cores) + "核";
                result["hardware"] = std::to_string(memory) + "GB 内存 · " + result.at("hardware").get<string>();
            }
            if (profiles.contains(id)) result.update(profiles.at(id));
        }
        for (auto key : nodeInfoFields)
            if (node.contains(key)) result[key] = node.at(key);
        if (!example || (simulate && result["activated"]==true)) {
            auto rows = loadHistory(db,range,nowMs,id,result,simulate ? &original : nullptr);
            result["sensorGroup"]="硬件健康";
            result["sensors"]=Json::array({indicator(rows,"temperature","板卡温度","°C"),
                indicator(rows,"voltage","供电电压","V"),indicator(rows,"current","工作电流","A")});
            if (simulate) {
                static const auto specs = fixture("sensors");
                for (auto& sensor : result["sensors"]) for (const auto& spec : specs) {
                    if (sensor["name"]!=spec["name"]) continue;
                    for (auto key : {"domain","limit","normalBand"})
                        if (spec.contains(key)) sensor[key] = spec[key];
                }
            }
        }
        return result;
    }
    throw ApiError(404,"节点不存在");
}
}
