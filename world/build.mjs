// Bundles explore.js into explore.html as one classic script, so it opens by double-click.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
const out = await build({ entryPoints: ["explore.js"], bundle: true, minify: true, format: "iife", write: false, legalComments: "eof", target: "es2022" });
const html = await readFile("explore.template.html", "utf8");
await writeFile("explore.html", html.replace("<!--SCRIPT-->", () => `<script>${out.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`));
console.log("explore.html", (out.outputFiles[0].text.length / 1024).toFixed(0), "KB");
