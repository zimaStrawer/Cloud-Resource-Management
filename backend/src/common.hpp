#pragma once
#include <httplib.h>
#include <json.hpp>
#include <openssl/rand.h>
#include <algorithm>
#include <charconv>
#include <cmath>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <mutex>
#include <set>

namespace cloud {
using Json = nlohmann::json;
using std::string;
using httplib::Request;
using httplib::Response;
namespace fs = std::filesystem;

struct ApiError : std::runtime_error {
    int status;
    ApiError(int code, const string& message) : std::runtime_error(message), status(code) {}
};

inline void check(bool ok, const string& message, int status = 400) {
    if (!ok) throw ApiError(status, message);
}

inline string env(const char* name, string fallback = "") {
    const auto value = std::getenv(name);
    return value ? value : fallback;
}

inline string randomHex(size_t bytes = 16) {
    std::vector<unsigned char> buf(bytes);
    if (RAND_bytes(buf.data(), static_cast<int>(bytes)) != 1) throw std::runtime_error("随机数生成失败");
    string result;
    for (auto v : buf) {
        const char* hex = "0123456789abcdef";
        result += hex[v >> 4];
        result += hex[v & 15];
    }
    return result;
}

inline string now() {
    // 接口日期和「本月」统一按北京时间生成，和宿主机时区无关。
    auto time = std::time(nullptr) + 8 * 3600;
    std::tm local{};
    gmtime_r(&time, &local);
    char result[20];
    std::strftime(result, sizeof(result), "%Y-%m-%d %H:%M:%S", &local);
    return result;
}

inline string trim(const string& s) {
    auto first = s.find_first_not_of(" \t\n\r");
    if (first == string::npos) return "";
    return s.substr(first, s.find_last_not_of(" \t\n\r") - first + 1);
}

inline string field(const Json& data, const string& key, bool required = true, size_t max = 256) {
    check(data.contains(key) && data.at(key).is_string(), "缺少文本字段 " + key);
    string s = trim(data.at(key).get<string>());
    check((!required || !s.empty()) && s.size() <= max && s.find('\0') == string::npos,
          "请检查字段 " + key + " 的内容和长度");
    return s;
}

inline string identifier(const Json& data) {
    auto value = field(data, "identifier",true,320);
    static const std::regex pattern("[a-zA-Z0-9][a-zA-Z0-9._-]*");
    check(std::regex_match(value, pattern), "标识应以字母或数字开头，仅支持字母、数字、点、下划线和中划线");
    return value;
}

inline int positive(const string& s, int maximum) {
    int number = 0;
    auto result = std::from_chars(s.data(), s.data() + s.size(), number);
    check(result.ec == std::errc() && result.ptr == s.data()+s.size() &&
          number > 0 && number <= maximum, "数字参数超出范围");
    return number;
}

inline bool among(const Json& value, std::initializer_list<const char*> choices) {
    return std::any_of(choices.begin(), choices.end(), [&](auto choice){ return value == choice; });
}

inline Json fixture(const string& name) {
    std::ifstream input("seed/" + name + ".json");
    if (!input) throw std::runtime_error("无法打开 seed/" + name + ".json，请从 backend 目录启动");
    return Json::parse(input);
}

inline void record(Json& item, const string& action, const string& user) {
    auto at = now();
    item["updatedBy"] = user;
    if (item.contains("updatedAt")) {
        item["updatedAt"] = at;
        item["updated"] = at.substr(0,10);
    } else item["updated"] = at.substr(0,16);
    Json event = {{"id",randomHex()}, {"action",action}, {"at",at}, {"operator",user}};
    auto& events = item.at("events");
    events.insert(events.begin(), event);
}
}
