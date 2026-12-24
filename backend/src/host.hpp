#pragma once
#include "database.hpp"
#include <chrono>
#include <condition_variable>
#include <thread>
#include <sys/utsname.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach/mach.h>
#include <sys/sysctl.h>
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOKitLib.h>
#endif

namespace cloud {
inline int64_t millisecondsNow() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}

struct CpuTicks { uint64_t used, total; };
struct MemoryBytes { uint64_t used, total; };

#ifdef __APPLE__
inline CpuTicks cpuTicks() {
    host_cpu_load_info_data_t cpu{};
    mach_msg_type_number_t count = HOST_CPU_LOAD_INFO_COUNT;
    const auto host = mach_host_self();
    const auto result = host_statistics(host,HOST_CPU_LOAD_INFO,reinterpret_cast<host_info_t>(&cpu),&count);
    mach_port_deallocate(mach_task_self(),host);
    if (result != KERN_SUCCESS) throw std::runtime_error("无法读取 CPU 计数");
    uint64_t busy = uint64_t(cpu.cpu_ticks[CPU_STATE_USER]) + cpu.cpu_ticks[CPU_STATE_NICE] + cpu.cpu_ticks[CPU_STATE_SYSTEM];
    return {busy, busy + cpu.cpu_ticks[CPU_STATE_IDLE]};
}
inline MemoryBytes memoryBytes() {
    uint64_t total = 0;
    size_t size = sizeof(total);
    vm_statistics64_data_t vm{};
    mach_msg_type_number_t count = HOST_VM_INFO64_COUNT;
    const auto host = mach_host_self();
    const auto result = host_statistics64(host,HOST_VM_INFO64,reinterpret_cast<host_info64_t>(&vm),&count);
    mach_port_deallocate(mach_task_self(),host);
    if (result != KERN_SUCCESS || sysctlbyname("hw.memsize",&total,&size,nullptr,0) || !total)
        throw std::runtime_error("无法读取内存统计");
    // 匿名内存扣除可清理页，加上锁定内存和压缩器实际占用的物理页。
    uint64_t pages = uint64_t(vm.internal_page_count) + vm.wire_count + vm.compressor_page_count;
    pages -= std::min<uint64_t>(pages,vm.purgeable_count);
    return {std::min<uint64_t>(total,pages * sysconf(_SC_PAGESIZE)),total};
}
inline void batteryReadings(Json& sample) {
    // 只读取电池的三个数值属性，不采集序列号等标识。电流保留充放电方向。
    const auto battery = IOServiceGetMatchingService(kIOMainPortDefault,IOServiceMatching("AppleSmartBattery"));
    if (!battery) return;
    auto read = [&](CFStringRef key, const char* name, double scale) {
        auto value = IORegistryEntryCreateCFProperty(battery,key,kCFAllocatorDefault,0);
        if (!value) return;
        int64_t raw;
        if (CFGetTypeID(value)==CFNumberGetTypeID() &&
            CFNumberGetValue(static_cast<CFNumberRef>(value),kCFNumberSInt64Type,&raw))
            sample[name] = raw / scale;
        CFRelease(value);
    };
    read(CFSTR("CurrentCapacity"),"batteryPercent",1);
    read(CFSTR("Voltage"),"voltage",1000);
    read(CFSTR("InstantAmperage"),"current",1000);
    IOObjectRelease(battery);
}
inline string systemInfo(const char* key) {
    char name[256]{};
    size_t length = sizeof(name);
    return sysctlbyname(key,name,&length,nullptr,0)==0 ? name : "";
}
#else
inline CpuTicks cpuTicks() {
    std::ifstream file("/proc/stat");
    string label;
    uint64_t user,nice,system,idle,wait,irq,soft,steal;
    if (!(file >> label >> user >> nice >> system >> idle >> wait >> irq >> soft >> steal) || label!="cpu")
        throw std::runtime_error("无法读取 /proc/stat");
    const uint64_t used = user+nice+system+irq+soft+steal;
    return {used,used+idle+wait};
}
inline MemoryBytes memoryBytes() {
    std::ifstream file("/proc/meminfo");
    uint64_t total=0, available=0;
    string key;
    while (file >> key) {
        if (key=="MemTotal:") file >> total;
        if (key=="MemAvailable:") { file >> available; break; }
        std::getline(file,key);
    }
    if (!file || !total || available > total) throw std::runtime_error("无法读取 /proc/meminfo");
    return {(total-available)*1024,total*1024};
}
inline void batteryReadings(Json& sample) {
    std::error_code error;
    for (const auto& entry : fs::directory_iterator("/sys/class/power_supply",error)) {
        string kind;
        if (!(std::ifstream(entry.path()/"type") >> kind) || kind!="Battery") continue;
        auto read = [&](const string& key, const string& name, double scale) {
            int64_t value;
            if (std::ifstream(entry.path()/key) >> value) sample[name] = value / scale;
        };
        read("capacity","batteryPercent",1);
        read("voltage_now","voltage",1000000);
        read("current_now","current",1000000);
        break;
    }
}
#endif

