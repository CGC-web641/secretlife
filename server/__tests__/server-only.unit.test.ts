import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const serverDir = fileURLToPath(new URL("../", import.meta.url));
const SERVER_ONLY = 'import "server-only";';

/** Every production .ts file under server/ (tests are excluded: they never ship). */
function serverSourceFiles(): string[] {
  return readdirSync(serverDir, { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".d.ts"))
    .filter((path) => !path.split("/").includes("__tests__"));
}

describe("server-only guard", () => {
  it("finds the server sources to scan", () => {
    expect(serverSourceFiles()).toContain("container.ts");
  });

  it('starts every server/ file with import "server-only", so none can reach a client bundle', () => {
    const missing = serverSourceFiles().filter((path) => {
      const firstLine = readFileSync(`${serverDir}${path}`, "utf8").split(/\r?\n/, 1)[0];
      return firstLine?.trim() !== SERVER_ONLY;
    });
    expect(missing).toEqual([]);
  });
});
