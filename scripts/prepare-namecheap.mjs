import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(projectRoot, ".next", "standalone");
const release = join(projectRoot, "release", "namecheap");

if (!existsSync(join(standalone, ".next", "server"))) {
  throw new Error("Run `npm run build` before preparing the Namecheap release.");
}
if (
  !release.startsWith(`${projectRoot}${sep}`) ||
  relative(projectRoot, release).startsWith("..")
) {
  throw new Error("Refusing to prepare a release outside the project.");
}

rmSync(release, { recursive: true, force: true });
mkdirSync(release, { recursive: true });
// CloudLinux NodeJS Selector owns node_modules and creates it as a symlink to
// the application's virtual environment. Upload only the built application;
// cPanel's "Run NPM Install" installs Linux dependencies on the server.
cpSync(join(standalone, ".next"), join(release, ".next"), {
  recursive: true,
});
cpSync(join(projectRoot, ".next", "static"), join(release, ".next", "static"), {
  recursive: true,
});
cpSync(join(projectRoot, "public"), join(release, "public"), {
  recursive: true,
});
cpSync(join(projectRoot, "hosting", "namecheap", "app.js"), join(release, "app.js"));
cpSync(
  join(projectRoot, "hosting", "namecheap", "server.js"),
  join(release, "server.js")
);
cpSync(
  join(projectRoot, "hosting", "namecheap", "package.json"),
  join(release, "package.json")
);

console.log(`Namecheap release prepared at ${release}`);
