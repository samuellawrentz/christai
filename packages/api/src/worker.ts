import { env } from "cloudflare:workers";
import { Elysia } from "elysia";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";
import { app } from "./app";
import { findProblems } from "./daily-check";
import { log } from "./libs/logger";

const api = new Elysia({ adapter: CloudflareAdapter }).use(app).compile();

type Mailer = {
  send(mail: { to: string; from: string; subject: string; text: string }): Promise<unknown>;
};

export default {
  fetch: (request: Request) => api.fetch(request),
  async scheduled() {
    const problems = await findProblems();
    if (!problems.length) return log.api.info("Daily check passed");
    log.api.error("Daily check failed", { problems });
    await (env.EMAIL as Mailer).send({
      to: env.ALERT_EMAIL as string,
      from: "hello@talktojesustoday.com",
      subject: "Talk to Jesus: the chat has a problem",
      text: problems.join("\n"),
    });
  },
};
