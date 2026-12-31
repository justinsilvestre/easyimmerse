import { execFileSync } from "node:child_process";
import { join } from "node:path";

import type { ArchiveKind } from "./manifest.ts";

/**
 * Unpacks the archive into the directory with the tools the host system provides.
 * Throws when the tool cannot run or reports a failure.
 */
export function extractArchive(
  archive: string,
  kind: ArchiveKind,
  destinationDir: string,
): void {
  const [tool, args] = extractCommand(archive, kind, destinationDir);
  try {
    execFileSync(tool, args, { stdio: "inherit" });
  } catch (cause) {
    throw new Error(`could not extract ${archive} with ${tool}`, { cause });
  }
}

function extractCommand(
  archive: string,
  kind: ArchiveKind,
  destinationDir: string,
): [tool: string, args: string[]] {
  if (kind === "zip" && process.platform !== "win32") {
    return ["unzip", ["-q", archive, "-d", destinationDir]];
  }
  const tar = process.platform === "win32" ? windowsTar() : "tar";
  return [tar, ["-xf", archive, "-C", destinationDir]];
}

/**
 * The bsdtar that ships with Windows, which also reads zip archives.
 * The full path keeps Git's GNU tar, which does not, from being picked up from the PATH.
 */
function windowsTar(): string {
  return join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
}
