/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
#pragma once

#include <functional>
#include <map>
#include <memory>
#include <vector>

#include "GDCore/Events/EventVisitor.h"
#include "GDCore/Events/InstructionsList.h"
#include "GDCore/Project/ProjectScopedContainers.h"
#include "GDCore/String.h"

namespace gd {
class Instruction;
class BaseEvent;
class LinkEvent;
class EventsList;
class ObjectsContainer;
class Expression;
class ParameterMetadata;
}  // namespace gd

namespace gd {

/**
 * \brief AbstractArbitraryEventsWorker is a base abstract class used to browse events (and
 * instructions) and do some work on them. It must not be inherited directly.
 *
 * \see gd::ArbitraryEventsWorker
 * \see gd::ArbitraryEventsWorkerWithContext
 *
 * \ingroup IDE
 */
class GD_CORE_API AbstractArbitraryEventsWorker : private EventVisitor {
 public:
  AbstractArbitraryEventsWorker(){};
  virtual ~AbstractArbitraryEventsWorker();

  /**
   * \brief When enabled, disabled events and their entire subtree are skipped
   * during traversal.
   */
  void SetSkipDisabledEvents(bool skip) { skipDisabledEvents_ = skip; }

protected:
  virtual bool VisitEvent(gd::BaseEvent& event) override;
  void VisitEventList(gd::EventsList& events);

 private:
  bool skipDisabledEvents_ = false;
  bool VisitLinkEvent(gd::LinkEvent& linkEvent) override;
  void VisitInstructionList(gd::InstructionsList& instructions,
                            bool areConditions);
  bool VisitInstruction(gd::Instruction& instruction, bool isCondition);
  bool VisitEventExpression(gd::Expression& expression, const gd::ParameterMetadata& metadata);

  /**
   * Called to do some work on an event list.
   */
  virtual void DoVisitEventList(gd::EventsList& events){};

  /**
   * Called to do some work on an event
   * \return true if the event must be deleted from the events list, false
   * otherwise (default).
   */
  virtual bool DoVisitEvent(gd::BaseEvent& event) { return false; };

  /**
   * Called to do some work on a link event.
   *
   * Note that DoVisitEvent is also called with this event.
   *
   * \return true if the event must be deleted from the events list, false
   * otherwise (default).
   */
  virtual bool DoVisitLinkEvent(gd::LinkEvent& event) { return false; };

  /**
   * Called to do some work on an instruction list
   */
  virtual void DoVisitInstructionList(gd::InstructionsList& instructions,
                                      bool areConditions){};

  /**
   * Called to do some work on an instruction.
   * \return true if the instruction must be deleted from the list, false
   * otherwise (default).
   */
  virtual bool DoVisitInstruction(gd::Instruction& instruction,
                                  bool isCondition) {
    return false;
  };

  /**
   * Called to do some work on an expression of an event.
   * \return true if the event must be deleted from the list, false
   * otherwise (default).
   */
  virtual bool DoVisitEventExpression(gd::Expression& expression,
                                      const gd::ParameterMetadata& metadata) {
    return false;
  }
};

/**
 * \brief ArbitraryEventsWorker is an abstract class used to browse events (and
 * instructions) and do some work on them. Can be used to implement refactoring
 * for example.
 *
 * \see gd::ArbitraryEventsWorkerWithContext
 *
 * \ingroup IDE
 */
class GD_CORE_API ArbitraryEventsWorker : public AbstractArbitraryEventsWorker {
public:
  ArbitraryEventsWorker(){};
  virtual ~ArbitraryEventsWorker();

  /**
   * \brief Launch the worker on the specified events list.
   */
  void Launch(gd::EventsList &events) {
    AbstractArbitraryEventsWorker::VisitEventList(events);
  };

private:
  bool VisitEvent(gd::BaseEvent &event) override;
};

/**
 * \brief The scope of the events being visited by a worker, giving access to
 * the containers (objects, variables, properties, parameters...) of this scope.
 *
 * The containers are only created if they are used. Creating the ones of the
 * functions of the extensions is slow (compared to visiting their events), and
 * most of the workers seldom need them.
 *
 * \see gd::ArbitraryEventsWorkerWithContext
 * \see gd::ReadOnlyArbitraryEventsWorkerWithContext
 *
 * \ingroup IDE
 */
class GD_CORE_API EventsWorkerScope {
 public:
  using ContainersFactory = std::function<gd::ProjectScopedContainers()>;

