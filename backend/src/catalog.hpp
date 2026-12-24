#pragma once
#include "database.hpp"
#include <unicode/uchar.h>
#include <unicode/utf8.h>

namespace cloud {
inline string categoryPath(const Store& db, const string& category) {
    for (const auto& group : db.categories)
        for (const auto& child : group.at("children"))
            if (child == category) return group.at("label").get<string>() + " / " + category;
    throw ApiError(400,"请选择有效的组件分类");
}

inline Json catalog(Store& db) {
    auto items = db.list("components");
    for (auto& item : items) {
        for (auto key : {"versions","events","device","deviceIds","created","creator","visibility","updatedBy"})
            item.erase(key);
    }
    return {{"categories",db.categories},{"items",items}};
}

inline void basicInfo(Store& db, Json& item, const Json& body) {
    auto name = field(body,"name");
    int i=0, length=0;
    while (i < int(name.size())) {
        UChar32 c;
        U8_NEXT(name.data(), i, int(name.size()), c);
        length += U16_LENGTH(c);
        check(length <= 50 && (c == '-' || c == '_' || (U_GET_GC_MASK(c) & (U_GC_L_MASK | U_GC_N_MASK))),
              "组件名称限 50 字，仅支持文字、数字、中划线及下划线");
    }
    auto category = field(body,"category");
    categoryPath(db,category);
    check(among(body.at("arch"),{"x86_64","ARM64","RISC-V"}) &&
          among(body.at("os"),{"Ubuntu（Linux）","Windows Server 2022","Debian（Linux）","Kylin（Linux）"}),
          "组件运行架构或操作系统无效");
    item.update({{"name",name},{"identifier",identifier(body)},{"category",category},
        {"os",body.at("os")},{"arch",body.at("arch")},{"description",field(body,"description",false,4096)}});
}

inline void devices(const Store& db, Json& item, const Json& input) {
    auto& ids = input.at("deviceIds");
    check(among(input.at("visibility"),{"平台公开","仅本项目"}) && ids.is_array() && !ids.empty() &&
          ids.size() <= db.devices.size(),"请选择可见范围和适配设备");
    string label;
    std::set<string> unique;
    for (const auto& key : ids) {
        const auto it = std::find_if(db.devices.begin(), db.devices.end(), [&](const Json& device){
            return device.at("id") == key;
        });
        check(it != db.devices.end() && unique.insert(key.get<string>()).second,"设备无效或重复");
        if (!label.empty()) label += "、";
        label += it->at("manufacturer").get<string>() + " " + it->at("model").get<string>() +
                 " " + it->at("type").get<string>();
    }
    item["device"] = label;
    item["deviceIds"] = ids;
    item["visibility"] = input.at("visibility");
}

// 注册、编辑、激活共用校验。仅保存草稿时允许配置未填完，始终只写入白名单字段。
inline Json versionInput(const Store& db, const Json& item, const Json& data, const string& id, bool draft = false) {
    auto name = field(data,"name");
    for (const auto& other : item.at("versions"))
        check(other.at("id") == id || other.at("name") != name,"版本号已存在",409);
    auto image = field(data,"image",!draft,2048);
    const bool local = image.rfind("local://",0)==0;
    const bool url = image.rfind("https://",0)==0 || image.rfind("http://",0)==0;
    auto source = data.value("imageSource",local?"local":url?"url":"registry");
    check(among(source,{"registry","local","url"}),"镜像来源无效");
    if (!image.empty()) {
        check((source=="local")==local && (source=="url")==url,"镜像来源与地址不匹配");
        if (local) {
            const string key = image.substr(8,32);
            check(std::regex_match(key,std::regex("[0-9a-f]{32}")) && image.size()>41 && image[40]=='/' &&
                  fs::is_regular_file(db.directory/"images"/key),"请先上传本地镜像包");
        } else {
            check(image.find_first_of(" \t\r\n")==string::npos &&
                  (url ? std::regex_match(image,std::regex("https?://[^/]+(/.*)?")) : image.find("://")==string::npos),
                  "请填写有效的镜像地址");
        }
    }
    check(data.at("accelerator").is_boolean(),"加速资源配置无效");
    Json version = {{"name",name},{"description",field(data,"description",false,4096)},
        {"image",image},{"imageSource",source},{"architecture",item.at("arch")},{"accelerator",data.at("accelerator")}};
    for (string key : {"cpu","memory"}) {
        auto& request = data.at(key+"Request");
        auto& limit = data.at(key+"Limit");
        check(request.is_number() && limit.is_number() && request>=0 && limit>=0 &&
              (draft || (request>0 && limit>=request)),"资源配额需大于 0，且 limit 不小于 request");
        version[key+"Request"] = request;
        version[key+"Limit"] = limit;
    }
    auto count = data.value("acceleratorCount",Json(1));
    auto type = data.value("acceleratorType","GPU");
    auto mode = data.value("acceleratorMode","整卡独占");
    check(among(type,{"GPU","NPU"}) && among(mode,{"整卡独占","共享切分"}) && count.is_number_integer() &&
          count >= 0 && (draft || data.at("accelerator")==false || count>0),"请检查加速卡类型、模式和卡数");
    version["acceleratorType"] = type;
    version["acceleratorMode"] = mode;
    version["acceleratorCount"] = count;
    for (string key : {"inputs","outputs"}) {
        const auto& ports = data.at(key);
        check(ports.is_array() && ports.size()<=256 && (draft || !ports.empty()),"请至少配置一个输入端口和一个输出端口");
        std::set<string> unique;
        version[key] = Json::array();
        for (const auto& port : ports) {
            const auto portName = field(port,"name",!draft);
            check(draft || unique.insert(portName).second,"同一方向的端口名称不能重复");
            version[key].push_back({{"name",portName},{"format",field(port,"format",!draft)},
                                    {"description",field(port,"description",false,2048)}});
        }
    }
    return version;
}

inline void summarize(Json& item, const Json& version) {
    std::ostringstream config;
    if (version.at("cpuRequest")>0 && version.at("memoryRequest")>0) {
        config << version.at("cpuRequest").get<double>() << "C/" << version.at("memoryRequest").get<double>() << "GiB";
        if (version.at("accelerator")==true) config << "/" << version.at("acceleratorType").get<string>() << "加速";
    } else config << "—";
    item["config"] = config.str();
}

inline Json createComponent(Store& db, const Json& body, const string& user) {
    const bool registration = body.contains("mode") || body.contains("component") || body.contains("version");
    if (registration) check(among(body.at("mode"),{"draft","register"}),"注册方式无效");
    const bool draft = !registration || body.at("mode") == "draft";
    const auto& input = registration ? body.at("component") : body;
    auto id = randomHex();
    Json item = {{"id",id},{"owner",user},{"creator",user},{"created",now().substr(0,16)},
        {"source","项目自研"},{"draft",draft},{"trashed",false},{"status",draft?"草稿":"待激活"},
        {"versions",Json::array()},{"events",Json::array()},{"version",""},{"config","—"},
        {"visibility","平台公开"},{"device","—"},{"deviceIds",Json::array()}};
    basicInfo(db,item,input);
    if (registration) {
        devices(db,item,input);
        const auto& data = body.at("version");
        check(data.at("architecture") == item["arch"] && data.contains("imageSource"),"部署配置无效");
        if (!draft && data.at("accelerator")==true)
            check(data.contains("acceleratorCount"),"请填写加速卡数");
        auto version = versionInput(db,item,data,"",draft);
        version.update({{"id",randomHex()},{"creator",user},{"created",item["created"]}});
        summarize(item,version);
        item["versions"].push_back(version);
    }
    record(item,draft?"保存草稿":"注册组件",user);
    db.save("components",item);
    return {{"id",id}};
}

inline Json changeComponent(Store& db, const string& id, const string& operation,
                            const string& versionId, const Json& body, const string& user) {
    auto item = db.get("components",id);
    check(item["source"]!="平台内置","内置组件由平台维护",403);
    Json result = {{"ok",true}};
    string event;
    if (operation=="action") {
        auto op = field(body,"action");
        if (op=="restore" && item["trashed"]==true) { item["trashed"]=false; event="恢复组件"; }
        else if (op=="trash" && item["trashed"]==false) { item["trashed"]=true; event="删除组件"; }
        else if (op=="disable" && item["trashed"]==false && item["status"]=="已启用") {
            item["status"]="已停用"; event="停用组件";
        } else if (op=="enable" && item["trashed"]==false && item["status"]=="已停用") {
            item["status"]="已启用"; event="启用组件";
        } else throw ApiError(409,"当前状态无法执行此操作");
    } else {
        check(item["trashed"]==false,"请先恢复组件",409);
        if (operation=="basic") {
            basicInfo(db,item,body);
            event="编辑基本信息";
        } else {
            auto& versions = item["versions"];
            auto it = std::find_if(versions.begin(),versions.end(),[&](const Json& v){return v.at("id")==versionId;});
            check(versionId.empty() || it!=versions.end(),"找不到该版本",404);
            if (operation=="activate") {
                check(it->at("name")!=item["version"],"该版本已激活",409);
                versionInput(db,item,*it,versionId);
                item["version"]=it->at("name");
                item["status"]="已启用";
                item["draft"]=false;
                summarize(item,*it);
                event="激活版本 "+it->at("name").get<string>();
            } else {
                bool create = versionId.empty();
                auto version = versionInput(db,item,body,versionId);
                auto name = version.at("name").get<string>();
                if (create) {
                    version.update({{"id",randomHex()},{"creator",user},{"created",now().substr(0,16)}});
                    versions.insert(versions.begin(),version);
                } else {
                    if (item["version"]==it->at("name")) item["version"]=name;
                    it->update(version);
                }
                if (item["version"]=="" || item["version"]==name) summarize(item,version);
                if (item["draft"]==true) { item["draft"]=false; item["status"]="待激活"; }
                event = (create?"新建版本 ":"编辑版本 ")+name;
                result = create ? versions.front() : *it;
            }
        }
    }
    record(item,event,user);
    db.save("components",item);
    return result;
}
}
