"""Safe AST-based Calculator Tool for evaluating mathematical and financial expressions."""

import ast
import math
import operator
import re
import time
from typing import Any, Dict, Optional


# Allowed binary operators
SAFE_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

# Allowed mathematical functions and constants
SAFE_FUNCTIONS = {
    "sqrt": math.sqrt,
    "pow": math.pow,
    "exp": math.exp,
    "log": math.log,
    "log10": math.log10,
    "log2": math.log2,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "asin": math.asin,
    "acos": math.acos,
    "atan": math.atan,
    "ceil": math.ceil,
    "floor": math.floor,
    "abs": abs,
    "round": round,
    "min": min,
    "max": max,
    "pi": math.pi,
    "e": math.e,
}


class CalculatorTool:
    """Evaluates mathematical expressions using a strict AST whitelist."""

    def sanitize_expression(self, expression: str) -> str:
        """Clean currency symbols, commas, and percentage syntax."""
        clean = expression.strip()
        # Remove common currency symbols
        clean = re.sub(r"[₹\$€£¥]", "", clean)
        # Remove commas inside numbers (e.g., 100,000 -> 100000)
        clean = re.sub(r"(?<=\d),(?=\d)", "", clean)
        # Handle 'X% of Y' -> (X/100) * Y
        clean = re.sub(
            r"(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)",
            r"(\1 / 100.0) * \2",
            clean,
            flags=re.IGNORECASE,
        )
        # Replace remaining standalone percentages like '8%' with '/ 100.0'
        clean = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"(\1 / 100.0)", clean)
        # Replace caret '^' with Python power operator '**'
        clean = clean.replace("^", "**")
        return clean.strip()

    def evaluate(self, expression: str) -> Dict[str, Any]:
        """Safely parse and compute a mathematical expression."""
        start_time = time.perf_counter()
        clean_expr = self.sanitize_expression(expression)

        if not clean_expr:
            return {
                "success": False,
                "result": None,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": 0.0,
                "error": "Empty mathematical expression provided.",
                "error_type": "EmptyExpression",
            }

        try:
            node = ast.parse(clean_expr, mode="eval")
            result = self._eval_node(node.body)
            exec_time = round((time.perf_counter() - start_time) * 1000, 3)

            # Format float output cleanly
            formatted_result = result
            if isinstance(result, float):
                formatted_result = round(result, 6) if not math.isnan(result) and not math.isinf(result) else str(result)
            elif isinstance(result, int):
                formatted_result = result

            return {
                "success": True,
                "result": formatted_result,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": exec_time,
                "error": None,
                "error_type": None,
            }
        except ZeroDivisionError:
            return {
                "success": False,
                "result": None,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 3),
                "error": "Division by zero is undefined.",
                "error_type": "ZeroDivisionError",
            }
        except (ValueError, OverflowError) as math_err:
            return {
                "success": False,
                "result": None,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 3),
                "error": f"Mathematical domain error: {str(math_err)}",
                "error_type": "DomainError",
            }
        except SyntaxError as syntax_err:
            return {
                "success": False,
                "result": None,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 3),
                "error": f"Invalid expression syntax: {str(syntax_err)}",
                "error_type": "SyntaxError",
            }
        except Exception as exc:
            return {
                "success": False,
                "result": None,
                "raw_expression": expression,
                "sanitized_expression": clean_expr,
                "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 3),
                "error": f"Security or calculation error: {str(exc)}",
                "error_type": type(exc).__name__,
            }

    def _eval_node(self, node: ast.AST) -> Any:
        if isinstance(node, ast.Constant):  # Python 3.8+ numeric/boolean literal
            if isinstance(node.value, (int, float)):
                return node.value
            raise ValueError(f"Unauthorized literal type: {type(node.value).__name__}")
        elif isinstance(node, ast.BinOp):
            left = self._eval_node(node.left)
            right = self._eval_node(node.right)
            op_type = type(node.op)
            if op_type in SAFE_OPERATORS:
                return SAFE_OPERATORS[op_type](left, right)
            raise ValueError(f"Unsupported binary operator: {op_type.__name__}")
        elif isinstance(node, ast.UnaryOp):
            operand = self._eval_node(node.operand)
            op_type = type(node.op)
            if op_type in SAFE_OPERATORS:
                return SAFE_OPERATORS[op_type](operand)
            raise ValueError(f"Unsupported unary operator: {op_type.__name__}")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in SAFE_FUNCTIONS:
                func = SAFE_FUNCTIONS[node.func.id]
                args = [self._eval_node(arg) for arg in node.args]
                return func(*args)
            raise ValueError(f"Call to unauthorized function: {ast.dump(node.func)}")
        elif isinstance(node, ast.Name):
            if node.id in SAFE_FUNCTIONS:
                return SAFE_FUNCTIONS[node.id]
            raise ValueError(f"Undefined variable identifier: {node.id}")
        else:
            raise ValueError(f"Unsupported expression construct: {type(node).__name__}")


calculator_tool = CalculatorTool()
