import { z } from "zod";

const httpUrlSchema = z
  .string()
  .trim()
  .min(1, "Target URL is required.")
  .url("Enter a valid URL.")
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Only http and https URLs are allowed.");

export const scanRequestSchema = z.object({
  targetUrl: httpUrlSchema,
  scenarioMode: z.enum(["smoke", "crawl"], {
    error: "Scenario mode must be either 'smoke' or 'crawl'."
  })
});

export type ScanRequestInput = z.infer<typeof scanRequestSchema>;

export function validateScanRequest(input: unknown) {
  return scanRequestSchema.safeParse(input);
}