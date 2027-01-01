// A message costs about $0.0002: the limit of $1 a day on the key for visitors is well above this.
const PER_DAY = 1000;
// Many phones can share one address.
const PER_ADDRESS = 20;
// OpenRouter holds money for each running answer, from one balance that members use too.
const PER_MINUTE = 60;
const DAY_MS = 86_400_000;

export type Counts = {
  day: string;
  total: number;
  lastMinute: number[];
  byAddress: Record<string, number>;
};
type Storage = {
  get(key: string): Promise<Counts | undefined>;
  put(key: string, value: Counts): Promise<void>;
  setAlarm(time: number): Promise<void>;
};

/** Answers "ok" and counts the message, or says which limit is reached: "day", "address" or "busy". */
export class VisitorCounter {
  constructor(private ctx: { storage: Storage }) {}

  async fetch(request: Request) {
    const address = await request.text();
    const { storage } = this.ctx;
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);

    let counts = await storage.get("counts");
    if (counts?.day !== day) {
      counts = { day, total: 0, lastMinute: counts?.lastMinute ?? [], byAddress: {} };
      await storage.setAlarm(Date.parse(day) + DAY_MS);
    }
    const lastMinute = counts.lastMinute.filter((time) => time > now - 60_000);
    const fromAddress = counts.byAddress[address] ?? 0;
    if (counts.total >= PER_DAY) return new Response("day");
    if (fromAddress >= PER_ADDRESS) return new Response("address");
    if (lastMinute.length >= PER_MINUTE) return new Response("busy");

    await storage.put("counts", {
      day,
      total: counts.total + 1,
      lastMinute: [...lastMinute, now],
      byAddress: { ...counts.byAddress, [address]: fromAddress + 1 },
    });
    return new Response("ok");
  }

  /** At the end of the day the addresses are deleted, also when nobody writes the next day. */
  async alarm() {
    const counts = await this.ctx.storage.get("counts");
    if (counts) await this.ctx.storage.put("counts", { ...counts, byAddress: {} });
  }
}

export default { fetch: () => new Response(null, { status: 404 }) };
