import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Reads every `.ts`/`.tsx` file under `roots` into a map of repo-relative path → source, for the
 * route inventory (CLI and tests). Each directory entry's type comes from `readdirSync`'s Dirent,
 * so no path is stat-checked and then opened separately (no check-then-use race; CodeQL
 * js/file-system-race). Symlinks are skipped rather than followed.
 */
export function readSourceTree(roots: readonly string[], skip: ReadonlySet<string>): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.tsx?$/u.test(entry.name)) files.set(relative(".", full).split(sep).join("/"), readFileSync(full, "utf8"));
    }
  };
  for (const root of roots) walk(root);
  return files;
}
