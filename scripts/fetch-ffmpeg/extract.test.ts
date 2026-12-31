import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { extractArchive } from "./extract.ts";

/** A zip archive holding `bin/ffmpeg.exe`, whose content is "fake ffmpeg". */
const zipBase64 =
  "UEsDBBQAAAAAAAAAIQDeSH36CwAAAAsAAAAOAAAAYmluL2ZmbXBlZy5leGVmYWtlIGZmbXBlZ1BLAQIUAxQAAAAAAAAAIQDeSH36CwAAAAsAAAAOAAAAAAAAAAAAAACAAQAAAABiaW4vZmZtcGVnLmV4ZVBLBQYAAAAAAQABADwAAAA3AAAAAAA=";

function workDirWith(archiveName: string, content: Buffer) {
  const workDir = mkdtempSync(join(tmpdir(), "extract-archive-"));
  const archive = join(workDir, archiveName);
  const destination = join(workDir, "out");
  mkdirSync(destination);
  writeFileSync(archive, content);
  return { archive, destination };
}

describe("extractArchive", () => {
  it("unpacks a zip archive into the directory", () => {
    const { archive, destination } = workDirWith(
      "ffmpeg.zip",
      Buffer.from(zipBase64, "base64"),
    );
    extractArchive(archive, "zip", destination);
    assert.equal(
      readFileSync(join(destination, "bin/ffmpeg.exe"), "utf-8"),
      "fake ffmpeg",
    );
  });

  for (const kind of ["zip", "tar.xz"] as const) {
    it(`throws an error naming the archive when a ${kind} archive is unreadable`, () => {
      const { archive, destination } = workDirWith(
        `ffmpeg.${kind}`,
        Buffer.from("not an archive"),
      );
      assert.throws(
        () => extractArchive(archive, kind, destination),
        (error: Error) =>
          error.message.startsWith(`could not extract ${archive}`),
      );
    });
  }
});