inline double percent(uint64_t used, uint64_t total) {
    return std::round(10000.0 * used / total) / 100.0;
}
inline Json hostSnapshot(const fs::path& dir, CpuTicks& last, bool startup = false) {
    auto ticks = cpuTicks();
    // 启动时系统可能连续返回同一组累计计数。等到有真实增量再计算，最多多等一秒。
    for (int retry = 0; startup && ticks.total == last.total && retry < 4; ++retry) {
        std::this_thread::sleep_for(std::chrono::milliseconds(250));
        ticks = cpuTicks();
    }
    const auto previous = last;
    last = ticks;
    if (ticks.total<=previous.total || ticks.used<previous.used || ticks.used-previous.used>ticks.total-previous.total)
        throw std::runtime_error("CPU 计数无效，等待下一次采样");
    auto memory = memoryBytes();
    const auto disk = fs::space(dir);
    if (!disk.capacity || disk.available > disk.capacity) throw std::runtime_error("无法读取数据卷容量");
    Json sample = {{"at",millisecondsNow()},{"cpu",percent(ticks.used-previous.used,ticks.total-previous.total)},
        {"memory",percent(memory.used,memory.total)},{"disk",percent(disk.capacity-disk.available,disk.capacity)},
        {"memoryBytes",memory.total},{"diskBytes",disk.capacity},{"freeBytes",disk.available}};
    batteryReadings(sample);
    // 没有电池的服务器同样可以读取系统负载；后端不会构造电压、电流或温度。
    double load[3];
    if (getloadavg(load,3)==3) {
        sample["load1"] = std::round(load[0]*100)/100;
        sample["load5"] = std::round(load[1]*100)/100;
        sample["load15"] = std::round(load[2]*100)/100;
    }
    return sample;
}

class HostSampler {
    Store& store;
    CpuTicks previous{};
    std::mutex mutex;
    std::condition_variable signal;
    bool stopping = false;
    std::thread worker;
    void collect(bool startup = false) {
        try {
            auto sample = hostSnapshot(store.directory,previous,startup);
            store.transaction([&]{store.saveSample(sample); return Json();});
        } catch (const std::exception& e) {
            std::cerr << "主机采集失败 " << e.what() << std::endl;
        }
    }
public:
    explicit HostSampler(Store& db) : store(db) {
        // CPU 利用率取两次系统累计计数之差，启动时也必须取得真实间隔。
        previous = cpuTicks();
        std::this_thread::sleep_for(std::chrono::milliseconds(250));
        collect(true);
        worker = std::thread([this]{
            std::unique_lock guard(mutex);
            while (!signal.wait_for(guard,std::chrono::seconds(3),[this]{return stopping;})) {
                guard.unlock();
                collect();
                guard.lock();
            }
        });
    }
    ~HostSampler() {
        { std::lock_guard guard(mutex); stopping = true; }
        signal.notify_all();
        if (worker.joinable()) worker.join();
    }
};
}
