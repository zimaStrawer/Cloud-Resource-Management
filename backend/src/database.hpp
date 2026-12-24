#pragma once
#include "common.hpp"
#include <sqlite3.h>

namespace cloud {
class Statement {
    sqlite3_stmt* stmt = nullptr;
public:
    Statement(sqlite3* db, const char* sql) {
        if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK)
            throw std::runtime_error(sqlite3_errmsg(db));
    }
    ~Statement() { sqlite3_finalize(stmt); }
    Statement(const Statement&) = delete;
    void bind(int index, const string& text) {
        if (sqlite3_bind_text(stmt, index, text.data(), int(text.size()), SQLITE_TRANSIENT) != SQLITE_OK)
            throw std::runtime_error("无法绑定参数");
    }
    void bindTime(int index, int64_t value) {
        if (sqlite3_bind_int64(stmt,index,value) != SQLITE_OK) throw std::runtime_error("无法绑定采样时间");
    }
    int64_t number(int i = 0) const { return sqlite3_column_int64(stmt,i); }
    bool next() {
        auto rc = sqlite3_step(stmt);
        if (rc == SQLITE_CONSTRAINT) throw ApiError(409, "标识已存在，请更换标识");
        if (rc != SQLITE_ROW && rc != SQLITE_DONE)
            throw std::runtime_error(sqlite3_errmsg(sqlite3_db_handle(stmt)));
        return rc == SQLITE_ROW;
    }
    string text(int i = 0) const { return reinterpret_cast<const char*>(sqlite3_column_text(stmt,i)); }
};

