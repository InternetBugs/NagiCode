import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  inferProjectTitleFromPath,
  resolveProjectPathForDispatch,
  threadProjectChoices,
} from "./projects.ts";

it("keeps thread choices on the same machine and lets a missing project be removed", () => {
  const environmentId = EnvironmentId.make("local");
  const project = (title: string, workspaceRoot: string) => ({
    environmentId,
    id: ProjectId.make(title),
    title,
    workspaceRoot,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-12-27T00:00:00Z",
    updatedAt: "2026-12-27T00:00:00Z",
  });
  const app = {
    ...project("app", "C:/code/app"),
    trackedFolders: [{ path: "C:/code/lib", name: "lib" }],
  };
  const choices = threadProjectChoices(
    [
      app,
      project("parent", "C:/code"),
      project("lib", "c:/code/lib/"),
      project("scratch", "C:/scratch"),
      { ...project("remote", "/srv"), environmentId: EnvironmentId.make("remote") },
      project("api", "C:/code/api"),
      project("nested", "C:/code/app/api"),
    ],
    app,
    [ProjectId.make("missing")],
    "C:/scratch",
  );
  expect(choices.map(({ id, selected }) => [id, selected])).toEqual([
    ["api", false],
    ["missing", true],
  ]);
});

describe("resolveProjectPathForDispatch", () => {
  it("collapses dot segments in a typed absolute path so the project is not named ..", () => {
    const path = resolveProjectPathForDispatch("/home/me/code/app/..", null, "Linux");
    expect(path).toBe("/home/me/code");
    expect(inferProjectTitleFromPath(path)).toBe("code");
    expect(resolveProjectPathForDispatch("/home/me/./code/../app/", "/workspace", "Linux")).toBe(
      "/home/me/app",
    );
    expect(resolveProjectPathForDispatch("C:\\Users\\me\\app\\..", null, "Win32")).toBe(
      "C:\\Users\\me",
    );
    expect(resolveProjectPathForDispatch("//server/share/app/..", null, "win32")).toBe(
      "//server/share",
    );
    expect(inferProjectTitleFromPath("//server/share")).toBe("share");
    expect(resolveProjectPathForDispatch("///home/me/../other", null, "Linux")).toBe("/home/other");
  });
});
