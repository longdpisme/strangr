import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";

const { host, port, ...options } = loadConfig(process.env);

const app = await buildApp({
  ...options,
  logger: {
    serializers: {
      // The default serializer also logs the client's IP address.
      req: ({ method, url }) => ({ method, url }),
    },
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
