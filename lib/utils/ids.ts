export function createRunId(prefix = "scan") {
  return `${prefix}-${crypto.randomUUID()}`;
}