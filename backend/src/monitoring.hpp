#pragma once
#include "simulation.hpp"

namespace cloud {
inline double gib(uint64_t bytes) {
    return std::round(bytes * 100.0 / (1ULL << 30))/100.0;
}
inline string gibText(const Json& bytes) {
    std::ostringstream text;
    text << gib(bytes.get<uint64_t>()) << " GiB";
    return text.str();
}

inline Json hostInventory(const Json& sample, int64_t nowMs) {
    const bool fresh = !sample.is_null() && nowMs - sample.at("at").get<int64_t>() <= 12000;
    Json load = nullptr;
    if (fresh) load = {{"cpu",sample.at("cpu")},{"memory",sample.at("memory")},{"disk",sample.at("disk")}};
    Json node = {{"id","local"},{"slot",1},{"name","localhost"},{"kind","后端主机"},{"ip","127.0.0.1"},
                 {"status",fresh?"在线":"离线"},{"load",load},{"source","host"}};
    const auto cores = sysconf(_SC_NPROCESSORS_ONLN);
    return {{"id","LOCAL"},{"model","C++ 服务所在主机"},{"slots",1},{"cores",std::max(0L,cores)},
        {"memoryGB",sample.is_null()?0.0:gib(sample.at("memoryBytes").get<uint64_t>())},
        {"gpus",nullptr},{"nodes",Json::array({node})},{"source","host"},
        {"observedAt",sample.is_null()?Json(nullptr):sample.at("at")},
        {"diskGB",sample.is_null()?0.0:gib(sample.at("diskBytes").get<uint64_t>())},
        {"freeGB",fresh ? Json(gib(sample.at("freeBytes").get<uint64_t>())) : Json(nullptr)}};
}

// 每个可选指标有自己的时间戳。缺测不补零，最后一次采样无读数时保留历史并标示缺测。
inline Json indicator(const Json& rows, const string& key, const string& name, const string& unit) {
    Json values = Json::array(), times = Json::array();
    double low=0, high=0;
    for (const auto& row : rows) {
        if (!row.contains(key)) continue;
        const double value = row.at(key);
        if (values.empty()) low = high = value;
        low = std::min(low,value);
        high = std::max(high,value);
        values.push_back(value);
        times.push_back(row.at("at"));
    }
    const auto margin = std::max((high-low)*0.15,unit=="V"?0.02:0.1);
    return {{"name",name},{"unit",unit},{"values",values},{"times",times},
        {"current",!rows.empty() && rows.back().contains(key)},
        {"domain",unit=="%" ? Json::array({0,100}) : Json::array({low-margin,high+margin})}};
}

inline Json loadHistory(Store& db, const string& range, int64_t nowMs, const string& id, Json& result,
                        const Json* simulatedNode = nullptr) {
    const int minutes = range=="15m"?15:range=="1h"?60:1440;
    int64_t bucketMs = 3000;
    Json rows;
    if (simulatedNode) {
        bucketMs = minutes==15 ? 15000 : minutes==60 ? 60000 : 300000;
        rows = demo::Signal(*simulatedNode).history(demo::tick(nowMs),minutes,bucketMs);
    } else {
        rows = db.history(nowMs-minutes*60000LL, nowMs, bucketMs,id);
    }
    Json times = Json::array(), series = Json::array();
    if (!rows.empty()) {
        for (const auto& row : rows) times.push_back(row.at("at"));
        for (auto key : {"cpu","memory","disk"}) {
            Json values = Json::array();
            for (const auto& row : rows) values.push_back(row.at(key));
            series.push_back({{"label",string(key)=="cpu"?"CPU":string(key)=="memory"?"内存":"磁盘"},{"values",values}});
        }
    }
    result["times"] = std::move(times);
    result["series"] = std::move(series);
    result["bucketMs"] = bucketMs;
    return rows;
}

inline Json hostDiagnostics(Store& db, const string& range) {
    const int64_t nowMs = millisecondsNow();
    const auto last = db.latestSample(nowMs);
    check(!last.is_null(),"尚未采集到主机指标",503);
    const auto box = hostInventory(last,nowMs);
    const auto node = box.at("nodes").front();
    Json result;
    auto rows = loadHistory(db,range,nowMs,"",result);
    bool battery = last.contains("batteryPercent") || last.contains("voltage") || last.contains("current");
    Json sensors;
    if (battery) {
        sensors = Json::array({indicator(rows,"batteryPercent","电池电量","%"),indicator(rows,"voltage","电池电压","V"),
            indicator(rows,"current","电池电流","A")});
    } else {
        sensors = Json::array({indicator(rows,"load1","1 分钟负载",""),indicator(rows,"load5","5 分钟负载",""),
            indicator(rows,"load15","15 分钟负载","")});
    }
    struct utsname system{};
    uname(&system);
    string os = string(system.sysname)+" "+system.release, processor = system.machine;
#ifdef __APPLE__
    os = "macOS " + systemInfo("kern.osproductversion");
    const auto model = systemInfo("machdep.cpu.brand_string");
    if (!model.empty()) processor = model;
#endif
    const string hardware = gibText(last.at("memoryBytes"))+" 内存 · 数据卷 "+gibText(last.at("diskBytes"))+
                            " · 可用 "+gibText(last.at("freeBytes"));
    result.update({{"source","host"},{"board",node},{"identifier",node.at("id")},{"activated",node.at("status")=="在线"},
        {"os",os},{"processor",processor},{"cores",box.at("cores")},{"hardware",hardware},{"observedAt",last.at("at")},
        {"sensorGroup",battery?"电池监测":"系统平均负载"},{"sensors",sensors}});
    return result;
}
}
