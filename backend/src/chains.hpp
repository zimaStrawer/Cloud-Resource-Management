#pragma once
#include "database.hpp"

namespace cloud {
inline Json listChains(Store& db) {
    auto rows = db.list("chains");
    auto month = now().substr(0,7);
    int count = 0;
    for (auto& row : rows) {
        row.erase("events");
        if (row["trashed"] == false && row["createdAt"].get<string>().substr(0,7) == month) ++count;
    }
    return {{"items",rows},{"newThisMonth",count},{"month",month}};
}

inline Json saveChain(Store& db, const string& id, bool action, const Json& body, const string& user) {
    Json item;
    string event;
    if (id.empty()) {
        check(!field(body,"name",false).empty(),"请填写链路名称");
        const auto scene = field(body,"scene"), capability = field(body,"capability");
        item = {{"id",randomHex()},{"identifier",identifier(body)},{"name",field(body,"name")},
            {"description",field(body,"description",false,4096)},{"scene",scene},{"object",field(body,"object")},
            {"capability",capability},{"tags",Json::array({scene,capability})},{"owner",user},{"createdAt",now()},
            {"updatedAt",now()},{"autoRebuild",0},{"public",false},{"trashed",false},{"versions",1},
            {"nodes",Json::array()},{"events",Json::array()}};
        event = "新建链路";
    } else {
        item = db.get("chains",id);
        if (action) {
            auto op = field(body,"action");
            if (op == "deploy") throw ApiError(501,"尚未接入部署平台");
            check((op=="trash" && item["trashed"]==false) || (op=="restore" && item["trashed"]==true),
                  "当前链路无法执行此操作",409);
            item["trashed"] = op == "trash";
            event = op == "trash" ? "移入回收站" : "恢复链路";
        } else if (item["trashed"] == true) throw ApiError(409,"请先恢复链路");
        else if (body.contains("nodes")) {
            auto& nodes = body.at("nodes");
            check(nodes.is_array() && !nodes.empty() && nodes.size()<=128, "请配置 1 至 128 个节点");
            item["nodes"] = Json::array();
            for (const auto& node : nodes) {
                check(among(node.at("kind"),{"capture","clean","extract","output"}),"节点类型无效");
                item["nodes"].push_back({{"label",field(node,"label")},{"kind",node.at("kind")},
                    {"input",field(node,"input")},{"output",field(node,"output")}});
            }
            event = "编辑拓扑节点";
        } else {
            auto& rebuild = body.at("autoRebuild");
            check(body.at("public").is_boolean() && rebuild.is_number_integer() && rebuild >= 0 &&
                rebuild <= 1000000 && body.at("tags").is_array(), "请检查公开范围、标签和自动重构次数");
            item["name"] = field(body,"name");
            item["description"] = field(body,"description",false,4096);
            item["public"] = body.at("public");
            item["autoRebuild"] = rebuild;
            item["tags"] = Json::array();
            std::set<string> seen;
            for (const auto& raw : body.at("tags")) {
                check(raw.is_string() && raw.get_ref<const string&>().size()<=128,"标签无效");
                auto tag = trim(raw.get<string>());
                if (!tag.empty() && seen.insert(tag).second) item["tags"].push_back(tag);
            }
            event = "编辑基本信息";
        }
    }
    record(item,event,user);
    db.save("chains",item);
    return action ? Json{{"ok",true}} : item;
}
}
