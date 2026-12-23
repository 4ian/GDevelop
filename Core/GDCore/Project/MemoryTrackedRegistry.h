/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstring>
#include <string>
#include <unordered_map>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#else
#include <chrono>
#endif

#include "GDCore/String.h"

namespace gd {

/**
 * \brief A static registry tracking the lifetime of C++ objects exposed to
 * JavaScript via Emscripten/WebIDL bindings.
 *
 * Stores for each className a map of pointers to their state:
 * - alive: objects currently alive
 * - dead: objects that were alive and are now destroyed
 *
 * Additionally stores a bounded ring buffer of destruction contexts per class,
 * capturing which JS call triggered each destruction and when it happened.
 *
 * This allows JavaScript wrappers to detect use-after-free by calling isDead(),
 * and enables per-class statistics for debugging.
 */
class MemoryTrackedRegistry {
 public:
  // Internal C++ API (used by MemoryTracked).
  static void add(const void* ptr, const char* className) {
    if (!className) return;
    getOrCreateClassData(className).add(ptr);
  }

  static void remove(const void* ptr, const char* className) {
    if (!className) return;
    getOrCreateClassData(className).remove(ptr);
  }

  static bool isDead(const void* ptr, const char* className) {
    const ClassData* classData = findClassData(className);
    return classData && classData->isDead(ptr);
  }

  // WebIDL-facing API (called from JS via the binder).
  static void add(long ptr, const gd::String& className) {
    add(reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)),
        className.c_str());
  }

  static void remove(long ptr, const gd::String& className) {
    remove(reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)),
           className.c_str());
  }

  static bool isDead(long ptr, const gd::String& className) {
    return isDead(
        reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)),
        className.c_str());
  }

  /**
   * Returns a handle to use with `isDeadForClassHandle`. It stays valid forever,
   * as the data of a class is never removed.
   */
  static long getClassHandle(const gd::String& className) {
    return static_cast<long>(reinterpret_cast<uintptr_t>(
        &getOrCreateClassData(className.c_str())));
  }

  /**
   * Same as `isDead`, but without the cost of converting the class name to a C++
   * string and searching it. This is called before almost every call made from
   * JavaScript.
   */
  static bool isDeadForClassHandle(long ptr, long classHandle) {
    return reinterpret_cast<const ClassData*>(
               static_cast<uintptr_t>(classHandle))
        ->isDead(reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)));
  }

  static long getDeadCount() {
    long total = 0;
    for (auto& kv : classes()) total += kv.second.getDeadCount();
    return total;
  }

  static void pruneDead(long maxSize) {
    if (getDeadCount() > maxSize) {
      for (auto& kv : classes()) kv.second.pruneDead();
    }
  }

  static long getAliveCount() {
    long total = 0;
    for (auto& kv : classes()) total += kv.second.getAliveCount();
    return total;
  }

  static long getAliveCountForClass(const gd::String& className) {
    const ClassData* classData = findClassData(className.c_str());
    return classData ? classData->getAliveCount() : 0;
  }

  static long getDeadCountForClass(const gd::String& className) {
    const ClassData* classData = findClassData(className.c_str());
    return classData ? classData->getDeadCount() : 0;
  }

  // --- Destruction context API ---

  /** Set by JS before each wrapped method call (integer ID, ~50-100ns). */
  static void setCurrentCallContextId(long id) {
    currentCallContextId_() = static_cast<int>(id);
  }

  /**
   * Returns the call-context ID that was active when the object was destroyed,
   * or -1 if the context has been evicted from the ring buffer.
   */
  static long getDeadContextId(long ptr, const gd::String& className) {
    auto* ctx = findDeadContext(
        reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)),
        className.c_str());
    return ctx ? static_cast<long>(ctx->callContextId) : -1;
  }

  /**
   * Returns the wall-clock timestamp (ms since Unix epoch) when the object
   * was destroyed, or 0 if the context is not available.
   */
  static double getDeadContextTimeMs(long ptr, const gd::String& className) {
    auto* ctx = findDeadContext(
        reinterpret_cast<const void*>(static_cast<uintptr_t>(ptr)),
        className.c_str());
    return ctx ? ctx->timestampMs : 0.0;
  }

 private:
  friend class MemoryTracked;

  // --- Destruction context ring buffer ---

  struct DestructionContext {
    const void* ptr = nullptr;
    int callContextId = -1;
    double timestampMs = 0.0;
  };

  static constexpr size_t kRingCapacity = 64;

  struct ClassRing {
    std::array<DestructionContext, kRingCapacity> entries{};
    size_t count = 0;  // total pushes; head = count % kRingCapacity

    void push(const void* p, int contextId, double timestamp) {
      DestructionContext& entry = entries[count % kRingCapacity];
      entry.ptr = p;
      entry.callContextId = contextId;
      entry.timestampMs = timestamp;
      count++;
    }

    // Search newest-first so the most recent destruction of a ptr wins.
    const DestructionContext* find(const void* p) const {
      size_t n = std::min(count, kRingCapacity);
      for (size_t i = 0; i < n; i++) {
        size_t idx = (count - 1 - i) % kRingCapacity;
        if (entries[idx].ptr == p) return &entries[idx];
      }
      return nullptr;
    }
  };

  /** The state of all the objects of a class. */
  class ClassData {
   public:
    void add(const void* ptr) {
      bool& isAlive = getOrCreateState(ptr);
      if (!isAlive) aliveCount++;
      isAlive = true;
    }

    void remove(const void* ptr) {
      bool& isAlive = getOrCreateState(ptr);
      if (isAlive) aliveCount--;
      isAlive = false;
      deadContexts.push(ptr, currentCallContextId_(), nowMs());
    }

    bool isDead(const void* ptr) const {
      auto it = isAliveByPtr.find(ptr);
      return it != isAliveByPtr.end() && !it->second;
    }

    void pruneDead() {
      for (auto it = isAliveByPtr.begin(); it != isAliveByPtr.end();) {
        if (it->second)
          ++it;
        else
          it = isAliveByPtr.erase(it);
      }
      deadContexts = ClassRing();
    }

    long getAliveCount() const { return aliveCount; }
    long getDeadCount() const {
      return static_cast<long>(isAliveByPtr.size()) - aliveCount;
    }
    const DestructionContext* findDeadContext(const void* ptr) const {
      return deadContexts.find(ptr);
    }

   private:
    // An unknown pointer is created with a "dead" state (false).
    bool& getOrCreateState(const void* ptr) { return isAliveByPtr[ptr]; }

    // A single map (rather than a set for the alive objects and another for the
    // dead ones) so that nothing is allocated when the address of a destroyed
    // object is reused by another, which happens constantly.
    std::unordered_map<const void*, bool> isAliveByPtr;
    long aliveCount = 0;
    ClassRing deadContexts;
  };

  using ClassMap = std::unordered_map<std::string, ClassData>;

  // Heap-allocated map (intentionally leaked) to avoid static destruction
  // order issues. Its elements are never removed, so they can be referenced.
  static ClassMap& classes() {
    static auto* m = new ClassMap();
    return *m;
  }

  static ClassData& getOrCreateClassData(const char* className) {
    return classes()[className];
  }

  /** Same as `getOrCreateClassData`, but faster for string literals. */
  static ClassData& getOrCreateClassDataFromLiteral(const char* className) {
    static auto* m = new std::unordered_map<const char*, ClassData*>();
    ClassData*& classData = (*m)[className];
    if (!classData) classData = &getOrCreateClassData(className);
    return *classData;
  }

  static const ClassData* findClassData(const char* className) {
    if (!className) return nullptr;
    auto it = classes().find(className);
    return it != classes().end() ? &it->second : nullptr;
  }

  static int& currentCallContextId_() {
    static int id = 0;
    return id;
  }

  /** High-resolution milliseconds for timestamping destructions.
   *  Under Emscripten, uses emscripten_get_now() (equivalent to
   *  performance.now() in JS). Otherwise falls back to std::chrono. */
  static double nowMs() {
#ifdef __EMSCRIPTEN__
    return emscripten_get_now();
#else
    return static_cast<double>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch())
            .count());