// 机箱、组件和链路各自作为独立记录保存。版本与操作记录和所属资源一起原子更新。
class Store {
    std::unique_ptr<sqlite3, decltype(&sqlite3_close)> db{nullptr, sqlite3_close};
    std::mutex lock;
    void execute(const char* sql) { Statement(db.get(), sql).next(); }
public:
    const Json categories = fixture("categories"), devices = fixture("devices");
    const bool examples = env("CRM_SEED_EXAMPLES") == "1";
    const fs::path directory;
    explicit Store(const fs::path& dir) : directory(dir) {
        fs::create_directories(dir / "images");
        sqlite3* handle = nullptr;
        auto rc = sqlite3_open((dir / "cloud.sqlite3").c_str(), &handle);
        db.reset(handle);
        if (rc != SQLITE_OK) throw std::runtime_error("无法打开 SQLite 数据库");
        sqlite3_busy_timeout(handle, 3000);
        execute("CREATE TABLE IF NOT EXISTS resources (kind TEXT NOT NULL, id TEXT NOT NULL, "
                "identifier TEXT, body TEXT NOT NULL, PRIMARY KEY(kind,id), UNIQUE(kind,identifier))");
        execute("CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT, digest TEXT)");
        execute("CREATE TABLE IF NOT EXISTS host_samples (at_ms INTEGER PRIMARY KEY, sample TEXT NOT NULL)");
        execute("CREATE TABLE IF NOT EXISTS node_samples (node_id TEXT NOT NULL, at_ms INTEGER NOT NULL, "
                "sample TEXT NOT NULL, PRIMARY KEY(node_id,at_ms))");
        execute("CREATE INDEX IF NOT EXISTS node_samples_time ON node_samples(at_ms)");
    }
    // 单连接事务串行化读改写，批量操作中任一节点校验失败即整批撤回。
    template<class F> Json transaction(F action) {
        std::lock_guard guard(lock);
        execute("BEGIN IMMEDIATE");
        try {
            auto result = action();
            execute("COMMIT");
            return result;
        } catch (...) {
            execute("ROLLBACK");
            throw;
        }
    }
    void seed() {
        if (!examples) return;
        transaction([&] {
            if (!Statement(db.get(), "SELECT 1 FROM resources LIMIT 1").next()) {
                for (string kind : {"chassis","components","chains"}) {
                    auto rows = fixture(kind);
                    // 目录按插入顺序倒排，新建资源排在最前面。
                    if (kind != "chassis") std::reverse(rows.begin(), rows.end());
                    for (const auto& row : rows) save(kind, row);
                }
            }
            return Json();
        });
    }
    // 各节点独立保存实测记录，浏览器查询不写入历史。
    void saveNodeSample(const string& id, const Json& sample) {
        Statement insert(db.get(),"INSERT INTO node_samples(node_id,at_ms,sample) VALUES(?,?,?)");
        insert.bind(1,id);
        insert.bindTime(2,sample.at("at"));
        insert.bind(3,sample.dump());
        insert.next();
    }
    void saveSample(const Json& sample) {
        const int64_t at = sample.at("at");
        Statement insert(db.get(),"INSERT INTO host_samples(at_ms,sample) VALUES(?,?)");
        insert.bindTime(1,at);
        insert.bind(2,sample.dump());
        insert.next();
        Statement expire(db.get(),"DELETE FROM host_samples WHERE at_ms < ?");
        expire.bindTime(1,at-86400000);
        expire.next();
        Statement nodes(db.get(),"DELETE FROM node_samples WHERE at_ms < ?");
        nodes.bindTime(1,at-86400000);
        nodes.next();
    }
    Json latestSample(int64_t nowMs) {
        Statement select(db.get(),"SELECT sample FROM host_samples WHERE at_ms <= ? ORDER BY at_ms DESC LIMIT 1");
        select.bindTime(1,nowMs);
        return select.next() ? Json::parse(select.text()) : Json(nullptr);
    }
    Json history(int64_t start, int64_t end, int64_t& bucketMs, const string& id = "") {
        Statement first(db.get(),id.empty() ?
            "SELECT min(at_ms) FROM host_samples WHERE at_ms BETWEEN ? AND ?" :
            "SELECT min(at_ms) FROM node_samples WHERE at_ms BETWEEN ? AND ? AND node_id=?");
        first.bindTime(1,start);
        first.bindTime(2,end);
        if (!id.empty()) first.bind(3,id);
        first.next();
        // 按已积累的时长抽取约 300 个实际样本。每个区间保留最后一条，不插值补历史。
        bucketMs = std::max<int64_t>(1, (end-first.number()+899999)/900000)*3000;
        Statement select(db.get(), id.empty() ?
            "SELECT sample FROM host_samples WHERE at_ms IN "
            "(SELECT max(at_ms) FROM host_samples WHERE at_ms BETWEEN ? AND ? GROUP BY at_ms / ?) ORDER BY at_ms" :
            "SELECT sample FROM node_samples WHERE node_id=?4 AND at_ms IN "
            "(SELECT max(at_ms) FROM node_samples WHERE at_ms BETWEEN ?1 AND ?2 AND node_id=?4 GROUP BY at_ms / ?3) ORDER BY at_ms");
        select.bindTime(1,start);
        select.bindTime(2,end);
        select.bindTime(3,bucketMs);
        if (!id.empty()) select.bind(4,id);
        Json rows = Json::array();
        while (select.next()) rows.push_back(Json::parse(select.text()));
        return rows;
    }
    void save(const string& kind, const Json& item) {
        Statement stmt(db.get(), "INSERT INTO resources(kind,id,identifier,body) VALUES(?,?,?,?) "
                                  "ON CONFLICT(kind,id) DO UPDATE SET identifier=excluded.identifier,body=excluded.body");
        stmt.bind(1,kind);
        stmt.bind(2,item.at("id"));
        if (item.contains("identifier")) stmt.bind(3,item.at("identifier"));
        stmt.bind(4,item.dump());
        stmt.next();
    }
    Json get(const string& kind, const string& id) {
        Statement stmt(db.get(), "SELECT body FROM resources WHERE kind=? AND id=?");
        stmt.bind(1,kind);
        stmt.bind(2,id);
        check(stmt.next(),"找不到该资源",404);
        return Json::parse(stmt.text());
    }
    Json list(const string& kind) {
        Statement stmt(db.get(), kind == "chassis" ?
            "SELECT body FROM resources WHERE kind=? ORDER BY id" :
            "SELECT body FROM resources WHERE kind=? ORDER BY rowid DESC");
        stmt.bind(1,kind);
        Json rows = Json::array();
        while (stmt.next()) rows.push_back(Json::parse(stmt.text()));
        return rows;
    }
    std::pair<string,string> credentials() {
        Statement stmt(db.get(),"SELECT salt,digest FROM admin WHERE id=1");
        if (stmt.next()) return {stmt.text(),stmt.text(1)};
        return {};
    }
    void setCredentials(const string& salt, const string& digest) {
        Statement stmt(db.get(),"REPLACE INTO admin VALUES(1,?,?)");
        stmt.bind(1,salt);
        stmt.bind(2,digest);
        stmt.next();
    }
};
}
