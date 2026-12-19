"""Identifica distribuições a partir dos arquivos publicados pelo PyInstaller."""

from base64 import urlsafe_b64encode
from hashlib import sha256
from importlib.metadata import PathDistribution, distributions
import json
from pathlib import Path
import platform
import re
import sys
import sysconfig

from PyInstaller.archive.readers import CArchiveReader
from PyInstaller.loader.pyimod01_archive import PYZ_ITEM_MODULE, PYZ_ITEM_PKG


def package_identity(distribution):
    """Lê nome e versão da distribuição e retorna a chave normalizada do PyPI.

    distribution: metadados publicados ou do ambiente de build, usados somente para leitura.
    """
    headers = distribution.metadata
    name, version = headers.get("Name", ""), headers.get("Version", "")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", name) or not re.fullmatch(r"[a-zA-Z0-9.+!_-]+", version):
        raise ValueError("Distribuição Python com nome ou versão inválidos.")
    return re.sub(r"[-_.]+", "-", name).lower(), name, version


def compiled_module(path):
    """Converte um caminho relativo do RECORD no nome correspondente dentro do PYZ.

    path: caminho POSIX de um arquivo da distribuição. O retorno é vazio para arquivos de dados.
    """
    if path.suffix != ".py":
        return ""
    return path.with_suffix("").as_posix().replace("/", ".").removesuffix(".__init__")


def matches_module(source, record, archived):
    """Confere a fonte registrada da distribuição e seu bytecode empacotado sem executar o módulo.

    source: caminho do módulo fonte no ambiente de build.
    record: entrada com o SHA-256 da fonte, usada para confirmar que a versão pertence à distribuição instalada.
    archived: objeto de código extraído do arquivo PYZ, usado para comparar o bytecode.
    """
    text = source.read_bytes()
    digest = urlsafe_b64encode(sha256(text).digest()).decode("ascii").rstrip("=")
    if record.hash is None or record.hash.mode != "sha256" or digest != record.hash.value:
        return False
    # Experimenta os níveis de otimização do compilador para reconhecer módulos coletados com -O ou -OO.
    for optimization in range(3):
        if compile(text, archived.co_filename, "exec", dont_inherit=True, optimize=optimization) == archived:
            return True
    return False


def matches_record(path, record):
    """Valida o conteúdo publicado contra o SHA-256 registrado na instalação da distribuição.

    path: caminho de arquivo em _internal que pode ter sido copiado durante a publicação.
    record: entrada do RECORD com caminho, tamanho e resumo esperado do arquivo da distribuição.
    """
    if record.hash is None or record.hash.mode != "sha256" or path.stat().st_size != record.size:
        return False
    digest = sha256()
    with path.open("rb") as stream:
        # Lê até o fim para conferir DLLs e outros arquivos grandes com memória limitada.
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return urlsafe_b64encode(digest.digest()).decode("ascii").rstrip("=") == record.hash.value


def distribution_evidence(distribution, pyz, modules, internal, files):
    """Encontra o conteúdo publicado que pode ser atribuído a uma distribuição do ambiente.

    distribution: metadados e RECORD da distribuição no ambiente virtual de build.
    pyz: leitor do arquivo de módulos do executável publicado.
    modules: nomes de módulos e pacotes com bytecode próprio no PYZ.
    internal: diretório _internal da publicação, usado para resolver caminhos relativos.
    files: conjunto de caminhos de arquivos efetivamente presentes em _internal.
    Retorna a origem da evidência e indica se a versão do ambiente de build pôde ser corroborada.
    """
    compiled = []
    copied = []
    # Associa cada caminho do RECORD à sua entrada exata no bundle, incluindo módulos de namespaces compartilhados.
    for path in distribution.files or ():
        if path.is_absolute() or ".." in path.parts or any(":" in part or "\\" in part for part in path.parts):
            continue
        module = compiled_module(path)
        if module in modules:
            compiled.append((module, path))
        if path.as_posix() in files:
            copied.append(path)

    if compiled:
        # Confere o bytecode coletado antes de usar a versão instalada. Uma divergência deixa a versão indeterminada.
        for module, path in compiled:
            source = distribution.locate_file(path)
            if not source.is_file() or not matches_module(source, path, pyz.extract(module)):
                return "TokibiAgentHost.exe/PYZ", False
        return "TokibiAgentHost.exe/PYZ e bytecode conferido com RECORD da .venv", True

    if copied:
        # Em distribuições sem módulos no PYZ, busca um arquivo publicado com conteúdo idêntico ao RECORD.
        for path in copied:
            if matches_record(internal / path, path):
                return "TokibiAgentHost/_internal e SHA-256 conferido com RECORD da .venv", True
        return "TokibiAgentHost/_internal", False

    return None, False


def inspect_bundle(directory, python_version):
    """Lê o executável e a pasta de publicação sem iniciar o sidecar.

    directory: diretório win-x64 produzido pelo PyInstaller em modo onedir.
    python_version: versão da DLL CPython publicada, usada para validar o leitor de bytecode.
    Retorna as distribuições sustentadas por evidência do bundle. Falhas de identificação da publicação interrompem a análise.
    """
    if platform.python_implementation() != "CPython" or platform.python_version() != python_version:
        raise ValueError(f"Use a .venv de publicação do sidecar com CPython {python_version} para ler o bundle.")

    archive = CArchiveReader(str(directory / "TokibiAgentHost.exe"))
    pyz_names = [name for name, entry in archive.toc.items() if entry[-1] == "z"]
    if len(pyz_names) != 1:
        raise ValueError("A publicação do TokibiAgentHost deve conter um arquivo PYZ.")
    pyz = archive.open_embedded_archive(pyz_names[0])
    modules = {name for name, entry in pyz.toc.items() if entry[0] in {PYZ_ITEM_MODULE, PYZ_ITEM_PKG}}
    internal = directory / "_internal"
    files = {entry.relative_to(internal).as_posix() for entry in internal.rglob("*") if entry.is_file()}
    observed = {}

    # Prioriza a identidade declarada nos metadados de distribuição que acompanharam o pacote.
    for path in sorted(internal.glob("*.dist-info")):
        key, name, version = package_identity(PathDistribution(path))
        if key in observed:
            raise ValueError(f"A publicação contém metadados duplicados para {name}.")
        observed[key] = {"name": name, "version": version, "evidence": "TokibiAgentHost/_internal/*.dist-info/METADATA"}

    # Usa os RECORDs da .venv para reconhecer os módulos ou arquivos publicados sem metadados próprios.
    site_packages = sysconfig.get_path("purelib")
    for distribution in distributions(path=[site_packages]):
        key, name, version = package_identity(distribution)
        if key in observed:
            continue
        evidence, verified = distribution_evidence(distribution, pyz, modules, internal, files)
        if evidence:
            observed[key] = {"name": name, "version": version if verified else None, "evidence": evidence}

    if not observed:
        raise ValueError("Nenhuma distribuição Python foi identificada nos arquivos do TokibiAgentHost.")
    return [observed[key] for key in sorted(observed)]


if __name__ == "__main__":
    try:
        print(json.dumps(inspect_bundle(Path(sys.argv[1]), sys.argv[2])))
    except (OSError, ValueError, RuntimeError) as error:
        sys.exit(str(error))
