/**
 * The TypeScript projects of the linted files, as snapshots of the shared
 * process. The base snapshot holds what is on disk, and serves a saved file
 * with no questions as it is. Any other file is checked in a snapshot of its
 * own on top of it, which replaces that one file with the text to check, and
 * nothing is ever written.
 *
 * A project is found the way an editor finds it: the nearest `tsconfig.json`
 * that contains the file, project references included.
 */

import type { Project, Snapshot } from "@typescript/native/sync";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";

import { isUnchanged, modified } from "#helpers";

import type { Connection, Unavailable } from "./connection.ts";

/** The folder installed packages live in. */
const PACKAGES = "/node_modules/";

/** A linted file, and the text to check in its place. */
export interface CheckedText {
  path: string;
  text: string;
}

/** Runs while the project it receives is live. */
export type UseProject = (project: Project) => void;

/** The projects loaded so far, and the files on disk they were loaded from. */
interface Loaded {
  connection: Connection;
  snapshot: Snapshot;
  versions: Map<string, number>;
}

/** What is loaded, or `null` before the first file. */
let loaded: Loaded | null = null;

/**
 * Stands for the state of the files on disk that the projects were loaded
 * from. What is read from those files holds until this is another object.
 */
export function diskState(): object {
  return loaded ?? {};
}

/**
 * The modification times a snapshot depends on: every project's own files,
 * their folders, which change as files come and go, its config files, and
 * its `node_modules` folders, which change on an install.
 */
function readVersions(snapshot: Snapshot): Map<string, number> {
  const versions = new Map<string, number>();
  const watch = (path: string): void => {
    if (!versions.has(path)) {
      versions.set(path, modified(path));
    }
  };
  for (const { program } of snapshot.getProjects()) {
    for (const file of [...program.getSourceFileNames(), ...program.getConfigFileNames()]) {
      const packages = file.indexOf(PACKAGES);
      if (packages === -1) {
        watch(file);
        watch(dirname(file));
      } else {
        watch(file.slice(0, packages + PACKAGES.length));
      }
    }
  }
  return versions;
}

/** Makes a newer snapshot the base one. */
function adopt(connection: Connection, snapshot: Snapshot): Snapshot {
  loaded?.snapshot.dispose();
  loaded = { connection, snapshot, versions: readVersions(snapshot) };
  return snapshot;
}

/** The base snapshot, brought up to date with the disk. */
function baseSnapshot(connection: Connection): Snapshot {
  if (loaded?.connection !== connection) {
    loaded = null;
    return adopt(connection, connection.api.createSnapshot());
  }
  if (isUnchanged(loaded.versions)) {
    return loaded.snapshot;
  }
  return adopt(
    connection,
    loaded.snapshot.update({ fileNotifications: { invalidateAll: true }, ensurePrograms: true }),
  );
}

/** Whether a file on disk holds exactly a text. */
function isSaved({ path, text }: CheckedText): boolean {
  try {
    return readFileSync(path, "utf8") === text;
  } catch {
    return false;
  }
}

/**
 * Hands over the project of a file with the given text in the file's place.
 * Answers why when there is none.
 */
export function withProject(
  connection: Connection,
  file: CheckedText,
  use: UseProject,
): Unavailable | null {
  const base = baseSnapshot(connection);
  const shared = isSaved(file) ? base.getDefaultProjectForFile(file.path) : undefined;
  if (shared !== undefined) {
    // Nothing to replace, so the checker of the files before does for this one.
    use(shared);
    return null;
  }
  // Opening the file also finds the project of one that is new in the editor
  // and not on disk yet.
  const snapshot = base.update({
    openFiles: [file.path],
    fileSystem: { kind: "layer", files: Object.fromEntries([[file.path, file.text]]) },
    ensurePrograms: true,
  });
  try {
    const project = snapshot.getDefaultProjectForFile(file.path);
    const config = project?.configFileName;
    if (project === undefined || config === undefined) {
      return { reason: "no `tsconfig.json` includes it" };
    }
    if (base.getConfiguredProject(config) === undefined) {
      // Kept for the next files, which then load only their own text.
      adopt(connection, base.update({ openProjects: [config], ensurePrograms: true }));
    }
    use(project);
    return null;
  } finally {
    snapshot.dispose();
  }
}
