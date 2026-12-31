# Extend the protocol outside the bus

- **Migration.** Give breaking changes a new ID. Accept the old ID with a separate
  legacy codec, validate and map the result to the current payload, then submit
  the current envelope to the transport. Send only the current ID after rollout.
  Test old, new and malformed fixtures. Never infer a class from its name.
- **Routing.** A link skips its own received instance. For a graph, wrap the
  envelope with a unique message ID and hop budget. Validate both, drop exhausted
  budgets and keep a bounded expiring set of seen IDs before forwarding. Preserve
  the ID at every hop. Route the wrapper outside automatic bus forwarding because
  reconstructing an event discards wrapper metadata.
- **Retry.** Persist a message ID and immutable envelope before sending. Acknowledge
  after the application commits its effect. On timeout resend with the same ID,
  bounded backoff and an attempt limit. Deduplicate inside the receiver's transaction
  and acknowledge duplicates. Test a lost acknowledgment. A resolved receive call
  also covers reported errors, so it cannot serve as this acknowledgment.
- **Offline.** Keep pending envelopes in a durable outbox, cap bytes and retention,
  replay in order after the peer handshake and delete only on acknowledgment.
  Quarantine invalid records and expose them for recovery.
