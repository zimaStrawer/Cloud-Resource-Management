CXXFLAGS ?= -O1 -Wall -Wextra -Wpedantic
CPPFLAGS += -isystem build
ifeq ($(shell uname -s),Darwin)
BREW := $(shell brew --prefix)
CPPFLAGS += -isystem $(BREW)/opt/openssl@3/include -isystem $(BREW)/opt/icu4c/include
LDFLAGS += -L$(BREW)/opt/openssl@3/lib -L$(BREW)/opt/icu4c/lib
LDLIBS += -framework IOKit -framework CoreFoundation
endif
LDLIBS += -lsqlite3 -lcrypto -licuuc -pthread

.PHONY: all run test
all: build/cloud-api

build/cloud-api: src/main.cpp $(wildcard src/*.hpp) build/httplib.h build/json.hpp Makefile
	$(CXX) -std=c++17 $(CPPFLAGS) $(CXXFLAGS) $< $(LDFLAGS) $(LDLIBS) -o $@

build/httplib.h:
	mkdir -p build
	curl -fsSL --retry 3 https://raw.githubusercontent.com/yhirose/cpp-httplib/v0.28.0/httplib.h -o $@.tmp
	echo "9e5cafaa227dad5c10e837990a736cecaff03258f50d37067cedeee1dba5d344  $@.tmp" | shasum -a 256 -c -
	mv $@.tmp $@

build/json.hpp:
	mkdir -p build
	curl -fsSL --retry 3 https://raw.githubusercontent.com/nlohmann/json/v3.12.0/single_include/nlohmann/json.hpp -o $@.tmp
	echo "aaf127c04cb31c406e5b04a63f1ae89369fccde6d8fa7cdda1ed4f32dfc5de63  $@.tmp" | shasum -a 256 -c -
	mv $@.tmp $@

run: all
	./build/cloud-api

test: all
	python3 tests/api.py
