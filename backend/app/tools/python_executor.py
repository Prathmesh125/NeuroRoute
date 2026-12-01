"""Subprocess-isolated Python sandbox tool with AST security validation and resource limits."""

import ast
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, Optional
from app.core.config import settings
from app.core.logging import logger
from app.core.runtime_settings import runtime_settings


# Forbidden modules (network, filesystem, process, reflection)
FORBIDDEN_MODULES = {
    "os", "sys", "subprocess", "socket", "shutil", "pty", "importlib",
    "ctypes", "multiprocessing", "threading", "signal", "webbrowser",
    "posix", "winreg", "pwd", "grp", "termios", "resource", "urllib",
    "requests", "http", "ftplib", "httpx", "aiohttp", "builtins",
    "code", "codeop", "compile", "runpy", "pickle", "shelve",
}

# Forbidden built-in functions
FORBIDDEN_BUILTINS = {
    "eval", "exec", "__import__", "open", "input", "breakpoint",
    "globals", "locals", "getattr", "setattr", "delattr",
}

# Hard output limits to prevent memory exhaustion DoS
MAX_OUTPUT_BYTES = 50_000  # 50 KB
MAX_CODE_CHARS = 100_000   # 100 KB source


class PythonExecutorTool:
    """Executes untrusted Python scripts inside an isolated subprocess sandbox."""

    def __init__(self, timeout_seconds: Optional[float] = None):
        self._timeout_override = timeout_seconds

    @property
    def timeout(self) -> float:
        if self._timeout_override is not None:
            return self._timeout_override
        return float(runtime_settings.get().python_sandbox_timeout_sec or settings.PYTHON_EXECUTION_TIMEOUT)

    def validate_code_safety(self, code: str) -> None:
        """Parse code into AST and ensure no blacklisted modules or primitives are accessed."""
        if len(code) > MAX_CODE_CHARS:
            raise ValueError(f"Code size ({len(code)} chars) exceeds maximum allowed ({MAX_CODE_CHARS} chars).")

        try:
            tree = ast.parse(code)
        except SyntaxError as e:
            raise ValueError(f"Syntax error in code: {e}")

        for node in ast.walk(tree):
            # Check module imports: import x
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_pkg = alias.name.split(".")[0].lower()
                    if root_pkg in FORBIDDEN_MODULES:
                        raise PermissionError(f"Security violation: Import of '{root_pkg}' is strictly forbidden.")

            # Check from x import y
            elif isinstance(node, ast.ImportFrom):
                if node.module:
                    root_pkg = node.module.split(".")[0].lower()
                    if root_pkg in FORBIDDEN_MODULES:
                        raise PermissionError(f"Security violation: Import from '{root_pkg}' is strictly forbidden.")

            # Check dangerous builtins and calls
            elif isinstance(node, ast.Call):
                if isinstance(node.func, ast.Name):
                    func_name = node.func.id.lower()
                    if func_name in FORBIDDEN_BUILTINS:
                        raise PermissionError(f"Security violation: Builtin function '{func_name}' is forbidden.")

            # Check access to dangerous dunder attributes: __subclasses__, __class__, __globals__
            elif isinstance(node, ast.Attribute):
                if node.attr in {"__subclasses__", "__globals__", "__builtins__", "__import__"}:
                    raise PermissionError(f"Security violation: Access to '{node.attr}' attribute is forbidden.")

    def execute(self, code: str) -> Dict[str, Any]:
        """Run code inside isolated subprocess in temporary workspace with sanitized environment."""
        start_time = time.perf_counter()

        # 1. Pre-execution AST Safety Validation
        try:
            self.validate_code_safety(code)
        except Exception as exc:
            return {
                "success": False,
                "stdout": "",
                "stderr": f"Security Check Failed: {str(exc)}",
                "exit_code": 126,
                "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 2),
                "error_type": type(exc).__name__,
            }

        # 2. Subprocess Execution in Isolated Directory with Sanitized Environment
        # Strictly strip API keys and database credentials from child environment
        sanitized_env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "PYTHONUNBUFFERED": "1",
            "LC_ALL": "en_US.UTF-8",
            "LANG": "en_US.UTF-8",
        }
        if "SYSTEMROOT" in os.environ:
            sanitized_env["SYSTEMROOT"] = os.environ["SYSTEMROOT"]

        with tempfile.TemporaryDirectory() as tmpdir:
            script_path = Path(tmpdir) / "sandbox_script.py"
            script_path.write_text(code, encoding="utf-8")

            try:
                proc = subprocess.run(
                    [sys.executable, "-I", str(script_path)],  # -I: isolated mode (no user site, no user env)
                    cwd=tmpdir,
                    env=sanitized_env,
                    capture_output=True,
                    text=True,
                    timeout=self.timeout,
                )
                latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

                stdout = proc.stdout[:MAX_OUTPUT_BYTES]
                stderr = proc.stderr[:MAX_OUTPUT_BYTES]

                return {
                    "success": proc.returncode == 0,
                    "stdout": stdout.strip(),
                    "stderr": stderr.strip(),
                    "exit_code": proc.returncode,
                    "execution_time_ms": latency_ms,
                    "error_type": None if proc.returncode == 0 else "ExecutionError",
                }
            except subprocess.TimeoutExpired:
                latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
                return {
                    "success": False,
                    "stdout": "",
                    "stderr": f"Execution timed out after {self.timeout} seconds.",
                    "exit_code": 124,
                    "execution_time_ms": latency_ms,
                    "error_type": "TimeoutExpired",
                }
            except Exception as exc:
                latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
                return {
                    "success": False,
                    "stdout": "",
                    "stderr": f"Subprocess runner error: {str(exc)}",
                    "exit_code": 1,
                    "execution_time_ms": latency_ms,
                    "error_type": type(exc).__name__,
                }


python_executor = PythonExecutorTool()