  /** \brief The scope of an events list, with containers already created. */
  EventsWorkerScope(const gd::ProjectScopedContainers& containers_)
      : containers(&containers_){};

  /** \brief The scope of an events list, with containers created if needed. */
  EventsWorkerScope(const ContainersFactory& makeContainers_)
      : makeContainers(&makeContainers_){};

  /** \brief The scope of an event having local variables. */
  EventsWorkerScope(EventsWorkerScope& parentScope_,
                    const gd::BaseEvent& eventWithVariables_)
      : parentScope(&parentScope_), eventWithVariables(&eventWithVariables_){};

  EventsWorkerScope(const EventsWorkerScope&) = delete;
  EventsWorkerScope& operator=(const EventsWorkerScope&) = delete;

  const gd::ProjectScopedContainers& GetProjectScopedContainers();

 private:
  EventsWorkerScope* parentScope = nullptr;
  const gd::BaseEvent* eventWithVariables = nullptr;
  const ContainersFactory* makeContainers = nullptr;
  std::unique_ptr<gd::ProjectScopedContainers> ownedContainers;
  const gd::ProjectScopedContainers* containers = nullptr;
};

/**
 * \brief An events worker that will know about the context (the objects
 * container). Useful for workers working on expressions notably.
 *
 * \see gd::ArbitraryEventsWorker
 *
 * \ingroup IDE
 */
class GD_CORE_API ArbitraryEventsWorkerWithContext
    : public AbstractArbitraryEventsWorker {
 public:
  ArbitraryEventsWorkerWithContext() : currentScope(nullptr){};
  virtual ~ArbitraryEventsWorkerWithContext();

  /**
   * \brief Launch the worker on the specified events list,
   * giving the objects container on which the events are applying to.
   */
  void Launch(gd::EventsList& events,
              const gd::ProjectScopedContainers& projectScopedContainers) {
    gd::EventsWorkerScope scope(projectScopedContainers);
    LaunchInScope(events, scope);
  };

  /**
   * \brief Launch the worker on the specified events list, giving a function
   * creating the containers. It's only called if the worker needs them.
   */
  void Launch(gd::EventsList& events,
              const gd::EventsWorkerScope::ContainersFactory& makeContainers) {
    gd::EventsWorkerScope scope(makeContainers);
    LaunchInScope(events, scope);
  };

protected:
  const gd::ProjectScopedContainers& GetProjectScopedContainers() {
    // The pointer is guaranteed to be not nullptr while events are visited.
    return currentScope->GetProjectScopedContainers();
  };
  const gd::ObjectsContainersList& GetObjectsContainersList() {
    return GetProjectScopedContainers().GetObjectsContainersList();
  };

 private:
  bool VisitEvent(gd::BaseEvent& event) override;

  void LaunchInScope(gd::EventsList& events, gd::EventsWorkerScope& scope);

  gd::EventsWorkerScope* currentScope;
};

/**
 * \brief ReadOnlyArbitraryEventsWorker is an abstract class used to browse events (and
 * instructions). It must not be inherited directly.
 *
 * \see gd::ReadOnlyArbitraryEventsWorker
 * \see gd::ReadOnlyArbitraryEventsWorkerWithContext
 *
 * \ingroup IDE
 */
class GD_CORE_API AbstractReadOnlyArbitraryEventsWorker : private ReadOnlyEventVisitor {
 public:
  AbstractReadOnlyArbitraryEventsWorker() : shouldStopIteration(false) {};
  virtual ~AbstractReadOnlyArbitraryEventsWorker();

  /**
   * \brief When enabled, disabled events and their entire subtree are skipped
   * during traversal.
   */
  void SetSkipDisabledEvents(bool skip) { skipDisabledEvents_ = skip; }

protected:
  void StopAnyEventIteration() override;
  virtual void VisitEvent(const gd::BaseEvent& event) override;

  void VisitEventList(const gd::EventsList& events);

