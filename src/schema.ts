import { z } from 'zod';

export const ConfigSchema = z.object({
  app: z.object({
    name: z.string().min(1, 'Le nom de l\'application est requis'),
    port: z.number().int().min(1).max(65535),
    debug: z.boolean().default(false),
    tags: z.array(z.string()).default([])
  }),
  database: z.object({
    host: z.string().min(1),
    port: z.number().int().min(1).max(65535),
    poolSize: z.number().int().min(1).max(100).default(10),
    replicas: z.array(z.string()).default([])
  }),
  features: z.object({
    betaMode: z.boolean().default(false),
    retryDelaysMs: z.array(z.number().int().nonnegative()).default([250, 500, 1000])
  })
});

export type Config = z.infer<typeof ConfigSchema>;
