import { responder } from "./events.mjs";
import { workerTransport } from "@codemonument/event-bus-transport";
responder(workerTransport(self));
