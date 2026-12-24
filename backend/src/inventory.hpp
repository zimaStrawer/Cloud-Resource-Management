#pragma once
#include "host.hpp"

namespace cloud {
inline constexpr const char* nodeInfoFields[] = {"identifier", "processor", "os", "accelerator", "hardware", "updatedBy"};

// 仅首次登记真实设备。清单描述硬件与槽位，负载、在线状态只接受采集端上报。
inline void registerInventory(Store& db) {
    const auto path = env("CRM_INVENTORY_FILE");
    if (path.empty()) return;
    check(!db.examples,"真实清单与示例初始化不可同时启用");
    db.transaction([&] {
        auto existing = db.list("chassis");
        if (!existing.empty()) {
            check(existing.front().value("source","example")=="inventory","当前库已有示例机箱，请为真实清单指定独立的 CRM_DATA_DIR");
            return Json();
        }
        std::ifstream input(path);
        check(bool(input),"无法读取 CRM_INVENTORY_FILE");
        auto inventory = Json::parse(input);
        check(inventory.is_array() && !inventory.empty(),"机箱清单应为非空数组");
        std::set<string> boxes, nodes;
        const std::regex pattern("[a-zA-Z0-9][a-zA-Z0-9._-]*");
        for (const auto& entry : inventory) {
            auto id = field(entry,"id",true,64);
            check(std::regex_match(id,pattern) && boxes.insert(id).second,"机箱 ID 无效或重复");
            const auto slots = entry.at("slots");
            check(slots.is_number_integer() && slots>0 && slots<=128,"槽位数无效");
            Json box = {{"id",id},{"source","inventory"},{"model",field(entry,"model")},{"slots",slots},
                        {"nodes",Json::array()}};
            for (auto key : {"cores","memoryGB","gpus"}) {
                auto value = entry.at(key);
                check(value.is_number_integer() && value>=0 && value<=1000000,"机箱容量无效");
                box[key] = value;
            }
            std::set<int> occupied;
            check(entry.at("nodes").is_array(),"请提供节点数组");
            for (const auto& item : entry.at("nodes")) {
                auto nodeId = field(item,"id",true,128);
                check(nodeId!="local" && std::regex_match(nodeId,pattern) && nodes.insert(nodeId).second,"节点 ID 无效或重复");
                auto slot = item.at("slot");
                check(slot.is_number_integer() && slot>0 && slot<=slots && occupied.insert(slot.get<int>()).second,"槽位无效或重复");
                box["nodes"].push_back({{"id",nodeId},{"name",field(item,"name")},{"slot",slot},
                    {"ip",field(item,"ip")},{"kind",field(item,"kind")},{"source","inventory"},
                    {"status","离线"},{"load",nullptr},{"observedAt",nullptr}});
                for (auto key : nodeInfoFields) {
                    if (!item.contains(key) || item.at(key).is_null()) continue;
                    auto value = field(item,key,false);
                    if (!value.empty()) box["nodes"].back()[key] = value;
                }
            }
            std::sort(box["nodes"].begin(),box["nodes"].end(),[](const Json& a,const Json& b){return a["slot"]<b["slot"];});
            db.save("chassis",box);
        }
        return Json();
    });
}

inline void applyFreshness(Json& node, int64_t nowMs) {
    if (node.value("source","example")!="inventory") return;
    if (node.at("observedAt").is_null() || nowMs-node.at("observedAt").get<int64_t>()>60000) {
        node["status"]="离线";
        node["load"]=nullptr;
    }
}

inline Json reportNode(Store& db, const string& id, const Json& body) {
    check(id!="local","主机指标只接受本机采集",403);
    Json load;
    for (auto key : {"cpu","memory","disk","gpu"}) {
        if (string(key)=="gpu" && !body.contains(key)) continue;
        check(body.contains(key) && body[key].is_number() && body[key]>=0 && body[key]<=100,
              string(key)+" 应为 0 至 100 的百分比");
        load[key]=std::round(body[key].get<double>()*10)/10;
    }
    auto inventory = db.list("chassis");
    for (auto& box : inventory) for (auto& node : box["nodes"]) {
        if (node["id"]!=id) continue;
        check(node.value("source","example")=="inventory","示例节点不能接收设备上报，请先登记真实清单",403);
        const auto at = millisecondsNow();
        Json sample = load;
        sample["at"] = at;
        for (auto key : {"temperature","voltage","current"}) {
            if (!body.contains(key)) continue;
            check(body[key].is_number() && std::abs(body[key].get<double>())<=1000000,"传感器数值无效");
            sample[key] = body[key];
        }
        node["observedAt"]=at;
        node["status"]=load["memory"]>=90?"异常":"在线";
        node["load"]=load;
        db.saveNodeSample(id,sample);
        db.save("chassis",box);
        return {{"id",id},{"observedAt",at}};
    }
    throw ApiError(404,"节点不存在");
}
}