 private:
  bool skipDisabledEvents_ = false;
  void VisitLinkEvent(const gd::LinkEvent& linkEvent) override;
  void VisitInstructionList(const gd::InstructionsList& instructions,
                            bool areConditions);
  void VisitInstruction(const gd::Instruction& instruction, bool isCondition);
  void VisitEventExpression(const gd::Expression& expression, const gd::ParameterMetadata& metadata);

  /**
   * Called to do some work on an event list.
   */
  virtual void DoVisitEventList(const gd::EventsList& events){};

  /**
   * Called to do some work on an event
   */
  virtual void DoVisitEvent(const gd::BaseEvent& event) {};

  /**
   * Called to do some work on a link event.
   *
   * Note that DoVisitEvent is also called with this event.
   */
  virtual void DoVisitLinkEvent(const gd::LinkEvent& linkEvent) {};

  /**
   * Called to do some work on an instruction list
   */
  virtual void DoVisitInstructionList(const gd::InstructionsList& instructions,
                                      bool areConditions){};

  /**
   * Called to do some work on an instruction.
   */
  virtual void DoVisitInstruction(const gd::Instruction& instruction,
                                  bool isCondition) {};

  /**
   * Called to do some work on an expression of an event.
   */
  virtual void DoVisitEventExpression(const gd::Expression& expression,
                                      const gd::ParameterMetadata& metadata) {
  }

  bool shouldStopIteration;
};

/**
 * \brief ReadOnlyArbitraryEventsWorker is an abstract class used to browse events (and
 * instructions). It can be used to implement autocompletion for example.
 *
 * \see gd::ReadOnlyArbitraryEventsWorkerWithContext
 *
 * \ingroup IDE
 */
class GD_CORE_API ReadOnlyArbitraryEventsWorker
    : public AbstractReadOnlyArbitraryEventsWorker {
public:
  ReadOnlyArbitraryEventsWorker(){};
  virtual ~ReadOnlyArbitraryEventsWorker();

  /**
   * \brief Launch the worker on the specified events list.
   */
  void Launch(const gd::EventsList &events) {
    AbstractReadOnlyArbitraryEventsWorker::VisitEventList(events);
  };

private:
  void VisitEvent(const gd::BaseEvent &event) override;
};

/**
 * \brief An events worker that will know about the context (the objects
 * container). Useful for workers working on expressions notably.
 *
 * \see gd::ReadOnlyArbitraryEventsWorker
 *
 * \ingroup IDE
 */
class GD_CORE_API ReadOnlyArbitraryEventsWorkerWithContext
    : public AbstractReadOnlyArbitraryEventsWorker {
 public:
  ReadOnlyArbitraryEventsWorkerWithContext() : currentScope(nullptr){};
  virtual ~ReadOnlyArbitraryEventsWorkerWithContext();

  /**
   * \brief Launch the worker on the specified events list,
   * giving the objects container on which the events are applying to.
   */
  void Launch(const gd::EventsList& events,
              const gd::ProjectScopedContainers& projectScopedContainers) {
    gd::EventsWorkerScope scope(projectScopedContainers);
    LaunchInScope(events, scope);
  };

  /**
   * \brief Launch the worker on the specified events list, giving a function
   * creating the containers. It's only called if the worker needs them.
   */
  void Launch(const gd::EventsList& events,
              const gd::EventsWorkerScope::ContainersFactory& makeContainers) {
    gd::EventsWorkerScope scope(makeContainers);
    LaunchInScope(events, scope);
  };

protected:
  const gd::ProjectScopedContainers& GetProjectScopedContainers() {
    // The pointer is guaranteed to be not nullptr while events are visited.
    return currentScope->GetProjectScopedContainers();
  };

  /**
   * \brief Called at the start of each Launch, before event traversal begins.
   * Override this to perform setup when a new events list is being processed.
   */
  virtual void DoOnLaunch(const gd::EventsList& events) {};

 private:
  void VisitEvent(const gd::BaseEvent& event) override;

  void LaunchInScope(const gd::EventsList& events,
                     gd::EventsWorkerScope& scope);

  gd::EventsWorkerScope* currentScope;
};

}  // namespace gd
