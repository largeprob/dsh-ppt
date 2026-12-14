/**
 * Reveals a file in the desktop file manager ("打开文件所在文件夹").
 *
 * The panel is a web page, so it cannot launch Explorer/Finder by itself; the local HTTP handler does
 * it on the same machine. Callers must pass a path already validated as inside the workspace.
 */
import { spawn } from "node:child_process";
import { dirname } from "node:path";

/** Opens the containing folder and selects the file when the platform supports it. */
export function revealInFileManager(target: string): void {
  const [command, args] =
    process.platform === "win32"
      ? // `/select,` needs file and switch in ONE argv element; a separate "select" would be a path.
        ["explorer.exe", [`/select,${target}`]]
      : process.platform === "darwin"
        ? ["open", ["-R", target]]
        : ["xdg-open", [dirname(target)]];

  // Detached + ignored stdio: Explorer reports exit code 1 even on success, and the handler must not
  // wait for a GUI process. Failures (headless host) surface as an error event, not a thrown exception.
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => {
    // Nothing to do here: the panel still shows the export path, so the user can open it by hand.
  });
  child.unref();
}
