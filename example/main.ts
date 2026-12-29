import { BusEvent, EventBus } from "../packages/core/mod.ts";

class Greeting extends BusEvent<string> {}

const bus = new EventBus<Greeting>();
const off = bus.on(Greeting, (name) => console.log(`Hello, ${name}!`));
bus.emit(new Greeting("world"));
off();
