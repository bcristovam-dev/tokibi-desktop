import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("../", import.meta.url));
const tauriDir = join(appDir, "src-tauri");
const outDir = resolve(appDir, "../../target/sbom");
const target = "x86_64-pc-windows-msvc";
const property = (name, value) => ({ name: `tokibi:sbom:${name}`, value });

/** Lê um manifesto UTF-8 e indica a entrada que falhou para facilitar a correção. @param {string} path Caminho do manifesto. */
async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(`Não foi possível ler ${relative(appDir, path)}. ${error.message}`);
  }
}

/**
 * Executa uma ferramenta de inventário sem passar argumentos por um shell.
 * @param {string} command Executável esperado no PATH ou caminho absoluto.
 * @param {string[]} args Argumentos da ferramenta, na ordem de execução.
 * @param {string} cwd Diretório do manifesto que a ferramenta deve usar.
 * @param {NodeJS.ProcessEnv} env Ambiente do subprocesso, incluindo entradas específicas da ferramenta.
 * @returns {string} Saída em UTF-8. Uma falha aborta a geração antes de substituir o SBOM.
 */
function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    throw new Error(`${basename(command)} falhou. ${result.error?.message ?? result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/**
 * Importa os componentes da interface e suas relações, com referências próprias do npm.
 * @param {object} bom Documento CycloneDX 1.5 gerado pelo npm a partir do lockfile de produção.
 */
function inventoryNpm(bom) {
  if (bom.bomFormat !== "CycloneDX" || bom.specVersion !== "1.5") {
    throw new Error("Formato de SBOM inesperado na saída do npm.");
  }
  const root = bom.metadata.component;
  const imported = [root, ...bom.components];
  const refs = new Map(imported.map((component, index) => [component["bom-ref"], `npm:${index}`]));
  if (refs.has(undefined) || refs.size !== imported.length) throw new Error("Identidades inválidas na saída do npm.");
  const components = imported.map((component) => {
    const { type, version, purl, hashes, licenses } = component;
    return {
      type, "bom-ref": refs.get(component["bom-ref"]),
      name: component === root ? "Interface Tokibi Desktop" : component.name,
      version, purl, hashes, licenses,
      properties: [property("source", "package-lock.json")],
    };
  });
  return {
    root: components[0], components,
    dependencies: bom.dependencies.map(({ ref, dependsOn = [] }) => ({
      ref: refs.get(ref), dependsOn: dependsOn.map((child) => refs.get(child)),
    })),
  };
}

/**
 * Percorre o grafo do Cargo filtrado para Windows, incluindo crates usadas durante a compilação.
 * @param {object} metadata Resultado de `cargo metadata --format-version 1` com resolução do lockfile.
 * @returns {object} Raiz, componentes alcançáveis e dependências sem caminhos do ambiente local.
 */
function inventoryRust(metadata) {
  const packages = new Map(metadata.packages.map((pkg, index) => [pkg.id, { ...pkg, ref: `cargo:${index}` }]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const components = [];
  const dependencies = [];
  const queue = new Set([metadata.resolve.root]);
  // Acrescenta os filhos à fila até visitar cada crate alcançável uma vez. Arestas de teste ficam de fora.
  for (const id of queue) {
    const { name, version, ref, source, license } = packages.get(id);
    const children = nodes.get(id).deps.filter(({ dep_kinds }) => dep_kinds.some(({ kind }) => kind !== "dev"));
    children.forEach(({ pkg }) => queue.add(pkg));
    components.push({
      type: id === metadata.resolve.root ? "application" : "library",
      "bom-ref": ref, name, version,
      purl: source === "registry+https://github.com/rust-lang/crates.io-index" ? `pkg:cargo/${name}@${encodeURIComponent(version)}` : undefined,
      licenses: license ? [{ expression: license.replaceAll("/", " OR ") }] : undefined,
      properties: [property("source", "src-tauri/Cargo.lock")],
    });
    dependencies.push({ ref, dependsOn: [...new Set(children.map(({ pkg }) => packages.get(pkg).ref))] });
  }
  return { root: components[0], components, dependencies };
}

/**
 * Traduz o alvo publicado do .NET, incluindo os runtime packs e as referências de assembly registradas.
 * @param {object} manifest Conteúdo do arquivo .deps.json produzido pelo publish win-x64.
 * @returns {object} Raiz, bibliotecas e relações com as versões descritas no manifesto.
 */
function inventoryDotnet(manifest) {
  const entries = manifest.targets[manifest.runtimeTarget.name];
  if (!entries || !manifest.runtimeTarget.name.endsWith("/win-x64")) {
    throw new Error("Publique o TokibiWallpaperHost autocontido para win-x64 antes de gerar o SBOM.");
  }
  const rootKey = Object.keys(entries).find((key) => key.startsWith("TokibiWallpaperHost/"));
  if (!rootKey || !Object.keys(entries).some((key) => key.startsWith("runtimepack.Microsoft.WindowsDesktop.App.Runtime.win-x64/"))) {
    throw new Error("O manifesto .NET deve conter o TokibiWallpaperHost e o runtime Windows Desktop.");
  }
  const components = Object.keys(entries).map((key) => {
    const [name, version] = key.split("/");
    const { type, sha512 } = manifest.libraries[key];
    const nuget = type === "package" || type === "runtimepack";
    return {
      type: key === rootKey ? "application" : "library",
      "bom-ref": `dotnet:${key}`, name: name.replace(/^runtimepack\./, ""), version,
      purl: nuget ? `pkg:nuget/${name.replace(/^runtimepack\./, "")}@${version}` : undefined,
      hashes: sha512?.startsWith("sha512-") ? [{ alg: "SHA-512", content: Buffer.from(sha512.slice(7), "base64").toString("hex") }] : undefined,
      properties: [property("source", "TokibiWallpaperHost.deps.json")],
    };
  });
  const dependencies = Object.entries(entries).map(([key, entry]) => ({
    ref: `dotnet:${key}`,
    dependsOn: Object.entries(entry.dependencies ?? {}).map(([name, version]) => `dotnet:${name}/${version}`),
  }));
  return { root: components.find((component) => component["bom-ref"] === `dotnet:${rootKey}`), components, dependencies };
}

/** Calcula o SHA-256 sem carregar o arquivo inteiro em memória. @param {string} path Caminho de um artefato local. */
async function hashFile(path) {
  const hash = createHash("sha256");
  // Consome o arquivo até EOF. Qualquer erro de leitura invalida a geração.
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return { alg: "SHA-256", content: hash.digest("hex") };
}

/**
 * Inventaria o runtime e as distribuições identificáveis na publicação onedir do sidecar.
 * @param {string} directory Caminho absoluto do diretório win-x64 do TokibiAgentHost produzido pelo PyInstaller.
 * @returns {Promise<object>} Componentes vinculados ao sidecar por inclusão no pacote.
 */
async function inventoryPython(directory) {
  const internal = join(directory, "_internal");
  const interpreter = (await readdir(internal)).find((name) => /^python3\d+\.dll$/i.test(name));
  if (!interpreter) throw new Error("A publicação do TokibiAgentHost não contém a DLL do CPython.");
  const pythonDll = join(internal, interpreter);
  const version = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "(Get-Item -LiteralPath $env:TOKIBI_SBOM_PYTHON_DLL -ErrorAction Stop).VersionInfo.ProductVersion"], appDir,
  { ...process.env, TOKIBI_SBOM_PYTHON_DLL: pythonDll });
  if (!version) throw new Error(`A DLL ${interpreter} não tem versão de produto.`);

  const venvPython = resolve(directory, "../../.venv/Scripts/python.exe");
  const inspector = fileURLToPath(new URL("./inspect-agent-bundle.py", import.meta.url));
  const observed = JSON.parse(run(venvPython, ["-I", "-B", inspector, directory, version], appDir));
  const packages = observed.map(({ name, version: packageVersion, evidence }) => {
    const normalized = name.toLowerCase().replace(/[-_.]+/g, "-");
    return {
      type: "library", "bom-ref": `pyinstaller:${normalized}`, name, version: packageVersion ?? undefined,
      purl: packageVersion ? `pkg:pypi/${normalized}@${encodeURIComponent(packageVersion)}` : undefined,
      properties: [property("observed-in", evidence)],
    };
  });
  const unresolved = packages.filter((component) => !component.version);
  if (unresolved.length) {
    console.warn(`Versões indeterminadas no TokibiAgentHost para ${unresolved.map(({ name }) => name).join(", ")}.`);
  }

  const root = {
    type: "application", "bom-ref": "bundle:agent-host", name: "TokibiAgentHost",
    hashes: [await hashFile(join(directory, "TokibiAgentHost.exe"))],
  };
  const runtime = {
    type: "framework", "bom-ref": "runtime:cpython", name: "CPython", version,
    hashes: [await hashFile(pythonDll)], properties: [property("source", `TokibiAgentHost/_internal/${interpreter}`)],
  };
  const includes = [runtime, ...packages];
  return {
    root, components: [root, ...includes],
    dependencies: [{ ref: root["bom-ref"], dependsOn: includes.map((component) => component["bom-ref"]) }],
  };
}

/**
 * Confere que relações e identidades podem ser resolvidas dentro do próprio SBOM.
 * @param {object[]} components Raiz e lista completa de componentes a validar.
 * @param {object[]} dependencies Grafo consolidado de dependências diretas.
 */
function validateGraph(components, dependencies) {
  const refs = new Set(components.map((component) => component["bom-ref"]));
  if (refs.has(undefined) || refs.size !== components.length) throw new Error("Identidade duplicada ou ausente no SBOM.");
  const edges = new Set();
  // Recusa relações duplicadas e referências sem componente correspondente antes da gravação.
  for (const { ref, dependsOn } of dependencies) {
    if (edges.has(ref) || !refs.has(ref) || dependsOn.some((child) => !refs.has(child))) {
      throw new Error(`Relação inválida no SBOM para ${ref}.`);
    }
    edges.add(ref);
  }
}

/** Reúne as evidências atuais e substitui o SBOM apenas depois de verificar o inventário. */
async function main() {
  const [app, config, bundle] = await Promise.all([
    readJson(join(appDir, "package.json")),
    readJson(join(tauriDir, "tauri.conf.json")),
    readJson(join(tauriDir, "tauri.bundle.conf.json")),
  ]);
  const resources = Object.entries(bundle.bundle.resources);
  const resourcePaths = new Map(resources.map(([source, dest]) => [dest, resolve(tauriDir, source)]));
  const wallpaperDir = resourcePaths.get("TokibiWallpaperHost/");
  const agentDir = resourcePaths.get("TokibiAgentHost/");
  const extensionDir = resourcePaths.get("TokibiBrowserExtension/");
  const tapPath = resourcePaths.get("TokibiTaskbarTap/Tokibi.TaskbarTap.V8.dll");
  const apkPath = resourcePaths.get("resources/tokibi-companion.apk");
  if (resources.length !== 5 || !wallpaperDir || !agentDir || !extensionDir || !tapPath || !apkPath) {
    throw new Error("A lista de recursos do instalador mudou. Revise a cobertura do gerador de SBOM.");
  }
  if (!process.env.npm_execpath) throw new Error("Use npm run sbom em apps/windows.");
  if (!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(app.version)) throw new Error("Versão inválida em package.json.");

  const rust = inventoryRust(JSON.parse(run("cargo", ["metadata", "--format-version", "1", "--locked", "--offline",
    "--filter-platform", target, "--features", "tauri/custom-protocol"], tauriDir)));
  const npm = inventoryNpm(JSON.parse(run(process.execPath, [process.env.npm_execpath, "sbom", "--offline", "--package-lock-only",
    "--ignore-scripts", "--omit=dev", "--sbom-format=cyclonedx", "--sbom-type=application"], appDir)));
  if ([config.version, rust.root.version, npm.root.version].some((version) => version !== app.version)) {
    throw new Error("As versões do app precisam coincidir no npm, Cargo e Tauri.");
  }

  const python = await inventoryPython(agentDir);
  const dotnet = inventoryDotnet(await readJson(join(wallpaperDir, "TokibiWallpaperHost.deps.json")));
  dotnet.root.hashes = [await hashFile(join(wallpaperDir, "TokibiWallpaperHost.exe"))];
  const extension = await readJson(join(extensionDir, "manifest.json"));
  const extra = [
    { type: "application", "bom-ref": "bundle:extension", name: extension.name, version: extension.version,
      properties: [property("source", "browser-extension/manifest.json")] },
    { type: "library", "bom-ref": "bundle:taskbar-tap", name: basename(tapPath), hashes: [await hashFile(tapPath)] },
    { type: "application", "bom-ref": "bundle:companion-apk", name: basename(apkPath), hashes: [await hashFile(apkPath)] },
    { type: "framework", "bom-ref": "external:webview2", name: "Microsoft Edge WebView2 Runtime (Evergreen)",
      properties: [property("distribution", "externo, bootstrapper quando ausente")] },
  ];
  const sources = [rust, npm, python, dotnet];
  const root = {
    type: "application", "bom-ref": "tokibi:desktop", name: config.productName, version: app.version,
    supplier: { name: "Tokibi" },
    properties: [property("target", target), property("coverage", "lockfiles e publicações locais")],
  };
  const components = [...sources.flatMap((source) => source.components), ...extra];
  const dependencies = [
    { ref: root["bom-ref"], dependsOn: [...sources.map((source) => source.root), ...extra].map((component) => component["bom-ref"]) },
    ...sources.flatMap((source) => source.dependencies),
  ];
  validateGraph([root, ...components], dependencies);

  const bom = {
    $schema: "http://cyclonedx.org/schema/bom-1.5.schema.json", bomFormat: "CycloneDX", specVersion: "1.5",
    serialNumber: `urn:uuid:${randomUUID()}`, version: 1,
    metadata: {
      timestamp: new Date().toISOString(), component: root,
      tools: { components: [{ type: "application", name: "Tokibi Desktop SBOM generator" }] },
    },
    components, dependencies,
    compositions: [{ aggregate: "incomplete", assemblies: [root["bom-ref"]], dependencies: [root["bom-ref"]] }],
  };
  await mkdir(outDir, { recursive: true });
  const output = join(outDir, `tokibi-desktop-${app.version}-windows-x64.cdx.json`);
  const temporary = `${output}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(bom, null, 2)}\n`, { flag: "wx" });
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`SBOM local gerado em ${output} (${components.length} componentes).`);
}

try {
  await main();
} catch (error) {
  console.error(`Falha ao gerar o SBOM. ${error.message}`);
  process.exitCode = 1;
}
