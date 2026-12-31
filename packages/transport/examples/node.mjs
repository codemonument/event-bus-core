import { parentPort } from "node:worker_threads";
import { nodeIpcTransport, nodeWorkerTransport } from "@codemonument/event-bus-transport/node";
import { responder } from "./events.mjs";
responder(parentPort ? nodeWorkerTransport(parentPort) : nodeIpcTransport(process));
