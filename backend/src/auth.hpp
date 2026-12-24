#pragma once
#include "database.hpp"
#include <openssl/evp.h>
#include <openssl/crypto.h>

namespace cloud {
class Auth {
    using Clock = std::chrono::steady_clock;
    std::mutex mutex;
    std::map<string, Clock::time_point> sessions;
    std::vector<Clock::time_point> failures;
    string salt, digest;
    const bool secure = env("CRM_SECURE_COOKIE") == "1";

    static string derive(const string& password, const string& salt) {
        unsigned char key[32];
        if (!PKCS5_PBKDF2_HMAC(password.data(), int(password.size()),
            reinterpret_cast<const unsigned char*>(salt.data()), int(salt.size()),
            600000, EVP_sha256(), sizeof(key), key)) throw std::runtime_error("无法生成密码摘要");
        unsigned char text[45];
        int length = EVP_EncodeBlock(text, key, sizeof(key));
        return string(reinterpret_cast<char*>(text),length);
    }
    static string token(const Request& req) {
        std::istringstream cookies(req.get_header_value("Cookie"));
        string part;
        while (std::getline(cookies,part,';')) {
            part = trim(part);
            if (part.compare(0,12,"crm_session=") == 0) return part.substr(12);
        }
        return "";
    }
    void cookie(Response& res, const string& sid) const {
        res.set_header("Set-Cookie", "crm_session=" + sid + "; Path=/api; HttpOnly; SameSite=Lax; Max-Age=" +
                       (sid.empty() ? "0" : "28800") + (secure ? "; Secure" : ""));
    }
public:
    const string user = "ZimaStraw";
    Json profile() const { return {{"username","admin"},{"displayName",user}}; }
    explicit Auth(Store& db) {
        const auto password = env("CRM_ADMIN_PASSWORD");
        const auto demo = env("CRM_LOCAL_DEMO_PASSWORD");
        if (!demo.empty()) {
            if (secure || !password.empty() || !env("CRM_DATA_DIR").empty())
                throw std::runtime_error("本地演示不能与正式账号、独立数据目录或安全 Cookie 同时启用");
            // 演示口令只存在于本次开发进程，复用完整登录逻辑，不覆盖 SQLite 中的管理员。
            salt = randomHex();
            digest = derive(demo, salt);
            std::cout << "本地演示已开启，登录页会预填账号和密码。请勿对外转发此服务。" << std::endl;
            return;
        }
        std::tie(salt,digest) = db.credentials();
        if (salt.empty() || !password.empty()) {
            if (!password.empty() && (password.size() < 12 || password.size() > 256))
                throw std::runtime_error("CRM_ADMIN_PASSWORD 长度应为 12 至 256 字节");
            const auto initial = password.empty() ? randomHex(10) : password;
            salt = randomHex();
            digest = derive(initial, salt);
            db.setCredentials(salt,digest);
            if (password.empty()) std::cout << "首次初始化 admin，随机密码仅显示此次：" << initial << std::endl;
        }
    }
    bool valid(const Request& req) {
        std::lock_guard guard(mutex);
        auto it = sessions.find(token(req));
        return it != sessions.end() && it->second > Clock::now();
    }
    Json login(const Json& body, const Request& req, Response& res) {
        const auto username = field(body,"username");
        check(body.contains("password") && body.at("password").is_string(), "请输入密码");
        auto password = body.at("password").get<string>();
        check(!password.empty() && password.size() <= 256,"请输入有效密码");
        std::lock_guard guard(mutex);
        auto time = Clock::now();
        failures.erase(std::remove_if(failures.begin(), failures.end(),
            [&](auto t){return t + std::chrono::minutes(1) <= time;}), failures.end());
        check(failures.size() < 8, "尝试次数过多，请稍后再登录",429);
        auto candidate = derive(password,salt);
        if (digest.size() != candidate.size() || CRYPTO_memcmp(digest.data(),candidate.data(),digest.size())
            || username != "admin") {
            failures.push_back(time);
            throw ApiError(401,"账号或密码错误");
        }
        failures.clear();
        sessions.erase(token(req));
        for (auto it = sessions.begin(); it != sessions.end();) {
            if (it->second <= time) it = sessions.erase(it);
            else ++it;
        }
        auto sid = randomHex(32);
        sessions[sid] = time + std::chrono::hours(8);
        cookie(res,sid);
        return profile();
    }
    void logout(const Request& req, Response& res) {
        std::lock_guard guard(mutex);
        sessions.erase(token(req));
        cookie(res,"");
    }
};
}