#endif
  }

  static const DestructionContext* findDeadContext(const void* ptr,
                                                   const char* className) {
    const ClassData* classData = findClassData(className);
    return classData ? classData->findDeadContext(ptr) : nullptr;
  }
};

/**
 * \brief A non-copyable, non-movable member object that registers/unregisters
 * its owner with MemoryTrackedRegistry.
 *
 * Add one as a member to any class you want to track:
 * \code
 * class Layout {
 *     MemoryTracked _memoryTracked{this, "Layout"};
 * };
 * \endcode
 *
 * When adding a new tracked class, also update:
 * - GDevelop.js/Bindings/postjs.js (trackedClassNames set in
 *   patchClassesForUseAfterFreeDetection)
 * - newIDE/app/src/MainFrame/MemoryTrackedRegistryDialog.js (trackedClasses
 *   array)
 */
class MemoryTracked {
 public:
  /** \param className The name of the class. It must be a string literal. */
  MemoryTracked(const void* owner, const char* className)
      : owner_(owner),
        classData_(
            className ? &MemoryTrackedRegistry::getOrCreateClassDataFromLiteral(
                            className)
                      : nullptr) {
    if (classData_) classData_->add(owner_);
  }

  ~MemoryTracked() {
    if (classData_) classData_->remove(owner_);
  }

  // Non-copyable, non-movable.
  MemoryTracked(const MemoryTracked&) = delete;
  MemoryTracked& operator=(const MemoryTracked&) = delete;
  MemoryTracked(MemoryTracked&&) = delete;
  MemoryTracked& operator=(MemoryTracked&&) = delete;

 private:
  const void* owner_;
  MemoryTrackedRegistry::ClassData* classData_;
};

}  // namespace gd
