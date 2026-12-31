# @codemonument/event-bus-transport

## 3.0.0

- Use Core 3 and TypeScript 5.4 or newer. This adapter skips 2.x to align with Core.
  Keep the 1.0.0 adapter if your application still uses Core 2.
- Use `transport.dispose()` to stop all connections and manual subscriptions.
  Connection-only use no longer creates a manual subscription scope.
- Supply a factory for event constructors that require additional arguments.
- Invalid default capacities throw immediately in `withTransport`.
- Rejected promises from error reporters are isolated.

## 1.0.0

### Major Changes

- e4fc87e: Add validated event codecs with throwing and typed Result methods, ordered bus connections, browser and Node endpoints,
  an endpoint contract check and an agent skill with integration recipes.

### Patch Changes

- Updated dependencies [9304aae]
- Updated dependencies [a8dee8d]
- Updated dependencies [edc6633]
- Updated dependencies [deba88c]
  - @codemonument/event-bus-core@2.1.0
