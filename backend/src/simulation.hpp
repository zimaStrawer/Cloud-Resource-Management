#pragma once
#include "host.hpp"

namespace cloud::demo {
// 同一节点、同一时间的读数固定。列表、详情和不同时间窗都使用服务器的 3 秒时钟。
constexpr int64_t interval = 3000;
constexpr double tau = 6.283185307179586;
inline int64_t tick(int64_t now) { return now - now % interval; }

inline double phase(const string& id) {
    unsigned seed = 0;
    for (unsigned char ch : id) seed = (seed * 131 + ch) % 65521;
    return (seed * 617 % 997) * (tau / 997);
}

struct Signal {
    double offset;
    bool stressed, persistent;
    int64_t started;

    explicit Signal(const Json& node)
        : offset(phase(node.at("id"))), stressed(node.at("status")=="异常"),
          persistent(node.at("slot")==10), started(node.value("startedAt",int64_t(0))) {}

    Json sample(int64_t at) const {
        auto wave = [&](int period, double shift = 0) {
            return std::sin(tau * (at % (period*1000)) / (period*1000.0) + offset + shift);
        };
        // 任务有长短两种周期。上电和复位后逐步恢复，磁盘使用量不随重启清零。
        const double ramp = std::clamp((at-started)/30000.0,0.0,1.0);
        const double work = wave(840) * 20 + wave(337,1) * 11 + wave(51,2) * 6;
        const int cpu = int(std::round(4 + ramp * (44 + work)));
        const int gpu = int(std::round(ramp * (42 + work * 0.66 + 14 * wave(590,3))));
        const int disk = int(std::round(39 + 15 * wave(21600) + 6 * wave(1210,2) + 2 * wave(154)));
        // 保留原有的常驻告警，其他高负载节点在 90% 附近波动，概览和筛选由状态汇总。
        const double memory = stressed
            ? (persistent ? 94 + 3 * wave(81) : 89 + 6 * wave(147,offset) + 2 * wave(52))
            : 55 + 16 * wave(1090,2) + 7 * wave(462,1) + 4 * wave(73);
        const int ram = int(std::round(12 + ramp * (memory-12)));
        const double temperature = std::round((35 + cpu * 0.28 + gpu * 0.18 + 4 * wave(430,1)) * 10) / 10;
        const double voltage = std::round((12.16 - cpu * 0.002 + 0.08 * wave(290) + 0.03 * wave(39)) * 100) / 100;
        const double current = std::round((1.2 + cpu * 0.036 + gpu * 0.033 + 0.2 * wave(61)) * 100) / 100;
        return {{"at",at},{"cpu",cpu},{"memory",ram},{"disk",disk},{"gpu",gpu},
                {"temperature",temperature},{"voltage",voltage},{"current",current}};
    }

    Json history(int64_t end, int minutes, int64_t step) const {
        Json rows = Json::array();
        const int64_t start = std::max<int64_t>(started,end - minutes*60000LL);
        // 对齐固定时间点，刷新时不重画旧数据。末尾附加最新一帧。
        if (start == started && start < end && start % step) rows.push_back(sample(start));
        for (auto at = (start+step-1)/step*step; at < end; at += step)
            rows.push_back(sample(at));
        rows.push_back(sample(end));
        return rows;
    }
};

inline void refresh(Json& box, int64_t at) {
    double work = 0;
    for (auto& node : box["nodes"]) {
        if (node["status"]=="离线") continue;
        auto reading = Signal(node).sample(at);
        work += reading["cpu"].get<int>() + reading["gpu"].get<int>();
        node["observedAt"] = at;
        node["status"] = reading["memory"] >= 90 ? "异常" : "在线";
        for (auto key : {"cpu","memory","gpu","disk"}) node["load"][key] = reading[key];
    }
    work /= 2 * std::max<size_t>(1,box["nodes"].size());
    const double air = std::sin((at%93000) * (tau/93000) + phase(box.at("id")));
    const int temperature = int(std::round((box.value("temperatureWarning",false)?34:22) + work*0.11 + air*1.5));
    box["temperature"] = temperature;
    box["temperatureWarning"] = temperature >= 38;
    box["fan"] = 10 * std::round((2700 + work*38 + temperature*54 + air*130)/10);
}
}
