#include "auth.hpp"
#include "host.hpp"
#include "resources.hpp"
#include "catalog.hpp"
#include "chains.hpp"
#include <sys/stat.h>
#include <atomic>

namespace cloud {
constexpr size_t uploadLimit = 512ULL * 1024 * 1024;
// The connector sets this only for a verified shared session. The fixed actor
// distinguishes public changes from the owner's without accepting a user name.
bool sharedAdmin(const Request& req) {
    return req.get_header_value("X-Gouxu-Shared-Admin") == "1";
}

string actor(const Request& req, const Auth& auth) {
    return sharedAdmin(req) ? "共享管理员" : auth.user;
}

void reply(Response& res, const Json& data, int status = 200) {
    res.status = status;
    res.set_content(data.dump(),"application/json; charset=utf-8");
}

Json input(const Request& req) {
    if (req.body.empty()) return Json::object();
    auto body = Json::parse(req.body,[](int level, Json::parse_event_t, Json&) {
        check(level <= 32,"请求内容嵌套过深");
        return true;
    });
    check(body.is_object(),"请提交 JSON 对象");
    return body;
}

void upload(Store& db, const Request& req, Response& res, const httplib::ContentReader& reader) {
    auto name = httplib::decode_uri_component(req.get_header_value("X-File-Name"));
    check(name.size() <= 255 && name.find('\0')==string::npos && name.find_first_of("/\\\r\n")==string::npos &&
          std::regex_match(name,std::regex(".+\\.(tar|tar\\.gz|tgz)",std::regex::icase)),
          "仅支持 tar / tar.gz / tgz 镜像包");
    if (sharedAdmin(req)) {
        // The connector serializes image uploads. Bound disk use for the public site.
        constexpr uintmax_t quota = 1024ULL * 1024 * 1024;
        auto bytes = req.get_header_value_u64("Content-Length");
        check(bytes > 0 && bytes <= 100ULL * 1024 * 1024,"共享镜像大小上限为 100 MiB",413);
        for (const auto& entry : fs::directory_iterator(db.directory / "images")) {
            if (entry.is_regular_file()) bytes += entry.file_size();
            check(bytes <= quota,"共享镜像空间已满，请使用镜像仓库地址",507);
        }
    }
    // 文件以随机键流式落盘。原始文件名只出现在引用中，永远不拼接到文件路径。
    auto key = randomHex();
    auto path = db.directory / "images" / key;
    auto temp = path.string() + ".part";
    try {
        std::ofstream file(temp,std::ios::binary);
        file.exceptions(std::ios::failbit|std::ios::badbit);
        size_t size = 0;
        bool done = reader([&](const char* bytes, size_t length) {
            size += length;
            if (size>uploadLimit) return false;
            file.write(bytes,length);
            return true;
        });
        check(size<=uploadLimit && res.status!=413,"镜像大小不能超过 512 MiB",413);
        check(done && size>0,"镜像包为空或传输中断");
        file.close();
        fs::rename(temp,path);
        reply(res,{{"image","local://"+key+"/"+httplib::encode_uri_component(name)}});
    } catch (...) {
        fs::remove(temp);
        throw;
    }
}

// 每个 SSE 连接占用一个 HTTP 工作线程，给普通 API 留出线程。等待和发送都在数据库事务之外。
void streamChassis(Store& db, Auth& auth, const Request& req, Response& res) {
    check(db.examples,"仅演示模式支持模拟推送",403);
    auto first = db.transaction([&]{ return chassis(db,req); });
    check(first.at("canSimulate")==true,"只能订阅示例机箱",403);
    Request query;
    query.params = req.params;
    query.set_header("Cookie",req.get_header_value("Cookie"));
    static std::atomic<unsigned> streams{0};
    if (streams.fetch_add(1) >= 4) {
        --streams;
        throw ApiError(503,"推送连接已满，请暂用轮询");
    }
    res.set_header("X-Accel-Buffering","no");
    res.set_chunked_content_provider("text/event-stream",
        [&db,&auth,query=std::move(query),frame=std::move(first)](size_t offset,httplib::DataSink& sink) mutable {
            try {
                if (offset) {
                    const auto next = frame.at("observedAt").get<int64_t>() + demo::interval;
                    std::this_thread::sleep_until(std::chrono::system_clock::time_point(std::chrono::milliseconds(next)));
                }
                if (!sink.is_writable()) return false;
                if (!auth.valid(query)) { sink.done(); return true; }
                if (offset) frame = db.transaction([&]{ return chassis(db,query); });
                const auto event = "data: " + frame.dump() + "\n\n";
                return sink.write(event.data(),event.size());
            } catch (const std::exception& e) {
                std::cerr << "示例推送中断 " << e.what() << std::endl;
                return false;
            }
        }, [](bool){ --streams; });
}

void routes(httplib::Server& api, Store& db, Auth& auth) {
    api.set_default_headers({{"Cache-Control","no-store"},{"X-Content-Type-Options","nosniff"}});
    api.set_payload_max_length(uploadLimit);
    api.set_read_timeout(30,0);
    api.set_keep_alive_max_count(1);
    api.set_exception_handler([](const Request&, Response& res, std::exception_ptr ep) {
        try { std::rethrow_exception(ep); }
        catch (const ApiError& e) { reply(res,{{"message",e.what()}},e.status); }
        catch (const Json::exception&) { reply(res,{{"message","请检查 JSON 格式、字段及类型"}},400); }
        catch (const std::exception& e) {
            std::cerr << "服务错误 " << e.what() << std::endl;
            reply(res,{{"message","服务暂时不可用"}},500);
        }
    });
    api.set_error_handler([](const Request&,Response& res) {
        if (res.body.empty()) reply(res,{{"message",res.status==413?"请求体过大":"请求路径或方法无效"}},res.status);
    });
    // 读取请求体前鉴权。写操作只允许同源 JSON 或二进制，拒绝跨站表单。
    api.set_pre_routing_handler([&](const Request& req, Response& res) {
        using Result = httplib::Server::HandlerResponse;
        bool write = req.method=="POST" || req.method=="PATCH";
        bool image = req.method=="POST" && req.path=="/api/component-images";
        auto type = req.get_header_value("Content-Type");
        bool login = req.method=="POST" && req.path=="/api/auth/login";
        bool session = req.method=="GET" && req.path=="/api/auth/session";
        if (!login && !session && !auth.valid(req)) reply(res,{{"message","请重新登录"}},401);
        else if (sharedAdmin(req) && (req.path=="/api/nodes/local/diagnostics" ||
                 ((req.path=="/api/chassis" || req.path=="/api/chassis/stream") &&
                  req.get_param_value("scope")=="host")))
            reply(res,{{"message","共享管理员无法查看主机实测数据"}},403);
        else if (write && req.has_header("Origin") &&
                 req.get_header_value("Origin")!="http://"+req.get_header_value("Host") &&
                 req.get_header_value("Origin")!="https://"+req.get_header_value("Host"))
            reply(res,{{"message","不接受跨站请求"}},403);
        else if (write && trim(type.substr(0,type.find(';')))
                    != (image?"application/octet-stream":"application/json"))
            reply(res,{{"message","请求类型不支持"}},415);
        else if (req.has_header("Transfer-Encoding") ||
                 req.get_header_value_u64("Content-Length") > (image?uploadLimit:1024*1024))
            reply(res,{{"message","请指定有效的文件长度，镜像上限 512 MiB，JSON 上限 1 MiB"}},413);
        else return Result::Unhandled;
        return Result::Handled;
    });
    api.Post("/api/auth/login",[&](const Request& req, Response& res) {
        reply(res,auth.login(input(req),req,res));
    });
    api.Get("/api/auth/session",[&](const Request& req, Response& res) {
        reply(res,{{"user",auth.valid(req)?auth.profile():Json(nullptr)}});
    });
    api.Post("/api/auth/logout",[&](const Request& req, Response& res) {
        auth.logout(req,res);
        reply(res,{{"ok",true}});
    });
    api.Post("/api/component-images",[&](const Request& req,Response& res,const httplib::ContentReader& reader) {
        upload(db,req,res,reader);
    });
    // 每个业务请求在同一事务内读取当前状态、校验并写入。HTTP 响应在提交后生成。
    auto handle = [&](auto fn) {
        return [&,fn](const Request& req, Response& res) {
            auto data = input(req);
            reply(res,db.transaction([&]{return fn(req,data);}));
        };
    };
    api.Get("/api/chassis/stream",[&](const Request& req, Response& res){ streamChassis(db,auth,req,res); });
    api.Get("/api/chassis",handle([&](auto& req,auto&){return chassis(db,req);}));
    api.Get("/api/nodes/([^/]+)/diagnostics",handle([&](const Request& req,auto&){
        return diagnostics(db,req.matches[1],req.has_param("range")?req.get_param_value("range"):"1h");
    }));
    api.Post("/api/nodes/([^/]+)/telemetry",handle([&](const Request& req,const Json& data){
        return reportNode(db,req.matches[1],data);
    }));
    api.Post("/api/nodes/power",handle([&](auto& req,auto& data){return power(db,data,actor(req,auth));}));
    api.Get("/api/devices",handle([&](auto&,auto&){return db.devices;}));
    api.Get("/api/components",handle([&](auto&,auto&){return catalog(db);}));
    api.Get("/api/components/([^/]+)",handle([&](auto& req,auto&){
        auto item = db.get("components",req.matches[1]);
        item["categoryPath"] = categoryPath(db,item.at("category"));
        return item;
    }));
    api.Post("/api/components",handle([&](auto& req,auto& data){return createComponent(db,data,actor(req,auth));}));
    auto component = [&](string op) {
        return handle([&,op](const Request& req,const Json& data) {
            return changeComponent(db,req.matches[1],op,req.matches[2],data,actor(req,auth));
        });
    };
    api.Patch("/api/components/([^/]+)",component("basic"));
    api.Post("/api/components/([^/]+)/action",component("action"));
    api.Post("/api/components/([^/]+)/versions",component("create"));
    api.Patch("/api/components/([^/]+)/versions/([^/]+)",component("edit"));
    api.Post("/api/components/([^/]+)/versions/([^/]+)/activate",component("activate"));
    api.Get("/api/chains",handle([&](auto&,auto&){return listChains(db);}));
    api.Get("/api/chains/([^/]+)",handle([&](auto& req,auto&){return db.get("chains",req.matches[1]);}));
    api.Post("/api/chains",handle([&](auto& req,auto& data){return saveChain(db,"",false,data,actor(req,auth));}));
    api.Patch("/api/chains/([^/]+)",handle([&](auto& req,auto& data){
        return saveChain(db,req.matches[1],false,data,actor(req,auth));
    }));
    api.Post("/api/chains/([^/]+)/action",handle([&](auto& req,auto& data){
        return saveChain(db,req.matches[1],true,data,actor(req,auth));
    }));
}
}

int main() {
    try {
        umask(0077);
        int port = cloud::positive(cloud::env("CRM_PORT","8080"),65535);
        cloud::Store db(cloud::env("CRM_DATA_DIR","var"));
        cloud::registerInventory(db);
        db.seed();
        httplib::Server api;
        if (!api.bind_to_port("127.0.0.1",port)) throw std::runtime_error("端口绑定失败，请检查 CRM_PORT");
        cloud::Auth auth(db);
        cloud::HostSampler sampler(db);
        cloud::routes(api,db,auth);
        std::cout << "构序云 API http://127.0.0.1:" << port << std::endl;
        return api.listen_after_bind() ? 0 : 1;
    } catch (const std::exception& e) {
        std::cerr << e.what() << std::endl;
        return 1;
    }
}
